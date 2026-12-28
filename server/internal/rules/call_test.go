package rules

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Choose through the core so Snapshot also stores both choices.
func callField(t *testing.T, first, second uint8) (*Rules, *game.Player, *game.Player) {
	g, r, a, b := field(t, 1)
	for i, p := range g.Players {
		g.Do(p, &proto.Act{Do: proto.DoChoose, Item: 1, N: uint16([]uint8{first, second}[i])})
		hero(p).Off = true
	}
	g.Do(a, &proto.Act{Do: proto.DoChoose, Item: 3})
	// Older cores save Who directly and do not handle DoChoose.
	if a.Who == 0 && b.Who == 0 {
		a.Who, b.Who = first, second
	}
	if a.Who != first || b.Who != second {
		t.Fatal("choices not settled")
	}
	return r, a, b
}

func callStart(r *Rules, p *game.Player) {
	s := r.skill(p)
	s.Frame, s.X, s.Y, s.Z = p.Frame, p.X, p.Y, p.Z
	s.Active = r.g.Now + float64(r.d.roster.person(p.Who).Duration)
	r.startCall(p)
}

func callAnswer(r *Rules, a, b *game.Player) {
	d := r.d.roster.pair(a.Who, b.Who)
	r.s.Skills.Pair, r.s.Skills.Until = d.ID, r.g.Now+float64(d.Duration)
	r.pairCall(a, b, d)
}

func callLoad(t *testing.T, r *Rules) *Rules {
	t.Helper()
	raw, err := r.g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	next := New()
	g, err := game.New(os.DirFS("../../.."), next, 1, path)
	if err != nil {
		t.Fatal(err)
	}
	for i, p := range g.Players {
		if p.Who != r.g.Players[i].Who {
			t.Fatal("choice lost")
		}
		p.Online = true
		next.Join(p, false)
		hero(p).Off = true
	}
	return next
}

func TestCallStart(t *testing.T) {
	for _, who := range []uint8{stoker, attendant, ranger} {
		t.Run(fmt.Sprint(who), func(t *testing.T) {
			r, a, b := callField(t, who, medic)
			e := r.appear(modeDrag, a.X+1, a.Z)
			hero(b).Held = true
			mon(e).Prey, mon(e).Wind, e.Fx = b.ID, 1, 28
			for _, mode := range []int{modeWatch, modeQueue, modeJump, modeFlee, modeFade} {
				o := r.appear(mode, a.X, a.Z)
				mon(o).Wind = 1
			}
			far := r.appear(modeCome, a.X+13, a.Z)
			callStart(r, a)
			if hero(b).Held || mon(e).Mode != modeCome || mon(e).Wind != 0 || e.Fx == 28 {
				t.Fatal("grip or windup survived")
			}
			for _, o := range r.mons[1:] {
				if o.Fx != 0 || mon(o).Stun != 0 || o != far && mon(o).Wind != 1 {
					t.Fatalf("unrelated actor affected: %+v", mon(o))
				}
			}
			r = callLoad(t, r)
			e = r.g.Get(e.ID)
			r.monsters(.05)
			switch who {
			case stoker:
				if !mon(e).Back || mon(e).Stun < 2.4 {
					t.Fatal("no retreat after reload")
				}
			case attendant:
				if mon(e).Back || mon(e).Stun < 1.9 {
					t.Fatal("no pause after reload")
				}
			case ranger:
				if e.Fx != 2 || r.count.onGround < 1 {
					t.Fatal("lost lure after reload")
				}
			}
		})
	}
}

func TestCallAtPoint(t *testing.T) {
	r, p, _ := callField(t, ranger, medic)
	e := r.appear(modeCome, p.X+.8, p.Z)
	mon(e).Known = 3
	callStart(r, p)
	r.monsters(.05)
	if mon(e).Wind <= 0 || e.Target != p.ID {
		t.Fatal("standing by the call must be dangerous")
	}
	r.g.Put(p, 0, p.X+2, 0, p.Z)
	r.monsters(.05)
	if mon(e).Wind > 0 || e.Target != 0 || e.Fx != 2 {
		t.Fatal("pursued the player instead of the sound")
	}
	r.g.Now = r.skill(p).Active
	r.monsters(.05)
	if e.Fx != 0 {
		t.Fatal("call outlived its deadline")
	}
}

