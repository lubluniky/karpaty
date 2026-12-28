package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A pending defence belongs to one seat and one particular incoming blow.
// Use game time: a save does not preserve the server's tick number.
type parry struct {
	Foe, By uint16
	At      float64
	Watch   bool
}

type threat struct {
	foe    *game.Entity
	target *game.Player
	at     float64
}

// A lunge commits to a point, not the current position of the player.
// Follow walk on a copy, keeping all other bodies at their current positions.
// Only a real contact can consume a pending defence.
func (r *Rules) previewLunge(e *game.Entity, m *Mon, speed, dt float32) {
	dx, dz := m.Stalk.X-e.WX, m.Stalk.Z-e.WZ
	d := hyp(dx, dz)
	if d < 0.03 {
		return
	}
	k := min(speed*dt, d) / d
	e.X, e.Y, e.Z = r.g.PreviewStep(e, dx*k, dz*k)
	e.WX, e.WY, e.WZ = r.g.WorldOf(e.Frame, e.X, e.Y, e.Z)
}

// blow allows one raised hand per target. Take the snapshot before changing
// any light, protections or targets, including those changed by an answer.
func (r *Rules) incoming() (hits [2]threat) {
	// An action may arrive after unpausing but before resume runs.
	// The next Advance increments Tick before it grants return protection.
	if r.ticked != 0 && r.g.Tick > r.ticked {
		return hits
	}
	sampled := false
attack:
	for _, e := range r.mons {
		m := mon(e)
		if m.Wind <= 0 || e.State&monWindup == 0 || e.Target != m.Prey || m.Stun > 0 || !r.ordinaryBlow(e) || m.Mode == modeDrag || m.Mode == modeHang {
			continue
		}
		p := r.playerOf(r.g.Get(m.Prey))
		if p == nil || !r.up(p) || hero(p).Gone || p.Frame != e.Frame || r.onRoof(p.Entity) != r.onRoof(e) || m.Mode == modeCome && m.ring {
			continue
		}
		d := r.d.md(e.Type)
		distance := between(e, p.Entity)
		if m.Stalk.Lunge && !r.stalking() ||
			r.apart(e, p.Entity) || e.Frame == 0 && !r.sees(p, e, distance) {
			continue
		}
		// heroes reduces protection before monsters reduces Wind, in float32.
		// Repeat the same subtractions, including the last fraction of a tick.
		const dt = float32(1) / game.Rate
		h := hero(p)
		remaining := max(h.dodging, h.grace, h.back)
		at := r.g.Now
		if !sampled {
			r.light()
			sampled = true
		}
		// watched updates beam history. Probe a copy so looking cannot extend it.
		view, state := *e, *m
		view.Data = &state
		sight := r.watched(&view)
		if m.Mode == modeIn && r.driving() && (sight.lit || m.Fling) {
			continue
		}
		next := r.g.Now + float64(dt)
		if c := &m.Call; c.Until > next {
			x, _, z := r.g.WorldOf(c.Frame, c.X, 0, c.Z)
			if c.Freeze > next || r.freezeCall(e, c, sight, next) || !r.atCall(e, x, z) || !r.atCall(p.Entity, x, z) {
				continue
			}
		}
		beam := m.Beam
		for wind := m.Wind; wind > 0; wind -= dt {
			remaining -= dt
			at += float64(dt)
			if sight.lit && m.Mode != modeRoof {
				beam += dt * d.Fear * state.Light.rate()
				if beam >= r.d.Passenger.Beam*(1+.35*float32(min(m.Nerve, 4))) {
					continue attack
				}
			} else {
				beam = max(0, beam-dt*0.7)
			}
			if m.Stalk.Lunge {
				if r.breakCover(&state, sight) {
					continue attack
				}
				if wind <= r.d.night.Stalk.Spring {
					r.previewLunge(&view, &state, d.Speed.Run, dt)
					distance = between(&view, p.Entity)
					if !r.sees(p, &view, distance) {
						continue attack
					}
					sight = r.watched(&view)
				}
			}
		}
		if remaining > 0 || distance-e.R-p.R > d.Reach || abs32(view.WY-p.WY) >= 1.6 {
			continue
		}
		k := r.skill(p)
		if p.Who == traveller && k.Active > at || k.Parry.Foe == e.ID && k.Parry.At == at {
			continue
		}
		hits[p.Hero&1] = threat{e, p, at}
	}
	return
}

