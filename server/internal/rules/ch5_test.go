package rules

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// five is chapter 5 with two in it; net: both have a page that is heard every tick.
type five struct {
	t    testing.TB
	g    *game.Game
	r    *Rules
	c    *ch5
	a, b *game.Player
	log  []string
	mute [2]bool
}

func newFive(t testing.TB, seed int64, halves int) *five {
	f := &five{t: t}
	f.open(seed, "")
	f.a, f.b = f.g.Enter("a", 0), f.g.Enter("b", 1)
	f.r.s.Halves = halves
	f.g.Travel(5)
	f.run(0.1)
	if f.g.World.Chapter != 5 || f.r.play == nil {
		t.Fatal("this is not chapter 5")
	}
	f.c = f.r.play.(*ch5)
	f.a.Loading, f.b.Loading = false, false
	return f
}

func (f *five) open(seed int64, save string) {
	f.r = New()
	f.r.talker.tape = true
	g, err := game.New(os.DirFS("../../.."), f.r, seed, save)
	if err != nil {
		f.t.Fatal(err)
	}
	f.g = g
	f.r.Log = func(what string, p *game.Player) {
		if p != nil {
			what += " " + p.Name
		}
		f.log = append(f.log, what)
	}
}

// again is the same game from its save, with nobody there yet.
func (f *five) again() {
	raw, err := f.g.Snapshot()
	if err != nil {
		f.t.Fatal(err)
	}
	path := filepath.Join(f.t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		f.t.Fatal(err)
	}
	f.open(1, path)
	f.c = f.r.play.(*ch5)
	f.a, f.b = f.g.Enter("a", 0), f.g.Enter("b", 1)
}

func (f *five) run(sec float64) {
	for n := int(sec*game.Rate + 0.5); n > 0; n-- {
		for i, p := range []*game.Player{f.a, f.b} {
			if p != nil && p.Online && !f.mute[i] {
				p.Heard = f.g.Tick + 1
			}
		}
		if err := f.g.Advance(); err != nil {
			f.t.Fatal(err)
		}
	}
}

func (f *five) until(what string, sec float64, ok func() bool) {
	f.t.Helper()
	for end := f.g.Now + sec; !ok(); f.run(0.05) {
		if f.g.Now > end {
			f.t.Fatalf("%s: did not come in %.0f s, state %+v", what, sec, *f.c.s)
		}
	}
}

func (f *five) act(n int, sec float64) {
	f.t.Helper()
	f.until("act "+actNames[n], sec, func() bool { return f.c.s.Act >= n })
}

func (f *five) put(p *game.Player, s, d float32) {
	x, z := f.r.beside(s, d)
	f.g.Put(p, 0, x, 0, z)
}

func (f *five) hold(p *game.Player, item uint16) {
	for i, s := range p.Self.Slots {
		if s.Item == item {
			f.g.Do(p, &proto.Act{Do: proto.DoEquip, Has: proto.ActHasN, N: uint16(i)})
			p.Self.Held = item
			return
		}
	}
	f.t.Fatalf("%s has no %d", p.Name, item)
}

func (f *five) face() {
	f.r.look(f.a.Entity, f.b.WX, f.b.WZ)
	f.r.look(f.b.Entity, f.a.WX, f.a.WZ)
}

// door brings both to the last question; meet lets them answer it.
func (f *five) door() {
	f.t.Helper()
	f.put(f.a, 157.4, 9.4)
	f.put(f.b, 158.4, 9.4)
	f.act(actCheck, 90)
}

func (f *five) meet() {
	f.put(f.a, 157.4, 9.4)
	f.put(f.b, 158.4, 9.4)
	f.hold(f.a, f.r.d.tickets[0])
	f.hold(f.b, f.r.d.tickets[1])
	f.face()
}

func (f *five) times(what string) (n int) {
	for _, l := range f.log {
		if l == what {
			n++
		}
	}
	return
}

func (f *five) one(what string) {
	f.t.Helper()
	if n := f.times(what); n != 1 {
		f.t.Errorf("%q %d times\n%s", what, n, strings.Join(f.log, "\n"))
	}
}

