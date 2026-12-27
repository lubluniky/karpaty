package game

import (
	"encoding/binary"
	"encoding/json"
	"flag"
	"math"
	"math/rand"
	"os"
	"runtime"
	"testing"

	"karpaty/internal/proto"
	"karpaty/internal/wsc"
)

var (
	soak = flag.Int("soak", 6000, "ticks of the mirror test, 72000 is an hour")
	dump = flag.String("dump", "", "write what the second client got and what it must see, for tools/net/lab.ts")
)

// same finds what the client believes wrong.
func same(t *testing.T, g *Game, c *Client, b *wsc.Bot) {
	t.Helper()
	if len(b.Ents) != len(g.ents) {
		t.Fatalf("tick %d: %d entities at the client, %d here", g.Tick, len(b.Ents), len(g.ents))
	}
	for _, e := range g.ents {
		e.quantize()
		q, m := &e.q, b.Ents[e.ID]
		if m == nil {
			t.Fatalf("tick %d: the client has no %d", g.Tick, e.ID)
		}
		w := *m
		if e == c.p.Entity { // their own place they know better
			w.Frame, w.X, w.Y, w.Z, w.Yaw, w.Pitch, w.Anim = q.frame, float32(q.x)/64, proto.UnQ(q.y), float32(q.z)/64, proto.UnQA(q.yaw), proto.UnQA(q.pitch), q.anim
		}
		if w != (wsc.Ent{Kind: e.Kind, Type: e.Type, Owner: e.Owner, Frame: q.frame, X: float32(q.x) / 64, Y: proto.UnQ(q.y), Z: float32(q.z) / 64, Yaw: proto.UnQA(q.yaw), Pitch: proto.UnQA(q.pitch), Anim: q.anim, HP: q.hp, HPMax: q.hpMax, State: q.state, Value: q.value, Target: q.target, R: q.r}) {
			t.Fatalf("tick %d: %d is %+v at the client, here %+v", g.Tick, e.ID, w, *q)
		}
	}
	for i := range g.dirty {
		if o := b.Objects[uint16(i)]; o.State != g.Objects[i].State || o.Hp != g.Objects[i].HP {
			t.Fatalf("tick %d: object %d is %+v at the client, here %+v", g.Tick, i, o, g.Objects[i])
		}
	}
	if b.Train != g.Train {
		t.Fatalf("tick %d: train %+v, here %+v", g.Tick, b.Train, g.Train)
	}
}

