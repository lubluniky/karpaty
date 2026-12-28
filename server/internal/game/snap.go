package game

import (
	"math"
	"sync/atomic"

	"karpaty/internal/proto"
)

// sent is an entity as it goes over the wire. Clients get only what differs from the last
// one they were sent. The connection keeps order and loses nothing, so no acks are needed.
type sent struct {
	serial                      uint32 // 0: the client does not have it
	x, z                        int32
	y                           int16
	hp, hpMax                   uint16
	state, value, target, owner uint16
	yaw, pitch, anim, r, frame  uint8
	fx                          uint8
	kind                        uint8
	typ                         uint16
}

func (e *Entity) quantize() {
	e.q = sent{e.serial, proto.Q32(e.X), proto.Q32(e.Z), proto.Q(e.Y), e.HP, e.HPMax, e.State, e.Value, e.Target, e.Owner, proto.QA(e.Yaw), proto.QA(e.Pitch), e.Anim, uint8(clamp(e.R*16, 0, 255)), e.Frame, e.Fx, e.Kind, e.Type}
}

func (q *sent) spot() proto.Spot {
	return proto.Spot{Frame: q.frame, X: float32(q.x) / proto.PosUnit, Y: proto.UnQ(q.y), Z: float32(q.z) / proto.PosUnit}
}

// Client is one connection. The network fills out, the game everything else.
type Client struct {
	out      chan []byte // messages of one tick each
	spare    chan []byte
	kick     func(reason string)
	refused  bool
	p        *Player
	base     []sent
	world    proto.World
	train    proto.Train
	trained  bool
	worldAt  uint32
	events   []proto.Event
	objs     []int
	objReset bool
	notes    []proto.Note
	pongs    []proto.Pong
	roster   bool
	slow     int
	epoch    int    // of the last Place, -1: none yet
	rev      uint32 // of the last Self
	snap     proto.Snap
	w        proto.W
	Bytes    uint64 // sent so far
	loading  atomic.Bool
}

func NewClient(kick func(string)) *Client {
	c := &Client{out: make(chan []byte, 6), spare: make(chan []byte, 8), kick: kick, objReset: true, roster: true, epoch: -1}
	return c
}

// Out gives the messages to send; give every slice back with Done.
func (c *Client) Out() <-chan []byte { return c.out }
func (c *Client) Done(b []byte) {
	select {
	case c.spare <- b:
	default:
	}
}

// Loading: they are in, but the chapter is not on their screen yet. Any goroutine may ask.
func (c *Client) Loading() bool { return c.loading.Load() }

func (c *Client) event(ev proto.Event) {
	if len(c.events) < 400 {
		c.events = append(c.events, ev)
	}
}

const near2 = 45 * 45 // further than this things move four times a second less often

func (g *Game) send() {
	if len(g.clients) == 0 {
		return
	}
	for _, e := range g.ents {
		e.quantize()
	}
	for _, c := range g.clients {
		c.loading.Store(c.p.Loading)
		// Busy with loading and reads nothing: once a second is enough, or the letters choke the line.
		if c.p.Loading && g.Silent(c.p) && g.Tick%Rate != 0 {
			continue
		}
		if len(c.out) == cap(c.out) {
			// The other side does not take it: it gets the difference later in one piece.
			if c.slow++; c.slow > Rate*8 && !c.p.Loading {
				c.kick("slow")
			}
			continue
		}
		c.slow = 0
		g.write(c)
	}
}

func (g *Game) write(c *Client) {
	select {
	case b := <-c.spare:
		c.w.B = b[:0]
	default:
		c.w.B = make([]byte, 0, 2048)
	}
	w := &c.w
	if c.roster {
		c.roster = false
		m := proto.Roster{}
		for _, p := range g.Players {
			m.List = append(m.List, proto.Mate{Id: p.ID, Name: p.Name, Hero: p.Hero, Fig: p.Fig, Online: !g.away(p), Who: p.Who, Eye: p.Eye})
		}
		m.Write(w)
	}
	// The clock runs at the client by itself; now and then it is set right.
	a, b := g.World, c.world
	a.T, b.T, a.Next, b.Next = 0, 0, 0, 0
	if a != b || g.Tick-c.worldAt > Rate*5 || c.worldAt == 0 {
		c.world, c.worldAt = g.World, g.Tick
		(&proto.State{World: g.World}).Write(w)
	}
	if c.objReset {
		m := proto.Objects{Reset: true}
		for i := range g.dirty {
			m.List = append(m.List, proto.Obj{I: uint16(i), State: g.Objects[i].State, Hp: g.Objects[i].HP})
		}
		m.Write(w)
		c.objReset = false
		c.objs = c.objs[:0]
	} else if len(c.objs) > 0 {
		m := proto.Objects{}
		for _, i := range c.objs {
			m.List = append(m.List, proto.Obj{I: uint16(i), State: g.Objects[i].State, Hp: g.Objects[i].HP})
		}
		m.Write(w)
		c.objs = c.objs[:0]
	}
	if c.epoch != int(c.p.epoch) {
		c.epoch = int(c.p.epoch)
		(&proto.Place{Frame: c.p.Frame, X: c.p.X, Y: c.p.Y, Z: c.p.Z, Yaw: c.p.Yaw, Epoch: c.p.epoch, Chapter: g.World.Chapter, Led: c.p.led}).Write(w)
	}
	g.sendTrain(c, w)
	g.diff(c)
	s := &c.snap
	s.Tick = g.Tick
	s.Write(w) // also an empty one: it carries the clock for smoothing
	if c.rev != c.p.rev {
		c.rev = c.p.rev
		(&proto.Me{Self: c.p.Self}).Write(w)
		(&proto.Quests{List: c.p.Quests}).Write(w)
	}
	if len(c.events) > 0 {
		(&proto.Events{List: c.events}).Write(w)
		c.events = c.events[:0]
	}
	for i := range c.notes {
		c.notes[i].Write(w)
	}
	c.notes = c.notes[:0]
	for i := range c.pongs {
		c.pongs[i].Write(w)
	}
	c.pongs = c.pongs[:0]
	c.Bytes += uint64(len(w.B))
	g.stats.Bytes += uint64(len(w.B))
	c.out <- w.B
	w.B = nil
}

