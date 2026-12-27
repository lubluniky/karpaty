package game

import (
	"encoding/json"
	"math"

	"karpaty/internal/proto"
)

// Demo stands in for the rules: the train goes round and round between stops, monsters run
// after the players. It measures the core and lets the client live before the real rules are there.
type Demo struct {
	g        *Game
	Monsters int
	Go       bool // ride at once and never stop
}

func (d *Demo) Tables(g *Game) (Tables, error) {
	d.g = g
	return Tables{Types: []string{"", "faceless"}, Items: []string{"", "wood", "axe", "flashlight"}, Recipes: []string{""}}, nil
}
func (d *Demo) Start(g *Game, saved json.RawMessage) error {
	if saved != nil {
		return nil
	}
	g.World.Phase, g.World.Next = proto.PhaseStop, 600
	g.Train.Pressure, g.Train.Water, g.Train.Fire = 80, 80, 60
	p := &g.Pose[2]
	for i := range d.Monsters {
		a := float64(i) * 2.4
		r := 20 + float64(i%30)
		m := g.Spawn(proto.KindMonster, 1, p.X+float32(r*math.Sin(a)), p.Z+float32(r*math.Cos(a)))
		m.R, m.HP, m.HPMax = 0.3, 20, 20
	}
	return nil
}
func (d *Demo) Join(p *Player, first bool) {
	if first {
		p.HP, p.HPMax = 100, 100
		p.Self = proto.Self{Hp: 100, HpMax: 100, Stamina: 1000, Food: 1000, Warmth: 1000, Speed: 100, Slots: make([]proto.Slot, 12)}
		p.Self.Slots[0] = proto.Slot{Item: 2, N: 1}
		p.Self.Slots[1] = proto.Slot{Item: 3, N: 1}
	}
	p.Touch()
}
func (d *Demo) Leave(*Player) {}
func (d *Demo) Act(p *Player, a *proto.Act) {
	switch a.Do {
	case proto.DoWork, proto.DoUse:
		if i := int(a.Obj); a.Has&proto.ActHasObj != 0 && i < len(d.g.Objects) && d.g.Objects[i].State == 0 && hyp(d.g.Objects[i].X-p.WX, d.g.Objects[i].Z-p.WZ) < 3 {
			d.g.SetObject(i, 1, 0)
			p.Self.Slots[2].Item = 1
			p.Self.Slots[2].N += 3
			p.Touch()
			d.g.Emit(proto.Event{What: proto.WhatChop, Has: proto.EventHasSrc | proto.EventHasAt, Src: p.ID, At: proto.Vec{X: d.g.Objects[i].X, Z: d.g.Objects[i].Z}})
		}
	case proto.DoThrottle:
		d.Go = !d.Go
		if a.Has&proto.ActHasN != 0 { // at full speed at once, for tests
			d.g.Train.V = float32(a.N)
		}
	case proto.DoAttack:
		d.g.Near(p.WX, p.WZ, 2.2, func(e *Entity) bool {
			if e.Kind == proto.KindMonster {
				d.g.Emit(proto.Event{What: proto.WhatDie, Has: proto.EventHasSrc | proto.EventHasDst, Src: p.ID, Dst: e.ID})
				d.g.Remove(e)
				return false
			}
			return true
		})
	}
}
func (d *Demo) Tick(dt float32) {
	g, t := d.g, &d.g.Train
	g.World.T += dt
	want := float32(0)
	if d.Go && t.S < g.Map.Rail.Len()-80 {
		want = 14
	}
	t.V += clamp(want-t.V, -1.5*dt, 0.7*dt)
	t.S += t.V * dt
	g.World.Phase = proto.PhaseStop
	if t.V > 0.05 {
		g.World.Phase = proto.PhaseRide
	}
	g.Each(proto.KindMonster, func(e *Entity) {
		var t *Player
		for _, p := range g.Players {
			if p.Online && (t == nil || hyp(p.WX-e.WX, p.WZ-e.WZ) < hyp(t.WX-e.WX, t.WZ-e.WZ)) {
				t = p
			}
		}
		if t == nil {
			return
		}
		a := proto.AnimGallop
		if g.Chase(e, t.Entity, 6, dt) == Arrived {
			a = proto.AnimAttack
		}
		if e.Anim&127 != a {
			e.Play(a)
		}
		e.Target = t.ID
	})
}
func (d *Demo) Save() any           { return struct{}{} }
func (d *Demo) NewData(*Entity) any { return nil }
