package rules

import (
	"encoding/json"
	"flag"
	"fmt"
	"math/rand"
	"os"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var (
	roads    = flag.Int("road", 1, "seeds of TestRoad for two and for one")
	roadFrom = flag.Int("road-from", 1, "the first of them")
	roadTo   = flag.Int("road-to", 5, "the last chapter to play")
	roadFull = flag.Bool("road-boards", false, "every window has boards when chapter 1 ends")
	roadOne  = flag.Bool("road-mate", false, "the helper sits by the one who is alone")
)

// road is one game from the tickets to the dawn, each chapter with the bots its own tests have.
type road struct {
	t      testing.TB
	seed   int64
	heroes int
	g      *game.Game
	r      *Rules
	ps     []*game.Player
	log    []string
	bad    []string
	drive  func()
	roster *rosterRow
	bots   []*bot
}

func (x *road) open(save string) {
	x.r = New()
	x.r.talker.tape, x.r.Mate = true, *roadOne
	g, err := game.New(drafts{os.DirFS("../../.."), false}, x.r, x.seed, save)
	if err != nil {
		x.t.Fatal(err)
	}
	x.g = g
	x.r.Log = func(what string, p *game.Player) {
		x.log = append(x.log, fmt.Sprintf("ch%d %6.1f %s", g.World.Chapter, g.Now, what))
		if _, id, ok := strings.Cut(what, "scene.ch"); ok && id[0] != '0'+g.World.Chapter {
			x.bad = append(x.bad, fmt.Sprintf("chapter %d says %s", g.World.Chapter, what))
		}
	}
	x.ps = nil
	for i := range x.heroes {
		x.ps = append(x.ps, g.Enter(string(rune('a'+i)), uint8(i)))
	}
}

func (x *road) tick() {
	for _, p := range x.ps {
		p.Heard = x.g.Tick + 1
	}
	if err := x.g.Advance(); err != nil {
		x.t.Fatal(err)
	}
}

// crew puts the bots of this chapter into the heroes.
func (x *road) crew() {
	g, r := x.g, x.r
	var bots []*bot
	for i, p := range x.ps {
		bots = append(bots, &bot{g: g, r: r, p: p, skill: 0.6, target: -1, rnd: rand.New(rand.NewSource(x.seed*7 + int64(i) + int64(g.World.Chapter)*100))})
	}
	x.bots = bots
	if o := x.roster; o != nil {
		o.Ch = int(g.World.Chapter)
		o.pending = [2]rosterReaction{}
		for _, b := range bots {
			b.skill = o.Skill[b.p.Hero]
			o.combat(b)
		}
	}
	switch g.World.Chapter {
	case 1:
		x.drive = func() {
			for _, b := range bots {
				b.sane()
			}
		}
	case 2:
		y := loadYard(x.t, g)
		var l []*walker
		for i, b := range bots {
			l = append(l, &walker{bot: b, y: y, trusts: (x.seed+int64(i))%2 == 0})
		}
		x.drive = func() {
			for _, w := range l {
				w.from()
				f, px, pz := w.p.Frame, w.p.X, w.p.Z
				w.think()
				if f == 0 && w.p.Frame == 0 {
					w.slide(px, pz)
				}
			}
		}
	case 3:
		var l []*rider
		for i, b := range bots {
			l = append(l, &rider{bot: b, bench: -0.72, react: 0.4 + 0.2*b.rnd.Float64(), eager: (x.seed+int64(i))%3 == 0})
		}
		x.drive = func() {
			for _, b := range l {
				b.ride()
			}
		}
	case 4:
		c := r.play.(*pass)
		x.drive = func() {
			alone := r.online() < 2
			for i, b := range bots {
				if hero(b.p).Down > 0 || !b.p.Online {
					continue
				}
				b.from()
				if m := r.mate(b.p); m != nil && hero(m).Down > 0 {
					if b.step(m.Frame, m.X, m.Z, 1.2, true) && !hero(b.p).hands.on {
						b.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: m.ID})
					}
				} else if !b.fight() {
					c.play(b, i == 0 || alone, alone)
				}
				b.settle()
			}
		}
	case 5:
		var l []*guest
		for _, b := range bots {
			q := &guest{bot: *b}
			q.plan(actRoad)
			l = append(l, q)
		}
		x.drive = func() {
			for _, b := range l {
				b.tick5()
			}
		}
	}
}

func (x *road) bag(p *game.Player) string {
	m := map[string]int{}
	for _, s := range p.Self.Slots {
		if s.N > 0 {
			m[x.r.d.items.names[s.Item-1]] += int(s.N)
		}
	}
	b, _ := json.Marshal(m)
	return string(b)
}

// state is what one would see on board.
func (x *road) state() string {
	r, e := x.r, &x.r.s.Engine
	boarded, chests, floor := 0, map[string]int{}, map[string]int{}
	for _, w := range r.wins {
		if w.State&buildBoarded != 0 {
			boarded++
		}
	}
	for f := range r.fix {
		for _, q := range r.fix[f] {
			for _, s := range fixed(q).Slots {
				if s.N > 0 {
					chests[r.d.items.names[s.Item-1]] += int(s.N)
				}
			}
		}
	}
	for _, q := range r.items {
		if q.Frame != 0 {
			floor[r.d.items.names[q.Type-1]]++
		}
	}
	q, _ := r.current()
	name := "-"
	if q != nil {
		name = q.ID
	}
	s := fmt.Sprintf("ch%d %s, weather %d, S %.0f V %.1f fire %.0f steam %.0f water %.0f hand %v; boards %d, boxes %v, on the floor %v", x.g.World.Chapter, name, x.g.World.Weather, e.S, e.V, e.Fire, e.Pressure, e.Water, e.Hand, boarded, chests, floor)
	for _, p := range x.ps {
		h := hero(p)
		held := "-"
		if p.Self.Held > 0 {
			held = r.d.items.names[p.Self.Held-1]
		}
		s += fmt.Sprintf("\n      %s: %s in hand %s, hp %.0f food %.0f warm %.0f, frame %d (%.1f %.1f), online %v", p.Name, x.bag(p), held, h.HP, h.Food, h.Warmth, p.Frame, p.X, p.Z, p.Online)
	}
	return s
}