func (r *Rules) creditSave(p *game.Player) {
	if k := r.skill(p); !k.Saved {
		k.Saved = true
		r.log("saved", p)
	}
}

func (r *Rules) rescueAfter(p *game.Player, hits [2]threat, ward bool) {
	if p.Who == signal {
		r.light()
	}
	for _, hit := range hits {
		e, q := hit.foe, hit.target
		if e == nil {
			continue
		}
		m := mon(e)
		if m.Prey != 0 && m.Prey != q.ID {
			continue
		}
		if m.Wind > 0 && p.Who == signal {
			// Only the activating player's direct beam can dazzle on this tick.
			r.watched(e)
			if m.Light.direct&(1<<(p.Hero&1)) != 0 {
				r.breakGrip(e)
				m.Stun, m.Back, m.Beam = r.d.Passenger.BeamHold, false, 0
				e.State |= monLit
				anim(e, proto.AnimStunned)
			}
		}
		if m.Wind <= 0 {
			e.State &^= monWindup
			r.loseTrail(e)
			r.creditSave(p)
			continue
		}
		watch := p == q && p.Who == traveller
		if watch || ward || p.Who == medic && r.skill(p).Target == q.ID {
			r.skill(q).Parry = parry{Foe: e.ID, By: p.ID, At: hit.at, Watch: watch}
		}
	}
}

// Called by hurt only after range, walls, dodging and grace have passed.
// An early dressing still reduces damage normally, even after a missed swing.
func (r *Rules) guardImpact(p *game.Player, dmg float32, e *game.Entity) (float32, bool) {
	k := r.skill(p)
	mark := k.Parry
	dressed := k.Bandage > r.g.Now
	dmg, avoided := r.guardBlow(p, dmg)
	k.Parry = parry{}
	if mark.Foe == e.ID && math.Abs(mark.At-r.g.Now) < .5/game.Rate && mark.Watch == avoided && (avoided || dressed) {
		if by := r.playerOf(r.g.Get(mark.By)); by != nil {
			r.loseTrail(e)
			r.creditSave(by)
		}
		return 0, true
	}
	return dmg, avoided
}

// Losing a windup to a passenger's quick reaction breaks that pursuer's
// rush. Preserve its own response (flight, whistle, stun). Neither a
// committed attack nor a passenger's vulnerability changes.
func (r *Rules) loseTrail(e *game.Entity) {
	if r.g.World.Mode != 2 {
		r.scatterYard(e)
		return
	}
	if !r.stalkPair() || !r.hardNight() {
		return
	}
	m := mon(e)
	if m.Mode != modeIn && m.Mode != modeCome {
		return
	}
	m.Stalk = stalkMark{}
	m.Cool = max(m.Cool, r.d.deck.LostTrail)
	r.scatterYard(e)
	if ch := r.g.World.Chapter; ch == 1 || ch == 3 {
		r.hesitate(e)
	}
}

// On the first stretch and at the fork they hunt in sight of one another.
// The one who missed needs twice as long as a nearby witness to try again.
func (r *Rules) hesitate(e *game.Entity) {
	delay := r.d.deck.LostTrail
	mon(e).Cool = max(mon(e).Cool, 2*delay)
	for _, other := range r.mons {
		if other == e || !r.ordinaryBlow(other) || other.Frame != e.Frame || between(other, e) > r.d.deck.WitnessRange {
			continue
		}
		n := mon(other)
		if n.Wind > 0 || n.Mode != modeCome && n.Mode != modeIn {
			continue
		}
		if r.apart(other, e) || e.Frame == 0 && r.g.Walled(other.WX, other.WZ, e.WX, e.WZ) {
			continue
		}
		n.Cool = max(n.Cool, delay)
	}
}