// diff fills c.snap with what the client does not know yet.
func (g *Game) diff(c *Client) {
	s := &c.snap
	s.Gone, s.Ents = s.Gone[:0], s.Ents[:0]
	for len(c.base) < len(g.byID) {
		c.base = append(c.base, sent{})
	}
	for id := range c.base {
		if b := &c.base[id]; b.serial != 0 && g.byID[id] == nil {
			b.serial = 0
			s.Gone = append(s.Gone, uint16(id))
		}
	}
	for _, e := range g.ents {
		b, q := &c.base[e.ID], &e.q
		if *b == *q {
			continue
		}
		m := proto.Ent{Id: e.ID}
		if b.serial != q.serial || b.typ != q.typ || b.kind != q.kind { // another look is another thing
			m.Has = proto.EntHasBorn | proto.EntHasAt
			m.Born = proto.Born{Kind: e.Kind, Type: e.Type, Owner: e.Owner, R: q.r}
			m.At = q.spot()
			*b = sent{serial: q.serial, frame: q.frame, x: q.x, y: q.y, z: q.z, owner: q.owner, r: q.r, kind: q.kind, typ: q.typ}
		} else if b.owner != q.owner || b.r != q.r {
			m.Has = proto.EntHasBorn
			m.Born = proto.Born{Kind: e.Kind, Type: e.Type, Owner: e.Owner, R: q.r}
			b.owner, b.r = q.owner, q.r
		}
		// A hero is where their own client says.
		if mine := e == c.p.Entity && !c.p.led; !mine {
			dx, dz := e.WX-c.p.WX, e.WZ-c.p.WZ
			due := dx*dx+dz*dz < near2 || b.frame != q.frame || (g.Tick+uint32(e.ID))%4 == 0
			if due && b.y != q.y {
				m.Has |= proto.EntHasY
				m.Y = proto.UnQ(q.y)
				b.y = q.y
			}
			if due && (b.x != q.x || b.z != q.z || b.frame != q.frame) {
				sx, sz := int(q.x)-int(b.x), int(q.z)-int(b.z)
				if b.frame == q.frame && max(sx, -sx, sz, -sz) <= math.MaxInt8 {
					m.Has |= proto.EntHasStep
					m.Step = proto.Step{Dx: int8(sx), Dz: int8(sz)}
					b.x, b.z = q.x, q.z
				} else if m.Has&proto.EntHasBorn == 0 {
					m.Has |= proto.EntHasAt
					m.At = q.spot()
					b.x, b.z, b.frame = q.x, q.z, q.frame
				} // else the next tick: a new owner and a place together would mean a new thing
			}
			if due && b.yaw != q.yaw {
				m.Has |= proto.EntHasYaw
				m.Yaw = proto.UnQA(q.yaw)
				b.yaw = q.yaw
			}
			if b.pitch != q.pitch {
				m.Has |= proto.EntHasPitch
				m.Pitch = proto.UnQA(q.pitch)
				b.pitch = q.pitch
			}
			if b.anim != q.anim {
				m.Has |= proto.EntHasAnim
				m.Anim = q.anim
				b.anim = q.anim
			}
		}
		if b.hp != q.hp {
			m.Has |= proto.EntHasHp
			m.Hp = q.hp
			b.hp = q.hp
		}
		if b.hpMax != q.hpMax {
			m.Has |= proto.EntHasHpMax
			m.HpMax = q.hpMax
			b.hpMax = q.hpMax
		}
		if b.state != q.state {
			m.Has |= proto.EntHasState
			m.State = q.state
			b.state = q.state
		}
		if b.value != q.value {
			m.Has |= proto.EntHasValue
			m.Value = q.value
			b.value = q.value
		}
		if b.target != q.target {
			m.Has |= proto.EntHasTarget
			m.Target = q.target
			b.target = q.target
		}
		if b.fx != q.fx {
			m.Has |= proto.EntHasFx
			m.Fx = q.fx
			b.fx = q.fx
		}
		if m.Has != 0 {
			s.Ents = append(s.Ents, m)
		}
	}
}