func TestCh5Check(t *testing.T) {
	f := newFive(t, 1, 0)
	f.put(f.a, 157, 5.6)
	f.put(f.b, 158, 5.6)
	if f.run(60); f.c.s.Act != actRoad {
		t.Fatal("it began while both were outside")
	}
	f.door()
	if f.run(20); f.c.s.Act != actCheck {
		t.Fatal("it went on by itself")
	}
	f.meet()
	if f.run(1); f.c.s.Act != actCheck || f.c.s.Fold < 0.3 || f.c.s.Fold > 0.6 {
		t.Fatalf("after a second %+v", *f.c.s)
	}
	f.act(actHat, 3)
	f.one("tell clack")
	if !f.r.s.Fired["ev:check"] {
		t.Error("not kept")
	}
	// Whatever they do with the halves now, it is done and stays so.
	for range 5 {
		f.meet()
		f.run(1)
	}
	f.again()
	f.meet()
	f.act(actHome, 200)
	f.one("tell clack")
}

// Everything that looks like the answer and is not.
func TestCh5NotAlone(t *testing.T) {
	for _, c := range []struct {
		name string
		do   func(f *five)
	}{
		{"one half in the hand", func(f *five) { f.b.Self.Held = 0 }},
		{"nobody holds", func(f *five) { f.a.Self.Held, f.b.Self.Held = 0, 0 }},
		{"both halves by one", func(f *five) {
			take(f.b.Self.Slots, f.r.d.tickets[1], 1)
			put(f.a.Self.Slots, f.r.d.tickets[1], 1, 1)
			f.a.Self.Held, f.b.Self.Held = f.r.d.tickets[1], 0
		}},
		{"the halves changed", func(f *five) {
			f.a.Self.Held, f.b.Self.Held = f.r.d.tickets[1], f.r.d.tickets[0]
		}},
		{"far from each other", func(f *five) { f.put(f.a, 155.4, 9.4); f.face() }},
		{"far from him", func(f *five) { f.put(f.a, 149, 8.4); f.put(f.b, 150, 8.4); f.face() }},
		{"outside", func(f *five) { f.put(f.a, 157.4, 5.4); f.put(f.b, 158.4, 5.4); f.face() }},
		{"through the wall", func(f *five) { f.put(f.a, 156.4, 5.9); f.put(f.b, 156.4, 7.1); f.face() }},
		{"the back", func(f *five) { f.b.Yaw += math.Pi }},
		{"a helper", func(f *five) { f.b.Bot = true }},
		{"the other one loads", func(f *five) { f.b.Loading = true }},
		{"the other one is silent", func(f *five) { f.mute[1] = true; f.run(2.5) }},
		{"the other one is away", func(f *five) { f.g.Quit(f.b) }},
		{"the other one is down", func(f *five) { hero(f.b).Down = 30 }},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := newFive(t, 1, 0)
			f.door()
			f.meet()
			if c.name == "the other one is silent" {
				f.b.Self.Held = 0
			}
			c.do(f)
			if c.name == "the other one is silent" {
				f.b.Self.Held = f.r.d.tickets[1]
			}
			for range 8 {
				if c.name == "a helper" {
					f.b.Bot = true
				}
				f.run(1)
			}
			if f.c.s.Act != actCheck || f.times("tell clack") != 0 {
				t.Fatalf("it counted: %+v", *f.c.s)
			}
		})
	}
}

// The client stops them 5 cm before he would put them back. He bars the way there and says why, once
// for every time somebody comes up to it; whoever goes further is still put back.
func TestCh5Doorway(t *testing.T) {
	f := newFive(t, 1, 0)
	f.door()
	d, said, last := &f.c.d.Door, 0, hero(f.a).looked
	stand := func(side float32, sec float64) {
		t.Helper()
		f.put(f.a, 158, side)
		for end := f.g.Now + sec; f.g.Now < end; {
			if f.run(0.05); hero(f.a).looked != last {
				said, last = said+1, hero(f.a).looked
			}
		}
	}
	at := func(want float32, times int) {
		t.Helper()
		if s := f.c.side(f.a); s < want-0.03 || s > want+0.03 || said != times {
			t.Fatalf("stands at %.2f, want %.2f; said %d times, want %d", s, want, said, times)
		}
	}
	stand(d.D+1.5, 1)
	at(d.D+1.5, 0)
	stand(d.D+0.75, 10)
	at(d.D+0.75, 1)
	if f.c.man.State&doorBar == 0 {
		t.Error("he does not bar the way")
	}
	stand(d.D+1.5, 1)
	stand(d.D+0.75, 4)
	at(d.D+0.75, 2)
	stand(d.D+0.3, 1)
	at(d.D+0.75, 2)
	f.meet()
	f.act(actHat, 3)
	stand(d.D+0.3, 1)
	at(d.D+0.3, 2)
}

