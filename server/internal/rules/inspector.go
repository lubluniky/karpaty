package rules

import "math"

// The Controller checks one thing: whether the two are together. Sit side by side, hold the
// ticket, do not look him in the face. Here is the rule alone: no world and no network, only
// what is seen of the heroes every tick. ch3.go gives it eyes and a body.

// inspectorDef is in the chapter: data/chapters/ch3.json, inspector.
type inspectorDef struct {
	Lead       float32 // seconds before his first step, from when both are in the car and hear us
	Door       float32 // he stands in the door
	Check      float32 // and by the row
	Mercy      float32 // so much shorter after every blow
	Least      float32 // but never shorter than this
	Pause      float32 // from a warning to the blow
	Patience   float32 // instead of Pause, once, after two blows: let them see what is wrong
	PauseMouse float32 // the same with a mouse: waits for the client to say what it is played with
	Speed      float32
	In, Out    float32 // degrees from the middle of the screen to his face: the look begins, ends
	Gap        float32 // seconds without a move after which nothing is known of a look
	Quiet      float32 // the same for one who stands: the client reports once a second then
	Eye        float32 // of one who sits, above the floor
	Face       float32 // of him, above the floor
	From       float32 // the door he comes from and the one he leaves by, z in the car
	To         float32
	Beside     float32 // how far in front of the bench he stops
}

// seen is a hero at one tick, everything in the frame of the car: a turn of the train is not a look.
type seen struct {
	here   bool // online, loaded, on their feet or on the bench, in this car
	seat   uint16
	ticket bool
	moves  uint32 // grows with every move that came
	epoch  uint8  // the server moved them itself
	frame  uint8
	eye    [3]float32
	yaw    float32
	pitch  float32
}

// gaze follows the look of one hero by the moves that came, never by the time between them.
type gaze struct {
	known  bool
	moves  uint32
	epoch  uint8
	frame  uint8
	at     float64
	in     bool
	held   float32 // seconds of an unbroken look
	serial int     // grows with every new look
}

// feed takes what came this tick. gap is how long the stream may be silent.
func (g *gaze) feed(s *seen, face [3]float32, d *inspectorDef, now float64) {
	if !g.known || s.epoch != g.epoch || s.frame != g.frame {
		*g = gaze{known: true, moves: s.moves, epoch: s.epoch, frame: s.frame, at: now, serial: g.serial}
		return
	}
	dt := float32(now - g.at)
	if dt > d.Gap+1e-4 {
		g.in, g.held = false, 0
	}
	if s.moves == g.moves {
		return
	}
	g.moves, g.at = s.moves, now
	cone := d.In
	if g.in {
		cone = d.Out
	}
	switch a := offAxis(s, face); {
	case a > cone:
		g.in, g.held = false, 0
	case g.in:
		g.held += dt
	default:
		g.in, g.held = true, 0
		g.serial++
	}
}

// offAxis is the angle in degrees between the middle of the screen and his face.
func offAxis(s *seen, face [3]float32) float32 {
	dx, dy, dz := float64(face[0]-s.eye[0]), float64(face[1]-s.eye[1]), float64(face[2]-s.eye[2])
	l := math.Sqrt(dx*dx + dy*dy + dz*dz)
	if l < 1e-3 {
		return 0
	}
	sy, cy := math.Sincos(float64(s.yaw))
	sp, cp := math.Sincos(float64(s.pitch))
	return float32(math.Acos(max(-1, min(1, (dx*sy*cp+dy*sp+dz*cy*cp)/l))) * 180 / math.Pi)
}

const (
	inWait = iota // nobody is there yet
	inDoor
	inWalk
	inCheck
	inPass
	inBack // to his door again
	inDone
	inHit // the blow has landed, he stays over the one he hit
)

const (
	ctlHold = 0.7 // s after the blow: the hand goes through
	ctlTurn = 0.4 // s to turn to the door
)

const (
	faultNone = iota
	faultSeat
	faultTicket
	faultLook
)

// what he did this tick
const (
	didNothing = iota
	didCome    // he is in the door
	didWarn    // the clicks stop, the head turns to hero who
	didCalm    // it was put right, he goes on
	didHit     // hero who
	didPass    // both are together
	didLeave   // back behind the door, everything from the beginning
	didDone    // he is out of the car
)

type did struct{ what, who, why int }

// inspector is saved with the chapter: a check that was cut short begins anew.
type inspector struct {
	Phase int
	Tries int // how many times he went away with nothing
	Blows int // and how many of them with a blow

	z       float32
	t       float32
	fault   did
	struck  int     // the hero of the last blow
	left    float32 // the look when the warning came
	serial  int
	gazes   [2]gaze
	sat     [2]uint16
	since   [2]float64
	stopped bool // the stream is broken, he stands and waits
}

func (n *inspector) begin(d *inspectorDef) {
	*n = inspector{Phase: inWait, Tries: n.Tries, Blows: n.Blows, z: d.From}
}

