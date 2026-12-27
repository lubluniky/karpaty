package rules

import (
	"math"
	"testing"

	"karpaty/internal/proto"
)

var testDef = inspectorDef{Lead: 12, Door: 3, Check: 6, Pause: 1.6, Speed: 0.9, In: 8, Out: 12, Gap: 0.25, Quiet: 1.5, Eye: 1.15, Face: 2.15, From: -4, To: 4, Beside: 0.45}

// desk is two on one bench with their eyes down, and a clock.
type desk struct {
	n    inspector
	d    inspectorDef
	who  []seen
	now  float64
	mute [2]bool // no moves come
	each func(k *desk)
	got  []did
	at   []float64
}

const testRow = 1.8

func newDesk(heroes int) *desk {
	k := &desk{d: testDef}
	k.n.begin(&k.d)
	for i := range heroes {
		s := seen{here: true, seat: 7, ticket: true, frame: 2, eye: [3]float32{-0.51 - 0.42*float32(i), 2.2, 1.35}}
		k.who = append(k.who, s)
		k.down(i)
	}
	return k
}

// aim is what the client sends: angles of 1.4 degrees.
func (k *desk) aim(i int, yaw, pitch float32) {
	k.who[i].yaw, k.who[i].pitch = proto.UnQA(proto.QA(yaw)), proto.UnQA(proto.QA(pitch))
}
func (k *desk) down(i int) { k.aim(i, 0, -0.8) }

// stare looks at his face, off by so many degrees to the side.
func (k *desk) stare(i int, off float32) {
	f, e := k.n.face(&k.d, 1.05), k.who[i].eye
	dx, dy, dz := f[0]-e[0], f[1]-e[1], f[2]-e[2]
	k.aim(i, float32(math.Atan2(float64(dx), float64(dz))), float32(math.Atan2(float64(dy), float64(hyp(dx, dz))))+off*math.Pi/180)
}

func (k *desk) tick() did {
	const dt = 0.05
	k.now += dt
	for i := range k.who {
		if !k.mute[i] {
			k.who[i].moves++
		}
	}
	if k.each != nil {
		k.each(k)
	}
	x := k.n.step(&k.d, k.who, testRow, 1.05, k.now, dt)
	if x.what != didNothing {
		k.got, k.at = append(k.got, x), append(k.at, k.now)
	}
	return x
}

func (k *desk) run(sec float64) {
	for end := k.now + sec - 1e-6; k.now < end; {
		k.tick()
	}
}

func (k *desk) until(t *testing.T, what int) did {
	t.Helper()
	for end := k.now + 90; k.now < end; {
		if x := k.tick(); x.what == what {
			return x
		}
	}
	t.Fatalf("%d did not come: phase %d, %v", what, k.n.Phase, k.got)
	return did{}
}

func (k *desk) checking(t *testing.T) {
	t.Helper()
	for end := k.now + 90; k.n.Phase != inCheck; k.tick() {
		if k.now > end {
			t.Fatalf("he did not come to the row: %v", k.got)
		}
	}
}

func (k *desk) count(what int) (n int) {
	for _, x := range k.got {
		if x.what == what {
			n++
		}
	}
	return
}

func TestInspectorPasses(t *testing.T) {
	for heroes := 1; heroes <= 2; heroes++ {
		k := newDesk(heroes)
		k.until(t, didCome)
		if k.now < 11.99 {
			t.Fatalf("he came after %.1f s", k.now)
		}
		k.until(t, didDone)
		if k.count(didWarn)+k.count(didHit) != 0 || k.count(didPass) != 1 {
			t.Fatalf("%d heroes: %v", heroes, k.got)
		}
		t.Logf("%d heroes: %.1f s", heroes, k.now)
	}
}

// The first step waits for the one who still loads.
func TestInspectorWaitsForBoth(t *testing.T) {
	k := newDesk(2)
	k.who[1].here = false
	k.run(30)
	k.who[1].here = true
	from := k.now
	if k.until(t, didCome); k.now-from < 11.99 {
		t.Fatalf("only %.3f s for the second", k.now-from)
	}
}

func TestInspectorLook(t *testing.T) {
	for _, c := range []struct {
		name string
		look float64 // seconds of it
		off  float32
		warn int
		hit  int
	}{
		{"a glance", 0.3, 0, 1, 0},
		{"eyes down after the warning", 1.4, 0, 1, 0},
		{"a stare", 2.5, 0, 1, 1},
		{"at his coat", 6, -25, 0, 0},
		{"past the cap", 6, 11, 0, 0},
	} {
		t.Run(c.name, func(t *testing.T) {
			k := newDesk(2)
			k.checking(t)
			from := k.now
			k.each = func(k *desk) {
				if k.now-from < c.look && k.n.Phase == inCheck {
					k.stare(1, c.off)
				} else {
					k.down(1)
				}
			}
			k.run(4)
			if k.count(didWarn) != c.warn || k.count(didHit) != c.hit {
				t.Fatalf("%v", k.got)
			}
			if c.hit > 0 {
				w, h := 0.0, 0.0
				for i, x := range k.got {
					if x.what == didWarn {
						w = k.at[i]
					} else if x.what == didHit {
						h = k.at[i]
						if x.who != 1 || x.why != faultLook {
							t.Fatalf("%+v", x)
						}
					}
				}
				if h-w < 1.55 || h-w > 1.75 {
					t.Fatalf("%.2f s from the warning to the blow", h-w)
				}
			}
			if k.until(t, didDone); k.count(didHit) != c.hit {
				t.Fatalf("one mistake, %v", k.got)
			}
		})
	}
}

