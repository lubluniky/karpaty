package rules

import (
	"testing"

	"karpaty/internal/proto"
)

func TestSkillNight(t *testing.T) {
	tap := &proto.Act{Do: proto.DoAbility}
	for _, f := range []uint8{2, 3} {
		g, r, p, q := castForTest(t, stoker, attendant)
		r.s.Quests[r.ch.quest("wood")].Done = true
		nightTicks(r, 1)
		partOffer(t, r)
		r.s.Events.Offer = [2]uint8{40, 41}
		chest := r.eventChest(f)
		nightAim(r, p, chest)
		g.Put(q, f, 0, 1.05, chest.Z)
		tick(t, g, 0.8)
		g.Do(q, tap)
		if chest.Fx != 68+f || q.Self.Cool == 0 {
			t.Fatal("skill took the offer or did not fire")
		}
		use(g, q, chest)
		if r.s.Deck.Mounted[0] != 38+f || chest.Fx != 0 {
			t.Fatalf("no upgrade for %d, fx %d", f, chest.Fx)
		}
		if f == 2 {
			fire := r.gauges.fire
			g.Put(p, 1, fire.X, fire.Y, fire.Z)
			r.s.Engine.Fire = 45
			hero(p).Warmth = 10
			tick(t, g, 0.5)
			if hero(p).Warmth < 11 {
				t.Fatalf("no heat %.2f", hero(p).Warmth)
			}
			continue
		}
		tested := false
		for _, w := range r.wins {
			if w.Frame != 3 {
				continue
			}
			hp := w.HP
			r.smash(w, 1, p.Entity)
			if w.HP != hp || w.Fx == 25 {
				t.Fatal("latch used the spare frame")
			}
			tick(t, g, 10.1)
			r.smash(w, 1, p.Entity)
			if w.HP != hp || w.Fx != 25 {
				t.Fatal("frame did not take first hit")
			}
			r.smash(w, 1, p.Entity)
			if w.HP >= hp {
				t.Fatal("unlimited frames")
			}
			tested = true
			break
		}
		if !tested {
			t.Fatal("no workshop window")
		}
	}
}

func TestSkillContact(t *testing.T) {
	x := relayTrip(t, 18, 1)
	p := x.bots[1].p
	x.g.Do(p, &proto.Act{Do: proto.DoChoose, Item: 3})
	l := firstRelay(t, x)
	x.g.Put(p, l.Frame, l.X, 1.05, l.Z)
	x.g.Do(p, &proto.Act{Do: proto.DoAbility})
	if l.Fx != 27 || x.r.s.Engine.Pressure != 81 || p.Self.Cool == 0 {
		t.Fatalf("contact %d, pressure %f, cd %d", l.Fx, x.r.s.Engine.Pressure, p.Self.Cool)
	}
}