// The line is cut: before the click, while the halves come together, in the scene after it, at dawn.
func TestCh5Cut(t *testing.T) {
	for _, quiet := range []bool{false, true} {
		t.Run(fmt.Sprintf("quiet first %v", quiet), func(t *testing.T) {
			f := newFive(t, 2, 0)
			cut := func(p *game.Player) {
				if quiet { // a tablet that sleeps is silent for a while, then the host lets it go
					f.mute[p.Hero] = true
					f.run(12)
					f.mute[p.Hero] = false
				}
				f.g.Quit(p)
			}
			back := func(p *game.Player) { f.g.Enter(p.Name, p.Hero); p.Loading = false }
			f.door()

			cut(f.b)
			if f.run(30); f.c.s.Act != actCheck {
				t.Fatal("went on without the second")
			}
			back(f.b)
			if f.run(3); f.c.s.Act != actCheck || f.b.Frame != 0 || f.c.from(f.b, f.c.d.Door.At) > 3 {
				t.Fatalf("not by the door again: frame %d", f.b.Frame)
			}

			f.meet()
			f.run(1.2)
			cut(f.a)
			f.run(0.1)
			if quiet { // the hands had met before anybody could know: the click stays, and the scene waits
				if f.c.s.Act != actHat || f.c.s.T > 1.1 {
					t.Fatalf("%+v", *f.c.s)
				}
				back(f.a)
				f.run(1.6)
				f.one("again clack a")
			} else {
				if f.c.s.Fold != 0 || f.c.s.Act != actCheck {
					t.Fatalf("half a click is kept: %+v", *f.c.s)
				}
				back(f.a)
				f.run(0.2)
				f.meet()
				if f.run(1.5); f.c.s.Act != actCheck {
					t.Fatal("it began in the middle")
				}
				f.act(actHat, 5)
			}

			f.act(actHalf, 60)
			f.run(1)
			for i, p := range []*game.Player{f.b, f.a} {
				was := *f.c.s
				cut(p)
				f.run(40)
				if f.c.s.Act != was.Act || f.c.s.T > was.T+2.1 {
					t.Fatalf("cut %d: went on alone, %+v → %+v", i, was, *f.c.s)
				}
				now := *f.c.s
				back(p)
				if f.run(1); *f.c.s != now {
					t.Fatal("no moment to look round")
				}
				f.run(1)
				if f.c.s.Act == now.Act && f.c.s.T <= now.T {
					t.Fatal("does not go on")
				}
			}
			f.one("tell clack")
			f.act(actHome, 200)
			f.one("tell scene.ch5.tea.1")

			f.ride()
			f.act(actDawn, 200)
			f.until("the second line", 60, func() bool { return f.times("tell scene.ch5.dawn.2") == 1 })
			f.run(0.5)
			at := f.c.s.T
			cut(f.b)
			f.run(60)
			if f.c.s.Act != actDawn || f.c.s.T > at+2.1 {
				t.Fatalf("the sun rose for one: %+v", *f.c.s)
			}
			back(f.b)
			f.run(2)
			f.one("again scene.ch5.dawn.2 b") // that one was cut short
			if n := f.times("again scene.ch5.dawn.1 b"); n != 0 {
				t.Error("what was heard comes again")
			}
			f.act(actOpen, 120)
			for i := 1; i <= 4; i++ {
				f.one(fmt.Sprintf("tell scene.ch5.dawn.%d", i))
			}
		})
	}
}

