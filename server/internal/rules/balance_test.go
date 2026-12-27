package rules

import (
	"flag"
	"fmt"
	"math/rand"
	"os"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"

	"karpaty/internal/game"
)

var (
	holdSeconds = flag.Float64("hold-seconds", 0, "override time to eject in TestBalance")
	firstSeed   = flag.Int64("first-seed", 1, "first seed for TestBalance")
	runs        = flag.Int("runs", 6, "games of every kind for TestBalance")
	report      = flag.String("report", "", "where TestBalance writes its report")
)

// result is one game of chapter 1.
type result struct {
	wood, coal, revives, ejected, jumps int
	quiet, fight, lull                  float64
	won                                 bool
	sec                                 float64
	downs, wipes, hurts                 int
	faded, broken                       int
	at                                  map[string]float64 // when each quest was done
	downAt                              []string           // where they fell
	stuck                               string
	idle                                float64 // seconds without a danger or a new step
	maxFoes                             int
}

type crewProfile struct {
	name               string
	heroes             int
	skill              float64
	afk, greedy, timid bool
	eyes, dark         bool
	bare               bool // boards no window: that is the players' own choice now
}

func playChapter(seed int64, kind crewProfile) (out result) {
	r := New()
	g, err := game.New(os.DirFS("../../.."), r, seed, "")
	if err != nil {
		return result{stuck: err.Error()}
	}
	if *holdSeconds > 0 {
		r.d.Passenger.Eject.Hold = float32(*holdSeconds)
	}
	out.at = map[string]float64{}
	last, step := 0.0, "start"
	r.Log = func(what string, p *game.Player) {
		switch {
		case what == "ejected":
			out.ejected++
		case what == "jumper":
			out.jumps++
		case what == "cut" || what == "build" || what == "stoke" || what == "pick" || what == "craft" || what == "queue knock" || strings.HasPrefix(what, "step:"):
			last = g.Now
		case what == "down":
			out.downs++
			out.downAt = append(out.downAt, step)
			last = g.Now
		case what == "hurt":
			out.hurts++
			last = g.Now
		case what == "restart":
			out.wipes++
		case strings.HasPrefix(what, "quest "):
			step = what[6:]
			out.at[step] = g.Now
			last = g.Now
		}
	}
	var bots []*bot
	for i := range kind.heroes {
		p := g.Enter(string(rune('a'+i)), uint8(i))
		bots = append(bots, &bot{g: g, r: r, p: p, skill: kind.skill, greedy: kind.greedy && i == 1, timid: kind.timid, bare: kind.bare, eyes: kind.eyes, dark: kind.dark, target: -1, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))})
	}
	contact, calm := 0.0, 0.0
	const limit = 45 * 60
	for g.Now < limit && !r.s.Done {
		afk := kind.afk && r.questDone("radio")
		for i, b := range bots {
			if i == 1 && afk {
				continue
			}
			b.alone = afk
			b.tick()
		}
		if err := g.Advance(); err != nil {
			out.stuck = err.Error()
			return
		}
		if r.count.attackers > 0 {
			last, calm = g.Now, g.Now
			out.fight = max(out.fight, g.Now-contact)
		} else {
			contact = g.Now
			out.quiet = max(out.quiet, g.Now-calm)
		}
		out.lull = max(out.lull, g.Now-max(last, r.s.Air.Free))
		out.maxFoes = max(out.maxFoes, r.count.attackers)
		if g.Now-last > 60 {
			out.idle += 1.0 / game.Rate
		}
	}
	coal, _ := r.d.item("coal")
	out.wood, out.coal, out.revives = r.have(r.d.wood), r.have(coal), r.s.Stats.Revives
	out.won, out.sec = r.s.Done, g.Now
	out.faded, out.broken = r.s.Stats.Faded, r.s.Stats.Broken
	if !out.won {
		for i := range r.ch.Quests {
			if q := r.s.Quests[i]; q.On && !q.Done && !r.ch.Quests[i].Side {
				out.stuck = fmt.Sprintf("%s.%d", r.ch.Quests[i].ID, q.Step)
			}
		}
	}
	return
}

func playMany(n int, kind crewProfile) []result {
	out := make([]result, n)
	var wg sync.WaitGroup
	next := make(chan int)
	for range runtime.GOMAXPROCS(0) {
		wg.Go(func() {
			for i := range next {
				out[i] = playChapter(*firstSeed+int64(i), kind)
			}
		})
	}
	for i := range n {
		next <- i
	}
	close(next)
	wg.Wait()
	return out
}

func mid(l []float64, q float64) float64 {
	if len(l) == 0 {
		return 0
	}
	slices.Sort(l)
	return l[int(q*float64(len(l)-1)+0.5)]
}

