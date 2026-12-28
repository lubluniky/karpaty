package rules

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func nightPair(t *testing.T, seed int64, mode uint8) (*Rules, *game.Player, *game.Player) {
	g, r, a, b := field(t, seed)
	g.World.Mode = mode
	a.Who, b.Who = stoker, ranger
	g.Do(a, &proto.Act{Do: proto.DoChoose, Item: 3})
	return r, a, b
}

// These unit tests exercise specific encounters, independently of the draw.
func cacheAndGlass(t *testing.T, seed int64, mode uint8) (*Rules, *game.Player, *game.Player) {
	r, a, b := nightPair(t, seed, mode)
	r.dealNight()
	r.s.Deck.Plan[0] = [2]uint8{1, 3}
	return r, a, b
}

// Exercise the hooks directly, without running the director or a second set of ticks.
func nightTicks(r *Rules, n int) {
	for range n {
		r.g.Now += 1.0 / game.Rate
		r.light()
		r.eventTick(1.0 / game.Rate)
	}
}

func nightReload(t *testing.T, r *Rules) *Rules {
	t.Helper()
	raw, err := r.g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	return nightOpen(t, raw)
}

func nightOpen(t *testing.T, raw []byte) *Rules {
	t.Helper()
	path := filepath.Join(t.TempDir(), "night.json")
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	next := New()
	g, err := game.New(os.DirFS("../../.."), next, 9999, path)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range g.Players {
		p.Online = true
		next.Join(p, false)
	}
	return next
}

func nightAim(r *Rules, p *game.Player, e *game.Entity) {
	r.g.Put(p, e.Frame, 0, 1.05, e.Z)
	r.look(p.Entity, e.WX, e.WZ)
	hero(p).Off = false
}

func nightSpot(t *testing.T, r *Rules, ids [2]string) *game.Entity {
	t.Helper()
	var found *game.Entity
	for _, id := range ids {
		e := r.prop(id)
		if e == nil {
			t.Fatalf("missing %s", id)
		}
		if e.Fx == 20 {
			if found != nil {
				t.Fatal("two caches")
			}
			found = e
		}
	}
	if found == nil {
		t.Fatal("no cache")
	}
	return found
}

// Find two real, walkable positions on this map, with a clear line of sight.
func nightGather(t *testing.T, r *Rules, e *game.Entity) {
	t.Helper()
	n := 0
	sy, cy := math.Sincos(float64(e.Yaw))
	face := game.Entity{WX: e.WX + 0.05*float32(sy), WZ: e.WZ + 0.05*float32(cy)}
	for i := -6; i <= 6; i++ {
		for j := -6; j <= 6; j++ {
			x, z := e.X+float32(i), e.Z+float32(j)
			if hyp(float32(i), float32(j)) < 1 || hyp(float32(i), float32(j)) > 7 || !r.g.Walkable(x, z) {
				continue
			}
			p := r.g.Players[n]
			r.g.Put(p, 0, x, r.g.Floor(x, z), z)
			if !r.sees(p, &face, between(p.Entity, e)) {
				continue
			}
			r.look(p.Entity, e.WX, e.WZ)
			hero(p).Off = false
			n++
			if n == 2 {
				return
			}
		}
	}
	t.Fatalf("no room for two by %s", r.nameOf(e))
}

func TestNightEventCache(t *testing.T) {
	for _, mode := range []uint8{1, 2} {
		r, a, b := cacheAndGlass(t, 11, mode)
		ids := [2]string{"sign", "hut_stove"}
		nightTicks(r, 1)
		if r.prop(ids[0]).Fx != 0 || r.prop(ids[1]).Fx != 0 {
			t.Fatal("before axe")
		}
		r.s.Quests[r.ch.quest("axe")].Done = true
		nightTicks(r, 1)
		e := nightSpot(t, r, ids)
		state, value := e.State, e.Value
		nightGather(t, r, e)
		coal, _ := r.d.item("coal")
		bandage, _ := r.d.item("bandage")
		put(b.Self.Slots, r.d.wood, 1000, 10)
		before := len(r.items)
		nightTicks(r, 15)
		hero(b).Off = true
		nightTicks(r, 10)
		hero(b).Off = false
		nightTicks(r, 14)
		if count(a.Self.Slots, coal) != 0 {
			t.Fatal("paid early")
		}
		nightTicks(r, 1)
		if mode == 2 {
			if count(a.Self.Slots, coal) != 0 {
				t.Fatal("hard kept progress")
			}
			nightTicks(r, 15)
		}
		if count(a.Self.Slots, coal) != 1 || len(r.items) != before+1 || e.Fx != 0 || e.State != state || e.Value != value {
			t.Fatalf("mode %d: payment or prop changed", mode)
		}
		if drop := r.items[before]; drop.Type != bandage || drop.Value != 1 || between(drop, b.Entity) > 0.01 {
			t.Fatal("overflow lost")
		}
		r = nightReload(t, r)
		nightTicks(r, 40)
		if count(r.g.Players[0].Self.Slots, coal) != 1 || len(r.items) != before+1 || r.g.Get(e.ID).Fx != 0 {
			t.Fatal("cache back after save")
		}
	}
}

