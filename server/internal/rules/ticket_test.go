package rules

import (
	"os"
	"path/filepath"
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
