package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

const benchFar, benchNear = 0.93, 0.51 // from the middle of the car: by the window, by the aisle

// bench: they sit down on it, side by side with the friend, or get up from it.
func (r *Rules) bench(p *game.Player, e *game.Entity) {
	h := hero(p)
	if h.Seat == e.ID {
		h.Seat = 0
		r.putIn(p, e.Frame, 0, e.Z, p.Yaw)
		return
	}
	for _, o := range r.mons {
		if o.Frame == e.Frame && hyp(o.X-e.X, o.Z-e.Z) < 0.6 {
			r.fail(p, "taken")
			return
		}
	}
	place := uint16(p.Hero & 1)
	if m := r.mate(p); m != nil && hero(m).Seat == e.ID {
		place = 1 - m.Value&1
	}
	r.touched(e.Type, p)
	h.hands, h.Seat, h.sat, p.Value = hands{}, e.ID, r.g.Now, place
	r.putIn(p, e.Frame, placeX(e, place), e.Z, e.Yaw)
	r.emit(ev{what: proto.WhatClick, src: p.ID, dst: e.ID, at: e})
}

func placeX(e *game.Entity, place uint16) float32 {
	x := float32(benchFar)
	if place == 1 {
		x = benchNear
	}
	if e.X < 0 {
		x = -x
	}
	return x
}

func (r *Rules) putIn(p *game.Player, frame uint8, x, z, yaw float32) {
	p.Yaw = yaw
	r.g.Put(p, frame, x, r.d.train.Frames[frame-1].Floor, z)
	h := hero(p)
	h.frame, h.px, h.pz = p.Frame, p.X, p.Z
}

// sitting: who walks away does not sit any more. The bench is their target: by it the client lowers the eyes.
func (r *Rules) sitting() {
	for _, p := range r.g.Players {
		h := hero(p)
		if h.Seat == 0 {
			continue
		}
		e := r.g.Get(h.Seat)
		if e == nil || p.Frame != e.Frame || hyp(p.X-placeX(e, p.Value), p.Z-e.Z) > 0.35 {
			h.Seat = 0
			continue
		}
		p.Target = e.ID
	}
}

// third is one more in the dark glass: once in a game, for one who sits alone and looks at it.
type third struct {
	After      string       // this was already
	Sec, Wait  float32      // how long he stands there; how long the client waits for the eyes
	Sat, Apart float32      // seconds on the bench; how far the friend is
	Turn       float32      // the eyes to the middle of the glass
	Gap        float64      // seconds from a figure behind a window and to it
	S          [][2]float32 // only on these parts of the way
}

func (r *Rules) thirds() {
	d, now := &r.ch.Third, r.g.Now
	if d.Sec <= 0 || r.s.Fired["third"] || !r.s.Fired[d.After] || !r.moving() || now < r.s.Air.Free+5 || now < r.s.Air.Figure+d.Gap && r.s.Air.Figure > 0 ||
		r.hush() || r.boarding() || r.count.attackers > 0 || len(r.s.Air.Queue) > 0 {
		return
	}
	on := false
	for _, s := range d.S {
		on = on || r.s.Engine.S >= s[0] && r.s.Engine.S <= s[1]
	}
	if !on {
		return
	}
	for _, e := range r.mons {
		if e.Frame != 0 && mon(e).Mode != modeFade { // nobody else is on the train
			return
		}
	}
	for _, p := range r.g.Players {
		h := hero(p)
		if h.Seat == 0 || p.Frame != 2 || !r.up(p) || now < h.sat+float64(d.Sat) {
			continue
		}
		if m := r.mate(p); m != nil && m.Frame == p.Frame && between(m.Entity, p.Entity) < d.Apart {
			continue
		}
		e := r.g.Get(h.Seat)
		w := r.across(e)
		if w == nil || w.State != 0 || fixed(w).Boards != 0 || r.turn(p.Entity, w.WX, w.WZ) > d.Turn || !r.allLit(p.Frame) {
			continue
		}
		r.s.Fired["third"] = true
		r.s.Air.Third, r.s.Air.Free = now, now+float64(d.Sec)
		r.g.Note(p, "third", map[string]any{"frame": w.Frame, "window": fixed(w).Place, "sec": d.Sec, "wait": d.Wait})
		r.log("third", p)
		return
	}
}

// across is the window a bench looks at.
func (r *Rules) across(e *game.Entity) *game.Entity {
	if e == nil {
		return nil
	}
	z := e.Z + 0.7*float32(math.Cos(float64(e.Yaw)))
	for _, w := range r.wins {
		if w.Frame == e.Frame && (w.X < 0) == (e.X < 0) && abs32(w.Z-z) < 0.3 {
			return w
		}
	}
	return nil
}

// allLit: all the lamps of a car are on.
func (r *Rules) allLit(frame uint8) bool {
	n := 0
	for _, e := range r.fix[frame] {
		if e.Type == r.d.lamp {
			if n++; e.State&buildOn == 0 {
				return false
			}
		}
	}
	return n > 0
}
