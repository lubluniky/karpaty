package rules

import (
	"encoding/json"
	"flag"
	"fmt"
	"math/rand"
	"os"
	"runtime"
	"strings"
	"sync"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var (
	fights   = flag.Int("fights", 12, "games of every pair for TestFights")
	fightSet = flag.String("fightset", "", `numbers to try: {"b":{"Passenger":{"Beam":1.5}},"m":{"Damage":16}}, m is of the passenger`)
	fightOut = flag.String("fightout", "", "where TestFights writes its table")
)

// stand is one stop of the train, from the halt to the way.
type stand struct {
	sec, low, lull     float64 // seconds; the least HP of the two; the longest time without a threat
	downs, wipes, hits int
	wood               int // pieces put into the fire
	away               bool
	hold               int // how many held on to the train when it left
}

type fight struct {
	stands [2]stand
	ride   stand // both ways between the stops
	won    bool
	sec    float64
	stuck  string
}

// fightPair is two players for the runs. afk: the second one takes the hands off after the first quests.
type fightPair struct {
	name   string
	a, b   float64
	afk    bool
	heroes int
	runs   bool // the first one does not wait for the second
}

var fightPairs = []fightPair{{"средняя", 0.5, 0.5, false, 2, false}, {"плохая", 0, 0, false, 2, false}, {"идеальная", 1, 1, false, 2, false}, {"средний и новичок", 0.6, 0, false, 2, false}, {"средний и АФК", 0.5, 0.5, true, 2, false}, {"один", 0.5, 0, false, 1, false}, {"средний бросает новичка", 0.6, 0, false, 2, true}}

func playFight(seed int64, k fightPair) (out fight) {
	r := New()
	g, err := game.New(os.DirFS("../../.."), r, seed, "")
	if err != nil {
		return fight{stuck: err.Error()}
	}
	if *fightSet != "" {
		v := struct {
			B *balance
			M *monsterDef
			// Crowd: so many times more of them and so many times more often than the chapter says.
			Crowd float32
		}{&r.d.balance, &r.d.monsters.defs[0], 1}
		if err := json.Unmarshal([]byte(*fightSet), &v); err != nil {
			return fight{stuck: err.Error()}
		}
		for _, st := range r.ch.Stops {
			for k := range st.Siege {
				st.Siege[k].Max = int(float32(st.Siege[k].Max)*v.Crowd + 0.5)
				st.Siege[k].Every /= v.Crowd
			}
		}
		for k := range r.ch.Ride.Jumpers {
			r.ch.Ride.Jumpers[k].N = int(float32(r.ch.Ride.Jumpers[k].N)*v.Crowd + 0.5)
		}
	}
	for i := range out.stands {
		out.stands[i].low = 100
	}
	out.ride.low = 100
	now := &out.stands[0]
	stoked, last := 0, 0.0
	r.Log = func(what string, p *game.Player) {
		switch what {
		case "down":
			now.downs++
		case "hurt":
			now.hits++
		case "restart":
			now.wipes++
		case "depart":
			if now != &out.ride && !now.away {
				now.away, now.hold = true, r.onTrain()
				now.wood = r.s.Stats.Stoked - stoked
			}
			stoked = r.s.Stats.Stoked
		}
	}
	var bots []*bot
	for i := range k.heroes {
		p := g.Enter(string(rune('a'+i)), uint8(i))
		bots = append(bots, &bot{g: g, r: r, p: p, skill: []float64{k.a, k.b}[i], runs: k.runs, target: -1, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))})
	}
	for g.Now < 45*60 && !r.s.Done {
		left := k.afk && r.s.Quests[r.ch.quest("radio")].Done
		for i, b := range bots {
			if b.alone = left; !left || i == 0 {
				b.tick()
			}
		}
		if err := g.Advance(); err != nil {
			out.stuck = err.Error()
			return
		}
		if r.s.Phase == proto.PhaseStop {
			now = &out.stands[min(r.s.Stop, 1)]
		} else {
			now = &out.ride
		}
		now.sec += 1.0 / game.Rate
		if r.count.attackers > 0 {
			last = g.Now
		}
		now.lull = max(now.lull, min(g.Now-last, now.sec))
		for _, p := range g.Players {
			now.low = min(now.low, float64(hero(p).HP))
		}
	}
	out.won, out.sec = r.s.Done, g.Now
	if !out.won {
		for i := range r.ch.Quests {
			if q := r.s.Quests[i]; q.On && !q.Done && !r.ch.Quests[i].Side {
				out.stuck = fmt.Sprintf("%s.%d", r.ch.Quests[i].ID, q.Step)
			}
		}
	}
	return
}