func TestNightEventChoice(t *testing.T) {
	for _, frame := range []uint8{2, 3} {
		r, a, b := nightPair(t, 7, frame-1)
		r.s.Quests[r.ch.quest("wood")].Done = true
		nightTicks(r, 1)
		partOffer(t, r)
		r.s.Events.Offer = [2]uint8{40, 41}
		e := r.eventChest(frame)
		nightAim(r, a, e)
		nightTicks(r, 14)
		r.eventAbility(b)
		if e.Fx != 68+frame {
			t.Fatal("ability took the offer")
		}
		b.Online = false
		r.operate(b, e)
		b.Online = true
		nightTicks(r, 14)
		use(r.g, b, e)
		if r.s.Deck.Mounted[0] != 38+frame || r.s.Deck.Parts != 1<<(frame-2) {
			t.Fatal("wrong mounting")
		}
		nightAim(r, a, r.eventChest(5-frame))
		nightTicks(r, 20)
		use(r.g, b, r.eventChest(5-frame))
		r.g.Put(b, 1, 0, 1.05, -2)
		h := hero(b)
		h.Stamina, h.Warmth = 10, 10
		r.s.Engine.Fire = 19
		r.heatRest(b, 1)
		r.s.Engine.Fire = 20
		h.Down = 1
		r.heatRest(b, 1)
		h.Down = 0
		if h.Stamina != 10 || h.Warmth != 10 {
			t.Fatal("cold or down")
		}
		old := r.s.Engine
		r.heatRest(b, 1)
		if frame == 2 {
			if h.Stamina != 22 || h.Warmth != 13 || r.s.Engine != old || r.frameGuard(r.wins[len(r.wins)-1]) {
				t.Fatal("wrong heat or both upgrades")
			}
			continue
		}
		if h.Stamina != 10 || r.frameGuard(r.doors[0]) {
			t.Fatal("guard affected heat or door")
		}
		var w [4]*game.Entity
		for _, win := range r.wins {
			w[win.Frame] = win
		}
		w[2].State |= buildBroken
		if r.frameGuard(w[1]) || r.frameGuard(w[2]) {
			t.Fatal("invalid blow")
		}
		w[2].State &^= buildBroken
		if !r.frameGuard(w[2]) || w[2].Fx != 25 || r.frameGuard(w[2]) {
			t.Fatal("first blow")
		}
		r = nightReload(t, r)
		nightTicks(r, 1)
		if r.g.Get(w[2].ID).Fx != 25 {
			t.Fatal("missing guard after load")
		}
		nightTicks(r, 19)
		r.restart()
		if r.g.Get(w[2].ID).Fx != 0 || r.frameGuard(r.g.Get(w[2].ID)) || !r.frameGuard(r.g.Get(w[3].ID)) {
			t.Fatal("charges after save or wipe")
		}
		r.g.Travel(2)
		if err := r.g.Advance(); err != nil {
			t.Fatal(err)
		}
		if !r.frameGuard(r.wins[len(r.wins)-1]) {
			t.Fatal("upgrade not carried to next chapter")
		}
	}
}

func nightGlass(t *testing.T, r *Rules, s float32) *game.Entity {
	t.Helper()
	rideAt(r, 10)
	r.s.Engine.S = s
	nightTicks(r, 1)
	for _, w := range r.wins {
		if w.Fx == 23 && w.Frame > 1 {
			return w
		}
	}
	t.Fatal("no glass")
	return nil
}

