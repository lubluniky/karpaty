package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The game clock advances in float32 steps. Compare the last permitted
// tick, including it, rather than losing it to accumulated rounding.
func (r *Rules) canAnswer(p *game.Player) bool {
	until := r.skill(p).Answer
	return until > 0 && math.Round(until*game.Rate) >= math.Round(r.g.Now*game.Rate)
}

func (r *Rules) quietHands() bool {
	if r.s.Done {
		return true
	}
	switch r.g.World.Chapter {
	case 2, 3:
		return r.hush()
	case 5:
		return true
	}
	return false
}

// Cooldown and being down are already visible to the client. The
// story and the ticket can block an otherwise ready hand independently.
func (r *Rules) abilityQuiet(p *game.Player) bool {
	return r.quietHands() || r.ticket(p.Self.Held) && !r.shown()
}

func (r *Rules) useAbility(p *game.Player) {
	d := r.d.roster.person(p.Who)
	if d == nil {
		r.fail(p, "ability_choose")
		return
	}
	if !r.up(p) || r.abilityQuiet(p) {
		r.fail(p, "ability_quiet")
		return
	}
	now, k := r.g.Now, r.skill(p)
	if k.Ready > now {
		r.fail(p, "ability_cool")
		return
	}
	m := r.mate(p)
	match := m != nil && r.up(m) && r.canAnswer(m) && r.closeEnough(p, m)
	cooldown := d.Cooldown
	if !k.Practised && r.g.World.Chapter == 1 && !r.questDone("wood") {
		cooldown = r.d.roster.PracticeCooldown
	}
	if k.WarmHands > 0 {
		cooldown *= 1 - k.WarmHands/100
		k.WarmHands = 0
	}
	hits := r.incoming()
	k.Saved = false
	k.Practised = true
	k.Ready, k.Active, k.Answer = now+float64(cooldown), now+float64(d.Duration), now+float64(r.d.roster.ComboWindow)
	k.Frame, k.X, k.Y, k.Z, k.Target = p.Frame, p.X, p.Y, p.Z, 0
	p.Self.CoolMax = uint16(math.Round(float64(cooldown) * 10))
	p.Touch()
	switch p.Who {
	case stoker:
		if fire := r.gauges.fire; fire != nil && p.Frame == fire.Frame && between(p.Entity, fire) <= d.FireRadius && r.s.Engine.Fire > 0 {
			r.s.Engine.Fire = min(r.d.train.Boiler.Fire, r.s.Engine.Fire+d.Fire)
		}
	case signal:
		k.AutoLight = hero(p).Off
		hero(p).Off = false
	case attendant:
		k.GuardFrame = r.guardCar(p, d.Radius)
	}
	r.startCare(p)
	r.startCall(p)
	r.emit(ev{what: proto.WhatAbility, src: p.ID, dst: k.Target, n: int(p.Who), at: p.Entity})
	r.log("ability", p)
	if !p.Bot {
		r.eventAbility(p)
	}
	r.relayAbility(p)
	ward := false
	if match {
		if pair := r.d.roster.pair(m.Who, p.Who); pair != nil {
			r.answerAbility(m, p, pair)
			ward = pair.ID == 11
		}
	} else if m != nil && r.up(m) && !m.Bot && !r.abilityQuiet(m) && r.d.roster.person(m.Who) != nil {
		r.invite(p, m)
	}
	r.rescueAfter(p, hits, ward)
	r.showSkill(p)
}

// Explain the timing once per listener when they cannot answer yet.
// Save the immediate invitation for the first real opportunity.
func (r *Rules) invite(from, to *game.Player) {
	s := &r.s.Skills
	key := "hint.ability_first"
	if !r.closeEnough(from, to) || r.skill(to).Ready > r.g.Now {
		if s.PairHint[to.Hero&1] {
			return
		}
		s.PairHint[to.Hero&1] = true
		key = "hint.ability_pair"
	} else if !s.First {
		s.First = true
	} else {
		return
	}
	r.emitTo(to, ev{what: proto.WhatToast, key: key})
	r.log(key, to)
}