// ride puts both on the train and lets it go.
func (f *five) ride() {
	f.t.Helper()
	f.until("the way home", 200, func() bool { return f.c.s.Act >= actHome })
	f.g.Put(f.a, 2, 0, f.g.Cars[1].Floor, 1)
	f.g.Put(f.b, 2, 0.4, f.g.Cars[1].Floor, 2)
	f.run(1)
	for _, e := range f.r.fix[3] {
		if e.Type == f.r.d.handbrake && f.r.s.Engine.Hand {
			use(f.g, f.a, e)
		}
	}
	f.g.Put(f.a, 3, 0, f.g.Cars[2].Floor, 0)
	if e := f.r.gauges.brake; e != nil {
		f.g.Put(f.a, e.Frame, e.X*0.4, f.g.Cars[e.Frame-1].Floor, e.Z)
	}
	f.g.Do(f.a, &proto.Act{Do: proto.DoBrake, Has: proto.ActHasN, N: 0})
	f.g.Do(f.a, &proto.Act{Do: proto.DoThrottle, Has: proto.ActHasN, N: 100})
	f.until("it goes", 40, func() bool { return f.g.Train.V > 2 })
	f.g.Put(f.a, 2, 0, f.g.Cars[1].Floor, 1)
}

// A game saved anywhere goes on from the same place, and every act comes once.
func TestCh5Saves(t *testing.T) {
	f := newFive(t, 3, 4)
	f.door()
	for act := actCheck; act < actOpen; act++ {
		f.act(act, 400)
		f.run(0.7)
		was, _ := json.Marshal(f.r.s)
		f.again()
		if now, _ := json.Marshal(f.r.s); string(now) != string(was) {
			t.Fatalf("in %s:\n%s\n%s", actNames[act], was, now)
		}
		n := 0
		f.g.Each(proto.KindMonster, func(*game.Entity) { n++ })
		if want := f.c.d.Queue.N + 3; act <= actHome && f.c.s.Act <= actHome && n != want {
			t.Fatalf("in %s there are %d of %d", actNames[act], n, want)
		}
		f.run(0.5)
		switch act {
		case actCheck:
			f.meet()
		case actHome:
			f.ride()
		}
	}
	f.act(actOpen, 100)
	f.one("tell clack")
}

// The heads turn to the one who is left alone, with a margin between apart and together.
func TestCh5Heads(t *testing.T) {
	f := newFive(t, 1, 0)
	look := func() (n int, whom uint16) {
		for _, e := range f.c.queue {
			if e.Target != 0 {
				n, whom = n+1, e.Target
			}
		}
		return
	}
	all := len(f.c.queue)
	apart := func(d float32) {
		f.put(f.a, 166, 3)
		f.put(f.b, 166+d, 3)
	}
	apart(5)
	if f.run(5); f.c.s.Apart {
		t.Fatal("5 m is together")
	}
	apart(7)
	if f.run(5); f.c.s.Apart {
		t.Fatal("7 m from together is together")
	}
	apart(8.5)
	f.run(0.7)
	if n, _ := look(); n == 0 || n == all {
		t.Errorf("not a wave: %d of %d", n, all)
	}
	f.run(3)
	if n, whom := look(); n != all || whom != f.b.ID {
		t.Fatalf("%d of %d look at %d, b is %d", n, all, whom, f.b.ID)
	}
	apart(6.5)
	if f.run(5); !f.c.s.Apart {
		t.Fatal("6.5 m from apart is apart")
	}
	// On the border for a minute: they do not nod.
	turns := 0
	for i := range 600 {
		was := f.c.s.Apart
		apart(6.5 + float32(math.Sin(float64(i)))*0.9)
		if f.run(0.1); was != f.c.s.Apart {
			turns++
		}
	}
	if turns != 0 {
		t.Errorf("%d turns on the border", turns)
	}
	apart(4)
	f.run(4)
	if n, _ := look(); n != 0 {
		t.Fatalf("%d still look", n)
	}
	apart(12)
	f.run(4)
	f.g.Quit(f.b)
	f.run(4)
	if n, _ := look(); n != 0 {
		t.Error("a lost connection is not parting")
	}
}

