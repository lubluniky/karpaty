package game

import (
	"errors"
	"io/fs"
	"log"

	"karpaty/internal/proto"
)

// Who plays whom. The core keeps the choice, because the world must stand while it is made.
//
// A client opens it with choose, item 0; one that never says so (a bot, a test) is not waited for.
// Who is taken by "I take" (item 1) and given back by item 2, until somebody says "we go" (item 3) and
// all who are here have taken. Then it is settled for good: Eye goes to 0, the rules get one act
// choose with N = Who for each. Who comes later chooses from the rest, and the world stands once more.

// Heroes is how many there are to choose from: Who is 1 to Heroes.
const Heroes = 6

// loadHeroes takes the figures from data/heroes.json. Without the file everybody keeps their own.
func (g *Game) loadHeroes() {
	var f struct {
		Heroes []struct {
			ID  uint8 `json:"id"`
			Fig uint8 `json:"fig"`
		} `json:"heroes"`
	}
	if err := g.Data("heroes", &f); err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			log.Printf("heroes: %v", err)
		}
		return
	}
	g.figs = map[uint8]uint8{}
	for _, h := range f.Heroes {
		g.figs[h.ID] = h.Fig & 1
	}
}

// dress gives the player the figure of the hero, or their own while there is none.
func (g *Game) dress(p *Player) {
	p.Fig = p.fig
	if f, ok := g.figs[p.Who]; ok {
		p.Fig = f
	}
}

// Cast gives a hero to the friend the server plays. Not saved: a person who sits down there chooses.
func (g *Game) Cast(p *Player, who uint8) {
	if p.settled || p.Who == who || who > Heroes {
		return
	}
	p.Who = who
	g.dress(p)
	g.roster()
}

// act: the choice stays here, all the rest is for the rules.
func (g *Game) act(p *Player, a *proto.Act) {
	switch a.Do {
	case proto.DoChoose:
		g.choose(p, uint8(min(a.N, 255)), a.Item)
	case proto.DoMode:
		g.mode(uint8(min(a.N, 255)))
	case proto.DoAbility:
		if p.Bot || p.settled || p.Who == 0 { // taken is not yet gone
			g.rules.Act(p, a)
		}
	default:
		g.rules.Act(p, a)
	}
}

func (g *Game) choose(p *Player, n uint8, item uint16) {
	if p.settled || n > Heroes {
		return
	}
	who, eye := p.Who, p.Eye
	switch item {
	case 0:
		if p.choosing = p.choosing || p.Who == 0; n == 0 {
			n = p.Who // the light of one who has taken never goes out: Eye 0 means it is over
		}
		p.Eye = n
	case 1:
		if n == 0 {
			return
		}
		for _, o := range g.Players {
			if o == p || o.Who != n {
				continue
			}
			if o.Online || o.settled {
				g.EmitTo(p, proto.Event{What: proto.WhatFail, Has: proto.EventHasKey, Key: "fail.hero_taken"})
				return
			}
			o.Who, o.Eye = 0, 0 // held it and went away before it was over
			g.dress(o)
		}
		p.Who, p.Eye, p.choosing = n, n, false
	case 2:
		if p.Who == 0 {
			return
		}
		p.Who, p.choosing = 0, true
	case 3:
		g.settle()
		return
	default:
		return
	}
	g.dress(p)
	if p.Who != who || p.Eye != eye {
		g.roster()
	}
}

// settle: if everybody who is here has taken somebody, they go.
func (g *Game) settle() {
	fresh := false
	for _, p := range g.Players {
		if p.Online && !p.Bot {
			if p.Who == 0 {
				return
			}
			fresh = fresh || !p.settled
		}
	}
	if !fresh {
		return
	}
	var now []*Player
	for _, p := range g.Players {
		if p.Online && !p.Bot && !p.settled {
			p.settled, p.choosing, p.Eye = true, false, 0
			now = append(now, p)
		}
	}
	g.roster()
	for _, p := range now {
		// Whoever presses a button sees the game, so the rules think. This one is not a button.
		loading, paused, blind := p.Loading, p.Paused, p.Blind
		g.rules.Act(p, &proto.Act{Do: proto.DoChoose, Has: proto.ActHasN, N: uint16(p.Who)})
		p.Loading, p.Paused, p.Blind = loading, paused, blind
	}
}

// mode: whoever presses, until somebody has gone in with it.
func (g *Game) mode(n uint8) {
	if n != 1 && n != 2 {
		return
	}
	for _, p := range g.Players {
		if p.settled {
			return
		}
	}
	g.World.Mode = n
}

// chooses: they are at the choice, and the world waits for them.
func (g *Game) chooses(p *Player) bool {
	return p.Online && !p.Bot && !p.settled && (p.choosing || p.Who != 0) && !g.away(p)
}

// kept is what goes into the save: a choice that is not over begins anew.
func (p *Player) kept() uint8 {
	if p.settled {
		return p.Who
	}
	return 0
}
