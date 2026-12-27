package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The radio, the whispers, the notes: data/dialogs. Owned by forge-ch1; what is here only
// passes the names on, the methods and when they are called are the contract.

type talker struct {
	last []string // what happened, for tests
}

// load reads data/dialogs once.
func (t *talker) load(g *game.Game) error { return nil }

// reset is called when a chapter begins or a save was read.
func (t *talker) reset() { t.last = t.last[:0] }

// happen tells the scenes that something took place: start:<quest>, step:<quest>.<n>,
// done:<quest>, stop:<stop>, depart. The rest (at:, ride:, siege, hear:) they see by themselves.
func (r *Rules) happen(what string) { r.log(what, nil) }

// vira is one of the frequent words of Vira, data/dialogs/vira.json. It may be called every
// tick: pauses and importance are kept here. p is whom it is about, nil: everybody.
func (r *Rules) vira(name string, p *game.Player) {
	if t, ok := r.said[name]; ok && r.g.Now-t < 30 {
		return
	}
	r.said[name] = r.g.Now
	v := ev{what: proto.WhatRadio, key: "vira." + name + ".1"}
	if r.gauges.radio != nil {
		v.src = r.gauges.radio.ID
	}
	if p != nil {
		v.dst = p.ID
	}
	r.emit(v)
}

// listen runs the scenes on, five times a second.
func (r *Rules) listen(dt float32) {}

// read is a hand on something of KindProp: a note, a sign.
func (r *Rules) read(p *game.Player, e *game.Entity) {}