func TestCallOnBoard(t *testing.T) {
	r, a, b := callField(t, ranger, attendant)
	g := r.g
	g.Put(a, 2, 0, 1.05, 2)
	g.Put(b, 3, 0, 1.05, 0)
	e := r.appear(modeIn, 0, 0)
	g.SetFrame(e, 2, 0, 1.05, 0)
	outside := r.appear(modeCome, 0, 0)
	x, z := beside(g, 4, 0)
	g.SetFrame(outside, 0, x, 0, z)
	callStart(r, a)
	g.Put(a, 3, 0, 1.05, -1)
	callStart(r, b)
	rideAt(r, 9)
	for i := range 10 {
		g.Pose[2] = g.CarPose(1, g.Train.S+float32(i+1)*.45)
		g.SetFrame(e, e.Frame, e.X, e.Y, e.Z)
		r.monsters(.05)
	}
	if e.Frame != 2 || e.Z <= 0 || e.Z > 2.1 || e.Fx != 2 || e.State&monInside == 0 || outside.Frame != 0 || r.count.inside != 1 || r.count.onGround != 1 || r.count.attackers != 2 {
		t.Fatalf("bad direction, frame or tally: %.2f %+v", e.Z, r.count)
	}
}

func TestCallPairs(t *testing.T) {
	for _, tc := range []struct{ id, first, second uint8 }{
		{1, ranger, stoker}, {4, attendant, stoker}, {6, ranger, medic},
		{7, ranger, signal}, {8, ranger, attendant}, {11, medic, attendant},
	} {
		id := tc.id
		for _, reverse := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/reverse=%t", id, reverse), func(t *testing.T) {
				who, other := tc.first, tc.second
				if reverse {
					who, other = other, who
				}
				r, a, b := callField(t, who, other)
				p, q := a, b
				if b.Who == ranger || b.Who == attendant && id == 4 {
					p, q = b, a
				}
				g := r.g
				g.Put(q, 0, p.X, 0, p.Z+6)
				x, z := p.X, p.Z
				e := r.appear(modeCome, x+1, z)
				var extra *game.Entity
				switch id {
				case 4:
					g.Put(q, 2, 0, 1.05, -2)
					extra = r.appear(modeRoof, 0, 0)
					g.SetFrame(extra, 2, 0, r.d.train.Frames[1].Roof, 4)
					o := r.appear(modeHang, 0, 0)
					g.SetFrame(o, 3, 1, 1, 0)
				case 8:
					for i := range 4 {
						r.appear(modeCome, x+float32(i+2), z)
					}
				case 11:
					g.SetFrame(e, 0, x+10, 0, z)
					mon(e).Mode, mon(e).Prey, hero(p).Held = modeDrag, p.ID, true
				}
				callStart(r, a)
				g.Now += 4
				callStart(r, b)
				callAnswer(r, a, b)
				if id == 11 && hero(p).Held {
					t.Fatal("existing hold survived")
				}
				if id == 4 && (extra.Frame != 0 || r.mons[2].Frame != 3) {
					t.Fatal("wrong car cleared")
				}
				if id == 7 {
					hero(p).Off = false
					r.look(p.Entity, e.WX, e.WZ)
					r.light()
					if !r.watched(e).lit {
						t.Fatal("fixture needs a direct beam")
					}
					r.monsters(.05)
					if e.Fx != 107 {
						t.Fatal("no freeze")
					}
				}
				if id == 1 || id == 6 {
					g.Put(p, 0, x-6, 0, z)
					extra = r.appear(modeCome, x+5, z)
				}
				r = callLoad(t, r)
				g = r.g
				e = g.Get(e.ID)
				p = g.Players[p.Hero]
				switch id {
				case 1, 6:
					extra = g.Get(extra.ID)
					d := r.duo(id)
					g.Now = r.s.Skills.Until - float64(d.Duration-d.Delay) - .05
					r.callTick(.05)
					if r.s.Skills.Delayed || extra.Fx != 0 || mon(extra).Stun > 0 {
						t.Fatal("early response")
					}
					g.Now += .05
					sent := r.sent
					r.callTick(.05)
					if !r.s.Skills.Delayed || r.sent != sent+1 {
						t.Fatal("missing response")
					}
					r.monsters(.05)
					if id == 1 && (!mon(extra).Back || mon(extra).Stun < 2.9 || e.Fx == 2) || id == 6 && extra.Fx != 2 {
						t.Fatal("response missed old point")
					}
					r = callLoad(t, r)
					sent = r.sent
					r.callTick(.05)
					if r.sent != sent {
						t.Fatal("response replayed after reload")
					}
				case 4:
					if mon(e).Stun < 3 || !mon(e).Back || g.Get(extra.ID).Frame != 0 {
						t.Fatal("steam missed the ground or the roof")
					}
				case 7:
					r.monsters(.05)
					if e.Fx != 107 {
						t.Fatal("freeze lost")
					}
					g.Now += 4
					hero(p).Off = false
					r.look(p.Entity, e.WX, e.WZ)
					r.light()
					r.monsters(.05)
					if e.Fx != 2 {
						t.Fatalf("second freeze or lost call: %d", e.Fx)
					}
				case 8:
					r.monsters(.05)
					n := 0
					for _, o := range r.mons {
						if o.Fx == 108 {
							n++
							if r.turn(o, x, z) > .01 || mon(o).Wind > 0 {
								t.Fatal("did not face the call")
							}
						}
					}
					if n != 4 {
						t.Fatalf("held %d, want four", n)
					}
				case 11:
					if !r.guarded(p) {
						t.Fatal("no protection at a distance")
					}
					g.Now = r.s.Skills.Until
					if r.guarded(p) {
						t.Fatal("guard never ended")
					}
				}
			})
		}
	}
}

