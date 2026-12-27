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
	runs   = flag.Int("runs", 6, "games of every kind for TestBalance")
	report = flag.String("report", "", "where TestBalance writes its report")
)

// result is one game of chapter 1.
type result struct {
	won                 bool
	sec                 float64
	downs, wipes, hurts int
	faded, broken       int
	at                  map[string]float64 // when each quest was done
	downAt              []string           // where they fell
	stuck               string
	idle                float64 // seconds without a danger or a new step
	maxFoes             int
}

func playChapter(seed int64, heroes int, skill float64) (out result) {
	r := New()
	g, err := game.New(os.DirFS("../../.."), r, seed, "")
	if err != nil {
		return result{stuck: err.Error()}
	}
	out.at = map[string]float64{}
	last, step := 0.0, "start"
	r.Log = func(what string, p *game.Player) {
		switch {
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
	for i := range heroes {
		p := g.Enter(string(rune('a'+i)), uint8(i))
		bots = append(bots, &bot{g: g, r: r, p: p, skill: skill, target: -1, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))})
	}
	const limit = 45 * 60
	for g.Now < limit && !r.s.Done {
		for _, b := range bots {
			b.tick()
		}
		if err := g.Advance(); err != nil {
			out.stuck = err.Error()
			return
		}
		if r.count.attackers > 0 {
			last = g.Now
		}
		out.maxFoes = max(out.maxFoes, r.count.attackers)
		if g.Now-last > 60 {
			out.idle += 1.0 / game.Rate
		}
	}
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

func playMany(n, heroes int, skill float64) []result {
	out := make([]result, n)
	var wg sync.WaitGroup
	next := make(chan int)
	for range runtime.GOMAXPROCS(0) {
		wg.Go(func() {
			for i := range next {
				out[i] = playChapter(int64(i+1), heroes, skill)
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
	var b strings.Builder
	order := []string{"wake", "radio", "axe", "wood", "windows", "steam", "depart", "ride", "tree", "go_on"}
	for _, kind := range []struct {
		name   string
		heroes int
		skill  float64
	}{{"двое новичков", 2, 0}, {"двое обычных", 2, 0.5}, {"двое опытных", 2, 1}, {"один", 1, 0.5}} {
		l := playMany(*runs, kind.heroes, kind.skill)
		var sec, idle, downs, foes []float64
		won, wipes, hurts := 0, 0, 0
		where, stuck := map[string]int{}, map[string]int{}
		steps := map[string][]float64{}
		for i := range l {
			x := &l[i]
			if x.won {
				won++
				sec = append(sec, x.sec/60)
			} else {
				stuck[x.stuck]++
			}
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
		fmt.Fprintf(&b, "Дошли %.1f %%. Глава %.1f мин (от %.1f до %.1f для 80 %% игр). Падений за игру %.2f, поражений %.2f, ударов %.1f. Разом нападало не больше %.0f. Скучных секунд (минуту ничего не происходило) %.0f.\n\n",
			100*float64(won)/n, mid(sec, 0.5), mid(sec, 0.1), mid(sec, 0.9), avg(downs), float64(wipes)/n, float64(hurts)/n, mid(foes, 0.9), mid(idle, 0.5))
		b.WriteString("| Шаг сделан | минута | упали после него, на игру |\n| --- | --- | --- |\n")
		for _, k := range order {
			fmt.Fprintf(&b, "| %s | %.1f | %.2f |\n", k, mid(steps[k], 0.5), float64(where[k])/n)
		}
		if len(stuck) > 0 {
			fmt.Fprintf(&b, "\nЗастряли: %v\n", stuck)
		}
		if won < len(l)*9/10 {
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