// In at 8 degrees, out at 12: a hand that shakes at the border does not make him nod.
func TestInspectorCone(t *testing.T) {
	k := newDesk(2)
	k.checking(t)
	k.stare(0, 0)
	k.tick()
	k.stare(0, 9.5)
	k.run(0.5)
	if !k.n.gazes[0].in || k.count(didWarn) != 1 || k.count(didCalm) != 0 {
		t.Fatalf("9.5 degrees after a look is still a look: %v", k.got)
	}
	k.stare(0, 15)
	k.tick()
	k.stare(0, 10)
	k.run(3)
	if k.count(didWarn) != 1 || k.count(didCalm) != 1 || k.count(didHit) != 0 {
		t.Fatalf("10 degrees is not yet a look: %v", k.got)
	}
}

func TestInspectorSeatAndTicket(t *testing.T) {
	for _, c := range []struct {
		name  string
		why   int
		wrong func(s *seen)
	}{
		{"stands", faultSeat, func(s *seen) { s.seat = 0 }},
		{"another bench", faultSeat, func(s *seen) { s.seat = 8 }},
		{"no ticket", faultTicket, func(s *seen) { s.ticket = false }},
	} {
		for _, late := range []float64{0.6, 99} { // put right in time, or not at all
			k := newDesk(2)
			good := k.who[1]
			c.wrong(&k.who[1])
			if x := k.until(t, didWarn); x.who != 1 || x.why != c.why {
				t.Fatalf("%s: %+v", c.name, x)
			}
			k.run(min(late, 1.5))
			if k.count(didHit) != 0 {
				t.Fatalf("%s: too soon", c.name)
			}
			if late < 9 {
				k.who[1].seat, k.who[1].ticket = good.seat, good.ticket
				if k.until(t, didPass); k.count(didHit) != 0 {
					t.Fatalf("%s: %v", c.name, k.got)
				}
				continue
			}
			if x := k.until(t, didHit); x.who != 1 || x.why != c.why {
				t.Fatalf("%s: %+v", c.name, x)
			}
			from := k.now
			k.who[1].seat, k.who[1].ticket = good.seat, good.ticket
			if k.until(t, didCome); k.now-from < 11.99 {
				t.Fatalf("%s: he is back after %.1f s", c.name, k.now-from)
			}
			if k.until(t, didDone); k.count(didHit) != 1 {
				t.Fatalf("%s: %v", c.name, k.got)
			}
		}
	}
}

// A person needs half a second for each thing: sit, show the ticket, lower the eyes.
func TestInspectorThreeInARow(t *testing.T) {
	k := newDesk(2)
	k.who[1].seat, k.who[1].ticket = 0, false
	k.checking(t)
	from := k.now
	k.each = func(k *desk) {
		k.who[1].seat, k.who[1].ticket = 0, false
		if k.now-from > 0.6 {
			k.who[1].seat = 7
		}
		if k.now-from > 1.2 {
			k.who[1].ticket = true
		}
		if k.stare(1, 0); k.now-from > 1.8 || k.n.Phase != inCheck {
			k.down(1)
		}
	}
	if k.until(t, didPass); k.count(didHit) != 0 || k.count(didWarn) != 3 {
		t.Fatalf("%v", k.got)
	}
}

// Whoever looks while he is busy with the other gets a warning of their own.
func TestInspectorNoSilentBlow(t *testing.T) {
	k := newDesk(2)
	k.who[0].ticket = false
	k.checking(t)
	k.stare(1, 0)
	k.run(1.4)
	k.who[0].ticket = true
	if x := k.until(t, didWarn); x.who != 1 || x.why != faultLook {
		t.Fatalf("%+v", x)
	}
	if k.run(1.4); k.count(didHit) != 0 {
		t.Fatalf("%v", k.got)
	}
}

