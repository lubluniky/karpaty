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
	runsOf   = flag.Int("chruns", 0, "the chapter TestRuns plays, 1 to 5")
	runsN    = flag.Int("runsn", 5, "games of every pair for TestRuns")
	runsBy   = flag.Int("runsfrom", 1, "the first seed of them")
	runsOut  = flag.String("runsout", "", "where it writes a line of JSON for every game")
	runsSlow = flag.Float64("chslow", 0, "chapter 4: so many seconds at the booth they only gather, as people do who look around")
	runsNear = flag.Bool("chnear", false, "they stay together when somebody comes (chapter 2)")
	runsRest = flag.Float64("chraised", -1, "seconds of rest for the one a friend has raised, instead of those in balance.json")
	runsLog  = flag.Bool("runslog", false, "with the journal of every game")
)

// soft is a T for a game in a goroutine: what is fatal ends only that game.
type soft struct{ testing.TB }
type ended string

func (s soft) Fatal(a ...any)            { panic(ended(fmt.Sprint(a...))) }
func (s soft) Fatalf(f string, a ...any) { panic(ended(fmt.Sprintf(f, a...))) }
func (s soft) Helper()                   {}

type runFall struct {
	At    float64
	Who   string
	Where string // quest.step, stop or ride
	Frame uint8
	S     float32
	Mate  float32 // metres to the friend, -1: none
	MateF uint8
	By    string // the last blow, if it was this one
	Near  int
}

// runUp is one who is on their feet again.
type runUp struct {
	At, Lay float64
	Who     string
	Friend  bool
	Blow    float64 // seconds to the next blow at anyone, -1: none
	Again   float64 // seconds till they fall again, -1: they do not
}

type runLeg struct {
	Name string
	Sec  float64
}

type run struct {
	Ch, Seed int
	Pair     string
	Done     bool
	Stuck    string
	Min      float64
	Falls    []runFall
	Ups      []runUp
	Blows    int
	Silent   int      // blows with no sign before them
	Hits     []string // all of them: where, and the line of the journal
	Wipes    int
	Most     int     // attackers at once
	Over3    float64 // seconds with more than three
	Soon     float64 // the shortest time from somebody's fall or a restart to the next blow at anyone
	Back     []string
	Legs     []runLeg
	Extra    map[string]float64
	Log      []string `json:",omitempty"`
}

type runPair struct {
	name string
	a, b float64
	two  bool
	mate bool
}

var runPairs = []runPair{{"новички", 0, 0, true, false}, {"средние", 0.5, 0.5, true, false}, {"смешанная", 0.6, 0, true, false}, {"один с другом-ботом", 0.5, 0, false, true}, {"один без друга", 0.5, 0, false, false}}