func TestCallLimits(t *testing.T) {
	r, p, _ := callField(t, ranger, medic)
	for i := range 5 {
		r.appear(modeCome, p.X+float32(5-i), p.Z)
	}
	callStart(r, p)
	n := 0
	for _, e := range r.mons {
		if e.Fx == 2 {
			n++
		}
	}
	if n != 3 {
		t.Fatalf("first wave %d", n)
	}
}

func TestCallOnSkin(t *testing.T) {
	r, p, _ := callField(t, stoker, attendant)
	r.g.Put(p, 2, 0, 1.05, 0)
	e := r.appear(modeHang, 0, 0)
	r.g.SetFrame(e, 2, 1.2, 1.05, 0)
	callStart(r, p)
	if e.Frame != 0 || mon(e).Mode != modeCome || !mon(e).Back {
		t.Fatal("still on the outside")
	}
}

// A late first hit lasts into the next four seconds even when the link
// itself expires. The second attacker was never in the beam.
func TestCallSeparateBeams(t *testing.T) {
	r, p, q := callField(t, ranger, signal)
	front := r.appear(modeCome, p.X+1, p.Z)
	back := r.appear(modeCome, p.X-1, p.Z)
	callStart(r, p)
	callStart(r, q)
	callAnswer(r, p, q)
	hero(p).Off = false
	r.look(p.Entity, front.WX, front.WZ)
	r.g.Now = r.s.Skills.Until - .1
	r.light()
	r.monsters(.05)
	if front.Fx != 107 || back.Fx != 2 {
		t.Fatalf("first light: %d %d", front.Fx, back.Fx)
	}
	r = callLoad(t, r)
	front, back = r.g.Get(front.ID), r.g.Get(back.ID)
	r.g.Now += 1
	r.monsters(.05)
	if front.Fx != 107 || back.Fx != 0 {
		t.Fatalf("after link: %d %d", front.Fx, back.Fx)
	}
	r.g.Now += 3
	r.monsters(.05)
	if front.Fx != 0 {
		t.Fatal("freeze never ended")
	}
}

