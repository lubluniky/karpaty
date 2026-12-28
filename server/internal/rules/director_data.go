package rules

import (
	"fmt"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// One row per species. The three weights are independent. Exclusion is
// symmetric and applies for as long as either participant is still present.
type role struct {
	Monster           string
	Watch, Stop, Ride int
	Limit             int
	Excludes          []string
	typ               uint16
	blocked           []uint16
}

type difficultyDef struct {
	Cadence, Skip, Damage                         float32
	CoverChance, CoverRaise, CoverTime, CoverFear float32
}

type nightDef struct {
	Stalk struct {
		YardContacts, CalmContacts                                              uint8
		Warning, Trail, Lunge, Spring, Recoil, Follow, Noise, Learn, Near, Side float32
		Turn, Rush, Listen                                                      float64
	}
	Hard  difficultyDef
	Cast  []role
	Space struct {
		Tries                 int
		Clear, Ahead, Spacing float32
		Watch, Stop, Rail     [2]float32
	}
	Stop struct {
		WatchEvery, KnockEvery, Wave, Rest, Cadence [2]float32
		Call, Retry                                 float32
	}
	Ride struct {
		Release, Rest, Distant [2]float32
		Skip, Clear            float32
	}
	Pair   struct{ Apart, Hurt, LowFire, Stalled, Relief, Rescue, Recovery float32 }
	Danger struct{ Waiting, Crowd, Inside, Roof, Down, Rest float32 }
}

func (n *nightDef) load(g *game.Game, d *data) error {
	if err := g.Data("director", n); err != nil {
		return err
	}
	s, w, r, p := &n.Space, &n.Stop, &n.Ride, &n.Pair
	for _, a := range [][2]float32{s.Watch, s.Stop, s.Rail, w.WatchEvery, w.KnockEvery, w.Wave, w.Rest, w.Cadence, r.Release, r.Rest, r.Distant} {
		if a[0] <= 0 || a[1] < a[0] {
			return fmt.Errorf("director.json: invalid range %v", a)
		}
	}
	if len(n.Cast) == 0 || s.Tries < 1 || s.Clear <= 0 || s.Ahead <= s.Clear || s.Spacing <= 0 || w.Call <= 0 || w.Retry <= 0 || r.Clear <= 0 || r.Skip < 0 || r.Skip > 1 || p.Relief <= 0 || p.Relief > 1 || p.Apart <= 0 || p.Stalled <= 0 || p.Rescue <= 0 || p.Recovery <= 0 {
		return fmt.Errorf("director.json: invalid cast, distance, timing or probability")
	}
	c := &n.Stalk
	if c.CalmContacts == 0 || c.CalmContacts > c.YardContacts || c.Warning <= 0 || c.Trail <= 0 || c.Lunge <= 0 || c.Spring <= 0 || c.Recoil <= 0 || c.Follow <= 0 || c.Noise <= 0 || c.Learn <= 0 || c.Near <= 0 || c.Side <= 0 || c.Turn <= 0 || c.Listen <= 0 || c.Rush <= max(c.Turn, c.Listen) {
		return fmt.Errorf("director.json: invalid stalk distance or timing")
	}
	h := &n.Hard
	if h.Cadence <= 0 || h.Cadence > 1 || h.Skip < 0 || h.Skip > 1 || h.Damage < 1 ||
		h.CoverChance < 0 || h.CoverChance > 1 || h.CoverRaise <= 0 || h.CoverTime <= 0 || h.CoverFear <= 0 || h.CoverFear > 1 {
		return fmt.Errorf("director.json: invalid hard mode timing, probability or multiplier")
	}
	for i := range n.Cast {
		c := &n.Cast[i]
		k := d.monsters.find(c.Monster)
		if k < 0 || c.Limit < 0 || c.Stop < 0 || c.Watch < 0 || c.Ride < 0 || c.Stop+c.Watch+c.Ride == 0 {
			return fmt.Errorf("director.json: invalid monster or weight for %q", c.Monster)
		}
		c.typ = d.tMonster + uint16(k)
		for j := range i {
			if n.Cast[j].typ == c.typ {
				return fmt.Errorf("director.json: duplicate %s", c.Monster)
			}
		}
	}
	for i := range n.Cast {
		c := &n.Cast[i]
		for _, name := range c.Excludes {
			k := d.monsters.find(name)
			if k < 0 || name == c.Monster {
				return fmt.Errorf("director.json: invalid exclusion %q for %s", name, c.Monster)
			}
			typ := d.tMonster + uint16(k)
			c.blocked = append(c.blocked, typ)
			for j := range n.Cast {
				if n.Cast[j].typ == typ {
					n.Cast[j].blocked = append(n.Cast[j].blocked, c.typ)
				}
			}
		}
	}
	return nil
}

// chooseRole is called only at a possible entrance. Weighted reservoir
// sampling needs neither a temporary slice nor a map traversal.
func (r *Rules) chooseRole(mode int) uint16 {
	var choice uint16
	total := 0
	for i := range r.d.night.Cast {
		c := &r.d.night.Cast[i]
		weight := c.Stop
		switch mode {
		case modeWatch:
			weight = c.Watch
		case modeJump:
			weight = c.Ride
		}
		if weight == 0 || r.d.md(c.typ).Chapter > r.g.World.Chapter {
			continue
		}
		if (c.Limit > 0 || len(c.blocked) > 0) && !r.roomFor(c, mode) {
			continue
		}
		total += weight
		if choice == 0 || r.g.Rand.Intn(total) < weight {
			choice = c.typ
		}
	}
	return choice
}

// A chapter may own monsters outside r.mons. They participate in exclusions,
// but querying them must not initialise or replace their script data.
func (r *Rules) roomFor(c *role, mode int) bool {
	here, blocked := 0, false
	r.g.Each(proto.KindMonster, func(e *game.Entity) {
		if m, _ := e.Data.(*Mon); m != nil && (m.Mode == modeFade || m.Mode == modeFlee) {
			return
		}
		if e.Type == c.typ {
			here++
		}
		for _, other := range c.blocked {
			if other == e.Type {
				blocked = true
			}
		}
	})
	if blocked {
		return false
	}
	if c.Limit == 0 || here < c.Limit {
		return true
	}
	// Calling a watcher already in the woods doesn't add another body.
	if mode == modeCome {
		for _, e := range r.mons {
			if r.canCall(e, c.typ) {
				return true
			}
		}
	}
	return false
}
