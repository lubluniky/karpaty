// Package wsc is a player without a screen: for bots and tests.
package wsc

import (
	"bufio"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"karpaty/internal/proto"
)

type Ent struct {
	Kind         uint8
	Type         uint16
	Frame        uint8
	X, Y, Z, Yaw float32
	Anim         uint8
	HP, State    uint16
	Value, Owner uint16
	HPMax        uint16
	Target       uint16
	Pitch        float32
	R            uint8
	Fx           uint8
}

type Bot struct {
	Me      uint16
	Token   string
	Tables  proto.Welcome
	Epoch   uint8
	Frame   uint8
	X, Y, Z float32
	Train   proto.Train
	World   proto.World
	Self    proto.Self
	Quests  []proto.Quest
	Ents    map[uint16]*Ent
	Objects map[uint16]proto.Obj
	Mates   []proto.Mate
	Want    uint8 // whom to play; 0: 3 at place 0, 2 at place 1. Taken: the first who is free
	Events  []proto.Event
	Notes   []proto.Note
	Refused string
	Places  int
	Bytes   int
	Tick    uint32
	Err     error
	Mu      sync.Mutex

	c   net.Conn
	r   *bufio.Reader
	w   proto.W
	seq uint8
	wmu sync.Mutex
}

// Dial enters the game.
func Dial(addr, token, name string, hero uint8) (*Bot, error) {
	var c net.Conn
	var err error
	if h, ok := strings.CutPrefix(addr, "https://"); ok { // the link the players open
		addr = strings.TrimSuffix(h, "/")
		c, err = tls.DialWithDialer(&net.Dialer{Timeout: 10 * time.Second}, "tcp", addr, nil)
	} else {
		c, err = net.DialTimeout("tcp", addr, 5*time.Second)
	}
	if err != nil {
		return nil, err
	}
	key := make([]byte, 16)
	_, _ = rand.Read(key)
	fmt.Fprintf(c, "GET /ws HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: %s\r\n\r\n", addr, base64.StdEncoding.EncodeToString(key))
	b := &Bot{c: c, r: bufio.NewReaderSize(c, 32<<10), Ents: map[uint16]*Ent{}, Objects: map[uint16]proto.Obj{}}
	res, err := http.ReadResponse(b.r, nil)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != 101 {
		return nil, fmt.Errorf("answer %s", res.Status)
	}
	b.Send(&proto.Hello{Version: proto.Version, Token: token, Name: name, Hero: hero, Fig: hero})
	go b.read()
	return b, nil
}

type message interface{ Write(*proto.W) }

func (b *Bot) Send(m message) {
	b.wmu.Lock()
	defer b.wmu.Unlock()
	b.w.Reset()
	m.Write(&b.w)
	n := len(b.w.B)
	h := []byte{0x82}
	if n < 126 {
		h = append(h, 0x80|byte(n))
	} else {
		h = binary.BigEndian.AppendUint16(append(h, 0x80|126), uint16(n))
	}
	h = append(h, 0, 0, 0, 0) // a mask of zeroes
	_, _ = b.c.Write(append(h, b.w.B...))
}

// Walk says where the hero is now.
func (b *Bot) Walk(frame uint8, x, y, z, yaw float32, anim uint8) {
	b.Mu.Lock()
	b.Frame, b.X, b.Y, b.Z = frame, x, y, z
	b.seq++
	m := proto.Move{Seq: b.seq, Frame: frame, X: x, Y: y, Z: z, Yaw: yaw, Anim: anim, Epoch: b.Epoch}
	b.Mu.Unlock()
	b.Send(&m)
}
func (b *Bot) Close() { b.c.Close() }

func (b *Bot) read() {
	defer func() {
		if r := recover(); r != nil {
			b.Err = fmt.Errorf("%v", r)
		}
	}()
	for {
		var h [2]byte
		if _, err := io.ReadFull(b.r, h[:]); err != nil {
			b.Mu.Lock()
			b.Err = err
			b.Mu.Unlock()
			return
		}
		n := int(h[1] & 127)
		if n == 126 {
			var l [2]byte
			_, _ = io.ReadFull(b.r, l[:])
			n = int(binary.BigEndian.Uint16(l[:]))
		} else if n == 127 {
			var l [8]byte
			_, _ = io.ReadFull(b.r, l[:])
			n = int(binary.BigEndian.Uint64(l[:]))
		}
		p := make([]byte, n)
		if _, err := io.ReadFull(b.r, p); err != nil {
			continue
		}
		b.Mu.Lock()
		b.Bytes += n + 2
		if h[0]&15 == 2 {
			b.Take(p)
		}
		b.Mu.Unlock()
	}
}

// Mirror believes what it is told by Take, without a connection.
func Mirror() *Bot { return &Bot{Ents: map[uint16]*Ent{}, Objects: map[uint16]proto.Obj{}} }