func TestCallEchoCrowd(t *testing.T) {
	r, p, q := callField(t, ranger, medic)
	for i := range 3 {
		r.appear(modeCome, p.X+float32(i+1), p.Z)
	}
	callStart(r, p)
	callStart(r, q)
	callAnswer(r, p, q)
	for i := range 4 {
		r.appear(modeCome, p.X+float32(10+i), p.Z)
	}
	r.g.Now += 4
	r.callTick(.05)
	r.monsters(.05)
	n := 0
	for _, e := range r.mons[3:] {
		if e.Fx == 2 {
			n++
		}
	}
	if n != 3 {
		t.Fatalf("echo reached %d late arrivals", n)
	}
}

func TestCallGuard(t *testing.T) {
	r, p, q := callField(t, medic, attendant)
	callStart(r, p)
	callStart(r, q)
	callAnswer(r, p, q)
	hero(p).Down = 20
	e := r.appear(modeCome, p.X+.7, p.Z)
	mon(e).Prey = p.ID
	r.monsters(.05)
	if hero(p).Held || mon(e).Mode == modeDrag {
		t.Fatal("took a protected player")
	}
	r.g.Now = r.s.Skills.Until
	r.monsters(.05)
	if !hero(p).Held || mon(e).Mode != modeDrag {
		t.Fatal("fixture cannot take the unprotected player")
	}
}

func TestCallNoGroundStunFromCar(t *testing.T) {
	r, p, _ := callField(t, attendant, medic)
	x, z := beside(r.g, 2, 0)
	e := r.appear(modeCome, x, z)
	r.g.Put(p, 2, 0, 1.05, 0)
	mon(e).Wind = 1
	callStart(r, p)
	if mon(e).Wind != 1 || mon(e).Stun != 0 {
		t.Fatal("aboard should only secure the car")
	}
}

func TestCallMovingEcho(t *testing.T) {
	r, p, q := callField(t, ranger, medic)
	g := r.g
	g.Put(p, 2, 0, 1.05, 1)
	callStart(r, p)
	g.Put(p, 3, 0, 1.05, -3)
	g.Put(q, 3, 0, 1.05, 0)
	callStart(r, q)
	callAnswer(r, p, q)
	g.Now += 4
	for i := range g.Cars {
		g.Pose[i+1] = g.CarPose(i, g.Train.S+40)
	}
	e := r.appear(modeIn, 0, 0)
	g.SetFrame(e, 2, 0, 1.05, 3)
	r.callTick(.05)
	r.monsters(.05)
	if e.Fx != 2 || e.Frame != 2 || e.Z >= 3 || e.Z < 2.8 {
		t.Fatalf("missed moving source: fx %d, frame %d, z %.2f", e.Fx, e.Frame, e.Z)
	}
}

func TestCallOnlyOrdinary(t *testing.T) {
	r, p, _ := callField(t, ranger, medic)
	e := r.appear(modeCome, p.X, p.Z)
	e.Type = r.d.tMonster + 1
	mon(e).Wind = 1
	callStart(r, p)
	if e.Fx != 0 || mon(e).Wind != 1 {
		t.Fatal("called a different kind of actor")
	}
}

func TestCallFade(t *testing.T) {
	r, p, _ := callField(t, ranger, medic)
	e := r.appear(modeCome, p.X, p.Z)
	callStart(r, p)
	r.become(e, modeFade)
	r.callTick(.05)
	r.monsters(.05)
	if e.Fx != 0 {
		t.Fatal("the effect remained on a fading attacker")
	}
}
