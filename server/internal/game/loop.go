package game

import (
	"cmp"
	"context"
	"crypto/rand"
	"encoding/hex"
	"log"
	"slices"
	"strings"
	"time"

	"karpaty/internal/proto"
)

type input struct {
	c     *Client
	what  uint8 // proto.Tag* of a client message, 0 when the connection is gone
	hello proto.Hello
	move  proto.Move
	act   *proto.Act
	ping  uint32
}

// Stats is how the server feels.
type Stats struct {
	Ticks   uint64        `json:"ticks"`
	Busy    time.Duration `json:"busy_ns"`
	Worst   time.Duration `json:"worst_ns"`
	Late    uint64        `json:"late"`
	Bytes   uint64        `json:"bytes"`
	Ents    int           `json:"entities"`
	Online  int           `json:"online"`
	Refused int           `json:"moves_refused"`
	Chapter uint8         `json:"chapter"` // a page asks before it builds the world
	Seats   [2]string     `json:"seats"`   // who sits there now, "" is free: the ticket offers the other half
}

// Receive takes one message of a client; it may wait. An error means: drop the connection.
func (g *Game) Receive(ctx context.Context, c *Client, b []byte) error {
	r := proto.R{B: b}
	for len(r.B) > 0 && r.Err == nil {
		in := input{c: c, what: r.U8()}
		switch in.what {
		case proto.TagHello:
			in.hello.Read(&r)
		case proto.TagMove:
			in.move.Read(&r)
		case proto.TagAct:
			in.act = &proto.Act{}
			in.act.Read(&r)
		case proto.TagPing:
			in.ping = r.U32()
		default:
			return proto.ErrShort
		}
		if r.Err != nil {
			return r.Err
		}
		select {
		case g.in <- in:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return r.Err
}

// Gone says the connection has ended.
func (g *Game) Gone(ctx context.Context, c *Client) {
	select {
	case g.in <- input{c: c}:
	case <-ctx.Done():
	}
}

// Run is the game itself. It ends with ctx and saves then.
func (g *Game) Run(ctx context.Context) error {
	g.publish() // the page asks which chapter to build before anybody has come in
	g.saving = make(chan []byte, 1)
	done := make(chan struct{})
	go func() { defer close(done); g.writer() }()
	defer func() {
		g.save(true)
		close(g.saving)
		<-done
	}()
	t := time.NewTicker(time.Second / Rate)
	defer t.Stop()
	for {
		// Nobody here: the world stands still and so does the processor.
		if g.online() == 0 && len(g.clients) == 0 {
			t.Stop()
			select {
			case <-ctx.Done():
				return nil
			case in := <-g.in:
				g.handle(&in)
			}
			t.Reset(time.Second / Rate)
			continue
		}
		select {
		case <-ctx.Done():
			return nil
		case in := <-g.in:
			g.handle(&in)
			continue
		case at := <-t.C:
			if time.Since(at) > 20*time.Millisecond {
				g.stats.Late++
			}
		}
		from := time.Now()
		if g.online() > 0 {
			if err := g.Advance(); err != nil {
				return err
			}
		} else {
			g.Tick++
		}
		g.send()
		if g.Now > g.nextSav {
			g.nextSav = g.Now + 5 // takes a tenth of a millisecond
			g.save(false)
		}
		d := time.Since(from)
		g.stats.Ticks++
		g.stats.Busy += d
		g.stats.Worst = max(g.stats.Worst, d)
		g.publish()
	}
}

func (g *Game) online() (n int) {
	for _, p := range g.Players {
		if p.Online {
			n++
		}
	}
	return
}

func (g *Game) handle(in *input) {
	c := in.c
	if in.what == proto.TagHello {
		if c.p == nil && !c.refused {
			g.hello(c, &in.hello)
		}
		return
	}
	if in.what == 0 {
		g.drop(c)
		return
	}
	if c.p == nil || !slices.Contains(g.clients, c) {
		return
	}
	c.p.Heard = g.Tick
	switch in.what {
	case proto.TagMove:
		g.move(c.p, &in.move)
	case proto.TagAct:
		if in.act.Do == proto.DoReady {
			c.p.Loading = false
		}
		g.act(c.p, in.act)
	case proto.TagPing:
		c.pongs = append(c.pongs, proto.Pong{T: in.ping, Tick: g.Tick})
	}
}

func (g *Game) refuse(c *Client, why string) {
	w := proto.W{}
	(&proto.Refuse{Reason: why}).Write(&w)
	select {
	case c.out <- w.B:
	default:
	}
	c.refused = true
	c.kick(why)
}

func (g *Game) hello(c *Client, h *proto.Hello) {
	h.Hero &= 1
	if h.Version != proto.Version {
		g.refuse(c, "version")
		return
	}
	// A hero is a place at the table. The one who comes with the key of it, or finds it
	// empty, takes it: a page on the home screen does not know the key of the same page in Safari.
	for _, o := range g.clients {
		// A living client sends something every second. A dead one may look alive for long: the
		// Tailscale proxy on this Mac keeps its connection open.
		if o.p.Hero == h.Hero && o.p.token != h.Token && g.Tick-o.p.Heard < Rate*5/2 {
			g.refuse(c, "hero_taken")
			return
		}
	}
	p, first := g.seat(h.Token, h.Name, h.Hero)
	p.fig = h.Fig & 1
	g.dress(p)
	for _, o := range slices.Clone(g.clients) {
		if o.p == p {
			g.clients = slices.DeleteFunc(g.clients, func(x *Client) bool { return x == o })
			o.kick("replaced")
		}
	}
	c.p = p
	p.Heard = g.Tick
	g.clients = append(g.clients, c)
	w := proto.W{}
	(&proto.Welcome{Version: proto.Version, Id: p.ID, Token: p.token, Tick: g.Tick, Rate: Rate, Chapter: g.World.Chapter,
		Types: g.tables.Types, Items: g.tables.Items, Recipes: g.tables.Recipes}).Write(&w)
	c.out <- w.B
	p.Loading = true
	p.moved, p.Heard, p.late = g.Tick, g.Tick, 0
	g.Put(p, p.Frame, p.X, p.Y, p.Z)
	p.rev++
	p.choosing = false // the new page says it itself, if it asks
	if p.Who == 0 {
		p.Eye = 0
	}
	g.rules.Join(p, first)
	g.roster()
	log.Printf("%s is here", p.Name)
}

// seat finds the place of a player, a new one or one who was here before.
func (g *Game) seat(token, name string, hero uint8) (p *Player, first bool) {
	hero &= 1
	for _, q := range g.Players {
		if q.Hero == hero {
			p = q
		}
	}
	if p == nil {
		first = true
		e := g.Spawn(proto.KindPlayer, uint16(hero), 0, 0)
		g.SetFrame(e, 2, 0, g.Cars[1].Floor, 1-2*float32(hero))
		e.R = 0.35
		p = &Player{Entity: e, Hero: hero, SpeedK: 1}
		g.Players = append(g.Players, p)
	}
	if token == "" || token != p.token {
		b := make([]byte, 16)
		_, _ = rand.Read(b)
		p.token = hex.EncodeToString(b)
	}
	if len(name) > 40 {
		name = name[:40]
	}
	name = strings.ToValidUTF8(name, "") // the cut may go through a letter
	p.Name = cmp.Or(name, p.Name)
	if p.Bot && !p.settled {
		p.Who, p.Eye = 0, 0 // the server played it, not they
	}
	p.Online, p.Bot = true, false
	return p, first
}

func (g *Game) drop(c *Client) {
	if !slices.Contains(g.clients, c) {
		return
	}
	g.clients = slices.DeleteFunc(g.clients, func(x *Client) bool { return x == c })
	c.p.Online = false
	c.p.Anim = proto.AnimIdle
	c.p.choosing = false
	g.rules.Leave(c.p)
	g.roster()
	log.Printf("%s has left", c.p.Name)
	if g.online() == 0 {
		g.save(false)
		g.publish()
	}
}
