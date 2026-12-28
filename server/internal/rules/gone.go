package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Somebody is cut off: a call, the Wi-Fi, a dead battery, the server started anew. It must never
// cost them the evening. Nobody touches or drags the hero, the time on the ground stands still,
// though a friend may raise them; the other one goes on alone and is not beaten because of it.

// blind: so many seconds the world stands for one who has lost the picture. A page that opens itself
// anew needs about forty; after that the friend plays on, and the hero is safe all the same.
const blind = 45

// here: they are connected and have been heard of just now.
func (r *Rules) here(p *game.Player) bool { return p.Online && !r.g.Silent(p) }

// plays: they see the game too.
func (r *Rules) plays(p *game.Player) bool { return r.here(p) && !p.Loading && p.Blind == 0 }

// expected: here, or away for so short a time that one waits for them.
func (r *Rules) expected(p *game.Player) bool { return r.here(p) || r.g.Now-hero(p).Seen < gone }

// prey: those without a ticket may go for them.
func (r *Rules) prey(p *game.Player) bool {
	h := hero(p)
	return r.plays(p) && (h.Down == 0 || h.back <= 0)
}

// lacks: the friend of p was cut off not long ago and cannot help. Nobody is beaten because of that.
func (r *Rules) lacks(p *game.Player) bool {
	for _, o := range r.g.Players {
		if h := hero(o); o != p && (o.Bot || !r.plays(o)) && h.Human > 0 && r.g.Now-h.Human < r.d.Down.Missing {
			return true
		}
	}
	return false
}

func (r *Rules) seen(p *game.Player) {
	h := hero(p)
	if h.Seen = r.g.Now; !p.Bot {
		h.Human = r.g.Now
	}
}

func (r *Rules) leave(p *game.Player, h *Hero) {
	for i := range r.s.Skills.Seats {
		r.s.Skills.Seats[i].Answer = 0
	}
	r.showSkill(p)
	if h.Gone {
		return
	}
	h.Gone, h.LeftS = true, r.s.Engine.S
	h.hands, h.waits, h.speed, h.near = hands{}, false, 0, false
	if h.Down > 0 {
		p.Play(proto.AnimDown)
	} else {
		p.Play(proto.AnimIdle)
	}
}

// comeBack: to the same place, or to the car if the train has left it.
func (r *Rules) comeBack(p *game.Player, h *Hero) {
	h.Gone = false
	h.back, h.off, h.idle, h.lost = r.d.Down.Back, 0, 0, 0
	if p.Frame == 0 && (r.moving() || abs32(r.s.Engine.S-h.LeftS) > 3) {
		r.seat(p)
	}
	h.frame, h.px, h.pz = p.Frame, p.X, p.Z
}

// resume: the world stood while nobody looked. Whoever is back has a moment to see where they are.
func (r *Rules) resume() {
	if r.ticked != 0 && r.g.Tick > r.ticked+1 {
		for _, p := range r.g.Players {
			hero(p).back = r.d.Down.Back
		}
	}
	r.ticked = r.g.Tick
}
