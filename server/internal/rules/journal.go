package rules

import (
	"fmt"

	"karpaty/internal/game"
)

// blowLine is what the journal keeps of a wound: who hit whom, from where, and what warned of it.
// Without it nobody can tell why somebody fell.
func (r *Rules) blowLine(p *game.Player, h *Hero, e *game.Entity, dmg float32) string {
	mode := -1
	if m, _ := e.Data.(*Mon); m != nil {
		mode = m.Mode
	}
	sign := "no sign"
	if h.signBy == e.ID {
		sign = fmt.Sprintf("sign %.1f s before", r.g.Now-h.signAt)
		h.signBy = 0
	}
	return fmt.Sprintf("blow: #%d mode %d in %d at hero %d in %d, %.1f m, %.0f deg from the look, -%.0f, left %.0f, %s, %d of them near",
		e.ID, mode, e.Frame, p.Hero, p.Frame, between(e, p.Entity), r.turn(p.Entity, e.WX, e.WZ)*57.3, dmg, max(0, h.HP), sign, r.count.attackers)
}
