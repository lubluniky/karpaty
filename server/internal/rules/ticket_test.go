package rules

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// After its scene the ticket is never left in the hand, whichever way it could get there again.
func TestTicketDoesNotStay(t *testing.T) {
	// after is a pair for whom the scene is over; both have the lamp, the axe and their half.
	after := func(t *testing.T) (*pair, string) {
		file := filepath.Join(t.TempDir(), "save.json")
		c := newPair(t, 5, 2, 0.5, file)
		for c.g.Now < 90 && !c.r.s.Quests[0].Done {
			c.tick(t, nil)
		}
		if !c.r.shown() {
			t.Fatal("the scene is not over")
		}
		for _, p := range c.g.Players {
			if count(p.Self.Slots, c.r.d.tickets[p.Hero&1]) != 1 {
				t.Fatalf("%s has no half", p.Name)
			}
			put(p.Self.Slots, c.r.d.axe, 1, 1)
			p.Self.Held = c.r.d.flashlight
		}
		return c, file
	}
	// takes is the button of the ticket.
	takes := func(t *testing.T, c *pair, p *game.Player) {
		for i, s := range p.Self.Slots {
			if s.Item == c.r.d.tickets[p.Hero&1] {
				c.g.Do(p, &proto.Act{Do: proto.DoEquip, Has: proto.ActHasN, N: uint16(i)})
			}
		}
		if !c.r.ticket(p.Self.Held) {
			t.Fatal("the button does not take it")
		}
	}
	idle := func(int, *bot) {}
	wait := func(t *testing.T, c *pair, s float64) {
		for to := c.g.Now + s; c.g.Now < to; {
			c.tick(t, idle)
		}
	}
	lamp := func(t *testing.T, c *pair) {
		t.Helper()
		for _, p := range c.g.Players {
			if p.Self.Held != c.r.d.flashlight || p.State&heroTicket != 0 {
				t.Errorf("%s has %d in the hand, want the lamp", p.Name, p.Self.Held)
			}
		}
	}

	t.Run("read again", func(t *testing.T) {
		c, _ := after(t)
		p := c.g.Players[1]
		takes(t, c, p)
		if wait(t, c, 7); !c.r.ticket(p.Self.Held) {
			t.Error("it is taken away while it is read")
		}
		wait(t, c, 1.5)
		lamp(t, c)
	})
	t.Run("read with the axe", func(t *testing.T) {
		c, _ := after(t)
		p := c.g.Players[1]
		p.Self.Held = c.r.d.axe
		takes(t, c, p)
		if wait(t, c, reading+0.5); p.Self.Held != c.r.d.axe {
			t.Errorf("%d in the hand, want the axe again", p.Self.Held)
		}
	})
	t.Run("the page opens again", func(t *testing.T) {
		c, _ := after(t)
		p := c.g.Players[1]
		takes(t, c, p)
		c.g.Enter(p.Name, p.Hero)
		if len(c.g.Players) != 2 {
			t.Fatal("it is somebody else")
		}
		if c.r.ticket(p.Self.Held) {
			t.Error("the page opens with the ticket before the eyes")
		}
		wait(t, c, 0.1)
		lamp(t, c)
	})
	for _, w := range cut {
		t.Run("the line is "+w.name, func(t *testing.T) {
			c, _ := after(t)
			p := c.g.Players[1]
			takes(t, c, p)
			w.off(c.g, p)
			wait(t, c, 1)
			w.on(c.g, p)
			wait(t, c, reading+0.5)
			lamp(t, c)
		})
	}
	t.Run("falls and wakes", func(t *testing.T) {
		c, _ := after(t)
		p := c.g.Players[1]
		takes(t, c, p)
		h := hero(p)
		h.Down, h.HP = 5, 0
		wait(t, c, 0.5)
		c.r.raiseHero(p, 50, nil)
		wait(t, c, reading+0.5)
		if c.r.ticket(p.Self.Held) {
			t.Error("it woke with the ticket in the hand")
		}
	})
	t.Run("a save in the middle", func(t *testing.T) {
		c, file := after(t)
		for _, p := range c.g.Players {
			p.Self.Held = c.r.d.tickets[p.Hero&1] // as older saves have it
		}
		b, err := c.g.Snapshot()
		if err == nil {
			err = os.WriteFile(file, b, 0o600)
		}
		if err != nil {
			t.Fatal(err)
		}
		c = &pair{r: New()}
		if c.g, err = game.New(os.DirFS("../../.."), c.r, 5, file); err != nil {
			t.Fatal(err)
		}
		for _, p := range c.g.Players { // before anybody opened the page
			if p.Self.Held != c.r.d.flashlight {
				t.Errorf("%s: %d in the hand after the save", p.Name, p.Self.Held)
			}
		}
	})
	t.Run("the axe instead of it", func(t *testing.T) {
		c, _ := after(t)
		p := c.g.Players[1]
		take(p.Self.Slots, c.r.d.axe, 1)
		takes(t, c, p)
		if c.r.gain(p, c.r.d.axe, 1); p.Self.Held != c.r.d.axe {
			t.Errorf("%d in the hand, want the axe", p.Self.Held)
		}
	})
	t.Run("not before the scene is over", func(t *testing.T) {
		c := newPair(t, 5, 2, 0.5, "")
		for c.g.Now < 60 && c.r.s.Quests[0].Step == 0 {
			c.tick(t, nil)
		}
		p := c.g.Players[1]
		if c.g.Enter(p.Name, p.Hero); !c.r.ticket(p.Self.Held) {
			t.Error("a new page took it away in the scene")
		}
	})
}

