package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func earlyStand(t *testing.T, r *Rules, p *game.Player, e *game.Entity, x, z float32) {
	t.Helper()
	if !r.g.Walkable(x, z) {
		t.Fatalf("can't stand at %.1f,%.1f", x, z)
	}
	r.g.Put(p, 0, x, r.g.Floor(x, z), z)
	r.look(p.Entity, e.WX, e.WZ)
}

func testEarlyTrade(t *testing.T) {
	for _, won := range []bool{false, true} {
		r, a, b := earlyPair(t, 5)
		e := r.prop("lift_scheme")
		coal, band := r.d.events.coal, r.d.events.bandage
		earlyStand(t, r, a, e, 12, 170)
		earlyStand(t, r, b, e, 13.5, 169)
		hero(a).Off = false
		put(b.Self.Slots, coal, 2, 10)
		a.Bot = true
		earlySteps(r, 40)
		if e.Fx != 32 || r.s.Deck.Scene[5].Held != 0 {
			t.Fatal("a helper must not prepare a trade")
		}
		a.Bot = false
		put(a.Self.Slots, coal, 1, 10)
		earlySteps(r, 20)
		r = earlyResume(t, r)
		a, b = r.g.Players[0], r.g.Players[1]
		e = r.g.Get(e.ID)
		press := func(p *game.Player, action uint8) { r.g.Do(p, &proto.Act{Do: action, Has: proto.ActHasId, Id: e.ID}) }
		earlySteps(r, 19)
		press(b, proto.DoUse)
		if r.s.Deck.Scene[5].Done {
			t.Fatal("too soon")
		}
		earlySteps(r, 1)
		press(a, proto.DoUse)
		press(b, proto.DoWork)
		press(b, proto.DoAbility)
		hero(a).Off = true
		press(b, proto.DoUse)
		hero(a).Off = false
		earlyStand(t, r, b, e, 12.7, 166)
		if !r.reach(b, e) || !r.g.Walled(b.WX, b.WZ, e.WX, e.WZ) {
			t.Fatal("test needs a wall in reach")
		}
		press(b, proto.DoUse)
		earlyStand(t, r, b, e, 13, 172)
		press(b, proto.DoUse)
		earlyStand(t, r, b, e, 13.5, 169)
		away(r, b, e)
		press(b, proto.DoUse)
		r.look(b.Entity, e.WX, e.WZ)
		r.s.Night.Rescue = r.g.Now + 1
		press(b, proto.DoUse)
		r.s.Night.Rescue = 0
		if e.Fx != 78 || count(b.Self.Slots, coal) != 2 || count(a.Self.Slots, coal) != 1 {
			t.Fatal("own, wrong action, stale, blocked, far, looking away or rescue")
		}
		if !won {
			take(b.Self.Slots, coal, 2)
			press(b, proto.DoUse)
			r.s.Fired["depart"] = true
			earlySteps(r, 1)
			if count(b.Self.Slots, band) != 0 {
				t.Fatal("free bandage")
			}
		} else {
			press(b, proto.DoUse)
			press(b, proto.DoUse)
			if count(b.Self.Slots, coal) != 1 || count(b.Self.Slots, band) != 2 || count(a.Self.Slots, coal) != 1 || count(a.Self.Slots, band) != 0 {
				t.Fatal("wrong trade or duplicate")
			}
		}
		if r.s.Air.Turn["look:lift_scheme"] == 0 {
			t.Fatal("normal inspection lost")
		}
		earlyResult(t, r, 5, won)
	}
}

func testEarlyTray(t *testing.T) {
	for _, won := range []bool{false, true} {
		r, a, b := earlyPair(t, 6)
		e := r.prop("plate1")
		earlySteps(r, 1)
		if e.Fx != 0 {
			t.Fatal("tray from train")
		}
		earlyStand(t, r, a, e, 14, 153.5)
		earlySteps(r, 60)
		if e.Fx != 33 || r.s.Deck.Scene[6].Held != 0 {
			t.Fatal("one person")
		}
		earlyStand(t, r, b, e, 14, 154.5)
		earlySteps(r, 59)
		hero(a).speed = r.d.Hero.Run
		earlySteps(r, 1)
		hero(a).speed = 0
		earlySteps(r, 59)
		hero(b).hands.on = true
		earlySteps(r, 1)
		hero(b).hands.on = false
		earlySteps(r, 59)
		hero(a).acted = r.g.Now
		earlySteps(r, 1)
		if r.s.Deck.Scene[6].Held != 0 {
			t.Fatal("noisy activity didn't break silence")
		}
		earlySteps(r, 30)
		r = earlyResume(t, r)
		earlySteps(r, 29)
		if r.g.Get(e.ID).Fx != 33 || r.s.Deck.Scene[6].Done {
			t.Fatal("wrong hold after load")
		}
		r.s.Fired["depart"] = !won
		earlySteps(r, 5)
		earlyResult(t, r, 6, won)
		total := count(r.g.Players[0].Self.Slots, r.d.events.bandage) + count(r.g.Players[1].Self.Slots, r.d.events.bandage)
		if won && total != 1 || !won && total != 0 {
			t.Fatal("bandages", total)
		}
	}
}

