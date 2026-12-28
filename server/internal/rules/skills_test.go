package rules

import (
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func castForTest(t *testing.T, a, b uint8) (*game.Game, *Rules, *game.Player, *game.Player) {
	t.Helper()
	g, r := newGame(t, 22)
	p, q := g.Enter("a", 0), g.Enter("b", 1)
	p.Who, q.Who = a, b
	g.Do(p, &proto.Act{Do: proto.DoChoose, Item: 3})
	tick(t, g, 0.1)
	return g, r, p, q
}

func TestSkillAnswer(t *testing.T) {
	tap := proto.Act{Do: proto.DoAbility}
	for _, tc := range []struct {
		name           string
		sec            float64
		dist           float32
		frameA, frameB uint8
		want           bool
	}{
		{"same tick", 0, 1, 0, 0, true},
		{"last tick", 5, 7, 0, 0, true},
		{"too late", 5.05, 1, 0, 0, false},
		{"too far", 1, 7.01, 0, 0, false},
		{"both aboard", 1, 0, 1, 3, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			g, r, p, q := castForTest(t, stoker, traveller)
			g.Put(p, tc.frameA, 0, 1, 0)
			g.Put(q, tc.frameB, tc.dist, 1, 0)
			g.Do(p, &tap)
			if p.Self.Cool == 0 || p.Self.CoolMax != p.Self.Cool || p.Fx != p.Who {
				t.Fatalf("activation %d/%d fx %d", p.Self.Cool, p.Self.CoolMax, p.Fx)
			}
			ready := r.skill(p).Ready
			g.Do(p, &tap)
			if r.skill(p).Ready != ready || r.s.Skills.Pair != 0 || hero(p).why != "ability_cool" {
				t.Fatal("repeat tap was not rejected")
			}
			g.Now += tc.sec
			g.Do(q, &tap)
			if r.linked(5) != tc.want || (q.Fx == 105 && p.Fx == 105) != tc.want {
				t.Fatalf("pair %d fx %d/%d", r.s.Skills.Pair, p.Fx, q.Fx)
			}
		})
	}
}

func TestSkillBothOrders(t *testing.T) {
	tap := proto.Act{Do: proto.DoAbility}
	for a := stoker; a <= traveller; a++ {
		for b := stoker; b <= traveller; b++ {
			if a == b {
				continue
			}
			g, r, p, q := castForTest(t, a, b)
			want := r.d.roster.pair(a, b)
			g.Do(p, &tap)
			for range 100 {
				if err := g.Advance(); err != nil {
					t.Fatal(err)
				}
			}
			g.Do(q, &tap)
			if !r.linked(want.ID) || p.Fx != 100+want.ID || p.Fx != q.Fx || r.canAnswer(p) || r.canAnswer(q) {
				t.Fatalf("%d then %d: want pair %d, got %+v", a, b, want.ID, r.s.Skills)
			}
		}
	}
}

func TestSkillLimits(t *testing.T) {
	g, r, p, q := castForTest(t, attendant, signal)
	tap := proto.Act{Do: proto.DoAbility}
	g.Put(p, 1, 0, 1, -2)
	g.Do(p, &tap)
	for _, w := range r.wins {
		if w.Frame == 1 {
			continue
		}
		hp := w.HP
		r.smash(w, 1, p.Entity)
		if (hp == w.HP) != (w.Frame == 2) {
			t.Fatalf("guard in car %d: %d -> %d", w.Frame, hp, w.HP)
		}
	}
	g.Quit(q)
	q = g.Enter("b", 1)
	q.Who = signal
	g.Do(q, &proto.Act{Do: proto.DoChoose, Item: 3})
	g.Do(q, &tap)
	if r.linked(13) {
		t.Fatal("answer survived disconnect")
	}
	if hero(q).Off {
		t.Fatal("dynamo did not start")
	}
	g.Do(q, &proto.Act{Do: proto.DoLight})
	g.Do(q, &proto.Act{Do: proto.DoLight})
	for range 161 {
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	if hero(q).Off {
		t.Fatal("dynamo changed manual light setting")
	}
	if q.Fx != 0 || q.Self.Cool == 0 {
		t.Fatal("effect and cooldown ended together")
	}
}

func TestSkillRestore(t *testing.T) {
	g, r, p, q := castForTest(t, attendant, signal)
	tap := proto.Act{Do: proto.DoAbility}
	g.Do(q, &tap)
	g.Do(p, &tap)
	for range 31 {
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	snapshot, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, snapshot, 0600); err != nil {
		t.Fatal(err)
	}
	restored := New()
	g2, err := game.New(os.DirFS("../../.."), restored, 22, path)
	if err != nil {
		t.Fatal(err)
	}
	for i, u := range g2.Players {
		u.Online = true
		restored.Join(u, false)
		if u.Who != g.Players[i].Who || u.Fx != 113 || u.Self.Cool == 0 || u.Self.Cool >= u.Self.CoolMax {
			t.Fatalf("after load: who %d fx %d cd %d/%d", u.Who, u.Fx, u.Self.Cool, u.Self.CoolMax)
		}
		g2.Do(u, &tap)
		if restored.skill(u).Ready != r.skill(g.Players[i]).Ready {
			t.Fatal("cooldown reset by save")
		}
	}
}

func TestSkillBusyHands(t *testing.T) {
	g, r, p, _ := castForTest(t, stoker, attendant)
	h := hero(p)
	h.hands = hands{what: proto.DoWork, on: true, id: r.tree.ID, t: 2}
	h.cool = 0.4
	before := h.hands
	g.Do(p, &proto.Act{Do: proto.DoAbility})
	if h.hands != before || h.cool != 0.4 || !r.using(p) {
		t.Fatalf("work changed: %+v", h.hands)
	}
}

func TestSkillStove(t *testing.T) {
	g, r, p, _ := castForTest(t, stoker, medic)
	fire := r.gauges.fire
	g.Put(p, fire.Frame, fire.X, fire.Y, fire.Z)
	r.s.Engine.Fire = 5
	g.Do(p, &proto.Act{Do: proto.DoAbility})
	if r.s.Engine.Fire != 11 || r.s.Stoked != 0 {
		t.Fatal("warm-up must not count as a log")
	}
	put(p.Self.Slots, r.d.wood, 1, 1)
	g.Do(p, &proto.Act{Do: proto.DoStoke, Item: r.d.wood})
	if r.s.Stoked != 1 || abs32(r.s.Engine.Fire-27.8) > 0.001 {
		t.Fatalf("fire %.2f after %d logs", r.s.Engine.Fire, r.s.Stoked)
	}
}

func TestSkillQuietAndDown(t *testing.T) {
	g, r, p, _ := castForTest(t, traveller, stoker)
	tap := proto.Act{Do: proto.DoAbility}
	hero(p).Down = 1
	g.Do(p, &tap)
	if r.skill(p).Ready != 0 || hero(p).why != "down" {
		t.Fatal("fallen player acted")
	}
	hero(p).Down = 0
	g.World.Chapter = 5
	g.Do(p, &tap)
	if r.skill(p).Ready != 0 || hero(p).why != "ability_quiet" {
		t.Fatal("story interrupted")
	}
}
