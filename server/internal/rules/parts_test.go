package rules

import (
	"math"
	"math/bits"
	"slices"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func partOffer(t *testing.T, r *Rules) [2]uint8 {
	t.Helper()
	l, a := r.eventChest(2).Fx, r.eventChest(3).Fx
	if l < 40 || l > 47 || a < 40 || a > 47 || l == a {
		t.Fatalf("want two different offers, got %d and %d", l, a)
	}
	return [2]uint8{l, a}
}

func TestPartsUse(t *testing.T) {
	for _, f := range []uint8{2, 3} {
		r, a, b := nightPair(t, 7, f-1)
		r.s.Quests[r.ch.quest("wood")].Done = true
		nightTicks(r, 1)
		options := partOffer(t, r)
		e := r.eventChest(f)
		base := options[f-2]
		nightAim(r, a, e)
		nightTicks(r, 13)
		put(fixed(e).Slots, r.d.wood, 2, 10)
		use(r.g, b, e)
		if e.Fx != base || e.Value != 2 {
			t.Fatal("normal use at 0.65 s must open storage")
		}
		nightTicks(r, 1)
		if e.Fx != base+30 {
			t.Fatalf("no ready signal at 0.70 s: %d", e.Fx)
		}
		r.eventAbility(b)
		use(r.g, a, e)
		use(r.g, b, r.eventChest(5-f))
		if e.Fx != base+30 {
			t.Fatal("ability, own light or other chest made a choice")
		}
		away(r, a, e)
		use(r.g, b, e)
		if e.Fx != base {
			t.Fatal("did not recheck direction on use")
		}
		nightAim(r, a, e)
		nightTicks(r, 13)
		if e.Fx != base {
			t.Fatal("retained stale progress")
		}
		nightTicks(r, 1)
		hero(a).Off = true
		nightTicks(r, 1)
		if e.Fx != base {
			t.Fatal("ready sign after light off")
		}
		hero(a).Off = false
		nightTicks(r, 14)
		r.showBox(b, e)
		if e.Fx != base+30 {
			t.Fatal("inventory refresh chose a part")
		}
		e.State |= buildOpen
		bag := slices.Clone(b.Self.Slots)
		put(fixed(e).Slots, r.d.wood, 1, 10)
		use(r.g, b, e)
		if e.Fx != 0 || r.eventChest(5-f).Fx != 0 || e.State&buildOpen == 0 || e.Value != 2 || count(fixed(e).Slots, r.d.wood) != 3 || !slices.Equal(bag, b.Self.Slots) || b.Self.Cool != 0 {
			t.Fatal("choice should hide both offers without opening storage, taking anything or using a skill")
		}
		use(r.g, b, e)
		nightTicks(r, 15)
		if e.Value != 3 || e.Fx != 0 {
			t.Fatal("storage did not reopen or offer repeated")
		}
	}
}

func TestPartsStops(t *testing.T) {
	r, a, b := nightPair(t, 8, 2)
	nightTicks(r, 1)
	if r.eventChest(2).Fx != 0 {
		t.Fatal("before wood")
	}
	r.s.Quests[r.ch.quest("wood")].Done = true
	nightTicks(r, 1)
	first := partOffer(t, r)
	nightAim(r, a, r.eventChest(2))
	nightTicks(r, 14)
	b.Paused = true
	nightTicks(r, 1)
	if r.eventChest(2).Fx != 0 {
		t.Fatal("pause")
	}
	b.Paused = false
	nightTicks(r, 1)
	if partOffer(t, r) != first {
		t.Fatal("changed on resume")
	}
	r = nightReload(t, r)
	nightTicks(r, 1)
	if partOffer(t, r) != first {
		t.Fatal("changed on reload")
	}
	r.s.Phase = proto.PhaseRide
	nightTicks(r, 1)
	if r.eventChest(2).Fx != 0 {
		t.Fatal("still on the road")
	}
	r.s.Engine.S = r.ch.Track.Stops[1].S
	r.halt()
	nightTicks(r, 1)
	partOffer(t, r)
	r.s.Engine.S = r.ch.Track.Stops[2].S
	r.halt()
	nightTicks(r, 1)
	if r.eventChest(2).Fx != 0 {
		t.Fatal("at finish")
	}
}

func TestPartsLegacy(t *testing.T) {
	for _, frame := range []uint8{2, 3} {
		r, _, _ := nightPair(t, 1, 1)
		r.s.Events.Upgrade = frame
		r.s.Events.Chests = true
		r.s.Quests[r.ch.quest("wood")].Done = true
		r = nightReload(t, r)
		nightTicks(r, 1)
		trace := map[uint8]string{2: "firebox", 3: "scheme"}[frame]
		var marker *game.Entity
		for _, e := range r.fix[frame-1] {
			if fixed(e).Place == trace {
				marker = e
			}
		}
		if marker == nil || marker.Fx != 48+frame || r.eventChest(2).Fx != 0 {
			t.Fatal("old choice missing or offered twice")
		}
	}
}

func TestPartsFuel(t *testing.T) {
	r, p, _ := nightPair(t, 21, 1)
	r.s.Deck.Parts = 1<<2 | 1<<7
	fire := r.gauges.fire
	r.g.Put(p, 1, 0, 1.05, fire.Z)
	wood, coal := r.d.wood, r.d.events.coal
	put(p.Self.Slots, wood, 1, 10)
	put(p.Self.Slots, coal, 2, 10)
	for _, tc := range []struct {
		item                   uint16
		pressure, extra, scale float32
	}{{wood, 25, 0, 1.25}, {coal, 50, 0, 1}, {coal, 49, 6, 1}, {coal, 20, 0, 0}} {
		hero(p).cool = 0
		r.s.Engine.Fire, r.s.Engine.Pressure = 0, tc.pressure
		r.stoke(p, tc.item)
		if want := r.d.it(tc.item).Fire * 1.2 * tc.scale; abs32(r.s.Engine.Fire-want) > 0.001 || r.s.Engine.Pressure != tc.pressure+tc.extra {
			t.Fatalf("fuel %+v: fire %.2f (want %.2f), pressure %.2f", tc, r.s.Engine.Fire, want, r.s.Engine.Pressure)
		}
	}
}

func TestPartsBench(t *testing.T) {
	r, p, q := nightPair(t, 21, 1)
	r.s.Deck.Parts = 1 << 3
	h, k := hero(p), hero(q)
	h.HP, k.HP = 49, 30
	r.putIn(p, 2, 0, 0, 0)
	nightTicks(r, 20)
	if h.HP != 49 {
		t.Fatal("alone")
	}
	r.putIn(q, 2, 0, 0, 0)
	k.hands.on = true
	nightTicks(r, 20)
	if h.HP != 49 || k.HP != 30 {
		t.Fatal("busy")
	}
	k.hands.on = false
	nightTicks(r, 20)
	if h.HP != 50 || abs32(k.HP-32) > 0.001 {
		t.Fatalf("bench: %f %f", h.HP, k.HP)
	}
	h.HP = 65
	r.g.Put(q, 2, 0, 3.55, 0)
	nightTicks(r, 20)
	if h.HP != 65 || abs32(k.HP-32) > 0.001 {
		t.Fatal("roof or above cap")
	}
}

func TestPartsDrive(t *testing.T) {
	r, p, q := nightPair(t, 21, 1)
	r.s.Deck.Parts = 1 << 4
	r.g.Put(p, 3, 0, 1.05, 2)
	r.skill(p).Ready, r.skill(q).Ready = r.g.Now+10, r.g.Now+10
	nightTicks(r, 20)
	if math.Abs(r.skill(p).Ready-r.g.Now-8) > 1e-5 || math.Abs(r.skill(q).Ready-r.g.Now-9) > 1e-5 {
		t.Fatal("cooldown not doubled under lamp only")
	}
	for _, e := range r.fix[3] {
		if e.Type == r.d.lamp {
			e.State &^= buildOn
		}
	}
	nightTicks(r, 20)
	if math.Abs(r.skill(p).Ready-r.g.Now-7) > 1e-5 {
		t.Fatal("dark workshop")
	}
}

func TestPartsWhistle(t *testing.T) {
	r, p, _ := nightPair(t, 21, 1)
	r.s.Deck.Parts = 1 << 5
	r.s.Engine.Pressure = 9
	r.whistle(p)
	if r.s.Night.Rest != 0 {
		t.Fatal("reward for invalid use")
	}
	r.s.Engine.Pressure = 40
	r.whistle(p)
	if r.s.Engine.Pressure != 36 || r.s.Calls != r.d.bd(r.d.whistle).Calls || r.s.Night.Rest != r.g.Now+12 {
		t.Fatal("rest, cost or calls")
	}
	first := r.s.Night.Rest
	r = nightReload(t, r)
	p = r.g.Players[0]
	r.g.Now += 59
	r.s.Whistle = 0
	r.whistle(p)
	if r.s.Night.Rest != first || r.s.Engine.Pressure != 32 {
		t.Fatal("cooldown lost or blocked regular use")
	}
	r.g.Now++
	r.s.Whistle = 0
	r.whistle(p)
	if r.s.Night.Rest != r.g.Now+12 {
		t.Fatal("not ready after 60s")
	}
}

func TestPartsRaise(t *testing.T) {
	for _, tc := range []struct {
		frame uint8
		y     float32
		ticks int
	}{{2, 1.05, 40}, {3, 1.05, 40}, {2, 3.55, 60}, {0, 0, 60}} {
		r, p, q := nightPair(t, 21, 1)
		r.s.Deck.Parts = 1 << 6
		r.g.Put(p, tc.frame, 0, tc.y, 0)
		r.g.Put(q, tc.frame, 0, tc.y, 0)
		hero(q).Down = 1
		r.help(p, q.Entity)
		for i := 1; i < tc.ticks; i++ {
			r.busy(p, hero(p), 1.0/game.Rate)
		}
		if hero(q).Down == 0 {
			t.Fatalf("too early: %+v", tc)
		}
		r.busy(p, hero(p), 1.0/game.Rate)
		if hero(q).Down != 0 && tc.ticks == 40 {
			t.Fatalf("no help: %+v", tc)
		}
	}
}

func TestPartsReplace(t *testing.T) {
	r, p, q := nightPair(t, 11, 2)
	r.s.Quests[r.ch.quest("wood")].Done = true
	nightTicks(r, 1)
	r.s.Events.Offer = [2]uint8{41, 40}
	e := r.eventChest(2)
	nightAim(r, p, e)
	nightTicks(r, 14)
	use(r.g, q, e)
	w := r.wins[len(r.wins)-1]
	if !r.frameGuard(w) {
		t.Fatal("missing first frame")
	}
	r.s.Engine.S = r.ch.Track.Stops[1].S
	r.halt()
	nightTicks(r, 1)
	if o := partOffer(t, r); slices.Contains(o[:], 41) {
		t.Fatal("offered installed part")
	}
	if !r.hasPart(41) || r.frameGuard(w) {
		t.Fatal("offer removed or refreshed guard")
	}
	r.s.Events.Offer = [2]uint8{42, 43}
	nightTicks(r, 14)
	use(r.g, q, e)
	if r.s.Deck.Mounted[0] != 42 || r.s.Deck.Parts != 4 || r.s.Events.Guards[w.Frame-2].Window != w.ID || w.Fx == 25 {
		t.Fatal("replacement affected spent guard or kept both parts")
	}
	r = nightReload(t, r)
	nightTicks(r, 1)
	if r.eventChest(2).Fx != 0 || !r.hasPart(42) || r.hasPart(41) {
		t.Fatal("replacement not saved")
	}
	for _, car := range r.fix[1:] {
		for _, o := range car {
			if o.Fx == 51 || fixed(o).Place == "woodbox" && o.Fx != 52 {
				t.Fatal("stale mark after reload")
			}
		}
	}
}

func TestPartsCarryWhistle(t *testing.T) {
	r, p, _ := nightPair(t, 11, 1)
	r.s.Deck.Parts = 1 << 5
	r.s.Deck.Mounted[0] = 45
	r.s.Engine.Pressure = 45
	r.whistle(p)
	now := r.g.Now
	r.g.Travel(2)
	if err := r.g.Advance(); err != nil {
		t.Fatal(err)
	}
	r.s.Engine.Pressure = 45
	r.whistle(p)
	if r.s.Events.CabReady != now+60 || r.s.Night.Rest > 0 {
		t.Fatal("extra rest after chapter change")
	}
}

func TestPartsOrdinaryLog(t *testing.T) {
	r, p, _ := nightPair(t, 11, 1)
	var got []string
	r.Log = func(name string, who *game.Player) {
		if who == p && (name == "ordinary" || name == "hurt") {
			got = append(got, name)
		}
	}
	e := r.g.Spawn(proto.KindMonster, r.d.tMonster, 0, 0)
	mon(e).Mode = modeCome
	r.hurt(p, 1, e)
	r.hurt(p, 1, e) // inside grace
	hero(p).grace = 0
	mon(e).Still = true
	r.hurt(p, 1, e)
	if !slices.Equal(got, []string{"ordinary", "hurt", "hurt"}) {
		t.Fatalf("logged %v", got)
	}
}

func TestPartsJourney(t *testing.T) {
	r, p, q := nightPair(t, 12, 2)
	var mask uint8
	for chapter := uint8(1); chapter <= 4; chapter++ {
		if chapter > 1 {
			r.g.Travel(chapter)
			if err := r.g.Advance(); err != nil {
				t.Fatal(err)
			}
			p.Loading, q.Loading = false, false
		}
		switch chapter {
		case 1:
			r.s.Quests[r.ch.quest("wood")].Done = true
		case 2:
			r.s.Ch2.Open = true
		case 4:
			r.s.Ch4.Wait = false
			r.s.Ch4.Stage = stageWarned
			r.s.Stop = 1
			r.s.Engine.S = r.ch.Track.Stops[1].S
			r.s.Phase = proto.PhaseStop
		}
		for choice := 0; choice < 2; choice++ {
			if choice == 1 {
				if chapter == 2 {
					break
				}
				r.s.Stop++
				r.s.Engine.S = r.ch.Track.Stops[r.s.Stop].S
				if chapter == 3 {
					r.s.Ch3.Lit = true
					nightTicks(r, 1)
					if r.eventChest(2).Fx != 0 {
						t.Fatal("during quiet scene")
					}
					r.s.Ch3.Lit = false
				}
				if chapter == 4 {
					r.s.Ch4.Stage = stageBooth
				}
			}
			hero(p).Off = true
			nightTicks(r, 1)
			offers := partOffer(t, r)
			for _, fx := range offers {
				if mask&(1<<(fx-40)) != 0 {
					t.Fatalf("already installed: %d", fx)
				}
			}
			if chapter == 3 && choice == 1 {
				continue
			} // keep the first one
			e := r.eventChest(2)
			nightAim(r, p, e)
			nightTicks(r, 14)
			if e.Fx != offers[0]+30 {
				t.Fatal("not ready")
			}
			before := r.s.Deck.Mounted[chapter-1]
			if before != 0 {
				mask &^= 1 << (before - 40)
			}
			mask |= 1 << (offers[0] - 40)
			use(r.g, q, e)
			if r.s.Deck.Parts != mask || r.s.Deck.Mounted[chapter-1] != offers[0] {
				t.Fatalf("chapter %d stop %d: got %08b, want %08b", chapter, choice, r.s.Deck.Parts, mask)
			}
		}
	}
	if bits.OnesCount8(mask) != 4 {
		t.Fatalf("wrong count: %08b", mask)
	}
}

func TestPartsSignals(t *testing.T) {
	r, _, _ := nightPair(t, 11, 1)
	places := []string{"firebox", "scheme", "woodbox", "bench", "workbench", "whistle", "clock", "coalbox"}
	for i, name := range places {
		r.s.Deck.Parts = 1 << i
		nightTicks(r, 1)
		var seen *game.Entity
		for _, car := range r.fix[1:] {
			for _, e := range car {
				if e.Fx >= 50 && e.Fx <= 57 {
					if fixed(e).Place != name || e.Fx != uint8(50+i) {
						t.Fatalf("wrong trace for %s", name)
					}
					seen = e
				}
			}
		}
		if seen == nil {
			t.Fatalf("no trace for %s", name)
		}
		seen.Fx = 62
		nightTicks(r, 1)
		if seen.Fx != 62 {
			t.Fatal("temporary signal lost")
		}
		seen.Fx = 0
		nightTicks(r, 1)
		if seen.Fx != uint8(50+i) {
			t.Fatal("trace not restored")
		}
	}
}

func TestPartsIntent(t *testing.T) {
	for _, tc := range []struct {
		name                             string
		action                           uint8
		helperLight, helperUse, takeover bool
	}{
		{"work", proto.DoWork, false, false, false},
		{"pick", proto.DoPick, false, false, false},
		{"helper-light", proto.DoUse, true, false, false},
		{"helper-open", proto.DoUse, false, true, false},
		{"changed-seat", proto.DoUse, true, false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r, a, b := nightPair(t, 7, 1)
			r.s.Quests[r.ch.quest("wood")].Done = true
			nightTicks(r, 1)
			options := partOffer(t, r)
			e := r.eventChest(2)
			nightAim(r, a, e)
			r.g.Put(b, 2, 0, 1.05, e.Z)
			if !tc.takeover {
				a.Bot, b.Bot = tc.helperLight, tc.helperUse
			}
			nightTicks(r, 14)
			if !a.Bot && !b.Bot && e.Fx != options[0]+30 {
				t.Fatalf("no ready signal: %d", e.Fx)
			}
			a.Bot, b.Bot = tc.helperLight, tc.helperUse
			put(fixed(e).Slots, r.d.wood, 1, 10)
			r.g.Do(b, &proto.Act{Do: tc.action, Has: proto.ActHasId, Id: e.ID})
			if r.s.Deck.Mounted[0] != 0 || r.s.Deck.Parts != 0 || r.s.Events.Taken {
				t.Fatalf("unexpected choice: %d", r.s.Deck.Mounted[0])
			}
			if a.Bot || b.Bot {
				if e.Fx >= 70 || e.Value != 1 {
					t.Fatalf("helper enabled confirmation or blocked storage: fx %d, value %d", e.Fx, e.Value)
				}
				a.Bot, b.Bot = false, false
				nightTicks(r, 13)
				if e.Fx != options[0] {
					t.Fatalf("stale progress after helper left: %d", e.Fx)
				}
				nightTicks(r, 1)
			}
			use(r.g, b, e)
			if r.s.Deck.Mounted[0] != options[0] {
				t.Fatal("human use could not confirm")
			}
		})
	}
}