// Everything happens at once for a long time, one client is slow and comes and goes. What the
// clients believe must be the world to the last entity.
func TestMirror(t *testing.T) {
	g := fresh(t, 60)
	r := rand.New(rand.NewSource(7))
	join := func(i int) (*Client, *wsc.Bot) {
		c := NewClient(func(r string) {
			if r != "replaced" {
				t.Fatal(r)
			}
		})
		g.hello(c, &proto.Hello{Version: proto.Version, Hero: uint8(i), Token: "x"})
		return c, wsc.Mirror()
	}
	var cs [2]*Client
	var bs [2]*wsc.Bot
	for i := range cs {
		cs[i], bs[i] = join(i)
	}
	var out *os.File
	if *dump != "" {
		out, _ = os.Create(*dump)
		defer out.Close()
	}
	drain := func(i int) {
		for len(cs[i].out) > 0 {
			b := <-cs[i].out
			if out != nil && i == 1 {
				_ = binary.Write(out, binary.LittleEndian, uint32(len(b)))
				_, _ = out.Write(b)
			}
			bs[i].Take(b)
			cs[i].Done(b)
		}
	}
	var before runtime.MemStats
	worst, bytes, deaf := 0, 0, 0
	some := func() *Entity { return g.ents[r.Intn(len(g.ents))] }
	for n := range *soak {
		if n == 1000 {
			runtime.GC()
			runtime.ReadMemStats(&before)
		}
		for range r.Intn(4) {
			switch e := some(); r.Intn(12) {
			case 0:
				if len(g.ents) < 90 {
					p := g.Players[r.Intn(2)]
					g.Spawn(uint8(2+r.Intn(4)), uint16(r.Intn(2)), p.WX+r.Float32()*80-40, p.WZ+r.Float32()*80-40).R = r.Float32()
				}
			case 1, 2:
				if e.Kind != proto.KindPlayer && len(g.ents) > 60 {
					g.Remove(e)
				}
			case 3:
				e.HP, e.HPMax = uint16(r.Intn(100)), uint16(r.Intn(3)+98)
			case 4:
				e.State, e.Value, e.Target = uint16(r.Intn(9)), uint16(r.Intn(9)), uint16(r.Intn(9))
			case 5:
				e.Play(uint8(r.Intn(20)))
			case 6:
				if e.Kind != proto.KindPlayer {
					f := uint8(r.Intn(Frames))
					x, y, z := g.LocalOf(f, e.WX, e.WY, e.WZ)
					g.SetFrame(e, f, x, y, z)
				}
			case 7:
				g.SetObject(r.Intn(len(g.Objects)), uint8(r.Intn(3)), uint8(r.Intn(9)))
			case 8:
				e.Owner, e.R = uint16(r.Intn(3)), r.Float32()
			case 9:
				e.Pitch, e.Yaw = r.Float32()*3-1.5, r.Float32()*20-10
			case 10:
				if e.Kind != proto.KindPlayer {
					e.Type = uint16(r.Intn(2))
				}
			case 11:
				if r.Intn(20) == 0 {
					g.Train.V, g.rules.(*Demo).Go = 14, true
				}
			}
		}
		if g.Train.S > g.Map.Rail.Len()-100 {
			g.Train.S, g.Train.V = 60, 0
		}
		for i, p := range g.Players {
			a := float64(g.Tick)*0.05 + float64(i)
			cs[i].p.moved, p.Heard = g.Tick, g.Tick // as handle does with every message
			g.move(p, &proto.Move{Frame: p.Frame, X: float32(0.4 * math.Sin(a)), Y: p.Y, Z: float32(1.5 * math.Cos(a)), Epoch: p.epoch})
		}
		_ = g.Advance()
		g.send()
		drain(0)
		worst = max(worst, len(cs[0].snap.Ents))
		if deaf--; deaf < 0 {
			drain(1)
			if r.Intn(150) == 0 {
				deaf = r.Intn(60)
			}
		}
		if n%997 == 996 { // the connection died with what was in it
			bytes += int(cs[1].Bytes)
			cs[1].p.Heard -= 3 * Rate // long enough ago to let a stranger's key in
			cs[1], bs[1] = join(1)
			if out != nil {
				_ = binary.Write(out, binary.LittleEndian, uint32(0))
			}
		}
		if n%200 == 199 || n == *soak-1 {
			drain(1)
			for range 5 { // the far ones get their turn; nothing moves meanwhile
				g.Tick++
				g.send()
				drain(0)
				drain(1)
			}
			for i := range cs {
				same(t, g, cs[i], bs[i])
			}
		}
	}
	runtime.GC()
	var after runtime.MemStats
	runtime.ReadMemStats(&after)
	grown := (int64(after.HeapAlloc) - int64(before.HeapAlloc)) >> 10
	t.Logf("%d min: heap %d KB, grown by %d KB, %d numbers, %d ways, %.1f KB/s, up to %d changes a tick", *soak/Rate/60, after.HeapAlloc>>10, grown, len(g.byID), len(g.flows), float64(cs[0].Bytes)/1024/float64(*soak/Rate), worst)
	if grown > 1024 || len(g.byID) > 1500 {
		t.Error("the server grows")
	}
	if out != nil {
		type seen struct {
			ID, Kind, Type, Owner, Frame, HP, HPMax, State, Value, Target, Anim, R int
			X, Y, Z, Yaw                                                           float32
			Mine                                                                   bool
		}
		var l []seen
		for _, e := range g.ents {
			q := &e.q
			l = append(l, seen{int(e.ID), int(e.Kind), int(e.Type), int(e.Owner), int(q.frame), int(q.hp), int(q.hpMax), int(q.state), int(q.value), int(q.target), int(q.anim & 127), int(q.r), float32(q.x) / 64, proto.UnQ(q.y), float32(q.z) / 64, proto.UnQA(q.yaw), e == cs[1].p.Entity})
		}
		b, _ := json.Marshal(map[string]any{"ents": l, "s": g.Train.S, "objects": len(g.dirty)})
		_ = os.WriteFile(*dump+".json", b, 0o644)
	}
}