// Nobody can be hit, called or driven to anger, and nobody goes through before the click.
func TestCh5Nobody(t *testing.T) {
	f := newFive(t, 1, 0)
	hero(f.a).HP, hero(f.b).HP = 80, 80
	for i := range 120 {
		e := f.c.queue[i%len(f.c.queue)]
		f.g.Put(f.a, 0, e.X+0.7, 0, e.Z)
		f.r.look(f.a.Entity, e.WX, e.WZ)
		f.g.Do(f.a, &proto.Act{Do: proto.DoAttack, Has: proto.ActHasId, Id: e.ID})
		f.g.Do(f.b, &proto.Act{Do: proto.DoWhistle})
		f.run(1)
		if !e.Alive() || len(f.r.mons) != 0 {
			t.Fatal("somebody was hit or somebody came")
		}
	}
	if hero(f.a).HP < 80 || hero(f.b).HP < 80 {
		t.Errorf("hurt: %.0f %.0f", hero(f.a).HP, hero(f.b).HP)
	}
	f.door()
	for s := float32(157.2); s < 159; s += 0.3 {
		for _, from := range []float32{8, 5} {
			f.put(f.a, s, from)
			f.run(0.1)
			x, z := f.r.beside(s, 13-from)
			for range 60 {
				dx, dz := x-f.a.X, z-f.a.Z
				l := max(hyp(dx, dz), 0.01)
				f.g.Walk(f.a, 0, f.a.X+dx/l*0.12, 0, f.a.Z+dz/l*0.12, f.a.Yaw)
				f.run(0.05)
				if side := f.c.side(f.a); (side-6.5)*(from-6.5) < 0 {
					t.Fatalf("through the door at %.1f from %.0f", s, from)
				}
			}
		}
	}
	f.meet()
	f.act(actCoat, 20)
	f.put(f.a, 158, 8)
	f.run(0.1)
	for range 60 {
		x, z := f.r.beside(158, 5)
		dx, dz := x-f.a.X, z-f.a.Z
		if l := hyp(dx, dz); l > 0.2 {
			f.g.Walk(f.a, 0, f.a.X+dx/l*0.12, 0, f.a.Z+dz/l*0.12, f.a.Yaw)
		}
		f.run(0.05)
	}
	if f.c.side(f.a) > 5.6 {
		t.Error("the door is still shut after the click")
	}
}

// After the one line about the tea there is silence until they are free to go: not a sound from anybody.
// She never jumps while they look at her: gets up, walks, stands.
func TestCh5Rise(t *testing.T) {
	f := newFive(t, 1, 0)
	f.put(f.a, 157.4, 9.4)
	f.put(f.b, 158.4, 9.4)
	v := f.c.vera
	x, z, far, walked := v.X, v.Z, 0.0, 0
	sx, sz := f.r.beside(f.c.d.Vera.Stand[0], f.c.d.Vera.Stand[1])
	f.act(actOffer, 60)
	for f.c.s.Act < actCheck {
		far = max(far, math.Hypot(float64(v.X-x), float64(v.Z-z)))
		if v.Anim&127 == proto.AnimWalk {
			walked++
		}
		if (f.c.s.Act == actRoad || f.c.s.T < riseTime) && math.Abs(float64(v.Yaw)) > 0.001 {
			t.Fatalf("turned %.2f on the chair at %.1f", v.Yaw, f.c.s.T)
		}
		if math.Abs(float64(v.WY)+0.95) > 0.001 {
			t.Fatalf("her feet are at %.3f, the floor of the house is at -0.95", v.WY)
		}
		if x, z = v.X, v.Z; f.c.s.T > 0 && f.c.s.T < riseTime && v.State != 0 {
			t.Fatalf("still sits at %.1f", f.c.s.T)
		}
		f.run(0.05)
	}
	if far > 0.06 || walked < 20 || walked > 26 || math.Hypot(float64(v.X-sx), float64(v.Z-sz)) > 0.01 {
		t.Errorf("the longest step %.2f m, %d ticks on the way, stands at %.2f %.2f of %.2f %.2f", far, walked, v.X, v.Z, sx, sz)
	}
}