func playRun(t testing.TB, ch int, seed int64, k runPair, roster *rosterRow) (out run) {
	out = run{Ch: ch, Seed: int(seed), Pair: k.name, Soon: -1, Extra: map[string]float64{}}
	var g *game.Game
	var r *Rules
	var log []string
	defer func() {
		if e := recover(); e != nil {
			out.Stuck = fmt.Sprint(e)
			if len(out.Stuck) > 1500 {
				out.Stuck = out.Stuck[:1500]
			}
		}
		if g != nil {
			out.Min = g.Now / 60
		}
		if roster != nil && r != nil {
			// Report the deal even for a timeout, after the last bot decision.
			roster.Plan = r.s.Deck.Plan
		}
		if *runsLog || !out.Done {
			out.Log = log
			if !*runsLog {
				out.Log = log[max(0, len(log)-40):]
			}
		}
	}()
	t = soft{t}
	heroes := 1
	if k.two {
		heroes = 2
	}
	skills := []float64{k.a, k.b}
	var step func()
	var crew []*bot
	end := func() bool { return r.s.Done }
	var scale func() map[string]float64 // what must never go back
	switch ch {
	case 1:
		g, r = newGame(t, seed)
		var l []*bot
		for i := range heroes {
			l = append(l, &bot{g: g, r: r, p: g.Enter(string(rune('a'+i)), uint8(i)), skill: skills[i], target: -1, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))})
		}
		crew = l
		step = func() {
			for _, b := range l {
				b.tick()
			}
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
		}
		scale = func() map[string]float64 { return nil }
	case 2:
		c := newCh2(t, seed, heroes, "")
		g, r = c.g, c.r
		crew = c.bots
		for i, b := range c.bots {
			b.skill = skills[i]
			c.w[i].near = *runsNear
		}
		turns := c.turns(t)
		step = func() { c.tick(t, turns) }
		scale = func() map[string]float64 {
			s := r.s.Ch2
			n := func(b bool) float64 {
				if b {
					return 1
				}
				return 0
			}
			return map[string]float64{"winch": float64(s.Turn), "iron": max(n(s.Kept), n(s.Made)), "made": n(s.Made), "fitted": n(s.Fitted)}
		}
	case 3: // how one fares with the Controller is in deaf and not in skill
		c, l := newTunnel(t, seed, heroes, 0, "")
		g, r = c.g, c.r
		crew = c.bots
		for i, b := range l {
			b.skill = skills[i]
			b.deaf = max(0, 0.5-0.6*skills[i])
		}
		step = func() { c.tick(t, func(i int, _ *bot) { l[i].ride() }) }
		scale = func() map[string]float64 {
			s := r.s.Ch3
			m := map[string]float64{"shown": 0, "lit": 0}
			if s.Shown {
				m["shown"] = 1
			}
			if s.Lit {
				m["lit"] = 1
			}
			return m
		}
	case 4:
		x := newTrip(t, seed, heroes, "")
		g, r = x.g, x.r
		crew = x.bots
		for i, b := range x.bots {
			b.skill = skills[i]
		}
		step = func() {
			if x.c.s.Stage != stageBooth || float64(r.s.T) > *runsSlow {
				x.step(t)
				return
			}
			for _, b := range x.bots {
				if hero(b.p).Down > 0 {
					continue
				}
				b.from()
				if m := r.mate(b.p); m != nil && hero(m).Down > 0 {
					if b.step(m.Frame, m.X, m.Z, 1.2, true) && !hero(b.p).hands.on {
						b.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: m.ID})
					}
				} else if !b.fight() {
					x.c.fetch(b)
				}
				b.settle()
			}
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
		}
		scale = func() map[string]float64 { return map[string]float64{"lever": float64(x.c.s.Lever)} }
		defer func() { out.Extra["miss"], out.Extra["caught"] = float64(x.c.s.Miss), float64(x.c.s.Caught) }()
	case 5: // no fights: the pairs differ by what they have found
		f := newFive(t, seed, 0)
		g, r = f.g, f.r
		var l []*guest
		for i, p := range []*game.Player{f.a, f.b} {
			b := &guest{bot: bot{g: g, r: r, p: p, target: -1, greedy: skills[i] > 0, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))}}
			if b.greedy {
				put(p.Self.Slots, r.d.half, 10, 20)
				r.s.Halves += 10
			}
			b.plan(actRoad)
			crew = append(crew, &b.bot)
			l = append(l, b)
		}
		if !k.two {
			f.mute[1] = true
			g.Quit(f.b)
			l = l[:1]
		}
		step = func() {
			for _, b := range l {
				b.tick5()
			}
			f.run(0.05)
		}
		end = func() bool { return r.s.Over != 0 }
		scale = func() map[string]float64 { return map[string]float64{"act": float64(f.c.s.Act)} }
	}
	if k.mate {
		r.Mate = true
	}

	if *runsRest >= 0 {
		r.d.Down.Raised = float32(*runsRest)
	}

	blow, blowAt := "", -9.0
	fell, revives := map[string]float64{}, 0
	trouble := -1.0
	place := func() string {
		n := "none"
		if q, s := r.current(); q != nil {
			n = fmt.Sprintf("%s.%d", q.ID, s.Step)
		}
		if ch == 5 {
			n = actNames[r.play.(*ch5).s.Act]
		}
		if r.s.Phase == proto.PhaseStop {
			return n + " стоянка"
		}
		return n + " в пути"
	}
	was := r.Log
	r.Log = func(what string, p *game.Player) {
		if roster != nil {
			roster.record(what, p)
		}
		if was != nil {
			was(what, p)
		}
		who := ""
		if p != nil {
			who = p.Name
		}
		log = append(log, fmt.Sprintf("%6.1f %s %s", g.Now, what, who))
		switch {
		case strings.HasPrefix(what, "blow:"):
			blow, blowAt = what, g.Now
			out.Hits = append(out.Hits, fmt.Sprintf("%.0f %s | %s", g.Now, place(), what))
			if strings.Contains(what, "no sign") {
				out.Silent++
			}
		case what == "hurt":
			out.Blows++
			for i := range out.Ups {
				if u := &out.Ups[i]; u.Blow < 0 {
					u.Blow = g.Now - u.At
				}
			}
			if trouble >= 0 {
				if d := g.Now - trouble; out.Soon < 0 || d < out.Soon {
					out.Soon = d
				}
				trouble = -1
			}
		case what == "restart":
			out.Wipes++
			trouble = g.Now
		case what == "up" && p != nil:
			n := r.s.Stats.Revives
			out.Ups = append(out.Ups, runUp{At: g.Now, Lay: g.Now - fell[who], Who: who, Friend: n > revives, Blow: -1, Again: -1})
			revives = n
		case what == "down" && p != nil:
			trouble = g.Now
			fell[who] = g.Now
			for i := range out.Ups {
				if u := &out.Ups[i]; u.Who == who && u.Again < 0 {
					u.Again = g.Now - u.At
				}
			}
			f := runFall{At: g.Now, Who: p.Name, Where: place(), Frame: p.Frame, S: r.s.Engine.S, Mate: -1, Near: r.count.attackers}
			if m := r.mate(p); m != nil {
				f.Mate, f.MateF = between(p.Entity, m.Entity), m.Frame
			}
			if g.Now-blowAt < 1 {
				f.By = blow
			}
			out.Falls = append(out.Falls, f)
		}
	}
	at, since := "", g.Now
	best := map[string]float64{}
	limit := 40 * 60
	if roster != nil {
		roster.choose(t, g, r)
		for _, b := range crew {
			roster.combat(b)
		}
		limit = roster.Limit
	}
	// Every driver above advances exactly one tick. Bound attempts too:
	// a paused world keeps ticking but its game clock does not advance.
	for ticks := 0; ticks < limit*game.Rate && g.Now < float64(limit) && !end(); ticks++ {
		if roster != nil {
			// The chapter drivers consult the last foe before deciding
			// whether to approach a fallen friend.
			if roster.React {
				for _, b := range crew {
					if b.foe != nil && !rosterFoe(b, b.foe) {
						b.foe = nil
					}
				}
			}
			roster.press(g, r)
		}
		step()
		n := r.count.attackers
		out.Most = max(out.Most, n)
		if n > 3 {
			out.Over3 += 1.0 / game.Rate
		}
		if g.Tick%20 == 0 {
			if now := place(); now != at {
				if at != "" {
					out.Legs = append(out.Legs, runLeg{at, g.Now - since})
				}
				at, since = now, g.Now
			}
			for w, v := range scale() {
				if v < best[w]-1e-4 {
					out.Back = append(out.Back, fmt.Sprintf("%s %.2f -> %.2f at %.0f", w, best[w], v, g.Now))
				}
				best[w] = v
			}
		}
	}
	out.Legs = append(out.Legs, runLeg{at, g.Now - since})
	out.Done = end()
	if !out.Done {
		out.Stuck = at
		if roster != nil {
			roster.Timeout = true
		}
	}
	return
}