// Lost packets: the silence is not a look, and the warning is given again.
func TestInspectorLostPackets(t *testing.T) {
	k := newDesk(2)
	k.checking(t)
	k.stare(1, 0)
	k.run(1.2)
	k.mute[1] = true
	k.run(5)
	if k.count(didHit) != 0 || k.n.Phase != inCheck || !k.n.stopped {
		t.Fatalf("silence: %v", k.got)
	}
	k.mute[1] = false
	k.run(1.4)
	if k.count(didHit) != 0 || k.count(didWarn) != 2 {
		t.Fatalf("after the silence: %v", k.got)
	}
	if k.run(0.5); k.count(didHit) != 1 {
		t.Fatalf("he forgave a stare: %v", k.got)
	}

	// Every third move comes: 150 ms between them is a stream still.
	k = newDesk(2)
	k.checking(t)
	k.stare(1, 0)
	n := 0
	k.each = func(k *desk) {
		n++
		k.mute[1] = n%3 != 0
	}
	if k.run(2.2); k.count(didHit) != 1 {
		t.Fatalf("150 ms: %v", k.got)
	}
}

// The line breaks in the middle: neither passed nor failed, and all of it again.
func TestInspectorDisconnect(t *testing.T) {
	k := newDesk(2)
	k.checking(t)
	k.stare(1, 0)
	k.run(1.3)
	k.who[1].here = false
	k.down(1)
	k.run(40)
	if k.count(didHit)+k.count(didPass) != 0 || k.count(didLeave) != 1 || k.n.Phase != inWait {
		t.Fatalf("phase %d: %v", k.n.Phase, k.got)
	}
	k.who[1].here, k.who[1].epoch = true, 1
	from := k.now
	if k.until(t, didCome); k.now-from < 11.99 {
		t.Fatalf("only %.3f s after coming back", k.now-from)
	}
	if k.until(t, didDone); k.count(didHit) != 0 {
		t.Fatalf("%v", k.got)
	}
}

// The server moved them or they changed cars: what was counted is gone.
func TestInspectorNewFrame(t *testing.T) {
	for _, change := range []func(s *seen){func(s *seen) { s.epoch++ }, func(s *seen) { s.frame = 3 }} {
		k := newDesk(2)
		k.checking(t)
		k.stare(1, 0)
		k.run(1.4)
		change(&k.who[1])
		k.run(1.4)
		if k.count(didHit) != 0 || k.count(didWarn) != 2 {
			t.Fatalf("%v", k.got)
		}
	}
}

// Every blow makes the next check shorter, down to the least; a lost connection does not.
func TestInspectorMercy(t *testing.T) {
	for _, c := range []struct {
		blows int
		want  float64
	}{{0, 6}, {1, 4.8}, {2, 3.6}, {3, 2.8}, {9, 2.8}} {
		k := newDesk(2)
		k.d.Mercy, k.d.Least = 1.2, 2.8
		k.n.Tries, k.n.Blows = 5, c.blows
		k.n.begin(&k.d)
		for k.n.Phase != inCheck {
			k.tick()
		}
		from := k.now
		k.until(t, didPass)
		if l := k.now - from; math.Abs(l-c.want) > 0.11 {
			t.Errorf("after %d blows he looks for %.2f s, not %.1f", c.blows, l, c.want)
		}
	}
	k := newDesk(2)
	for k.n.Phase != inCheck {
		k.tick()
	}
	k.who[0].here = false
	k.until(t, didLeave)
	if k.n.Tries != 1 || k.n.Blows != 0 {
		t.Errorf("one was gone: %d tries, %d blows", k.n.Tries, k.n.Blows)
	}
	k.who[0].here, k.who[0].ticket = true, false
	k.until(t, didHit)
	if k.n.Tries != 2 || k.n.Blows != 1 {
		t.Errorf("a blow: %d tries, %d blows", k.n.Tries, k.n.Blows)
	}
	z := k.n.z
	k.run(ctlHold - 0.1)
	if k.n.Phase != inHit || k.n.struck != 0 || k.n.z != z {
		t.Errorf("he does not stay over the one he hit: phase %d, hero %d, %.2f m", k.n.Phase, k.n.struck, k.n.z-z)
	}
	k.run(0.1 + ctlTurn - 0.1)
	if k.n.Phase != inBack || k.n.z != z {
		t.Errorf("he does not turn before he goes: phase %d, %.2f m", k.n.Phase, k.n.z-z)
	}
}

// After two blows he waits longer, for one check only.
func TestInspectorPatience(t *testing.T) {
	for blows, want := range []float64{1.6, 1.6, 3.2, 1.6, 1.6} {
		for _, why := range []int{faultSeat, faultTicket, faultLook} {
			k := newDesk(2)
			k.d.Patience, k.n.Blows = 3.2, blows
			for k.n.Phase != inCheck {
				k.tick()
			}
			switch why {
			case faultSeat:
				k.who[0].seat = 0
			case faultTicket:
				k.who[0].ticket = false
			case faultLook:
				k.stare(0, 0)
			}
			k.until(t, didWarn)
			from := k.now
			if x := k.until(t, didHit); x.why != why || x.who != 0 {
				t.Fatalf("hit %+v, not for %d", x, why)
			}
			if l := k.now - from; math.Abs(l-want) > 0.06 {
				t.Errorf("after %d blows, fault %d: he waited %.2f s, not %.1f", blows, why, l, want)
			}
		}
	}
}