// The telephone leaves the hook when it is in her hand and lies there when she has let it go. She
// does not get up before she has put it back.
func TestCh5Phone(t *testing.T) {
	f := newFive(t, 1, 0)
	hook, v := f.r.prop("handset5"), f.c.vera
	if hook == nil || math.Abs(float64(hook.WY)+0.03) > 0.01 {
		t.Fatalf("the telephone: %+v", hook)
	}
	call := func() { f.c.use(f.a, f.r.gauges.radio, 0) }
	f.g.Put(f.a, f.r.gauges.radio.Frame, f.r.gauges.radio.X, f.r.gauges.radio.Y-1, f.r.gauges.radio.Z)
	f.run(1)
	if hook.State != 0 || v.State != veraSits {
		t.Fatalf("at rest: hook %d, she %d", hook.State, v.State)
	}
	call()
	var up, down, off float64
	for at := 0.05; at < 10; at += 0.05 {
		if f.run(0.05); at > 2.98 && at < 3.02 {
			call() // again, while it is at her ear
		}
		if up == 0 && hook.State == 1 {
			up = at
		}
		if off == 0 && v.State&veraPhone == 0 {
			off = at
		}
		if up != 0 && down == 0 && hook.State == 0 {
			down = at
		}
	}
	if math.Abs(up-phoneTake) > 0.11 || math.Abs(off-3-phoneTime+phoneMove) > 0.11 || math.Abs(down-off-phoneDrop) > 0.11 {
		t.Errorf("taken at %.2f, bit off at %.2f, back at %.2f", up, off, down)
	}
	call()
	f.run(1)
	f.put(f.a, 157.4, 9.4)
	f.put(f.b, 158.4, 9.4)
	f.act(actOffer, 60)
	if hook.State != 0 || f.c.s.Phone != 0 {
		t.Errorf("she got up with the telephone: hook %d, %.2f", hook.State, f.c.s.Phone)
	}
}

// She looks at somebody who is there, and not at another every moment.
func TestCh5Gaze(t *testing.T) {
	f := newFive(t, 1, 0)
	v := f.c.vera
	see := func(when string, want uint16) {
		t.Helper()
		if v.Target != want {
			t.Errorf("%s: looks at %d, want %d", when, v.Target, want)
		}
	}
	f.run(3)
	see("both in the train", 0)
	f.put(f.b, 163, 12)
	f.run(3)
	see("behind the glass", f.b.ID)
	f.put(f.b, 150, 3)
	f.run(3)
	see("went away", 0)
	f.put(f.a, 157.4, 9.4)
	f.put(f.b, 158.6, 10.4)
	f.act(actOffer, 60)
	f.run(3)
	last, held, least := v.Target, 9.0, 99.0 // the first look began before
	if last == 0 {
		t.Error("nobody in the offer")
	}
	for i := 0; i < 200 && f.c.s.Act <= actCheck; i++ { // they change places all the time
		s := 157.4 + float32(i/4%2)*1.2
		f.put(f.a, s, 10.4)
		f.put(f.b, 316-s, 10.4)
		f.run(0.05)
		if held += 0.05; v.Target != last {
			least = min(least, held)
			last, held = v.Target, 0
		}
	}
	if least < 2 || least == 99 {
		t.Errorf("the shortest look %.2f s", least)
	}
	f.act(actCheck, 90)
	f.meet()
	f.act(actTea, 200)
	f.run(3)
	see("a cup in her hands", 0)
}

// The Controller goes aside the way he looks, and then looks into the room again.
func TestCh5Aside(t *testing.T) {
	f := newFive(t, 1, 0)
	f.door()
	f.meet()
	m, d := f.c.man, &f.c.d
	yaw := func(a, b at) float64 {
		ax, az := f.r.beside(a[0], a[1])
		bx, bz := f.r.beside(b[0], b[1])
		return math.Atan2(float64(bx-ax), float64(bz-az))
	}
	off := func(want float64) float64 { return math.Abs(math.Remainder(float64(m.Yaw)-want, 2*math.Pi)) }
	f.act(actHat, 60)
	if off(yaw(d.Door.At, d.Room.At)) > 0.01 {
		t.Errorf("in the doorway he looks %.2f", m.Yaw)
	}
	walked, last := 0, float64(m.Yaw)
	for f.c.s.Act == actHat || f.c.s.Act == actCoat && f.c.s.T < 0.7 {
		f.run(0.05)
		if f.c.s.Act == actCoat && m.Anim&127 == proto.AnimWalk {
			t.Fatal("he turns with his legs still going")
		}
		if k := f.c.s.T - f.c.long(actHat) + 2; f.c.s.Act == actHat && k > 0.35 && k < 1.95 {
			if walked++; off(yaw(d.Door.At, d.Door.Aside)) > 0.01 || m.Anim&127 != proto.AnimWalk {
				t.Fatalf("%.2f s on his way he looks %.2f, anim %d", k, m.Yaw, m.Anim&127)
			}
		}
		if step := off(last); step > 0.2 {
			t.Errorf("turned %.2f at once at %.2f", step, f.c.s.T)
		}
		last = float64(m.Yaw)
	}
	if walked < 28 || off(yaw(d.Door.Aside, d.Room.At)) > 0.01 || m.Anim&127 == proto.AnimWalk {
		t.Errorf("%d ticks on his way, aside he looks %.2f, anim %d", walked, m.Yaw, m.Anim&127)
	}
}

