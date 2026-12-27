package rules

import (
	"math"
	"slices"
	"strconv"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// What one reads, looks at and hears alone: data/dialogs/notes.json, hear.json, passenger.json.

type noteBook struct {
	Notes []struct {
		ID, Point, Key, Title string
		Chapter               int
	}
	Looks []struct {
		At   string
		Keys []string
		Solo bool
	}
	Finds struct {
		Suitcase []string
		Half     string
	}
	Places []struct {
		Chapter              int
		Point, Key, Personal string
	}
}

// dress puts the notes, the signs and the other small things where the chapter wants them.
// Value of such a thing is its number in props of the chapter, from 1.
func (r *Rules) dress() {
	for i := range r.ch.Props {
		p := &r.ch.Props[i]
		e := r.g.Spawn(proto.KindProp, p.typ, 0, 0)
		e.Value, e.Yaw = uint16(i+1), p.Yaw
		if p.Frame != 0 {
			r.g.SetFrame(e, p.Frame, p.At[0], p.At[1], p.At[2])
			continue
		}
		x, z, yaw, ok := r.layAt(i)
		if !ok { // not in this world yet, and the way does not need it
			r.g.Remove(e)
			continue
		}
		r.g.SetFrame(e, 0, x, r.above(i, x, z), z)
		e.Yaw += yaw
	}
}

// again gives a thing of an older save what the chapter calls it now: place1 was a bare look beside the
// train, today it is a suitcase in another place, and under the old type nobody would answer for it.
func (r *Rules) again(e *game.Entity) {
	i := int(e.Value) - 1
	if e.Frame != 0 || i < 0 || i >= len(r.ch.Props) || r.d.types[e.Type] != "look" || r.ch.Props[i].typ == e.Type {
		return
	}
	p := &r.ch.Props[i]
	if x, z, yaw, ok := r.layAt(i); ok {
		e.Type, e.Yaw = p.typ, p.Yaw+yaw
		r.g.SetFrame(e, 0, x, r.above(i, x, z), z)
	}
}

// layAt is where a thing of the chapter is, when it is not in the train.
func (r *Rules) layAt(i int) (x, z, yaw float32, ok bool) {
	p := &r.ch.Props[i]
	if x, z, yaw, ok = r.spotOf(p.Point); ok {
		sin, cos := math.Sincos(float64(yaw))
		x += p.At[0]*float32(cos) + p.At[2]*float32(sin)
		z += p.At[2]*float32(cos) - p.At[0]*float32(sin)
	}
	return
}

// above is how high over the ground such a thing is: what lies on a table in a hut has a point with
// a height of its own.
func (r *Rules) above(i int, x, z float32) float32 {
	p := &r.ch.Props[i]
	if q, _ := r.g.Point(p.Point); q.Y != 0 {
		return p.At[1] + q.Y - r.g.Height(x, z)
	}
	return p.At[1]
}

// spotOf is a point of the world, or, while the world has none, a place that fits its
// description in points of the chapter.
func (r *Rules) spotOf(name string) (x, z, yaw float32, ok bool) {
	if q, ok := r.g.Point(name); ok {
		return q.X, q.Z, q.Yaw, true
	}
	d, ok := r.ch.Points[name]
	if !ok {
		return 0, 0, 0, false
	}
	s := r.ch.Track.Start - 6
	for i := range r.ch.Track.Stops {
		if r.ch.Track.Stops[i].ID == d.Near {
			s = r.ch.Track.Stops[i].S - 6
		}
	}
	h := 0
	for _, c := range name {
		h = h*31 + int(c)
	}
	s -= float32(h & 15)
	a, b := r.g.Map.Rail.At(s), r.g.Map.Rail.At(s+1)
	off := max(4, (d.Dist[0]+d.Dist[1])/2)
	if h&16 != 0 {
		off = -off
	}
	return a[0] + (b[2]-a[2])*off, a[2] - (b[0]-a[0])*off, 0, true
}

func (r *Rules) nameOf(e *game.Entity) string {
	if e.Kind == proto.KindProp && e.Value > 0 && int(e.Value) <= len(r.ch.Props) && e.Type == r.ch.Props[e.Value-1].typ {
		return r.ch.Props[e.Value-1].ID
	}
	return ""
}

func (r *Rules) prop(id string) (found *game.Entity) {
	r.g.Each(proto.KindProp, func(e *game.Entity) {
		if r.nameOf(e) == id {
			found = e
		}
	})
	return
}

// read is a hand on something of KindProp: a note, a sign.
func (r *Rules) read(p *game.Player, e *game.Entity) {
	id := r.nameOf(e)
	b := &r.talker.notes
	for i := range b.Notes {
		if n := &b.Notes[i]; n.Chapter == int(r.g.World.Chapter) && (n.ID == id || n.Point == id) {
			r.s.Fired["note:"+n.ID] = true
			r.g.Note(p, "note", map[string]any{"id": n.ID, "key": n.Key, "title": n.Title})
			r.log("note:"+n.ID, p)
			return
		}
	}
	for i := range b.Places {
		if n := &b.Places[i]; n.Chapter == int(r.g.World.Chapter) && n.Point == id {
			r.unfold(p, n.Key, n.Personal)
			r.log("place:"+id, p)
			return
		}
	}
	r.lookAt(p, e, id)
}

// regard is a hand on a thing of the train, besides what it does.
func (r *Rules) regard(p *game.Player, e *game.Entity) {
	what := r.d.types[e.Type]
	if what == "window" && (e.State != 0 || count(p.Self.Slots, r.plank()) > 1) {
		return // they came to board it up
	}
	if what == "bench" && r.s.Fired["look:bench"] {
		return
	}
	r.lookAt(p, e, what)
}

func (r *Rules) lookAt(p *game.Player, e *game.Entity, what string) {
	l := r.talker.notes.Looks
	i := slices.IndexFunc(l, func(k struct {
		At   string
		Keys []string
		Solo bool
	}) bool {
		return k.At == what
	})
	h := hero(p)
	if i < 0 || r.g.Now-h.looked < 1.5 {
		return
	}
	h.looked = r.g.Now
	name := "look:" + what
	if l[i].Solo {
		name += string(rune('0' + p.Hero))
	}
	r.s.Fired[name] = true
	n := min(r.s.Air.Turn[name], len(l[i].Keys)-1) // the last one stays
	r.s.Air.Turn[name]++
	v := ev{what: proto.WhatSay, src: e.ID, dst: p.ID, key: l[i].Keys[n], n: 35}
	if l[i].Solo {
		r.emitTo(p, v)
	} else {
		r.emit(v)
	}
	r.log(v.key, p)
}

// found: a suitcase is open. Not in every one there is something to look at.
func (r *Rules) found(p *game.Player, what string) {
	l := r.talker.notes.Finds.Suitcase
	if n := r.s.Air.Turn["find"]; what == "suitcase" && n < len(l) && (n == 0 || r.roll(0.6)) {
		r.s.Air.Turn["find"]++
		r.emit(ev{what: proto.WhatSay, src: p.ID, dst: p.ID, key: l[n], n: 40})
		r.log(l[n], p)
	}
}

// sounds are for one of them only: what they hear when it is quiet, and those who ask for a seat.
func (r *Rules) sounds() {
	a, now := &r.s.Air, r.g.Now
	if !r.questDone(r.ch.Radio) {
		return
	}
	if n := r.have(r.d.half); n > a.Halves {
		if a.Halves == 0 {
			r.emit(ev{what: proto.WhatSay, key: r.talker.notes.Finds.Half, n: 40})
		}
		a.Halves = n
	}
	if r.echo() {
		return
	}
	w := &r.talker.whisper
	for i, p := range r.g.Players {
		if !r.up(p) || i > 1 {
			continue
		}
		if now > a.Whisp {
			for _, e := range r.mons {
				if m := mon(e); (m.Mode == modeQueue || m.Mode == modeWatch || m.Mode == modeHang) && between(p.Entity, e) < w.Near {
					a.Whisp = now + w.Gap
					k := w.Lines[a.Turn["whisper"]%len(w.Lines)]
					a.Turn["whisper"]++
					a.Free = now + 2.5
					r.emitTo(p, ev{what: proto.WhatWhisper, src: e.ID, at: e, key: k, n: 25})
					r.log(k, p)
					return
				}
			}
		}
		if now < a.Hear[i] {
			continue
		}
		for k := range r.talker.hears {
			l := &r.talker.hears[k]
			id := "hear:" + l.Key + string(rune('0'+p.Hero))
			if l.Once && r.s.Fired[id] || r.s.Engine.S < l.After || !r.senses(p, l.On) || !r.roll(0.02) {
				continue
			}
			r.s.Fired[id] = true
			a.Hear[i] = now + r.talker.hearGap
			a.Free = now + 2.5
			r.emitTo(p, ev{what: proto.WhatSay, src: p.ID, dst: p.ID, key: l.Key, n: 30})
			r.log(l.Key, p)
			return
		}
	}
}

// echo: both fell and woke up in the car again. The second time and the third there is something
// to hear, to each their own, so that they have to ask each other; later it is quiet.
func (r *Rules) echo() bool {
	a, k := &r.s.Air, r.s.Stats.Wipes-2
	if a.Echo == 0 || r.g.Now < a.Echo+4.5 {
		return false
	}
	if k < 0 || k >= len(r.ch.Echo) || r.g.Now > a.Echo+40 || r.moving() {
		a.Echo = 0
		return false
	}
	if r.g.Now < a.Free || r.fighting() {
		return false
	}
	a.Echo = 0
	for i, p := range r.g.Players {
		if i > 1 || !r.up(p) || p.Frame < 2 || r.ch.Echo[k][p.Hero&1] == "" {
			continue
		}
		key := r.ch.Echo[k][p.Hero&1]
		a.Hear[i], a.Free = r.g.Now+r.talker.hearGap, r.g.Now+3
		r.emitTo(p, ev{what: proto.WhatSay, src: p.ID, dst: p.ID, key: key, n: 30})
		r.log(key, p)
	}
	return true
}

// figures: the lamp goes out for a moment, and there is somebody at the window one looks through.
// Only that one is told; the other one has not seen a thing.
func (r *Rules) figures() {
	now := r.g.Now
	if now <= r.s.Air.Free+1 || r.s.Phase != proto.PhaseStop || r.s.Air.Third > 0 && now < r.s.Air.Third+r.ch.Third.Gap {
		return
	}
	for i := range r.ch.Figures {
		f, id := &r.ch.Figures[i], "figure:"+strconv.Itoa(i)
		if r.s.Fired[id] || r.ch.Track.Stops[r.s.Stop].ID != f.Stop || !r.questDone(f.After) || f.Until != "" && r.s.Fired[f.Until] {
			continue
		}
		for _, p := range r.g.Players {
			me := "figure:hero" + strconv.Itoa(int(p.Hero))
			if r.s.Fired[me] || !r.up(p) || p.Frame < 2 {
				continue
			}
			for _, w := range r.wins {
				if w.Frame != p.Frame || w.State != 0 || between(p.Entity, w) > 1.8 || r.turn(p.Entity, w.WX, w.WZ) > 0.6 || !r.roll(0.15) {
					continue
				}
				r.s.Fired[id], r.s.Fired[me] = true, true
				r.s.Air.Free, r.s.Air.Figure = now+float64(f.Sec), now
				r.g.Note(p, "figure", map[string]any{"frame": w.Frame, "window": fixed(w).Place, "sec": f.Sec})
				r.log(id, p)
				return
			}
		}
	}
}

func (r *Rules) senses(p *game.Player, on string) bool {
	m := r.mate(p)
	switch on {
	case "window":
		for _, w := range r.wins {
			if p.Frame > 1 && w.Frame == p.Frame && w.State == 0 && between(p.Entity, w) < 1.4 {
				return true
			}
		}
	case "alone":
		return m != nil && p.Frame > 1 && between(p.Entity, m.Entity) > 10
	case "dark":
		return p.Frame == 0 && r.fromTrain(p.Entity) > 14
	case "ride":
		return p.Frame > 1 && r.s.Engine.V > 3
	}
	return false
}
