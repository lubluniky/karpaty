package rules

import (
	"fmt"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func lateStation(t *testing.T, id uint8) *Rules {
	t.Helper()
	r, a, b := nightPair(t, 22, 2)
	r.g.Travel(3)
	if err := r.g.Advance(); err != nil {
		t.Fatal(err)
	}
	a.Loading, b.Loading = false, false
	r.dealNight()
	r.s.Deck.Plan[2] = [2]uint8{id}
	r.s.Stop, r.s.Phase = 1, proto.PhaseStop
	r.s.Engine.S, r.s.Engine.Pressure = r.ch.Track.Stops[1].S, 70
	r.s.Ch3.Shown = true
	for _, p := range r.g.Players {
		r.g.Put(p, 3, 0, 1.05, 0)
		hero(p).Warmth = 40
	}
	return r
}

// The isolated clock excludes the return grace tested by TestLateReturn.
func lateResume(r *Rules) {
	for _, p := range r.g.Players {
		if h := hero(p); h.Gone {
			r.comeBack(p, h)
			h.back = 0
		}
	}
}

func lateSteps(r *Rules, n int) {
	for range n {
		r.g.Now += 1.0 / game.Rate
		r.light()
		r.lateTick(1.0 / game.Rate)
	}
}

// Approach the real prop from a walkable spot, not from inside its mesh.
func lateApproach(t *testing.T, r *Rules, p *game.Player, e *game.Entity, near, far float32) {
	t.Helper()
	for i := -12; i <= 12; i++ {
		for j := -12; j <= 12; j++ {
			dx, dz := float32(i)/2, float32(j)/2
			x, z := e.X+dx, e.Z+dz
			if d := hyp(dx, dz); d < near || d > far || !r.g.Walkable(x, z) {
				continue
			}
			r.g.Put(p, 0, x, r.g.Floor(x, z), z)
			r.look(p.Entity, e.WX, e.WZ)
			hero(p).Off = false
			r.light()
			if r.eventLight(0, e, far) {
				return
			}
		}
	}
	t.Fatalf("no visible approach to %s", r.nameOf(e))
}

func TestLateStation(t *testing.T) {
	for id := uint8(9); id <= 12; id++ {
		for _, won := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/win=%v", id, won), func(t *testing.T) {
				r := lateStation(t, id)
				logs := map[string]int{}
				log := func(key string, _ *game.Player) { logs[key]++ }
				r.Log = log
				a, b := r.g.Players[0], r.g.Players[1]
				r.s.Ch3.Shown = false
				lateSteps(r, 1)
				r.s.Ch3.Shown = true
				r.s.Air.Free = r.g.Now + 1
				lateSteps(r, 1)
				if s := r.s.Deck.Scene[id]; id == 9 && s.Seen || id != 9 && (!s.Seen || !s.Pending) {
					t.Fatal("station mark must defer the invitation during speech")
				}
				r.s.Air.Free = 0
				if id == 9 {
					lateSteps(r, 4*game.Rate)
					if r.s.Deck.Scene[id].Seen {
						t.Fatal("keys rang before approaching")
					}
					lateApproach(t, r, a, r.prop("guard_keys"), 4, 6)
				}
				lateSteps(r, 1)
				s := r.s.Deck.Scene[id]
				fx := 27 + id
				e, f := r.g.Get(s.A), r.g.Get(s.B)
				if !s.Seen || e == nil || e.Fx != fx || (id == 10 || id == 12) && (f == nil || f.Fx != fx) {
					t.Fatalf("missing signal %d: %+v", fx, s)
				}
				before := count(a.Self.Slots, r.d.events.bandage)
				switch id {
				case 9:
					r.g.Put(a, 2, 0, 1.05, 0)
				case 10:
					lateApproach(t, r, a, f, 1, 6)
					r.g.Put(b, 1, 0, 1.05, -2)
				case 11:
					for _, p := range r.g.Players {
						r.g.Put(p, 2, 0, 1.05, e.Z)
					}
					hero(a).speed = 1
					lateSteps(r, game.Rate)
					hero(a).speed = 0
				case 12:
					lateApproach(t, r, a, f, 1, 3)
					nightAim(r, b, e)
				}
				ticks := map[uint8]int{9: 60, 10: 40, 11: 80, 12: 30}[id]
				lateSteps(r, ticks/2)
				a.Paused = true
				lateSteps(r, ticks)
				a.Paused = false
				if r.s.Deck.Scene[id].Done || e.Fx == fx {
					t.Fatal("active in pause")
				}
				r = nightReload(t, r)
				lateResume(r)
				r.Log = log
				lateSteps(r, ticks/2-1)
				if r.s.Deck.Scene[id].Done || r.g.Get(s.A).Fx != fx {
					t.Fatal("progress or effect lost on load")
				}
				if !won {
					r.s.Ch3.Taken = true
				}
				sent := r.sent
				lateSteps(r, 1)
				events := 0
				if won {
					events++ // click on the fitting
					if id == 11 {
						events++
					} // warm hands
					if id == 12 {
						events++ // pickup
					}
				}
				if r.sent-sent != events {
					t.Fatalf("station response: %d events, want %d", r.sent-sent, events)
				}
				resolved := r.g.Now
				check := func() {
					t.Helper()
					out := r.s.Deck.Scene[id]
					if !out.Done || out.Won != won || r.g.Get(s.A).Fx == fx || f != nil && r.g.Get(s.B).Fx == fx {
						t.Fatalf("wrong outcome %+v", out)
					}
					if (r.s.Night.Rest > 0) != (won && id == 9) || won && id == 9 && r.s.Night.Rest-resolved < 17.99 {
						t.Fatal("wrong rest")
					}
					pressure, warm, bandages := float32(70), float32(40), before
					if won {
						switch id {
						case 10:
							pressure += 6
						case 11:
							warm += 25
						case 12:
							bandages++
						}
					}
					if r.s.Engine.Pressure != pressure || hero(r.g.Players[0]).Warmth != warm || hero(r.g.Players[1]).Warmth != warm || count(r.g.Players[0].Self.Slots, r.d.events.bandage) != bandages {
						t.Fatalf("incorrect reward %g %g %d", r.s.Engine.Pressure, hero(r.g.Players[0]).Warmth, count(r.g.Players[0].Self.Slots, r.d.events.bandage))
					}
				}
				check()
				r = nightReload(t, r)
				lateResume(r)
				r.Log = log
				prior := r.s.Night.Rest
				lateSteps(r, 2*ticks)
				if r.s.Night.Rest != prior {
					t.Fatal("rest granted twice")
				}
				key := "lost"
				if won {
					key = "won"
				}
				if logs[fmt.Sprintf("night:seen:%d", id)] != 1 || logs[fmt.Sprintf("night:%s:%d", key, id)] != 1 {
					t.Fatal(logs)
				}
				check()
			})
		}
	}
}

func TestLateReturn(t *testing.T) {
	r := lateStation(t, 11)
	lateSteps(r, 1)
	e := r.g.Get(r.s.Deck.Scene[11].A)
	for _, p := range r.g.Players {
		r.g.Put(p, 2, 0, 1.05, e.Z)
	}
	lateSteps(r, 4*game.Rate-1)
	s := r.s.Deck.Scene[11]
	y := nightReload(t, r)
	lateSteps(y, 1)
	if y.s.Deck.Scene[11] != s {
		t.Fatal("completion on the Join tick")
	}
	for _, p := range y.g.Players {
		y.comeBack(p, hero(p))
	}
	lateSteps(y, 1)
	if y.s.Deck.Scene[11] != s {
		t.Fatal("completion in return grace")
	}
}
