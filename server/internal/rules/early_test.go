package rules

import (
	"slices"
	"testing"

	"karpaty/internal/game"
)

func earlyPair(t *testing.T, id uint8) (*Rules, *game.Player, *game.Player) {
	t.Helper()
	r, a, b := nightPair(t, 11, 2)
	if id >= 5 {
		r.g.Travel(2)
		if err := r.g.Advance(); err != nil {
			t.Fatal(err)
		}
		a.Loading, b.Loading = false, false
	}
	r.s.Deck.Seed = 11
	r.s.Deck.Plan = planNight(11)
	c := r.g.World.Chapter - 1
	r.s.Deck.Plan[c] = [2]uint8{}
	r.s.Deck.Plan[c][(id-1)%4/2] = id
	// The script isn't ticking in these tests. Finish the arrival dialogue.
	r.s.Air.Queue = nil
	r.s.Air.Free = 0
	return r, a, b
}

// These tests tick encounters in isolation. Resume after the grace
// period, which is covered separately at the exact boundary by TestEarlyReturn.
func earlyResume(t *testing.T, r *Rules) *Rules {
	t.Helper()
	r = nightReload(t, r)
	for _, p := range r.g.Players {
		r.comeBack(p, hero(p))
		hero(p).back = 0
	}
	return r
}

func earlySteps(r *Rules, n int) {
	for range n {
		r.g.Now += 1.0 / game.Rate
		r.light()
		r.earlyTick(1.0 / game.Rate)
	}
}

func earlyMarked(t *testing.T, r *Rules, fx uint8, frame uint8) *game.Entity {
	t.Helper()
	for _, e := range r.fix[frame] {
		if e.Fx == fx {
			return e
		}
	}
	t.Fatalf("no Fx %d in frame %d", fx, frame)
	return nil
}

func earlyResult(t *testing.T, r *Rules, id uint8, won bool) {
	t.Helper()
	s := r.s.Deck.Scene[id]
	if !s.Seen || !s.Done || s.Won != won {
		t.Fatalf("scene %d, want won=%v: %+v", id, won, s)
	}
	for _, i := range []uint16{s.A, s.B} {
		if e := r.g.Get(i); e != nil && e.Fx >= 30 && e.Fx <= 35 {
			t.Fatalf("scene %d left Fx %d", id, e.Fx)
		}
	}
	saved := earlyResume(t, r)
	earlySteps(saved, 2)
	if got := saved.s.Deck.Scene[id]; got != s {
		t.Fatalf("scene %d after load: %+v vs %+v", id, got, s)
	}
}

func earlyRun(t *testing.T, r *Rules, id uint8) *game.Entity {
	t.Helper()
	rideAt(r, 10)
	span := r.d.events.Glass.Track[r.g.World.Chapter-1]
	r.s.Engine.S = span[0] - 1
	earlySteps(r, 1)
	if s := r.s.Deck.Scene[id]; s.Seen || s.At < span[0] || s.At > span[1] {
		t.Fatalf("bad schedule %+v", s)
	}
	r.s.Engine.S = span[1]
	r.count.attackers = 1
	earlySteps(r, 1)
	if r.s.Deck.Scene[id].Seen {
		t.Fatal("during first fight")
	}
	r.count.attackers = 0
	earlySteps(r, 1)
	s := r.s.Deck.Scene[id]
	if !s.Seen || s.A == 0 || r.g.Get(s.A).Fx != id+27 {
		t.Fatalf("missing ride signal: %+v", s)
	}
	return r.g.Get(s.A)
}

func TestEarly(t *testing.T) {
	t.Run("lamps", testEarlyLamps)
	t.Run("palm", testEarlyPalm)
	t.Run("trade", testEarlyTrade)
	t.Run("tray", testEarlyTray)
	t.Run("door", testEarlyDoor)
	t.Run("windows", testEarlyWindows)
}

func testEarlyLamps(t *testing.T) {
	for _, won := range []bool{false, true} {
		r, a, b := earlyPair(t, 2)
		earlySteps(r, 1)
		if r.s.Deck.Scene[2].Seen {
			t.Fatal("before wood")
		}
		r.s.Quests[r.ch.quest("wood")].Done = true
		earlySteps(r, 1)
		cab, shop := earlyMarked(t, r, 30, 1), earlyMarked(t, r, 30, 3)
		hero(a).Stamina, hero(b).Stamina = 1, 90
		nightAim(r, b, cab)
		nightAim(r, a, shop)
		earlySteps(r, 39)
		r.g.Put(a, 3, 0, r.d.train.Frames[2].Roof, shop.Z)
		earlySteps(r, 1)
		if r.s.Deck.Scene[2].Held != 0 {
			t.Fatal("roof counted")
		}
		nightAim(r, a, shop)
		earlySteps(r, 20)
		r = earlyResume(t, r)
		a, b = r.g.Players[0], r.g.Players[1]
		earlySteps(r, 19)
		if r.s.Deck.Scene[2].Done || r.g.Get(cab.ID).Fx != 30 || r.g.Get(shop.ID).Fx != 30 {
			t.Fatal("lamps after load")
		}
		r.s.Fired["depart"] = !won
		earlySteps(r, 10)
		earlyResult(t, r, 2, won)
		if won && (hero(a).Stamina != 31 || hero(b).Stamina != 100) || !won && (hero(a).Stamina != 1 || hero(b).Stamina != 90) {
			t.Fatalf("wrong stamina %f %f", hero(a).Stamina, hero(b).Stamina)
		}
	}
}

func testEarlyPalm(t *testing.T) {
	for _, won := range []bool{false, true} {
		r, a, b := earlyPair(t, 4)
		var logs []string
		r.Log = func(key string, _ *game.Player) { logs = append(logs, key) }
		w := earlyRun(t, r, 4)
		hp := w.HP
		earlySteps(r, 79)
		nightAim(r, b, w)
		earlySteps(r, 1)
		if r.s.Deck.Scene[4].Held != 0 {
			t.Fatal("light did not repel progress")
		}
		left := r.s.Deck.Scene[4].Left
		a.Online = false
		earlySteps(r, 400)
		a.Online = true
		r.s.Air.Queue = []talk{{Name: "asked"}}
		earlySteps(r, 1)
		r.s.Air.Queue = nil
		if w.Fx != 31 || left != r.s.Deck.Scene[4].Left {
			t.Fatal("timer running without a pair or during a call")
		}
		log := r.Log
		r = earlyResume(t, r)
		r.Log = log
		w = r.g.Get(w.ID)
		if won {
			hero(r.g.Players[1]).Off = true
			earlySteps(r, 79)
		} else {
			earlySteps(r, 279)
		}
		if w.Fx != 31 || r.s.Deck.Scene[4].Done {
			t.Fatalf("wrong duration %+v", r.s.Deck.Scene[4])
		}
		earlySteps(r, 1)
		earlyResult(t, r, 4, won)
		if w.HP != hp || won && r.s.Night.Rest != r.g.Now+15 || !won && r.s.Night.Rest > 0 {
			t.Fatal("unexpected damage or rest")
		}
		earlySteps(r, 80)
		end := "night:lost:4"
		if won {
			end = "night:won:4"
		}
		if !slices.Equal(logs, []string{"night:seen:4", end}) {
			t.Fatal(logs)
		}
	}
}