// Nobody is told that they stand too long when they are about to go, nor asked for fuel which the
// fire does not take.
func TestNoWordsAgainstTheGoal(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	for c.g.Now < 3 {
		c.tick(t, nil)
	}
	r, a := c.r, &c.r.s.Air
	at := func(id string, step int) *questState {
		i := r.ch.quest(id)
		for j := range r.s.Quests {
			r.s.Quests[j] = questState{On: j <= i, Done: j < i}
		}
		r.s.Quests[i].Step = step
		return &r.s.Quests[i]
	}
	for _, w := range []struct {
		name     string
		quest    string
		step     int
		throttle float32
		says     bool
	}{
		{"steam", "steam", 1, 0, true},
		{"the brake", "depart", 0, 0, true},
		{"only the lever is left", "depart", 2, 0, false},
		{"the lever is open, it does not go yet", "ride", 0, 50, false},
		{"stopped on the way", "ride", 0, 0, true},
	} {
		at(w.quest, w.step)
		clear(a.Said)
		a.Queue, a.Free, r.talker.last, r.s.Engine.V, r.s.Engine.Throttle = nil, r.g.Now-5, nil, 0, w.throttle
		if r.vira("long_stop", nil); len(a.Queue) != 1 {
			t.Fatalf("%s: %+v", w.name, a.Queue)
		}
		r.speak(false)
		if said := len(r.talker.last) > 0; said != w.says {
			t.Errorf("%s: said %v", w.name, said)
		}
	}

	r.s.Engine.Throttle = 0
	for _, w := range []struct {
		fire float32
		want int
	}{{50, 0}, {r.d.train.Boiler.Fire, 1}} {
		s := at("steam", 0)
		r.s.Stoked, r.s.Engine.Fire, r.s.Engine.Pressure = 2, w.fire, 0
		if r.checkQuests(); s.Step != w.want {
			t.Errorf("fire %.0f, two pieces: step %d, want %d", w.fire, s.Step, w.want)
		}
	}
}

// When Vira cries to brake, the goal is to brake as well; who stands too early hears why, and by the
// tree the goal is the tree.
func TestBrakeIsTheGoal(t *testing.T) {
	for _, w := range []struct {
		name   string
		from   float32
		early  bool
		closer int
		then   string
	}{{"by the tree", 1480, false, 0, "tree"}, {"too early", 1400, true, 1, "steam"}} {
		c := newPair(t, 4, 2, 0.5, "")
		for c.g.Now < 3 {
			c.tick(t, nil)
		}
		r, e, idle := c.r, &c.r.s.Engine, func(int, *bot) {}
		i := r.ch.quest("ride")
		for j := range r.s.Quests {
			r.s.Quests[j] = questState{On: j <= i, Done: j < i}
		}
		s := &r.s.Quests[i]
		for _, p := range c.g.Players {
			p.Self.Held = 0
			c.g.Put(p, 1, 0, r.d.train.Frames[0].Floor, -2)
		}
		e.S, e.V, e.Hand, e.Throttle, e.Brake, e.Fire, e.Pressure, r.s.Phase = 1322, 8, false, 100, 0, 90, 90, proto.PhaseRide
		c.tick(t, idle)
		if r.checkQuests(); s.Step != 0 {
			t.Fatalf("%s: told to brake at %.0f m", w.name, e.S)
		}
		for e.S < 1332 {
			c.tick(t, idle)
		}
		for n := 0; n < 10; n++ {
			c.tick(t, idle)
		}
		if s.Step != 1 || s.Done {
			t.Errorf("%s: at %.0f m the goal is step %d", w.name, e.S, s.Step)
		}
		e.S, e.V, e.Throttle, e.Brake = w.from, 1, 0, 100
		for n := 0; n < 20*8; n++ {
			for _, p := range c.g.Players {
				hero(p).HP, hero(p).calm = 100, 99
			}
			c.tick(t, idle)
		}
		if got := strings.Count(strings.Join(c.log, "\n")+"\n", " closer\n"); got != w.closer {
			t.Errorf("%s: %d times told to come closer, want %d", w.name, got, w.closer)
		}
		if q, _ := r.current(); q == nil || e.V > 0 || w.then == "tree" && q.ID != "tree" || w.then != "tree" && q.ID == "tree" {
			t.Errorf("%s: at %.0f m, v %.1f the goal is %v", w.name, e.S, e.V, q)
		}
	}
}
