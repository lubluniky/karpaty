package rules

import (
	"fmt"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

type rescueTrial struct {
	*Rules
	user, victim, other *game.Player
	foe                 *game.Entity
	uses, saves, hits   int
}

// Use the chapter's own level, damage rules, attack clock and player input.
// Replay the same seed up to the button press in both branches.
func rescueScene(t *testing.T, ch, who uint8) *rescueTrial {
	t.Helper()
	mate := stoker
	if who == stoker {
		mate = ranger
	}
	g, r, p, q := castForTest(t, who, mate)
	g.World.Mode = 2
	if ch > 1 {
		g.Travel(ch)
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
		for _, u := range g.Players {
			g.Do(u, &proto.Act{Do: proto.DoReady})
		}
	}
	quiet(r)
	r.s.T, r.s.Lone = 200, 99
	a, b := p, q
	if who == medic || who == ranger {
		a, b = q, p
	}
	var e *game.Entity
	if ch <= 2 {
		x, z := beside(g, 6, 0)
		g.Put(a, 0, x, 0, z)
		g.Put(b, 0, x, 0, z-2)
		e = r.appear(modeCome, x, z+1)
	} else {
		floor := r.d.train.Frames[1].Floor
		g.Put(a, 2, 0, floor, 0)
		g.Put(b, 2, 0, floor, -2)
		e = r.appear(modeIn, 0, 0)
		g.SetFrame(e, 2, 0, floor, 1)
	}
	for _, u := range g.Players {
		hero(u).Off = true
		r.look(u.Entity, e.WX, e.WZ)
	}
	mon(e).Known = 3
	tr := &rescueTrial{Rules: r, user: p, victim: a, other: b, foe: e}
	tr.observe(t)
	for range game.Rate * 2 {
		tr.advance(t, 1)
		if mon(e).Wind > 0 && mon(e).Wind <= .21 && e.State&monWindup != 0 && e.Target == a.ID && mon(e).Prey == a.ID {
			return tr
		}
	}
	t.Fatalf("no windup ch=%d mode=%d target=%d want=%d wind=%g level=%g", g.World.Chapter, mon(e).Mode, e.Target, a.ID, mon(e).Wind, e.WY-a.WY)
	return nil
}

func (tr *rescueTrial) observe(t *testing.T) {
	tr.Log = func(what string, by *game.Player) {
		switch what {
		case "ability":
			tr.uses++
		case "saved":
			if by != tr.user {
				t.Errorf("credited wrong seat %d", by.Hero)
			}
			tr.saves++
		case "hurt":
			tr.hits++
		}
	}
}

func (s *rescueTrial) advance(t *testing.T, n int) {
	t.Helper()
	for range n {
		if err := s.g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
}

func (s *rescueTrial) press() { s.g.Do(s.user, &proto.Act{Do: proto.DoAbility}) }

func TestRescueMatrix(t *testing.T) {
	for ch := uint8(1); ch <= 4; ch++ {
		for who := stoker; who <= traveller; who++ {
			t.Run(fmt.Sprintf("ch%d/%d", ch, who), func(t *testing.T) {
				control := rescueScene(t, ch, who)
				active := rescueScene(t, ch, who)
				hp := hero(control.victim).HP
				if hp != hero(active.victim).HP || control.g.Now != active.g.Now || mon(control.foe).Wind != mon(active.foe).Wind || control.g.World.Chapter != ch || active.g.World.Chapter != ch {
					t.Fatal("unequal branches")
				}
				active.press()
				control.advance(t, game.Rate/2)
				active.advance(t, game.Rate/2)
				hurt, kept := hero(control.victim).HP, hero(active.victim).HP
				if control.hits != 1 || hurt >= hp || control.saves != 0 || control.uses != 0 {
					t.Fatalf("control: hp %g -> %g hits=%d saves=%d", hp, hurt, control.hits, control.saves)
				}
				t.Logf("without %.1f, with %.1f, hits %d/%d, saved %d", hurt, kept, control.hits, active.hits, active.saves)
				if active.hits != 0 || kept != hp || active.saves != 1 || active.uses != 1 {
					t.Fatalf("with: hp %g hits=%d uses=%d saved=%d", kept, active.hits, active.uses, active.saves)
				}
			})
		}
	}
}

func TestRescueExclusions(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(s *rescueTrial)
	}{
		{"out of reach", func(s *rescueTrial) { p := s.victim; s.g.Put(p, 0, p.X, 0, p.Z-2) }},
		{"height", func(s *rescueTrial) { p := s.victim; s.g.Put(p, 0, p.X, 2, p.Z) }},
		{"different target", func(s *rescueTrial) { s.foe.Target = s.other.ID }},
		{"grace", func(s *rescueTrial) { hero(s.victim).grace = 1 }},
		{"dodge", func(s *rescueTrial) { hero(s.victim).dodging = 1 }},
		{"return", func(s *rescueTrial) { hero(s.victim).back = 1 }},
		{"fallen", func(s *rescueTrial) { hero(s.other).Down = 1; mon(s.foe).Prey = s.other.ID; s.foe.Target = s.other.ID }},
		{"over", func(s *rescueTrial) { mon(s.foe).Wind = 0 }},
		{"observer", func(s *rescueTrial) { mon(s.foe).Still = true }},
		{"climbing", func(s *rescueTrial) { mon(s.foe).Mode = modeHang }},
		{"already driven", func(s *rescueTrial) { mon(s.foe).Stun = 1 }},
		{"already lit", func(s *rescueTrial) { hero(s.victim).Off = false; mon(s.foe).Beam = s.d.Passenger.Beam }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := rescueScene(t, 1, stoker)
			tc.change(s)
			s.press()
			if s.uses != 1 || s.saves != 0 {
				t.Fatalf("uses=%d saves=%d", s.uses, s.saves)
			}
		})
	}
	t.Run("expires before contact", func(t *testing.T) {
		s := rescueScene(t, 1, stoker)
		hero(s.victim).grace = .06
		s.press()
		if s.saves != 1 {
			t.Fatal("short grace hid a real rescue")
		}
	})
	t.Run("beam pointed away", func(t *testing.T) {
		s := rescueScene(t, 1, signal)
		away(s.Rules, s.user, s.foe)
		s.press()
		s.advance(t, game.Rate/2)
		if s.saves != 0 || s.hits != 1 {
			t.Fatalf("saves=%d hits=%d", s.saves, s.hits)
		}
	})
	t.Run("shut door", func(t *testing.T) {
		s := rescueScene(t, 3, stoker)
		p := s.victim
		for _, o := range s.doors {
			if o.Frame == 2 && o.X == 0 && o.Z > 0 {
				o.State &^= buildOpen | buildBroken
				s.g.Put(p, 2, 0, p.Y, o.Z-.45)
				s.g.SetFrame(s.foe, 2, 0, p.Y, o.Z+.45)
				if !s.apart(s.foe, p.Entity) {
					t.Fatal("missing barrier")
				}
				s.press()
				if s.saves != 0 {
					t.Fatal("counted through door")
				}
				return
			}
		}
		t.Fatal("missing door")
	})
}

