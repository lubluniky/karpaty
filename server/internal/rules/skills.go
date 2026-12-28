package rules

import "karpaty/internal/game"

// Absolute deadlines are in game time. The host saves Now, not the tick
// number. Seats index these arrays even if the second player joins first.
type skillSeat struct {
	WarmHands             float32
	Frame                 uint8
	X, Y, Z               float32
	Target                uint16
	GuardFrame            uint8
	AutoLight             bool
	Ready, Active, Answer float64
	Bandage               float64
	PulseUsed             bool
	Practised             bool
	Parry                 parry
	Saved                 bool
}

type skillState struct {
	Delayed       bool
	Seats         [2]skillSeat
	Pair          uint8
	Until         float64
	First, Linked bool
	PairHint      [2]bool
}

func (r *Rules) skill(p *game.Player) *skillSeat {
	return &r.s.Skills.Seats[p.Hero&1]
}

func (r *Rules) using(p *game.Player) bool {
	return r.skill(p).Active > r.g.Now
}

func (r *Rules) linked(id uint8) bool {
	return r.s.Skills.Pair == id && r.s.Skills.Until > r.g.Now
}

func (r *Rules) duo(id uint8) *pairDef {
	return &r.d.roster.Pairs[id-1]
}

func (r *Rules) closeEnough(p, other *game.Player) bool {
	return p.Frame != 0 && other.Frame != 0 || between(p.Entity, other.Entity) <= r.d.roster.ComboRadius
}
