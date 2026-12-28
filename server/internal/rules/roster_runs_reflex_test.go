package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A cue is only what is on screen now. A zero attacker means first aid.
// Losing sight or changing targets restarts the delay, even on the last tick.
type rosterCue struct {
	attacker, target uint16
}

type rosterReaction struct {
	cue      rosterCue
	since    float64
	answered bool
}

// Be conservative about sight lines. Only react in the same frame and
// on the same deck. Even at arm's length check the view and closed doors.
func rosterVisible(r *Rules, p *game.Player, e *game.Entity) bool {
	if p.Frame != e.Frame || r.turn(p.Entity, e.WX, e.WZ) > 0.8 {
		return false
	}
	d := between(p.Entity, e)
	if math.Abs(math.Atan2(float64(e.WY-p.WY), float64(d))-float64(p.Pitch)) > 0.61 {
		return false
	}
	if p.Frame != 0 {
		return r.onRoof(p.Entity) == r.onRoof(e) && !r.apart(p.Entity, e) && r.doorsOpen(p.Frame, p.Z, e.Z)
	}
	return r.sees(p, e, d) && (d >= 3 || r.g.Sees(p.WX, p.WZ, e.WX, e.WZ))
}

// Separate noticing a windup from committing to a press. While a visible
// attacker steps closer the reaction clock runs, but it may still miss.
func rosterNotice(r *Rules, p *game.Player) (cue rosterCue, withinReach bool) {
	if !r.up(p) || p.Paused || p.Self.Cool > 0 || r.ticket(p.Self.Held) && !r.shown() {
		return rosterCue{}, false
	}
	if h := hero(p).hands; h.on && h.what != proto.DoWork && h.what != proto.DoRevive {
		return rosterCue{}, false
	}
	d := r.d.roster.person(p.Who)
	if d == nil {
		return rosterCue{}, false
	}
	// The dressing goes to the worse hurt of the two, friend on ties.
	patient := p
	if p.Who == medic {
		if q := r.mate(p); q != nil && q.State&heroDown == 0 && q.HP <= p.HP && between(p.Entity, q.Entity) <= d.Radius && rosterVisible(r, p, q.Entity) {
			patient = q
		}
	}
	var help rosterCue
	var helpNear bool
	for _, e := range r.mons {
		// State and Target are replicated. Do not ask the AI about its
		// intended prey, remaining windup, or whether the blow will land.
		if e.Type != r.d.tMonster || e.State&monWindup == 0 || !rosterVisible(r, p, e) {
			continue
		}
		target := p
		if e.Target != p.ID {
			target = r.mate(p)
			if target == nil || target.ID != e.Target || target.State&heroDown != 0 || !rosterVisible(r, p, target.Entity) {
				continue
			}
		}
		if abs32(e.WY-target.WY) >= 1.6 || r.apart(e, target.Entity) || e.Frame == 0 && r.g.Walled(e.WX, e.WZ, target.WX, target.WZ) {
			continue
		}
		near := between(e, target.Entity) <= r.d.md(e.Type).Reach+e.R+target.R
		dist := between(p.Entity, e)
		switch p.Who {
		case traveller:
			if target != p {
				continue
			}
		case medic:
			if target != patient {
				continue
			}
		case signal:
			if dist > d.Radius || r.turn(p.Entity, e.WX, e.WZ) > d.Cone {
				continue
			}
		case attendant:
			if dist > d.StunRadius {
				continue
			}
		default:
			if dist > d.Radius {
				continue
			}
		}
		cue := rosterCue{e.ID, target.ID}
		if target == p {
			return cue, near
		}
		help, helpNear = cue, near
	}
	if help.target != 0 {
		return help, helpNear
	}
	if p.Who == medic && float32(patient.HP) <= r.d.Hero.HP-d.Heal {
		return rosterCue{target: patient.ID}, true
	}
	return rosterCue{}, false
}

func (o *rosterRow) react(g *game.Game, r *Rules) {
	if g.World.Paused || r.quietHands() {
		o.pending = [2]rosterReaction{}
		return
	}
	var first *game.Player
	priority := 0
	for _, p := range g.Players {
		k := &o.pending[p.Hero]
		cue, withinReach := rosterNotice(r, p)
		if cue != k.cue {
			*k = rosterReaction{cue: cue, since: g.Now}
			continue
		}
		// 450 ms for a beginner, 325 ms at medium, 200 ms at full
		// skill, rounded up to the next simulation tick.
		if !withinReach || k.answered || g.Now-k.since < rosterDelay(o.Skill[p.Hero]) {
			continue
		}
		rank := 1 // first aid
		if cue.attacker != 0 {
			rank = 2 // cover the other seat
			if cue.target == p.ID {
				rank = 3 // defend yourself
			}
		}
		if rank > priority {
			first, priority = p, rank
		}
	}
	if first == nil {
		return
	}
	cue := o.pending[first.Hero].cue
	for i := range o.pending {
		if o.pending[i].cue == cue {
			o.pending[i].answered = true
		}
	}
	o.Buttons[first.Hero]++
	before := o.Uses
	g.Do(first, &proto.Act{Do: proto.DoAbility})
	if cue.attacker == 0 && o.Uses > before {
		o.FirstAid++
	}
}