func TestNightEventGlass(t *testing.T) {
	for _, tc := range []struct {
		mode   uint8
		sec    int
		damage uint16
	}{{1, 22, 12}, {2, 15, 30}} {
		r, _, _ := cacheAndGlass(t, 31, tc.mode)
		w := nightGlass(t, r, 1150)
		hp := w.HP
		nightTicks(r, game.Rate*5)
		r = nightReload(t, r)
		// nightTicks runs only event hooks, without heroes() or return grace.
		for _, p := range r.g.Players {
			r.comeBack(p, hero(p))
			hero(p).back = 0
		}
		w = r.g.Get(w.ID)
		nightTicks(r, game.Rate*(tc.sec-5)-1)
		if w.Fx != 23 || w.HP != hp {
			t.Fatal("wrong duration")
		}
		nightTicks(r, 1)
		if w.HP != hp-tc.damage || w.Fx != 0 {
			t.Fatalf("damage in mode %d: %d", tc.mode, hp-w.HP)
		}
		nightTicks(r, 500)
		if w.HP != hp-tc.damage || w.Fx != 0 {
			t.Fatal("repeated")
		}
	}
}

func TestNightEventClear(t *testing.T) {
	for _, method := range []string{"light", "ability", "stop", "down", "broken", "boards", "help"} {
		r, a, b := cacheAndGlass(t, 33, 1)
		w := nightGlass(t, r, 1150)
		old := w.HP
		nightAim(r, a, w)
		nightTicks(r, 31)
		if w.Fx != 24 {
			t.Fatal("no clearing light")
		}
		switch method {
		case "light":
			nightTicks(r, 1)
		case "ability":
			r.eventAbility(a)
		case "stop":
			r.s.Phase = proto.PhaseStop
		case "down":
			hero(b).Down = 5
		case "broken":
			w.State |= buildBroken
		case "boards":
			fixed(w).Boards = 30
			hero(a).Off = true
			nightTicks(r, 440)
		case "help":
			r.s.Air.Queue = []talk{{Name: "asked", Pri: 3}}
		}
		nightTicks(r, 1)
		// An unrelated radio question cannot cancel the last tick of
		// light. Only its deadline pauses, as in TestNightReviewGlass.
		clear := method == "light" || method == "ability" || method == "help"
		if w.Fx != 0 || w.HP != old || (r.s.Night.Rest > r.g.Now+11.9) != clear {
			t.Fatalf("%s: fx %d hp %d rest %f", method, w.Fx, w.HP, r.s.Night.Rest)
		}
		if method == "boards" && fixed(w).Boards != 18 {
			t.Fatal("ignored boards")
		}
	}
}

func TestNightEventChapters(t *testing.T) {
	for _, chapter := range []uint8{2, 3} {
		r, a, b := nightPair(t, 14, 1)
		r.g.Travel(chapter)
		if err := r.g.Advance(); err != nil {
			t.Fatal(err)
		}
		a.Loading, b.Loading = false, false
		r.dealNight()
		r.s.Deck.Legacy = true // old saves can still finish their cache and glass
		ids := [2]string{"lift_scheme", "plate1"}
		if chapter == 3 {
			ids = [2]string{"guard3", "guard_keys"}
			r.s.Ch3.Shown = true
		}
		nightTicks(r, 1)
		e := nightSpot(t, r, ids)
		nightGather(t, r, e)
		nightTicks(r, 29)
		b.Online = false
		nightTicks(r, 1)
		if e.Fx != 0 {
			t.Fatal("active without partner")
		}
		b.Online = true
		nightTicks(r, 1)
		if e.Fx != 20 {
			t.Fatal("completed on stale beam")
		}
		if chapter == 3 {
			r.s.Ch3.Taken = true
			nightTicks(r, 1)
			if e.Fx != 0 {
				t.Fatal("still there after lamp")
			}
		} else {
			r.s.Ch2.Open = true
			nightTicks(r, 1)
			offered := false
			for _, v := range r.fix[2] {
				offered = offered || fixed(v).Place == "chest" && v.Fx >= 40 && v.Fx <= 47
			}
			if !offered {
				t.Fatal("missed second chance")
			}
			nightGlass(t, r, 1900)
		}
	}
}

