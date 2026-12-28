package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// startCare resolves the immediate effects once, before an answer from the other seat.
func (r *Rules) startCare(p *game.Player) {
	d := r.d.roster.person(p.Who)
	b := &r.d.Hero
	switch p.Who {
	case stoker:
		for _, q := range r.g.Players {
			if r.up(q) && between(p.Entity, q.Entity) <= d.Radius {
				h := hero(q)
				h.Warmth = min(b.Warmth, h.Warmth+d.Warmth)
			}
		}
	case medic:
		target := p
		if q := r.mate(p); q != nil && r.up(q) && hero(q).HP <= hero(p).HP && between(p.Entity, q.Entity) <= d.Radius {
			target = q
		}
		r.skill(p).Target = target.ID
		h := hero(target)
		if h.HP >= d.FitHP {
			h.Stamina = min(b.Stamina, h.Stamina+d.Stamina)
		}
		h.HP = min(b.HP, h.HP+d.Heal)
		s := r.skill(target)
		s.Bandage = max(s.Bandage, r.g.Now+float64(d.Duration))
		r.showSkill(target)
	case traveller:
		h := hero(p)
		h.Stamina = min(b.Stamina, h.Stamina+d.Stamina)
	}
}

func (r *Rules) pairCare(a, b *game.Player, d *pairDef) {
	for _, p := range [2]*game.Player{a, b} {
		switch d.ID {
		case 5:
			h := hero(p)
			h.Stamina, h.Tired = max(h.Stamina, d.Stamina), false
		case 11:
			s := r.skill(p)
			s.Bandage = max(s.Bandage, r.s.Skills.Until)
		}
	}
}

// The server advances Now before the tick. Count only the part of the
// elapsed tick covered by the pair, including its final fraction.
func (r *Rules) careTime(id uint8, dt float32) float32 {
	s := &r.s.Skills
	if s.Pair != id {
		return 0
	}
	return clamp(dt+float32(s.Until-r.g.Now), 0, dt)
}

// careTick runs after the beams have been updated. A dressing can stop a
// blow without changing the patient chosen at the start of the treatment.
func (r *Rules) careTick(dt float32) {
	id := r.s.Skills.Pair
	if id != 2 && id != 10 {
		return
	}
	if dt = r.careTime(id, dt); dt <= 0 {
		return
	}
	d := r.duo(id)
	switch id {
	case 2:
		for _, p := range r.g.Players {
			if r.up(p) {
				h := hero(p)
				h.HP = min(r.d.Hero.HP, h.HP+d.HealRate*dt)
			}
		}
	case 10:
		for _, p := range r.g.Players {
			if p.Who != medic {
				continue
			}
			target := r.playerOf(r.g.Get(r.skill(p).Target))
			if target != nil && r.up(target) && r.friendLight(target, d) {
				h := hero(target)
				h.HP = min(r.d.Hero.HP, h.HP+d.HealRate*dt)
			}
			return
		}
	}
}

// Only the other player's real beam counts. The near allowance relaxes
// the angle in calm mode, never the light switch or the walls.
func (r *Rules) friendLight(p *game.Player, d *pairDef) bool {
	for i := range r.beams {
		b := &r.beams[i]
		if !b.on || b.p == p {
			continue
		}
		dist := between(b.p.Entity, p.Entity)
		if dist > min(d.Radius, b.reach) {
			return false
		}
		if r.g.World.Mode == 2 || dist > d.Near {
			if (p.WX-b.x)*b.sin+(p.WZ-b.z)*b.cos < dist*b.cone2 {
				return false
			}
		}
		if b.p.Frame == 0 && p.Frame == 0 {
			return r.sees(b.p, p.Entity, dist)
		}
		return r.onRoof(b.p.Entity) == r.onRoof(p.Entity) && !r.apart(b.p.Entity, p.Entity)
	}
	return false
}

func (r *Rules) ordinaryBlow(e *game.Entity) bool {
	m, _ := e.Data.(*Mon)
	if e.Kind != proto.KindMonster || e.Type != r.d.tMonster || m == nil || m.Still {
		return false
	}
	switch m.Mode {
	case modeCome, modeIn, modeDrag, modeRoof, modeHang:
		return true
	}
	return false
}

// A miss leaves the dressing intact. The pulse is checked against the
// resulting damage in hurt, after all reductions, once for each seat.
func (r *Rules) guardBlow(p *game.Player, dmg float32) (float32, bool) {
	s := r.skill(p)
	if p.Who == traveller {
		if r.using(p) {
			s.Active = 0
			r.showSkill(p)
			r.emit(ev{what: proto.WhatAbility, key: "held", n: int(traveller), dst: p.ID, at: p.Entity})
			return 0, true
		}
		d := r.d.roster.person(traveller)
		if q := r.mate(p); q == nil || between(p.Entity, q.Entity) > d.Radius {
			dmg *= d.DamageScale
		}
	}
	if s.Bandage > r.g.Now {
		s.Bandage = 0
		r.showSkill(p)
		dmg *= r.d.roster.person(medic).DamageScale
		r.emit(ev{what: proto.WhatAbility, key: "held", n: int(medic), dst: p.ID, at: p.Entity})
	}
	return dmg, false
}