func (x *road) again() {
	x.open(keepSave(x.t, x.g))
}

func (x *road) check(ok bool, f string, a ...any) {
	if !ok {
		x.bad = append(x.bad, fmt.Sprintf("into chapter %d: ", x.g.World.Chapter)+fmt.Sprintf(f, a...))
	}
}

// over goes from the end of a chapter into the next one; how: what happens on the way.
func (x *road) over(how int) {
	from := x.g.World.Chapter
	if *roadFull && from == 1 {
		for _, w := range x.r.wins {
			fixed(w).Boards = 130
			w.State |= buildBoarded
			x.r.showWindow(w)
		}
	}
	var bags []string
	for end := x.g.Now + 120; x.r.s.Over < 111; x.tick() {
		if x.g.Now > end {
			x.t.Fatalf("no last page: %s\n%s", x.state(), strings.Join(x.log[max(0, len(x.log)-20):], "\n"))
		}
	}
	for _, p := range x.ps {
		bags = append(bags, x.bag(p))
	}
	x.t.Logf("before: %s", x.state())
	last := x.ps[len(x.ps)-1]
	switch how {
	case 1:
		x.again()
	case 3:
		x.g.Quit(last)
	}
	for end := x.g.Now + 60; x.g.World.Chapter == from; x.tick() {
		if x.g.Now > end {
			x.t.Fatalf("how %d: stays in chapter %d, over %.1f next %d", how, from, x.r.s.Over, x.r.s.Next)
		}
		if how == 3 && x.heroes == 1 {
			break // the world stands still
		}
	}
	if how == 2 {
		x.again()
	}
	if how == 3 {
		for range game.Rate * 5 {
			x.tick()
		}
		x.ps[len(x.ps)-1] = x.g.Enter(last.Name, last.Hero)
		for end := x.g.Now + 60; x.g.World.Chapter == from && x.g.Now < end; {
			x.tick()
		}
	}
	x.check(x.g.World.Chapter == from+1, "it is not the next one")
	for i := range game.Rate * 3 { // the tablets load, the slower one a second longer
		if i == game.Rate {
			x.ps[0].Loading = false
		}
		x.tick()
	}
	for _, p := range x.ps {
		p.Loading = false
	}
	x.tick()
	x.t.Logf("after (%d): %s", how, x.state())
	e := &x.r.s.Engine
	q, st := x.r.current()
	x.check(q != nil && q == &x.r.ch.Quests[0] && st.Step == 0, "the quest is not the first")
	x.check(e.V < 30 && e.Fire > 0 && e.Water > 20, "engine %+v", *e)
	x.check(!x.r.s.Done && x.r.s.Over == 0, "it has ended already")
	x.check(x.r.ch.Weather == "" || int(x.g.World.Weather) == int(index(proto.WeatherNames, x.r.ch.Weather)), "weather %d", x.g.World.Weather)
	for i, p := range x.ps {
		h := hero(p)
		x.check(p.Online && p.Frame != 0 && h.Down == 0 && h.HP >= x.r.d.Hero.HP*0.79, "%s: online %v frame %d down %.0f hp %.0f", p.Name, p.Online, p.Frame, h.Down, h.HP)
		if now := x.bag(p); now != bags[i] {
			x.t.Logf("%s: the bag was %s, is %s", p.Name, bags[i], now)
		}
	}
}

// The whole way in one game. Every seed does something else at the crossings: nothing, the server
// starts anew just before, just after, or one of them is cut off.
//
//	go test ./internal/rules -run TestRoad$ -road 20
func TestRoad(t *testing.T) {
	for _, heroes := range []int{2, 1} {
		for k := range *roads {
			seed := int64(*roadFrom + k)
			t.Run(fmt.Sprintf("%d/%d", heroes, seed), func(t *testing.T) {
				t.Parallel()
				x := &road{t: t, seed: seed, heroes: heroes}
				x.open("")
				for ch := uint8(1); ; ch++ {
					x.crew()
					from := x.g.Now
					for !x.r.s.Done && !(ch == 5 && x.r.s.Fired["ev:out"]) {
						x.drive()
						x.tick()
						if x.g.Now > from+40*60 {
							t.Fatalf("stuck: %s\n%s", x.state(), strings.Join(x.log[max(0, len(x.log)-30):], "\n"))
						}
					}
					t.Logf("chapter %d: %.1f min, falls %d, defeats %d", ch, (x.g.Now-from)/60, x.r.s.Stats.Downs, x.r.s.Stats.Wipes)
					if int(ch) >= min(5, *roadTo) {
						break
					}
					x.over(int(seed+int64(ch)) % 4)
					if ch == 4 && heroes == 1 {
						break // the last chapter waits for the other one, see TestCh5NotAlone
					}
				}
				for _, b := range x.bad {
					t.Error(b)
				}
			})
		}
	}
}