// TestRuns plays one of the chapters 1 to 5 with pairs of every kind, a line of JSON for a game:
//
//	go test ./internal/rules -run TestRuns -v -chruns 2 -runsn 400 -runsout /tmp/ch2.jsonl
//	python3 tools/runs.py /tmp/ch2.jsonl
func TestRuns(t *testing.T) {
	if *runsOf == 0 {
		t.Skip("no -chruns")
	}
	type job struct {
		k runPair
		i int
	}
	jobs := make(chan job)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var file *os.File
	if *runsOut != "" {
		var err error
		if file, err = os.Create(*runsOut); err != nil {
			t.Fatal(err)
		}
		defer file.Close()
	}
	bad := map[string]int{}
	for range runtime.GOMAXPROCS(0) {
		wg.Go(func() {
			for j := range jobs {
				o := playRun(t, *runsOf, int64(*runsBy+j.i), j.k, nil)
				raw, _ := json.Marshal(o)
				mu.Lock()
				if !o.Done {
					bad[o.Pair]++
				}
				if file != nil {
					file.Write(append(raw, '\n'))
				}
				mu.Unlock()
			}
		})
	}
	for i := range *runsN {
		for _, k := range runPairs {
			jobs <- job{k, i}
		}
	}
	close(jobs)
	wg.Wait()
	t.Logf("chapter %d, %d games of every pair, not at the end: %v", *runsOf, *runsN, bad)
}
