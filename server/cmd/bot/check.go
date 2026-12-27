package main

import (
	"fmt"
	"math"
	"time"

	"karpaty/internal/proto"
	"karpaty/internal/wsc"
)

// check asks whether the game goes on: both are let in, there is a world and a task, and the
// first task is done when both have found their halves of the ticket.
func check(bots []*wsc.Bot) error {
	type at struct {
		id   string
		step uint8
	}
	quest := func(b *wsc.Bot) (q at, ok bool) {
		if len(b.Quests) == 0 {
			return
		}
		return at{b.Quests[0].Id, b.Quests[0].Step}, true
	}
	var was at
	known := false
	next := make([]time.Time, len(bots))
	for from := time.Now(); time.Since(from) < 30*time.Second; time.Sleep(50 * time.Millisecond) {
		for i, b := range bots {
			b.Mu.Lock()
			if b.Err != nil || b.Refused != "" {
				b.Mu.Unlock()
				return fmt.Errorf("бот %d: %v %s", i+1, b.Err, b.Refused)
			}
			if q, ok := quest(b); ok && !known {
				was, known = q, true
				if q.id != "ch1.wake" { // both found the tickets before we looked, or this is a saved game
					fmt.Printf("глава %d идёт: оба вошли, задание %s.%d, существ %d\n", b.World.Chapter, q.id, q.step, len(b.Ents))
					b.Mu.Unlock()
					return nil
				}
			} else if ok && q != was {
				fmt.Printf("глава %d идёт: задание %s.%d → %s.%d за %.1f с, существ %d\n", b.World.Chapter, was.id, was.step, q.id, q.step, time.Since(from).Seconds(), len(b.Ents))
				b.Mu.Unlock()
				return nil
			}
			mine := uint16(0)
			for n, name := range b.Tables.Items {
				if name == [2]string{"ticket_left", "ticket_right"}[i&1] {
					mine = uint16(n)
				}
			}
			var id uint16
			var tx, tz float32
			for k, e := range b.Ents {
				if e.Kind == proto.KindItem && e.Type == mine && e.Frame == b.Frame {
					id, tx, tz = k, e.X*0.3, e.Z
				}
			}
			x, y, z, frame := b.X, b.Y, b.Z, b.Frame
			ready := b.Places > 0
			b.Mu.Unlock()
			if id == 0 || !ready {
				// Nothing to walk to, as in the pause after the tickets: a silent player is dropped after 8 s.
				if ready && time.Now().After(next[i]) {
					next[i] = time.Now().Add(700 * time.Millisecond)
					b.Walk(frame, x, y, z, 0, proto.AnimIdle)
				}
				continue
			}
			// To the aisle, along it, then to the seat.
			dx, dz := tx-x, tz-z
			if math.Abs(float64(dz)) > 0.3 {
				if math.Abs(float64(x)) > 0.2 {
					dx, dz = -x, 0
				} else {
					dx = 0
				}
			}
			if l := float32(math.Hypot(float64(dx), float64(dz))); l > 0.1 {
				k := min(1, 0.14/l)
				b.Walk(frame, x+dx*k, y, z+dz*k, float32(math.Atan2(float64(dx), float64(dz))), proto.AnimWalk)
			} else if time.Now().After(next[i]) {
				next[i] = time.Now().Add(700 * time.Millisecond)
				b.Send(&proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: id})
			}
		}
	}
	if !known {
		return fmt.Errorf("глава не дала ни одного задания")
	}
	return fmt.Errorf("глава стоит: билеты не взяты за 30 с")
}

// alone comes in by themselves and waits for the hero the server plays.
func alone(b *wsc.Bot) error {
	for from := time.Now(); time.Since(from) < 20*time.Second; time.Sleep(200 * time.Millisecond) {
		b.Mu.Lock()
		err, no := b.Err, b.Refused
		for _, m := range b.Mates {
			if me := b.Ents[b.Me]; me != nil && m.Online && m.Hero != uint8(me.Type) {
				b.Mu.Unlock()
				fmt.Printf("напарник пришёл через %.0f с\n", time.Since(from).Seconds())
				return nil
			}
		}
		b.Mu.Unlock()
		if err != nil || no != "" {
			return fmt.Errorf("%v %s", err, no)
		}
		b.Walk(b.Frame, b.X, b.Y, b.Z, 0, proto.AnimIdle) // a silent client is let go
	}
	return fmt.Errorf("напарник не пришёл за 20 с")
}
