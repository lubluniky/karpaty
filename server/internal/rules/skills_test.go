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
	g.Do(p, &proto.Act{Do: proto.DoChoose, Item: 1, N: uint16(a)})
	g.Do(q, &proto.Act{Do: proto.DoChoose, Item: 1, N: uint16(b)})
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
		{"last tick", 5, 10, 0, 0, true},
		{"too late", 5.05, 1, 0, 0, false},
		{"too far", 1, 10.01, 0, 0, false},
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

func TestSkillHandOff(t *testing.T) {
	g, r := newGame(t, 22)
	p := g.Enter("a", 0)
	g.Do(p, &proto.Act{Do: proto.DoChoose, Item: 1, N: uint16(stoker)})
	g.Do(p, &proto.Act{Do: proto.DoChoose, Item: 3})
	r.Mate = true
	r.alone = float32(r.d.Mate.Wait)
	r.company(0.05)
	b := r.mate(p)
	if b == nil || !b.Bot || b.Who != ranger {
		t.Fatal("no helper with a different coat")
	}
	g.Do(p, &proto.Act{Do: proto.DoAbility})
	r.company(0.05)
	if !r.linked(1) || b.Self.Cool == 0 {
		t.Fatal("no answer")
	}
	g.Quit(b)
	q := g.Enter("b", 1)
	g.Do(q, &proto.Act{Do: proto.DoChoose, Item: 1, N: uint16(medic)})
	g.Do(q, &proto.Act{Do: proto.DoChoose, Item: 3})
	if q.Who != medic || q.Fx != 0 || q.Self.CoolMax != 0 || r.using(q) || r.linked(1) || p.Self.Cool == 0 {
		t.Fatalf("new partner inherited old effect: %+v", r.s.Skills)
	}
	g.Do(q, &proto.Act{Do: proto.DoAbility})
	if !r.using(q) {
		t.Fatal("new partner cannot act")
	}
}

// Exercise effects through the action and simulation path, without
// touching the individual handlers or seeding the pair state.
func TestSkillEffects(t *testing.T) {
	tap := &proto.Act{Do: proto.DoAbility}
	t.Run("warmth and healing", func(t *testing.T) {
		g, r, p, q := castForTest(t, stoker, medic)
		hero(p).Warmth, hero(p).HP, hero(q).HP = 20, 30, 60
		g.Do(p, tap)
		g.Do(q, tap)
		if hero(p).Warmth != 45 || hero(p).HP != 58 || r.skill(q).Target != p.ID {
			t.Fatalf("warmth %.2f hp %.2f target %d", hero(p).Warmth, hero(p).HP, r.skill(q).Target)
		}
		tick(t, g, 1)
		if hero(p).HP < 60.9 || hero(q).HP < 62.9 {
			t.Fatal("no shared healing")
		}
	})
	t.Run("late echo", func(t *testing.T) {
		g, r, p, q := castForTest(t, medic, ranger)
		g.Do(p, tap)
		g.Do(q, tap)
		tick(t, g, 3.8)
		if r.s.Skills.Delayed {
			t.Fatal("too soon")
		}
		tick(t, g, 0.3)
		if !r.s.Skills.Delayed || !r.using(q) {
			t.Fatal("echo never came")
		}
	})
	t.Run("stamina", func(t *testing.T) {
		g, _, p, q := castForTest(t, traveller, stoker)
		hero(p).Stamina, hero(q).Stamina = 1, 3
		g.Do(p, tap)
		if hero(p).Stamina != 25 {
			t.Fatal("no second wind")
		}
		g.Do(q, tap)
		if hero(p).Stamina != 35 || hero(q).Stamina != 35 {
			t.Fatal("no floor")
		}
	})
	t.Run("flash", func(t *testing.T) {
		g, r, p, q := castForTest(t, signal, stoker)
		g.Put(p, 0, 20, 0, 40)
		g.Put(q, 0, 20, 0, 39)
		g.Look(p, 0, 0)
		e := r.appear(modeCome, 20, 43)
		g.Do(q, tap)
		g.Do(p, tap)
		if mon(e).Stun == 0 || mon(e).Back {
			t.Fatalf("flash did not stop retreat: %+v", mon(e))
		}
	})
}

func TestSkillTravel(t *testing.T) {
	g, r, p, q := castForTest(t, signal, attendant)
	g.World.Mode = 2
	g.Do(p, &proto.Act{Do: proto.DoAbility})
	g.Do(q, &proto.Act{Do: proto.DoAbility})
	if hero(p).Off || !r.linked(13) {
		t.Fatal("no light")
	}
	g.Travel(2)
	if err := g.Advance(); err != nil {
		t.Fatal(err)
	}
	if !hero(p).Off || r.s.Skills.Pair != 0 || p.Self.Cool != 0 || q.Self.CoolMax != 0 || q.Fx != 0 || r.using(p) || p.Who != signal || q.Who != attendant || g.World.Mode != 2 {
		t.Fatalf("chapter transition changed choice or kept timers: %+v", r.s.Skills)
	}
}

func TestSkillWork(t *testing.T) {
	g, r, p, q := castForTest(t, ranger, traveller)
	put(p.Self.Slots, r.d.saw, 1, 1)
	k := hands{what: proto.DoWork, on: true, id: r.tree.ID}
	hero(p).hands, hero(q).hands = k, k
	r.sawing(p, &hero(p).hands, 0.1)
	before := r.s.Saw
	g.Do(q, &proto.Act{Do: proto.DoAbility})
	g.Do(p, &proto.Act{Do: proto.DoAbility})
	r.sawing(p, &hero(p).hands, 0.1)
	if before == 0 || abs32(r.s.Saw-before*2.6) > 1e-5 {
		t.Fatalf("saw progress %v -> %v", before, r.s.Saw)
	}
	for i, o := range g.Objects {
		if kind := r.kinds[o.Type]; kind != nil && kind.Act == "chop" && o.State == 0 {
			g.Put(p, 0, o.X+o.R+0.3, 0, o.Z)
			g.SetObject(i, 0, 20)
			p.Self.Held = r.d.axe
			r.work(p, i)
			if g.Objects[i].HP != 19-r.d.it(r.d.axe).Chop || abs32(hero(p).cool-r.d.Hero.Work*0.5) > 1e-5 {
				t.Fatalf("chop HP %d time %v", g.Objects[i].HP, hero(p).cool)
			}
			return
		}
	}
	t.Fatal("no trees")
}

func TestSkillQuietBit(t *testing.T) {
	g, r, p, q := castForTest(t, stoker, traveller)
	check := func(stage string, want bool) {
		t.Helper()
		r.show(p)
		if (p.Self.Effects&128 != 0) != want {
			t.Errorf("%s: effects=%d, quiet=%v", stage, p.Self.Effects, want)
		}
	}
	check("ordinary", false)
	p.Self.Held = r.d.tickets[0]
	put(p.Self.Slots, p.Self.Held, 1, 1)
	check("ticket", true)
	r.show(q)
	if q.Self.Effects&128 != 0 {
		t.Error("another passenger holds the ticket")
	}
	p.Self.Held = 0
	check("put away", false)
	r.s.Done = true
	check("chapter over", true)
	r.s.Done = false
	g.Travel(3)
	if err := g.Advance(); err != nil {
		t.Fatal(err)
	}
	r.s.Ch3.Lit = true
	check("hush", true)
	r.s.Ch3.Lit = false
	check("resume", false)
	g.Travel(5)
	if err := g.Advance(); err != nil {
		t.Fatal(err)
	}
	check("chapter five", true)
}