func TestRescueContact(t *testing.T) {
	for _, who := range []uint8{medic, traveller} {
		t.Run(fmt.Sprint(who), func(t *testing.T) {
			s := rescueScene(t, 1, who)
			s.press()
			if s.saves != 0 {
				t.Fatal("premature save")
			}
			p := s.victim
			hero(p).dodging = 1
			s.advance(t, game.Rate/2)
			if s.saves != 0 || s.hits != 0 {
				t.Fatal("dodge credited as item")
			}
			hero(p).dodging = 0
			s.hurt(p, 20, s.foe)
			want := float32(90)
			if who == traveller {
				want = 100
			}
			if s.saves != 0 || hero(p).HP != want {
				t.Fatalf("later blow hp=%g saves=%d", hero(p).HP, s.saves)
			}
		})
	}
	t.Run("different attacker", func(t *testing.T) {
		s := rescueScene(t, 1, medic)
		s.press()
		s.vanish(s.foe)
		s.advance(t, 4)
		e := s.appear(modeCome, s.victim.X, s.victim.Z+1)
		s.hurt(s.victim, 20, e)
		if hero(s.victim).HP != 90 || s.saves != 0 {
			t.Fatal("moved parry to another attacker")
		}
	})
	t.Run("two attackers and combo", func(t *testing.T) {
		s := rescueScene(t, 1, stoker)
		q := s.other
		e := s.appear(modeCome, q.X+1, q.Z)
		mon(e).Known = 3
		e.Target = q.ID
		if !s.blow(e, mon(e), s.d.md(e.Type), q, sight{}, .05) {
			t.Fatal("no second swing")
		}
		s.press()
		s.g.Do(q, &proto.Act{Do: proto.DoAbility})
		if !s.linked(1) || s.saves != 1 || s.uses != 2 || mon(e).Wind > 0 || mon(s.foe).Wind > 0 {
			t.Fatalf("combo saves=%d uses=%d", s.saves, s.uses)
		}
	})
}

