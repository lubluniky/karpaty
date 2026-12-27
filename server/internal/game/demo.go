package game

import (
	"encoding/json"
	"math"

	"karpaty/internal/proto"
)

// Demo stands in for the rules: monsters run after the players, trees fall. It measures the
// core and lets the client live before the real rules are there.
type Demo struct {
	g        *Game
	Monsters int
}

func (d *Demo) Tables(g *Game) (Tables, error) {
	d.g = g
	return Tables{Types: []string{"", "whisper", "campfire", "wall"}, Items: []string{"", "wood", "stone", "berry", "axe", "torch"}, Recipes: []string{"", "campfire", "wall"}}, nil
}
func (d *Demo) Start(g *Game, saved json.RawMessage) error {
	if saved != nil {
		return nil
	}
	g.World.Day, g.World.Phase, g.World.Len = 1, proto.PhaseNight, 180
	c := g.Map.Points["camp1"]
	f := g.Spawn(proto.KindBuild, 2, c.X, c.Z)
	f.R, f.HP, f.HPMax, f.State, f.Value = 0.6, 100, 100, 1, 80
	g.Block(f)
	for i := range d.Monsters {
		a := float64(i) * 2.4
		r := 20 + float64(i%30)
		m := g.Spawn(proto.KindMonster, 1, c.X+float32(r*math.Sin(a)), c.Z+float32(r*math.Cos(a)))
		m.R, m.HP, m.HPMax = 0.3, 20, 20
	}
	return nil
}
func (d *Demo) Join(p *Player, first bool) {
	if first {
		p.HP, p.HPMax = 100, 100
		p.Self = proto.Self{Hp: 100, HpMax: 100, Stamina: 1000, Food: 1000, Warmth: 1000, Light: 1000, Speed: 100, Slots: make([]proto.Slot, 12)}
		p.Self.Slots[0] = proto.Slot{Item: 4, N: 1}
	}
	p.Touch()
}
func (d *Demo) Leave(*Player) {}
func (d *Demo) Act(p *Player, a *proto.Act) {
	switch a.Do {
	case proto.DoChop, proto.DoMine, proto.DoUse:
		if i := int(a.Obj); a.Has&proto.ActHasObj != 0 && i < len(d.g.Objects) && d.g.Objects[i].State == 0 && hyp(d.g.Objects[i].X-p.X, d.g.Objects[i].Z-p.Z) < 3 {
			d.g.SetObject(i, 1, 0)
			p.Self.Slots[1].Item = 1
			p.Self.Slots[1].N += 3
			p.Touch()
			d.g.Emit(proto.Event{What: proto.WhatChop, Has: proto.EventHasSrc | proto.EventHasAt, Src: p.ID, At: proto.Vec{X: d.g.Objects[i].X, Z: d.g.Objects[i].Z}})
		}
	case proto.DoAttack:
		d.g.Near(p.X, p.Z, 2.2, func(e *Entity) bool {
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
	d.g.World.T += dt
	if d.g.World.T > d.g.World.Len {
		d.g.World.T = 0
		d.g.World.Phase = (d.g.World.Phase + 1) % 4
	}
	d.g.Each(proto.KindMonster, func(e *Entity) {
		var t *Player
		for _, p := range d.g.Players {
			if p.Online && (t == nil || hyp(p.X-e.X, p.Z-e.Z) < hyp(t.X-e.X, t.Z-e.Z)) {
				t = p
			}
		}
		if t == nil {
			return
		}
		a := proto.AnimRun
		if d.g.Chase(e, t.Entity, 3.2, dt) == Arrived {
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
