package game

import "karpaty/internal/proto"

// A game without a network, for bots and balance: New(files, rules, seed, ""), Enter, then
// Walk, Do and Advance in any number. Many games may run side by side, each in its goroutine.

// Enter seats a hero without a client.
func (g *Game) Enter(name string, hero uint8) *Player {
	p, first := g.seat("", name, hero)
	p.Heard = 0 // there is no client to be silent
	g.rules.Join(p, first)
	g.roster()
	return p
}

// Quit is what a lost connection does.
func (g *Game) Quit(p *Player) {
	p.Online = false
	p.Anim = proto.AnimIdle
	g.rules.Leave(p)
	if p.Bot && !p.settled { // a hero of the helper goes with it: whoever sits down chooses
		p.Who, p.Eye = 0, 0
		g.dress(p)
	}
	p.Bot = false
	g.roster()
}

// roster: everybody hears anew who is here.
func (g *Game) roster() {
	for _, c := range g.clients {
		c.roster = true
	}
}

// Walk goes through the same check as a client's move; false: not let there.
func (g *Game) Walk(p *Player, frame uint8, x, y, z, yaw float32) bool {
	ok := g.walk(p, frame, x, y, z)
	p.Yaw = yaw
	p.Moves++
	if !ok {
		p.strikes++
	}
	return ok
}

func (g *Game) Do(p *Player, a *proto.Act) { g.act(p, a) }

// Look turns the head as a move of a client does.
func (g *Game) Look(p *Player, yaw, pitch float32) {
	p.Yaw, p.Pitch = yaw, pitch
	p.Moves++
}