func TestNightEventSeed(t *testing.T) {
	r, a, b := nightPair(t, 5, 0)
	_, ctrl, _, _ := field(t, 5)
	a.Who, b.Who = 0, 0
	r.s.Quests[r.ch.quest("axe")].Done = true
	nightTicks(r, 5)
	if r.g.Rand.Int63() != ctrl.g.Rand.Int63() {
		t.Fatal("legacy RNG changed")
	}
	sites := map[string]bool{}
	for seed := int64(1); seed <= 10; seed++ {
		r, _, _ = cacheAndGlass(t, seed, 1)
		r.s.Quests[r.ch.quest("axe")].Done = true
		nightTicks(r, 1)
		e := nightSpot(t, r, [2]string{"sign", "hut_stove"})
		sites[r.nameOf(e)] = true
		nightGather(t, r, e)
		r = nightReload(t, r)
		nightTicks(r, 1)
		if r.g.Get(e.ID).Fx != 20 {
			t.Fatal("rerolled")
		}
		r.s.Fired["depart"] = true
		nightTicks(r, 1)
		if r.g.Get(e.ID).Fx != 0 {
			t.Fatal("can't skip cache")
		}
	}
	if len(sites) != 2 {
		t.Fatal("same spot for all seeds")
	}
}

// Every site must be reachable from two different positions, including
// the two models whose anchors are just inside their collision boxes.
func TestNightEventSurfaces(t *testing.T) {
	for i, ids := range [][2]string{{"sign", "hut_stove"}, {"lift_scheme", "plate1"}, {"guard3", "guard_keys"}} {
		for _, id := range ids {
			r, a, b := nightPair(t, 1, 1)
			if i > 0 {
				r.g.Travel(uint8(i + 1))
				if err := r.g.Advance(); err != nil {
					t.Fatal(err)
				}
				a.Loading, b.Loading = false, false
			}
			if i == 0 {
				r.s.Quests[r.ch.quest("axe")].Done = true
			}
			if i == 2 {
				r.s.Ch3.Shown = true
			}
			e := r.prop(id)
			if e == nil {
				t.Fatalf("missing %s", id)
			}
			r.dealNight()
			r.s.Deck.Legacy = true
			r.s.Events.Cache = e.ID
			nightTicks(r, 1)
			if id == "sign" {
				q, ok := r.g.Point(id)
				if !ok || hyp(e.WX-q.X, e.WZ-q.Z) > 0.01 || abs32(e.WY-q.Y) > 0.01 {
					t.Fatalf("sign misses the model: %.2f %.2f", e.WX, e.WZ)
				}
			}
			nightGather(t, r, e)
			if id == "hut_stove" {
				// Behind the back wall. The other player is inside with a clear beam.
				r.g.Put(a, 0, e.X, 0, e.Z+2)
				r.look(a.Entity, e.WX, e.WZ)
				nightTicks(r, 30)
				if e.Fx != 20 || r.s.Events.Light > 0 {
					t.Fatal("through the back wall")
				}
				nightGather(t, r, e)
			}
			nightTicks(r, 30)
			if !r.s.Events.Found || count(b.Self.Slots, r.d.events.bandage) != 1 {
				t.Fatalf("no reward at %s", id)
			}
		}
	}
}

// On load, Start reconstructs the list of windows by ID. The original
// spawn order may differ when a chapter reuses entity IDs.
func TestNightEventSchedule(t *testing.T) {
	r, _, _ := cacheAndGlass(t, 8, 2)
	rideAt(r, 10)
	r.s.Engine.S = 449
	nightTicks(r, 1)
	if s := r.s.Events.Glass; s.At < 450 || s.At > 1150 || s.Window != 0 {
		t.Fatalf("bad schedule %+v", s)
	}
	r.count.attackers = 1
	r.s.Engine.S = 1150
	nightTicks(r, 1)
	if r.s.Events.Glass.Window != 0 {
		t.Fatal("during the first fight")
	}
	r.count.attackers = 0
	slices.Reverse(r.wins)
	saved := earlyResume(t, r)
	w := nightGlass(t, r, 1150)
	v := nightGlass(t, saved, 1150)
	if w.ID != v.ID {
		t.Fatalf("window changed after load: %d to %d", w.ID, v.ID)
	}
}