// TestBalance plays the chapter to the end with bots. More games and the report:
//
//	go test ./internal/rules -run Balance -runs 1000 -report ../../../docs/balance.md
func TestBalance(t *testing.T) {
	if *runs < 1 {
		t.Fatal("runs must be positive")
	}
	var b strings.Builder
	b.WriteString("Строки «Итог» дают пару, финиши, минуты p50 [p10–p90], падения/помощь/поражения за игру, остатки дров/угля на финише, самые длинные интервалы в секундах (p50/максимум) без атакующих, с атакующими и без дел или эфира, процент таймаутов (45 мин), всего вылетов от луча и прыгунов.\n")
	order := []string{"wake", "radio", "axe", "wood", "steam", "windows", "depart", "ride", "tree", "go_on"}
	for _, kind := range []crewProfile{
		{name: "новички", heroes: 2}, {name: "обычные", heroes: 2, skill: 0.5}, {name: "опытные", heroes: 2, skill: 1},
		{name: "АФК после рации", heroes: 2, skill: 0.5, afk: true}, {name: "один жадный", heroes: 2, skill: 0.5, greedy: true},
		{name: "оба трусят", heroes: 2, skill: 0.3, timid: true}, {name: "один", heroes: 1, skill: 0.5}, {name: "без щитов", heroes: 2, skill: 0.5, bare: true, eyes: true},
	} {
		l := playMany(*runs, kind)
		var wood, coal, quiet, fight, lull []float64
		revives, ejected, jumps := 0, 0, 0
		var sec, idle, downs, foes []float64
		won, wipes, hurts := 0, 0, 0
		where, stuck := map[string]int{}, map[string]int{}
		steps := map[string][]float64{}
		for i := range l {
			x := &l[i]
			if x.won {
				won++
				sec = append(sec, x.sec/60)
				wood = append(wood, float64(x.wood))
				coal = append(coal, float64(x.coal))
			} else {
				stuck[x.stuck]++
				if stuck[x.stuck] <= 3 {
					t.Logf("%s seed %d: stuck %s, wood %d fight %.1f", kind.name, *firstSeed+int64(i), x.stuck, x.wood, x.fight)
				}
			}
			quiet = append(quiet, x.quiet)
			fight = append(fight, x.fight)
			lull = append(lull, x.lull)
			revives += x.revives
			ejected += x.ejected
			jumps += x.jumps
			wipes += x.wipes
			hurts += x.hurts
			downs = append(downs, float64(x.downs))
			idle = append(idle, x.idle)
			foes = append(foes, float64(x.maxFoes))
			for _, w := range x.downAt {
				where[w]++
			}
			for k, v := range x.at {
				steps[k] = append(steps[k], v/60)
			}
		}
		n := float64(len(l))
		fmt.Fprintf(&b, "\n## %s (%d игр)\n\n", kind.name, len(l))
		fmt.Fprintf(&b, "Дошли %.1f %%. Глава %.1f мин (от %.1f до %.1f для 80 %% игр). Падений за игру %.2f, поражений %.2f, ударов %.1f. Пик одновременных атакующих (p90) %.0f. Секунд сверх минуты без действия или атаки (p50) %.0f.\n\n",
			100*float64(won)/n, mid(sec, 0.5), mid(sec, 0.1), mid(sec, 0.9), avg(downs), float64(wipes)/n, float64(hurts)/n, mid(foes, 0.9), mid(idle, 0.5))
		b.WriteString("| Строка | Пара | Финиш | Минуты | Упали/встали/проиграли | Дрова/уголь | Тишина | Бой | Без дел | Таймауты, % | Выброшены светом | Прыгнули |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n")
		fmt.Fprintf(&b, "| Итог | %s | %d/%d | %.2f [%.2f–%.2f] | %.2f/%.2f/%.2f | %.2f/%.2f | %.0f/%.0f | %.0f/%.0f | %.0f/%.0f | %.2f | %d | %d |\n\n",
			kind.name, won, len(l), mid(sec, .5), mid(sec, .1), mid(sec, .9), avg(downs), float64(revives)/n, float64(wipes)/n, avg(wood), avg(coal), mid(quiet, .5), mid(quiet, 1), mid(fight, .5), mid(fight, 1), mid(lull, .5), mid(lull, 1), 100*(n-float64(won))/n, ejected, jumps)
		b.WriteString("| Шаг сделан | минута | упали после него, на игру |\n| --- | --- | --- |\n")
		for _, k := range order {
			fmt.Fprintf(&b, "| %s | %.1f | %.2f |\n", k, mid(steps[k], 0.5), float64(where[k])/n)
		}
		if len(stuck) > 0 {
			fmt.Fprintf(&b, "\nЗастряли: %v\n", stuck)
		}
		if won*10 < len(l)*9 {
			t.Errorf("%s: only %d of %d got through, stuck: %v", kind.name, won, len(l), stuck)
		}
	}
	t.Log(b.String())
	if *report != "" {
		if err := os.WriteFile(*report, []byte("# Баланс главы 1: прогоны ботов\n\nПишет `TestBalance`, руками не править. Боты медлят, думают и промахиваются, но не читают записок и не гуляют: живая пара идёт дольше.\n"+b.String()), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func avg(l []float64) (s float64) {
	for _, v := range l {
		s += v
	}
	return s / max(1, float64(len(l)))
}