func testEarlyDoor(t *testing.T) {
	for _, how := range []string{"close", "beam", "skip"} {
		r, a, b := earlyPair(t, 7)
		if how != "beam" {
			r.doors[0].State |= buildOpen
		}
		hero(a).Warmth, hero(b).Warmth = 10, 92
		door := earlyRun(t, r, 7)
		if door.Type != r.d.door || (door.State&buildOpen != 0) != (how != "beam") {
			t.Fatal("door changed")
		}
		earlySteps(r, 10)
		r = earlyResume(t, r)
		door = r.g.Get(door.ID)
		a, b = r.g.Players[0], r.g.Players[1]
		earlySteps(r, 1)
		if door.Fx != 34 {
			t.Fatal("draft lost after save")
		}
		switch how {
		case "close":
			use(r.g, a, door)
			earlySteps(r, 1)
			if door.State&buildOpen != 0 {
				t.Fatal("normal close failed")
			}
		case "beam":
			nightAim(r, b, door)
			earlySteps(r, 39)
			if door.Fx != 34 || door.State&buildOpen != 0 {
				t.Fatal("opened or finished early")
			}
			earlySteps(r, 1)
		case "skip":
			earlySteps(r, 388)
			if door.Fx != 34 {
				t.Fatal("too soon")
			}
			earlySteps(r, 1)
			if door.State&buildOpen == 0 {
				t.Fatal("door closed on its own")
			}
		}
		won := how != "skip"
		earlyResult(t, r, 7, won)
		if won && (hero(a).Warmth != 25 || hero(b).Warmth != 100) || !won && (hero(a).Warmth != 10 || hero(b).Warmth != 92) {
			t.Fatalf("warmth %v %v", hero(a).Warmth, hero(b).Warmth)
		}
	}
}

func testEarlyWindows(t *testing.T) {
	for _, how := range []string{"clear", "hard", "calm", "boards", "latch", "frame", "break"} {
		t.Run(how, func(t *testing.T) {
			r, a, b := earlyPair(t, 8)
			w := earlyRun(t, r, 8)
			v := r.g.Get(r.s.Deck.Scene[8].B)
			if w.Frame != 2 || v == nil || v.Frame != 3 || v.Fx != 35 {
				t.Fatal("windows in distinct cars required")
			}
			hp := w.HP + v.HP
			nightAim(r, a, v)
			nightAim(r, b, w)
			earlySteps(r, 23)
			hero(b).Off = true
			earlySteps(r, 1)
			if r.s.Deck.Scene[8].Held != 0 {
				t.Fatal("counted one light")
			}
			hero(b).Off = false
			earlySteps(r, 12)
			r = earlyResume(t, r)
			w, v = r.g.Get(w.ID), r.g.Get(v.ID)
			a, b = r.g.Players[0], r.g.Players[1]
			if how == "clear" {
				earlySteps(r, 11)
				if w.Fx != 35 || v.Fx != 35 {
					t.Fatal("wrong timer after save")
				}
				earlySteps(r, 1)
				if r.s.Night.Rest != r.g.Now+20 || w.HP+v.HP != hp {
					t.Fatal("rest or damage")
				}
				earlyResult(t, r, 8, true)
				return
			}
			hero(b).Off = true
			hero(a).Down = 5
			earlySteps(r, 600)
			if r.s.Deck.Scene[8].Done || w.Fx != 0 || v.Fx != 0 {
				t.Fatal("during rescue")
			}
			hero(a).Down = 0
			earlySteps(r, 443)
			if w.Fx != 35 || v.Fx != 35 {
				t.Fatal("expired before 24s")
			}
			switch how {
			case "calm":
				r.g.World.Mode = 1
			case "boards":
				fixed(w).Boards, fixed(v).Boards = 40, 40
			case "latch":
				for _, p := range r.g.Players {
					p.Who = attendant
					r.skill(p).GuardFrame = p.Frame
					r.skill(p).Active = r.g.Now + 2
				}
			case "frame":
				r.s.Events.Upgrade = 3
			case "break":
				w.State |= buildBroken
			}
			earlySteps(r, 20)
			earlyResult(t, r, 8, false)
			if how == "hard" {
				hp -= 30
			}
			if w.HP+v.HP != hp || r.s.Night.Rest > 0 {
				t.Fatalf("unexpected damage %d+%d vs %d", w.HP, v.HP, hp)
			}
			if how == "boards" && fixed(w).Boards+fixed(v).Boards != 50 {
				t.Fatal("boards")
			}
			if how == "frame" && (w.Fx == 25) == (v.Fx == 25) {
				t.Fatal("guard must cover exactly one hit")
			}
		})
	}
}

// On rejoin earlyTick runs before heroes grants the return grace period.
// The last outstanding tick of a missed signal must not hit on entry.
func TestEarlyReturn(t *testing.T) {
	r, _, _ := earlyPair(t, 8)
	w := earlyRun(t, r, 8)
	earlySteps(r, 24*game.Rate-1)
	r = nightReload(t, r)
	before := r.s.Deck.Scene[8]
	earlySteps(r, 1)
	if r.s.Deck.Scene[8] != before || r.g.Get(w.ID).Fx != 0 {
		t.Fatal("last tick fired before the crew returned")
	}
	for _, p := range r.g.Players {
		r.comeBack(p, hero(p))
	}
	earlySteps(r, 1)
	if r.s.Deck.Scene[8] != before {
		t.Fatal("no recovery after rejoin")
	}
}