func (b *Bot) Take(p []byte) {
	r := proto.R{B: p}
	for len(r.B) > 0 && r.Err == nil {
		switch t := r.U8(); t {
		case proto.TagWelcome:
			b.Tables.Read(&r)
			b.Me, b.Token = b.Tables.Id, b.Tables.Token
			b.Ents = map[uint16]*Ent{}
		case proto.TagRefuse:
			var m proto.Refuse
			m.Read(&r)
			b.Refused = m.Reason
		case proto.TagSnap:
			var m proto.Snap
			m.Read(&r)
			b.Tick = m.Tick
			for _, id := range m.Gone {
				if b.Ents[id] == nil {
					panic(fmt.Sprintf("%d is gone, but was never here", id))
				}
				delete(b.Ents, id)
			}
			for i := range m.Ents {
				b.ent(&m.Ents[i])
			}
		case proto.TagEvents:
			var m proto.Events
			m.Read(&r)
			b.Events = append(b.Events, m.List...)
		case proto.TagObjects:
			var m proto.Objects
			m.Read(&r)
			if m.Reset {
				b.Objects = map[uint16]proto.Obj{}
			}
			for _, o := range m.List {
				b.Objects[o.I] = o
			}
		case proto.TagState:
			var m proto.State
			m.Read(&r)
			b.World = m.World
		case proto.TagMe:
			var m proto.Me
			m.Read(&r)
			b.Self = m.Self
		case proto.TagQuests:
			var m proto.Quests
			m.Read(&r)
			b.Quests = m.List
		case proto.TagPlace:
			var m proto.Place
			m.Read(&r)
			b.Frame, b.X, b.Y, b.Z, b.Epoch = m.Frame, m.X, m.Y, m.Z, m.Epoch
			b.Places++
		case proto.TagRail:
			var m proto.Rail
			m.Read(&r)
			b.Train = m.Train
		case proto.TagNote:
			var m proto.Note
			m.Read(&r)
			b.Notes = append(b.Notes, m)
		case proto.TagPong:
			var m proto.Pong
			m.Read(&r)
		case proto.TagRoster:
			var m proto.Roster
			m.Read(&r)
			b.Mates = m.List
			b.choose()
		default:
			panic(fmt.Sprintf("message %d", t))
		}
	}
	if r.Err != nil {
		panic(r.Err)
	}
}

// choose takes a hero at once, without looking at them: the world never waits for a bot.
func (b *Bot) choose() {
	if b.c == nil {
		return
	}
	taken, want := map[uint8]bool{}, b.Want
	for _, m := range b.Mates {
		if m.Id != b.Me {
			taken[m.Who] = true
			continue
		}
		if m.Who != 0 {
			if m.Eye != 0 { // refused until the other one has taken too, but then the roster comes again
				b.Send(&proto.Act{Do: proto.DoChoose, Has: proto.ActHasItem, Item: 3})
			}
			return
		}
		if want == 0 {
			want = 3 - m.Hero&1
		}
	}
	for n := uint8(1); taken[want] && n <= 6; n++ {
		want = n
	}
	if want != 0 {
		b.Send(&proto.Act{Do: proto.DoChoose, Has: proto.ActHasItem | proto.ActHasN, Item: 1, N: uint16(want)})
	}
}

func (b *Bot) ent(m *proto.Ent) {
	e := b.Ents[m.Id]
	if m.Has&proto.EntHasBorn != 0 {
		if e == nil || m.Has&proto.EntHasAt != 0 { // with a place it is somebody new
			e = &Ent{}
			b.Ents[m.Id] = e
		}
		e.Kind, e.Type, e.Owner, e.R = m.Born.Kind, m.Born.Type, m.Born.Owner, m.Born.R
	}
	if e == nil {
		panic(fmt.Sprintf("news of %d, who was never born", m.Id))
	}
	if m.Has&proto.EntHasAt != 0 {
		e.Frame, e.X, e.Y, e.Z = m.At.Frame, m.At.X, m.At.Y, m.At.Z
	}
	if m.Has&proto.EntHasStep != 0 {
		e.X += float32(m.Step.Dx) / proto.PosUnit
		e.Z += float32(m.Step.Dz) / proto.PosUnit
	}
	if m.Has&proto.EntHasY != 0 {
		e.Y = m.Y
	}
	if m.Has&proto.EntHasYaw != 0 {
		e.Yaw = m.Yaw
	}
	if m.Has&proto.EntHasAnim != 0 {
		e.Anim = m.Anim
	}
	if m.Has&proto.EntHasHp != 0 {
		e.HP = m.Hp
	}
	if m.Has&proto.EntHasState != 0 {
		e.State = m.State
	}
	if m.Has&proto.EntHasHpMax != 0 {
		e.HPMax = m.HpMax
	}
	if m.Has&proto.EntHasTarget != 0 {
		e.Target = m.Target
	}
	if m.Has&proto.EntHasPitch != 0 {
		e.Pitch = m.Pitch
	}
	if m.Has&proto.EntHasFx != 0 {
		e.Fx = m.Fx
	}
	if m.Has&proto.EntHasValue != 0 {
		e.Value = m.Value
	}
}
