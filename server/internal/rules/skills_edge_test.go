package rules

import (
	"testing"

	"karpaty/internal/proto"
)

func TestSkillReview(t *testing.T) {
	tap := &proto.Act{Do: proto.DoAbility}
	t.Run("latch", func(t *testing.T) {
		g, r, p, e, run := car(t, 1, 7)
		q := g.Players[1]
		chooseLightPair(g, p, q, attendant)
		g.Put(q, 2, 0, 1.05, -3)
		g.SetFrame(e, 2, 0, 1.05, 0.7)
		for _, o := range r.doors {
			o.State &^= buildOpen | buildBroken
		}
		g.Do(q, tap)
		g.Do(p, tap)
		run(true, 3)
		for _, o := range append(r.wins, r.doors...) {
			if o.Frame == 2 && o.State&(buildOpen|buildBroken) != 0 {
				t.Fatalf("forced exit at %v", o.Z)
			}
		}
	})
	t.Run("whistle", func(t *testing.T) {
		r, p, q := callField(t, ranger, attendant)
		e := r.appear(modeCome, p.WX+11, p.WZ)
		r.g.Do(p, tap)
		r.g.Do(q, tap)
		if mon(e).Call.Until > r.g.Now && !mon(e).Call.Line {
			t.Fatal("normal lure outside line")
		}
	})
	t.Run("platform", func(t *testing.T) {
		g, r, p, _ := castForTest(t, signal, stoker)
		g.Put(p, 2, 0, 1.05, 4.75)
		x, _, z := g.WorldOf(2, 2, 0, 0)
		e := r.appear(modeCome, x, z)
		for _, o := range r.doors {
			o.State &^= buildOpen | buildBroken
		}
		r.look(p.Entity, x, z)
		hero(p).Off = false
		r.light()
		if r.watched(e).lit {
			t.Fatal("beam through door")
		}
	})
	t.Run("turn", func(t *testing.T) {
		g, r, p, q := castForTest(t, signal, stoker)
		g.Put(p, 0, 20, 0, 40)
		g.Put(q, 0, 20, 0, 39)
		g.Look(p, 3.14, 0)
		e := r.appear(modeCome, 20, 43)
		g.Do(q, tap)
		g.Do(p, &proto.Act{Do: proto.DoAbility, Has: proto.ActHasYaw, Yaw: 0})
		if mon(e).Light.Flash <= g.Now {
			t.Fatal("miss after turn")
		}
	})
	t.Run("late answer", func(t *testing.T) {
		r, p, q := callField(t, ranger, medic)
		g := r.g
		g.Do(p, tap)
		g.Now += 5
		g.Do(q, tap)
		x, z := p.WX, p.WZ
		e := r.appear(modeCome, p.WX+2, p.WZ)
		g.Now += 4
		r.callTick(0.05)
		if mon(e).Call.Until <= g.Now {
			t.Fatal("missing echo")
		}
		g.Now += 3.1
		g.Put(p, 0, p.WX+20, 0, p.WZ)
		g.Do(p, tap)
		if mon(e).Call.Until <= g.Now {
			t.Fatal("old echo stopped")
		}
		r.called(e, mon(e), r.d.md(e.Type), sight{}, 0.05)
		if r.turn(e, x, z) > 1.5 {
			t.Fatal("echo moved")
		}
	})
}

func TestSkillDressing(t *testing.T) {
	g, r, p, q := castForTest(t, medic, ranger)
	tap := &proto.Act{Do: proto.DoAbility}
	g.Do(p, tap)
	if p.Fx != 0 || q.Fx != medic {
		t.Fatalf("dressing on wrong arm: %d / %d", p.Fx, q.Fx)
	}
	g, r = roadGame(t, false, keepSave(t, g))
	q, p = g.Enter("b", 1), g.Enter("a", 0)
	if q.Fx != medic || p.Fx != 0 {
		t.Fatal("dressing lost on reconnect")
	}
	g.Do(q, tap)
	if q.Fx != ranger {
		t.Fatal("whistle hidden by dressing")
	}
	tick(t, g, 6.1)
	if q.Fx != medic {
		t.Fatal("dressing disappeared after whistle")
	}
	r.guardBlow(q, 10)
	if q.Fx != 0 {
		t.Fatal("used dressing remains visible")
	}
}