func TestPartsHintAtChest(t *testing.T) {
	r, a, b := nightPair(t, 7, 2)
	r.s.Quests[r.ch.quest("wood")].Done = true
	r.s.Air.Queue, r.s.Air.Free = nil, 0
	r.g.Put(a, 1, 0, 1.05, -2)
	r.g.Put(b, 1, 0, 1.05, -1)
	hero(a).Off, hero(b).Off = true, true
	tick := func(want int, where string) {
		t.Helper()
		start := r.sent
		r.chestTick(true, 1.0/game.Rate)
		if got := int(r.sent - start); got != want {
			t.Errorf("%s: sent %d, want %d", where, got, want)
		}
	}
	tick(0, "both in cab")
	offers := partOffer(t, r)
	e := r.eventChest(3)
	r.g.Put(b, e.Frame, 0, r.d.train.Frames[e.Frame-1].Roof, e.Z)
	tick(0, "on roof")
	r.g.Put(b, e.Frame, 0, 1.05, e.Z)
	r.s.Air.Free = r.g.Now + 10
	tick(0, "speech")
	r.s.Air.Free = 0
	tick(1, "beside chest")
	tick(0, "already told")
	r = nightReload(t, r)
	r.s.Air.Queue, r.s.Air.Free = nil, 0
	tick(0, "restored")
	if next := partOffer(t, r); next != offers {
		t.Fatalf("changed offers after reload %v -> %v", offers, next)
	}
}

func TestPartsHintReadyDuringSpeech(t *testing.T) {
	r, a, _ := nightPair(t, 7, 2)
	r.s.Quests[r.ch.quest("wood")].Done = true
	r.s.Air.Queue, r.s.Air.Free = nil, r.g.Now+10
	r.s.Deck.Mounted[0], r.s.Deck.Parts = 40, partBit(40)
	nightAim(r, a, r.eventChest(2))
	nightTicks(r, 13)
	if r.s.Events.Answered {
		t.Fatal("chest ready too soon")
	}
	r.s.Air.Free = 0
	start := r.sent
	nightTicks(r, 2)
	if !r.s.Events.Answered || r.sent != start+2 {
		t.Fatalf("want lid sound and replacement warning only, got %d events", r.sent-start)
	}
}