// pause is how long he waits from a warning to the blow.
func (n *inspector) pause(d *inspectorDef) float32 {
	if n.Blows == 2 {
		return max(d.Pause, d.Patience)
	}
	return d.Pause
}

// away: he is not in the car.
func (n *inspector) away() bool { return n.Phase == inWait || n.Phase == inDone }

func (n *inspector) leave() did {
	n.Phase, n.t, n.fault, n.stopped = inBack, 0, did{}, false
	n.Tries++
	return did{what: didLeave}
}

// face is where he looks from, bent under the ceiling.
func (n *inspector) face(d *inspectorDef, floor float32) [3]float32 {
	return [3]float32{0, floor + d.Face, n.z}
}

// step is one tick. row is z where he has to stop, floor is of the car.
func (n *inspector) step(d *inspectorDef, who []seen, row, floor float32, now float64, dt float32) did {
	here := len(who) > 0
	for i := range who {
		s := &who[i]
		here = here && s.here
		if s.seat != n.sat[i] {
			n.sat[i], n.since[i] = s.seat, now
		}
		n.gazes[i].feed(s, n.face(d, floor), d, now)
	}
	n.t += dt
	walk := func(to float32) bool {
		l := to - n.z
		if s := d.Speed * dt; abs32(l) > s {
			n.z += float32(math.Copysign(float64(s), float64(l)))
			return false
		}
		n.z = to
		return true
	}
	if !here && (n.Phase == inDoor || n.Phase == inWalk || n.Phase == inCheck) {
		return n.leave() // one is gone: neither a success nor a failure
	}
	switch n.Phase {
	case inWait:
		if n.z = d.From; !here {
			n.t = 0
		} else if n.t >= d.Lead {
			n.Phase, n.t = inDoor, 0
			return did{what: didCome}
		}
	case inDoor:
		if n.t >= d.Door {
			n.Phase, n.t = inWalk, 0
		}
	case inWalk:
		if walk(row) {
			n.Phase, n.t = inCheck, 0
		}
	case inCheck:
		return n.check(d, who, now, dt)
	case inPass:
		if walk(d.To) {
			n.Phase, n.t = inDone, 0
			return did{what: didDone}
		}
	case inHit:
		if n.t >= ctlHold {
			n.Phase, n.t = inBack, 0
		}
	case inBack:
		if n.t >= ctlTurn && walk(d.From) {
			n.Phase, n.t = inWait, 0
		}
	}
	return did{}
}

// check: t is how long everything was right.
func (n *inspector) check(d *inspectorDef, who []seen, now float64, dt float32) did {
	n.t -= dt
	n.stopped = false
	for i := range who {
		gap := d.Quiet
		if who[i].seat != 0 {
			gap = d.Gap
		}
		n.stopped = n.stopped || float32(now-n.gazes[i].at) > gap+1e-4
	}
	if n.stopped { // they do not see what he does: the warning will be given again
		n.fault = did{}
		return did{}
	}
	f := n.wrong(who)
	if f.why == faultNone {
		if n.fault.why != faultNone {
			n.fault = did{}
			return did{what: didCalm}
		}
		if n.t += dt; n.t >= max(d.Check-d.Mercy*float32(n.Blows), min(d.Least, d.Check)) {
			n.Phase, n.t = inPass, 0
			return did{what: didPass}
		}
		return did{}
	}
	g := &n.gazes[f.who]
	if f.why != n.fault.why || f.who != n.fault.who || f.why == faultLook && g.serial != n.serial {
		n.fault, n.left, n.serial = f, 0, g.serial
		if f.why == faultLook {
			n.left = g.held
		}
		return did{didWarn, f.who, f.why}
	}
	if f.why == faultLook {
		if g.held-n.left < n.pause(d)-1e-4 {
			return did{}
		}
	} else if n.left += dt; n.left < n.pause(d)-1e-4 {
		return did{}
	}
	n.leave()
	n.Phase, n.struck = inHit, f.who
	n.Blows++
	return did{didHit, f.who, f.why}
}

// wrong finds one thing that is not as it should be; what he has already shown goes first.
func (n *inspector) wrong(who []seen) did {
	of := func(i int) int {
		switch s := &who[i]; {
		case s.seat == 0:
			return faultSeat
		case len(who) == 2 && who[1-i].seat != 0 && who[1-i].seat != s.seat && n.since[i] >= n.since[1-i] && (i == 1 || n.since[i] > n.since[1-i]):
			return faultSeat // apart: the one who sat down last
		case !s.ticket:
			return faultTicket
		case n.gazes[i].in:
			return faultLook
		}
		return faultNone
	}
	if f := n.fault; f.why != faultNone && f.who < len(who) && of(f.who) == f.why {
		return f
	}
	for i := range who {
		if w := of(i); w != faultNone {
			return did{who: i, why: w}
		}
	}
	return did{}
}
