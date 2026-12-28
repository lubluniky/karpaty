package rules

import "fmt"

// These ids travel on the wire and remain in saved games. They are independent
// of the two seats (Player.Hero). Zero means the passenger hasn't chosen yet.
const (
	stoker uint8 = iota + 1
	ranger
	medic
	signal
	attendant
	traveller
)

type personDef struct {
	ID, Fig                                                 uint8
	Key, Item                                               string
	Cooldown, Duration, Radius                              float32
	Warmth, FuelScale, SprintScale, Fire, FireRadius, FitHP float32
	Limit                                                   int
	DangerRadius, RestScale                                 float32
	ChopBonus                                               uint8
	Heal, DamageScale, Revive, RegenScale                   float32
	Cone, BeamScale, BoostScale, WorkScale                  float32
	Stun, StunRadius, Stamina, RestDelay                    float32
}

type pairDef struct {
	ID, A, B                                                      uint8
	Key                                                           string
	Duration, Radius, Delay, Stun, HealRate, Near, Stamina        float32
	Limit                                                         int
	SpeedScale, WorkScale, Revive, ReviveHP, Grace, MinHP, Linger float32
}

type rosterDef struct {
	Version                                    int
	ComboWindow, ComboRadius, PracticeCooldown float32
	Heroes                                     []personDef
	Pairs                                      []pairDef
	pairID                                     [7][7]uint8
}

func (d *rosterDef) person(id uint8) *personDef {
	if id == 0 || int(id) > len(d.Heroes) {
		return nil
	}
	return &d.Heroes[id-1]
}

func (d *rosterDef) pair(a, b uint8) *pairDef {
	if int(a) >= len(d.pairID) || int(b) >= len(d.pairID) {
		return nil
	}
	id := d.pairID[a][b]
	if id == 0 {
		return nil
	}
	return &d.Pairs[id-1]
}

func (d *rosterDef) validate() error {
	keys := [...]string{"stoker", "ranger", "medic", "signal", "attendant", "traveller"}
	if d.Version != 1 || len(d.Heroes) != len(keys) || len(d.Pairs) != len(keys)*(len(keys)-1)/2 || d.ComboWindow <= 0 || d.ComboRadius <= 0 || d.PracticeCooldown <= d.ComboWindow {
		return fmt.Errorf("heroes.json: expected v1, six heroes, fifteen pairs and a positive window and range")
	}
	for i, h := range d.Heroes {
		if h.ID != uint8(i+1) || h.Key != keys[i] || h.Item == "" || h.Fig > 1 || h.Cooldown <= max(h.Duration, d.ComboWindow) || h.Cooldown > 6553.5 || h.Duration <= 0 || h.Radius <= 0 {
			return fmt.Errorf("heroes.json: invalid hero %d (%s)", i+1, h.Key)
		}
		var valid bool
		switch h.ID {
		case stoker:
			valid = h.Fire > 0 && h.FireRadius > 0 && h.Warmth > 0 && h.FuelScale > 1 && h.SprintScale > 1
		case ranger:
			valid = h.Limit > 0 && h.ChopBonus > 0 && h.DangerRadius > 0 && h.DangerRadius < h.Radius && h.RestScale > 0 && h.RestScale < 1
		case medic:
			valid = h.FitHP > 0 && h.Stamina > 0 && h.Heal > 0 && h.DamageScale > 0 && h.DamageScale < 1 && h.Revive > 0 && h.RegenScale > 0 && h.RegenScale < 1
		case signal:
			valid = h.Cone > 0 && h.Cone <= 1 && h.BeamScale > 1 && h.BoostScale > h.BeamScale && h.WorkScale > 1
		case attendant:
			valid = h.Stun > 0 && h.StunRadius > 0 && h.RegenScale > 1 && h.RestScale > 0 && h.RestScale < 1
		case traveller:
			valid = h.Stamina > 0 && h.RestDelay > 0 && h.DamageScale > 1
		}
		if !valid {
			return fmt.Errorf("heroes.json: invalid tuning for %s", h.Key)
		}
	}
	i := 0
	for a := stoker; a < traveller; a++ {
		for b := a + 1; b <= traveller; b++ {
			p := d.Pairs[i]
			i++
			if p.A != a || p.B != b || p.ID != uint8(i) || p.Key == "" || p.Duration <= 0 || p.Radius < 0 || p.Delay < 0 || p.Delay >= p.Duration || p.Duration+d.ComboWindow >= min(d.person(a).Cooldown, d.person(b).Cooldown) {
				return fmt.Errorf("heroes.json: invalid pair %d (want %d and %d)", i, a, b)
			}
			valid := true
			switch p.ID {
			case 1:
				valid = p.Delay > 0 && p.Stun > 0 && p.Radius > 0
			case 2:
				valid = p.HealRate > 0
			case 3:
				valid = p.Radius > 0
			case 4, 13:
				valid = p.Radius > 0
			case 5:
				valid = p.Stamina > 0
			case 6:
				valid = p.Delay > 0 && p.Radius > 0 && p.Limit > 0
			case 7:
				valid = p.Stun > 0
			case 8:
				valid = p.Limit > 0 && p.Radius > 0
			case 9:
				valid = p.SpeedScale > 1 && p.WorkScale > 0 && p.WorkScale < 1
			case 10:
				valid = p.HealRate > 0 && p.Radius >= p.Near && p.Near > 0
			case 11:
				valid = p.Revive > 0 && p.ReviveHP > 0
			case 12:
				valid = p.MinHP > 0 && p.Grace > 0
			case 14:
				valid = p.Linger > 0
			}
			if !valid {
				return fmt.Errorf("heroes.json: invalid tuning for pair %d", i)
			}
			d.pairID[a][b], d.pairID[b][a] = p.ID, p.ID
		}
	}
	return nil
}