// TestFights plays chapter 1 with fightPairs of every kind and counts what a fight feels like. Many games:
//
//	go test ./internal/rules -run Fights -v -fights 400 -fightout ../../../docs/fights.md
func TestFights(t *testing.T) {
	all := make([][]fight, len(fightPairs))
	type job struct{ k, i int }
	jobs := make(chan job)
	var wg sync.WaitGroup
	for k := range fightPairs {
		all[k] = make([]fight, *fights)
	}
	for range runtime.GOMAXPROCS(0) {
		wg.Go(func() {
			for j := range jobs {
				all[j.k][j.i] = playFight(int64(j.i+1), fightPairs[j.k])
			}
		})
	}
	for k := range fightPairs {
		for i := range *fights {
			jobs <- job{k, i}
		}
	}
	close(jobs)
	wg.Wait()

	var b strings.Builder
	fmt.Fprintf(&b, "По %d игр каждой парой. «С первого раза» — остановка пройдена без поражения (оба упали), «со второго» — не больше чем с одним. HP — самое низкое у пары, середина и худшие 10 %%.\n\n", *fights)
	b.WriteString("| Пара | Где | С первого раза | Со второго | Падений | Без падений | Одно | Больше | Ударов | Низшее HP | Минут | Дров в топку | Висело при отходе | Затишье, с |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n")
	for k, l := range all {
		for w, where := range []string{"лес", "ель", "в пути"} {
			var n, one, two, d0, d1, d2 int
			var downs, hits, low, sec, wood, hold, lull []float64
			for i := range l {
				s := l[i].ride
				if w < 2 {
					s = l[i].stands[w]
				}
				if s.sec == 0 {
					continue
				}
				n++
				if s.away || w == 2 && l[i].won {
					if s.wipes == 0 {
						one++
					}
					if s.wipes < 2 {
						two++
					}
				}
				switch s.downs {
				case 0:
					d0++
				case 1:
					d1++
				default:
					d2++
				}
				downs, hits, low, sec = append(downs, float64(s.downs)), append(hits, float64(s.hits)), append(low, s.low), append(sec, s.sec/60)
				wood, hold, lull = append(wood, float64(s.wood)), append(hold, float64(s.hold)), append(lull, s.lull)
			}
			p := func(v int) float64 { return 100 * float64(v) / float64(max(1, n)) }
			fmt.Fprintf(&b, "| %s | %s | %.0f %% | %.0f %% | %.2f | %.0f %% | %.0f %% | %.0f %% | %.1f | %.0f / %.0f | %.1f | %.0f | %.1f | %.0f |\n",
				fightPairs[k].name, where, p(one), p(two), avg(downs), p(d0), p(d1), p(d2), avg(hits), mid(low, 0.5), mid(low, 0.1), mid(sec, 0.5), mid(wood, 0.5), avg(hold), mid(lull, 0.5))
		}
	}
	b.WriteString("\n| Пара | Дошли до конца | Минут | Застряли |\n|---|---|---|---|\n")
	for k, l := range all {
		won, sec, stuck := 0, []float64{}, map[string]int{}
		for i := range l {
			if l[i].won {
				won++
				sec = append(sec, l[i].sec/60)
			} else {
				stuck[fmt.Sprintf("%s, зерно %d", l[i].stuck, i+1)]++
			}
		}
		fmt.Fprintf(&b, "| %s | %.0f %% | %.1f | %v |\n", fightPairs[k].name, 100*float64(won)/float64(len(l)), mid(sec, 0.5), stuck)
		if won < len(l)*8/10 {
			t.Errorf("%s: %d of %d got through, stuck: %v", fightPairs[k].name, won, len(l), stuck)
		}
	}
	t.Log("\n" + b.String())
	if *fightOut != "" {
		if err := os.WriteFile(*fightOut, []byte("# Бои с безбилетниками: прогоны ботов\n\nПишет `TestFights`, руками не править.\n\n"+b.String()), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}