func (r *Rules) answerAbility(a, b *game.Player, d *pairDef) {
	s := &r.s.Skills
	s.Pair, s.Until, s.Delayed = d.ID, r.g.Now+float64(d.Duration), false
	for _, p := range r.g.Players {
		k := r.skill(p)
		k.Answer, k.PulseUsed = 0, false
		if d.ID == 7 && p.Who == signal {
			k.Active = s.Until
		}
	}
	r.pairCare(a, b, d)
	r.pairCall(a, b, d)
	if d.ID == 3 {
		r.light()
		r.flashPair(a, b)
	}
	r.emit(ev{what: proto.WhatCombo, src: b.ID, dst: a.ID, n: int(d.ID), at: b.Entity})
	r.log("combo", b)
	if !s.Linked {
		s.Linked = true
		r.emit(ev{what: proto.WhatToast, key: "hint.combo_first"})
	}
	r.showSkill(a)
}

func (r *Rules) guardCar(p *game.Player, radius float32) uint8 {
	if p.Frame != 0 {
		return max(2, p.Frame)
	}
	var car uint8
	for _, e := range r.wins {
		if d := between(e, p.Entity); e.Frame >= 2 && d <= radius {
			car, radius = e.Frame, d
		}
	}
	return car
}

// The route out of a car and a real hit consult the same latch. Looking for
// a route must not play the sound of a hit.
func (r *Rules) latchOwner(e *game.Entity) *game.Player {
	if e.Frame == 0 || e.State&buildOpen != 0 || e.State&buildBroken != 0 && fixed(e).Boards == 0 {
		return nil
	}
	for _, p := range r.g.Players {
		if p.Who == attendant && r.using(p) && r.skill(p).GuardFrame == e.Frame {
			return p
		}
	}
	return nil
}

func (r *Rules) latched(e *game.Entity) bool {
	p := r.latchOwner(e)
	if p == nil {
		return false
	}
	r.emit(ev{what: proto.WhatAbility, key: "held", n: int(attendant), src: p.ID, dst: e.ID, at: e})
	return true
}

func (r *Rules) showSkill(p *game.Player) {
	k := r.skill(p)
	fx := uint8(0)
	if p.Who != 0 {
		if k.Bandage > r.g.Now {
			fx = medic
		}
		if p.Who != medic && k.Active > r.g.Now {
			fx = p.Who
		}
		if s := &r.s.Skills; s.Until > r.g.Now {
			fx = 100 + s.Pair
		}
	}
	p.Fx = fx
	// Self can also be sent for stamina, inventory etc. Keep it current even
	// when the remaining fraction did not by itself warrant another packet.
	left := uint16(math.Ceil(min(65535, max(0, math.Round((k.Ready-r.g.Now)*game.Rate)*10/game.Rate))))
	if left != p.Self.Cool {
		if left == 0 || p.Self.Cool/10 != left/10 {
			p.Touch()
		}
		p.Self.Cool = left
	}
}

func (r *Rules) skillTick() {
	for _, p := range r.g.Players {
		k := r.skill(p)
		if !r.up(p) || r.quietHands() {
			for i := range r.s.Skills.Seats {
				r.s.Skills.Seats[i].Answer = 0
			}
		}
		if k.Parry.Foe != 0 && r.g.Now > k.Parry.At+.5/game.Rate {
			k.Parry = parry{}
		}
		if k.AutoLight && !r.using(p) {
			k.AutoLight = false
			hero(p).Off = true
		}
		r.showSkill(p)
	}
}

// Chapters 2 and 3 are warm already. Resting also lets each traveller
// prepare the next use of their own item, even at full body warmth.
func (r *Rules) warmHands(amount float32) {
	for _, p := range r.g.Players {
		h, k := hero(p), r.skill(p)
		h.Warmth = min(r.d.Hero.Warmth, h.Warmth+amount)
		k.WarmHands = max(k.WarmHands, amount)
	}
	r.emit(ev{what: proto.WhatToast, key: "hint.night_warm"})
}