func TestRescueProtection(t *testing.T) {
	t.Run("watch already running", func(t *testing.T) {
		s := rescueScene(t, 1, stoker)
		p := s.victim
		p.Who = traveller
		s.skill(p).Active = s.g.Now + 1
		s.g.Do(s.other, &proto.Act{Do: proto.DoAbility})
		if s.saves != 0 || s.uses != 1 {
			t.Fatalf("duplicate rescue: %d", s.saves)
		}
	})
	t.Run("ward on both seats", func(t *testing.T) {
		s := rescueScene(t, 1, medic)
		q := s.victim
		q.Who = attendant
		s.skill(q).Answer = s.g.Now + 1
		b := s.user
		e := s.appear(modeCome, b.X+1, b.Z)
		mon(e).Known = 3
		e.Target = b.ID
		if !s.blow(e, mon(e), s.d.md(e.Type), b, sight{}, .05) {
			t.Fatal("no second swing")
		}
		s.press()
		s.press()
		if !s.linked(11) || s.saves != 0 || s.uses != 1 {
			t.Fatal("bad ward start")
		}
		s.advance(t, game.Rate)
		if s.saves != 1 || s.hits != 0 || s.skill(q).Bandage != 0 || s.skill(b).Bandage != 0 {
			t.Fatalf("saves=%d hits=%d bandages=%v/%v", s.saves, s.hits, s.skill(q).Bandage, s.skill(b).Bandage)
		}
	})
	t.Run("load under attack", func(t *testing.T) {
		s := rescueScene(t, 1, medic)
		s.press()
		restored := callLoad(t, s.Rules)
		p := restored.playerOf(restored.g.Get(s.victim.ID))
		if restored.skill(p).Parry.Foe != s.foe.ID || restored.skill(p).Parry != s.skill(s.victim).Parry {
			t.Fatal("lost timed bandage on load")
		}
		restored.Log = s.Log
		tick(t, restored.g, .5)
		if s.saves != 0 || s.hits != 0 || restored.skill(p).Bandage == 0 {
			t.Fatal("return protection consumed or credited bandage")
		}
	})
}

