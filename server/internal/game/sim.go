package game

import "karpaty/internal/proto"

// A game without a network, for bots and balance: New(files, rules, seed, ""), Enter, then
// Walk, Do and Advance in any number. Many games may run side by side, each in its goroutine.

// Enter seats a hero without a client.
func (g *Game) Enter(name string, hero uint8) *Player {
	p, first := g.seat("", name, hero)
	g.rules.Join(p, first)
	return p
}

// Quit is what a lost connection does.
func (g *Game) Quit(p *Player) {
	p.Online = false
	p.Anim = proto.AnimIdle
	g.rules.Leave(p)
}

// Walk goes through the same check as a client's move; false: not let there.
func (g *Game) Walk(p *Player, x, z, yaw float32) bool {
	d := hyp(x-p.X, z-p.Z)
	p.Yaw = yaw
	if !g.allowed(p, x, z, d) {
		p.strikes++
		return false
	}
	p.budget -= d
	p.X, p.Z = x, z
	g.place(p.Entity)
	return true
}

func (g *Game) Do(p *Player, a *proto.Act) { g.rules.Act(p, a) }