// In the room she speaks herself, before it and after it by the radio.
func TestCh5Voice(t *testing.T) {
	f := newFive(t, 1, 0)
	radio := func(when, key string) {
		t.Helper()
		if v := f.r.aired("vira", key, 1); v.what != proto.WhatRadio || f.r.gauges.radio == nil || v.src != f.r.gauges.radio.ID {
			t.Errorf("%s: %+v", when, v)
		}
	}
	radio("on the way", "scene.ch5.come.1")
	f.door()
	f.run(100) // nobody answers, she says it again
	said := false
	for _, l := range f.r.talker.last {
		said = said || l.key == "scene.ch5.check.1"
	}
	if v := f.r.aired("vira", "scene.ch5.check.1", 1); !said || v.what != proto.WhatSay || v.src != f.c.vera.ID || v.at != f.c.vera {
		t.Errorf("said %v: %+v", said, v)
	}
	f.meet()
	f.act(actHome, 200)
	radio("home", "scene.ch5.home.1")
}

func TestCh5Silence(t *testing.T) {
	f := newFive(t, 1, 0)
	f.door()
	f.meet()
	f.until("the line", 100, func() bool { return f.times("tell scene.ch5.tea.1") == 1 })
	f.run(0.3)
	said := f.r.sent
	f.until("the end of the silence", 60, func() bool {
		if f.c.s.Act < actHome && f.r.sent != said {
			t.Fatalf("%d sounds in %s at %.1f: %v", f.r.sent-said, actNames[f.c.s.Act], f.c.s.T, f.log[len(f.log)-3:])
		}
		return f.c.s.Act == actHome
	})
}

// The last stop is in the woods and the train stops there by itself. The page has to say that this
// is it, the lever and the radio answer, and nobody is stuck, however early they step out.
func TestCh5Arrive(t *testing.T) {
	step := func(f *five) int {
		for _, q := range f.a.Quests {
			if q.Id == "ch5.light" && !q.Done {
				return int(q.Step)
			}
		}
		return -1
	}
	for _, early := range []bool{false, true} {
		f := newFive(t, 1, 0)
		f.door()
		f.meet()
		f.ride()
		if f.run(1); step(f) != 0 {
			t.Fatalf("on the way: step %d", step(f))
		}
		if early { // the sun is not up yet when they come
			f.c.s.Act, f.c.s.T, f.c.s.Line = actDawn, 0, 0
			f.r.s.Engine.S = 2500
		}
		f.until("the last stop", 300, func() bool { return f.r.s.Done })
		f.until("the word about it", 1, func() bool { return step(f) == 1 })
		if early && f.c.s.Act != actDawn {
			t.Fatalf("not early: %s", actNames[f.c.s.Act])
		}
		// They do not understand: the lever, then the radio.
		for do, e := range map[uint8]*game.Entity{proto.DoThrottle: f.r.gauges.throttle, proto.DoTalk: f.g.Get(f.c.fit("radio"))} {
			f.g.Put(f.a, e.Frame, e.X*0.4, f.g.Cars[e.Frame-1].Floor, e.Z-0.5)
			hero(f.a).failed = -10
			f.g.Do(f.a, &proto.Act{Do: do, Has: proto.ActHasN | proto.ActHasId, Id: e.ID, N: 100})
			if h := hero(f.a); h.why != "arrived" || h.failed != f.r.g.Now {
				t.Errorf("early %v, act %d: %q", early, do, h.why)
			}
		}
		out := func(p *game.Player, d float32) {
			x, z := f.r.beside(f.r.s.Engine.S-12, d)
			f.g.Put(p, 0, x, 0, z)
		}
		out(f.a, 4)
		if f.run(20); f.r.s.Fired["ev:out"] || f.r.s.Over > 1 {
			t.Fatal("one alone has ended it for two")
		}
		out(f.b, 5)
		f.until("the last page", 90, func() bool { return f.r.s.Over >= 100 })
		f.one("last page a")
		f.one("last page b")
	}
}