func TestNightEventLegacy(t *testing.T) {
	g, r, _, _ := field(t, 1)
	e := r.prop("sign")
	g.SetFrame(e, 0, 7.1, 0.5, 153)
	r.s.Quests[r.ch.quest("axe")].Done = true
	raw, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	var save map[string]any
	if err = json.Unmarshal(raw, &save); err != nil {
		t.Fatal(err)
	}
	delete(save["rules"].(map[string]any), "Events")
	delete(save["world"].(map[string]any), "Mode")
	for _, p := range save["players"].([]any) {
		delete(p.(map[string]any), "Who")
	}
	raw, err = json.Marshal(save)
	if err != nil {
		t.Fatal(err)
	}
	r = nightOpen(t, raw)
	e = r.prop("sign")
	nightTicks(r, 1)
	// The mode can arrive before either seat is chosen.
	r.g.World.Mode = 1
	nightTicks(r, 1)
	if e.Fx != 0 || e.X != 7.1 || e.Z != 153 || r.s.Events != (eventState{}) {
		t.Fatal("unselected game changed")
	}
	r.g.Players[0].Who, r.g.Players[1].Who = stoker, ranger
	r.s.Events.Cache = e.ID
	nightTicks(r, 1)
	q, _ := r.g.Point("sign")
	if e.Fx != 20 || e.X != q.X || e.Z != q.Z || r.nameOf(e) != "sign" {
		t.Fatal("old sign not at the model")
	}
}

func TestNightEventBeforeUnlock(t *testing.T) {
	r, _, _ := cacheAndGlass(t, 11, 1)
	nightTicks(r, 1)
	if r.s.Events.Cache == 0 || r.g.Get(r.s.Events.Cache).Fx != 0 {
		t.Fatal("cache missing from plan or marked too early")
	}
	saved := nightReload(t, r)
	for _, game := range []*Rules{r, saved} {
		game.s.Quests[game.ch.quest("axe")].Done = true
		nightTicks(game, 1)
		if game.g.Get(r.s.Events.Cache).Fx != 20 {
			t.Fatal("cache rerolled before unlock")
		}
	}
}

func TestNightSign(t *testing.T) {
	for _, tc := range []struct {
		name           string
		x1, z1, x2, z2 float32
		blocked        bool
	}{
		{"front", 3, 158, 3, 159, false},
		{"back", 6, 158, 6, 159, false},
		{"opposite", 3, 158, 8, 159, false},
		{"post", 2, 156.3, 3, 159, true},
		{"far", 3, 158, 13, 159, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r, a, b := cacheAndGlass(t, 11, 2)
			e := r.prop("sign")
			r.s.Events.Cache = e.ID
			r.s.Quests[r.ch.quest("axe")].Done = true
			nightTicks(r, 1)
			aim := func(p *game.Player, x, z float32) {
				if !r.g.Walkable(x, z) {
					t.Fatalf("bad test position %.2f %.2f", x, z)
				}
				r.g.Put(p, 0, x, r.g.Floor(x, z), z)
				r.look(p.Entity, e.WX, e.WZ)
				hero(p).Off = false
			}
			aim(a, tc.x1, tc.z1)
			aim(b, tc.x2, tc.z2)
			nightTicks(r, 29)
			if r.s.Events.Found {
				t.Fatal("too soon")
			}
			nightTicks(r, 1)
			if r.s.Events.Found == tc.blocked {
				t.Fatalf("found=%v, light=%v", r.s.Events.Found, r.s.Events.Light)
			}
		})
	}
}

func TestNightSignLoading(t *testing.T) {
	r, a, b := cacheAndGlass(t, 11, 2)
	e := r.prop("sign")
	r.s.Events.Cache = e.ID
	r.s.Quests[r.ch.quest("axe")].Done = true
	r.s.Air.Free, r.s.Air.Queue = 0, nil
	r.g.Put(a, 0, 6, 0, 158)
	for _, p := range []*game.Player{a, b} {
		p.Loading = true
		nightTicks(r, 1)
		p.Loading = false
		p.Blind = 100
		nightTicks(r, 1)
		p.Blind = 0
		if e.Fx != 0 || r.s.Deck.Scene[1].Seen || r.s.Events.Noticed {
			t.Fatal("cache appeared before both ready")
		}
	}
	nightTicks(r, 60)
	if e.Fx != 20 || !r.s.Events.Noticed {
		t.Fatal("glint or hint missing once both ready")
	}
}