// In both controls the raised hand will miss without any intervention,
// although the target is still within arm's reach when the key is pressed.
func TestRescueCancelled(t *testing.T) {
	for _, name := range []string{"left whistle", "resume"} {
		t.Run(name, func(t *testing.T) {
			for _, press := range []bool{false, true} {
				var s *rescueTrial
				if name == "resume" {
					s = rescueScene(t, 1, stoker)
					s.user.Paused, s.other.Paused = true, true
					s.advance(t, 2)
					if !s.g.World.Paused {
						t.Fatal("did not pause")
					}
					s.user.Paused, s.other.Paused = false, false
				} else {
					r, a, b := callField(t, ranger, stoker)
					r.g.Put(b, 0, a.X, 0, a.Z-2)
					e := r.appear(modeCome, a.X, a.Z+1)
					mon(e).Known = 3
					r.g.Do(a, &proto.Act{Do: proto.DoAbility})
					s = &rescueTrial{Rules: r, user: b, victim: a, other: a, foe: e}
					s.advance(t, 4)
					if mon(e).Call.Until <= r.g.Now || mon(e).Prey != a.ID || mon(e).Wind <= 0 {
						t.Fatal("no attack at whistle")
					}
					r.g.Put(a, 0, a.X, 0, a.Z+1.6)
					s.observe(t)
				}
				if press {
					s.press()
					if s.uses != 1 {
						t.Fatal("not activated")
					}
				}
				s.advance(t, game.Rate/2)
				if s.hits != 0 || s.saves != 0 || mon(s.foe).Wind > 0 {
					t.Fatalf("pressed=%v hits=%d saves=%d wind=%g", press, s.hits, s.saves, mon(s.foe).Wind)
				}
			}
		})
	}
}

func TestRescueLunge(t *testing.T) {
	for _, who := range []uint8{stoker, medic, traveller, signal} {
		for _, scene := range []string{"closing", "stepped aside", "blocked", "two beams", "dodge after press"} {
			guard := who == medic || who == traveller
			if scene == "dodge after press" && !guard {
				continue
			}
			t.Run(fmt.Sprintf("%d/%s", who, scene), func(t *testing.T) {
				for _, press := range []bool{false, true} {
					g, r, a, b := stalkField(t)
					a.Who, b.Who = who, ranger
					g.Put(b, 3, 0, 1.05, 0)
					hero(a).Off = true
					x, z := beside(g, 9.5, 0)
					e := r.appear(modeCome, x, z)
					r.look(a.Entity, e.WX, e.WZ)
					mon(e).Known = 3
					s := &rescueTrial{Rules: r, user: a, victim: a, other: b, foe: e}
					s.observe(t)
					const dt = float32(1) / game.Rate
					r.monsters(dt)
					if !mon(e).Stalk.Lunge || e.Target != a.ID || between(e, a.Entity)-e.R-a.R <= r.d.md(e.Type).Reach {
						t.Fatal("expected a lunge from outside arm's reach")
					}
					switch scene {
					case "stepped aside":
						g.Put(a, 0, a.X-1.6, 0, a.Z)
					case "blocked":
						o := g.Spawn(proto.KindProp, 0, (a.X+e.X)/2, (a.Z+e.Z)/2)
						o.Solid, o.R = true, .8
					case "two beams":
						g.Put(b, 0, a.X, 0, a.Z)
						r.look(b.Entity, e.WX, e.WZ)
						hero(a).Off, hero(b).Off = false, false
					}
					if press {
						r.useAbility(a)
						if guard && s.saves != 0 {
							t.Fatal("guard credited before contact")
						}
					}
					if scene == "dodge after press" {
						g.Put(a, 0, a.X-1.6, 0, a.Z)
					}
					for range 16 {
						g.Now += float64(dt)
						r.light()
						r.monsters(dt)
					}
					hit, save := 0, 0
					if scene == "closing" {
						if press {
							save = 1
						} else {
							hit = 1
						}
					}
					if (s.uses == 1) != press || s.hits != hit || s.saves != save || (hero(a).HP < 100) != (hit == 1) {
						t.Fatalf("pressed=%v uses=%d hits=%d saves=%d hp=%.1f", press, s.uses, s.hits, s.saves, hero(a).HP)
					}
				}
			})
		}
	}
}