// Halves of the ticket cannot be lost, whatever they do with them.
func TestCh5Tickets(t *testing.T) {
	f := newFive(t, 1, 0)
	have := func() [2]int {
		return [2]int{count(f.a.Self.Slots, f.r.d.tickets[0]), count(f.b.Self.Slots, f.r.d.tickets[1])}
	}
	if f.run(1.5); have() != [2]int{1, 1} {
		t.Fatalf("at the start %v", have())
	}
	take(f.a.Self.Slots, f.r.d.tickets[0], 1)
	f.r.lay(f.r.d.tickets[0], 1, 0, f.a.X, 0, f.a.Z, f.a.ID)
	take(f.b.Self.Slots, f.r.d.tickets[1], 1)
	for i := range f.b.Self.Slots {
		f.b.Self.Slots[i] = proto.Slot{Item: f.r.d.wood, N: 1}
	}
	f.run(1.5)
	n := 0
	f.g.Each(proto.KindItem, func(e *game.Entity) {
		if f.r.ticket(e.Type) {
			n++
		}
	})
	if have() != [2]int{1, 1} || n != 0 {
		t.Fatalf("%v, %d lie around", have(), n)
	}
}

// All that is said here can be read in both languages, and all that is spoken is on the list of the voices.
func TestCh5Words(t *testing.T) {
	f := newFive(t, 1, 0)
	keys := map[string]bool{"look.ch5.door": false, "look.ch5.fits": false, "look.ch5.clock": false, "look.ch5.scheme": false}
	for _, a := range f.c.acts {
		for _, l := range a.Lines {
			keys[l.Key] = true
		}
	}
	for _, q := range f.r.ch.Quests {
		keys["quest."+q.ID] = keys["quest."+q.ID]
	}
	raw, err := os.ReadFile("../../../data/voice.json")
	if err != nil {
		t.Fatal(err)
	}
	for k, spoken := range keys {
		if spoken && !strings.Contains(string(raw), `"`+k+`"`) {
			t.Errorf("%s has no voice", k)
		}
		for _, lang := range []string{"uk", "ru"} {
			b, err := os.ReadFile("../../../data/i18n/" + lang + "/story.json")
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(string(b), `"`+k+`"`) && !strings.HasPrefix(k, "quest.") {
				t.Errorf("%s is not in %s", k, lang)
			}
		}
	}
}

// What the last chapter costs on the server: the queue, the room and two in it.
func BenchmarkCh5(b *testing.B) {
	f := newFive(b, 1, 0)
	f.put(f.a, 166, 3)
	f.put(f.b, 178, 3)
	b.ReportAllocs()
	for b.Loop() {
		if err := f.g.Advance(); err != nil {
			b.Fatal(err)
		}
	}
}

// Saves for client/src/net/ch5.live.test.ts: by the door, after the click, at dawn.
//
//	CH5_SAVES=/tmp/ch5 go test ./internal/rules -run Ch5ForTwo
func TestCh5ForTwo(t *testing.T) {
	dir := os.Getenv("CH5_SAVES")
	if dir == "" {
		t.Skip("CH5_SAVES is not set")
	}
	f := newFive(t, 1, 0)
	keep := func(name string) {
		raw, err := f.g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, name+".json"), raw, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	f.door()
	f.meet()
	keep("check")
	f.act(actHalf, 60)
	keep("half")
	f.act(actHome, 200)
	f.ride()
	f.act(actDawn, 200)
	f.until("just before she speaks", 60, func() bool { return f.c.s.T > 13 })
	keep("dawn")
	f.until("the last stop", 300, func() bool { return f.r.s.Done })
	f.run(1)
	keep("arrive")
}
