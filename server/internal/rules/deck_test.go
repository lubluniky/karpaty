package rules

import (
	"encoding/json"
	"testing"

	"karpaty/internal/game"
)

func TestNightDeckSave(t *testing.T) {
	r, _, _ := nightPair(t, 75, 1)
	read := func(r *Rules) string {
		raw, err := r.g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		var save struct {
			Rules struct{ Deck struct{ Plan [4][2]uint8 } }
		}
		if err = json.Unmarshal(raw, &save); err != nil {
			t.Fatal(err)
		}
		if save.Rules.Deck.Plan[0] == [2]uint8{} {
			t.Fatal("the first stop has no saved itinerary")
		}
		b, _ := json.Marshal(save.Rules.Deck.Plan)
		return string(b)
	}
	first := read(r)
	restored := nightReload(t, r)
	nightTicks(restored, 1)
	if read(restored) != first {
		t.Fatal("load drew a different night")
	}
	r.g.Travel(2)
	if err := r.g.Advance(); err != nil {
		t.Fatal(err)
	}
	if read(r) != first {
		t.Fatal("chapter change drew a different night")
	}
}

func TestNightDeckDraw(t *testing.T) {
	var count [17]int
	seen := map[nightPlan]bool{}
	for seed := int64(71); seed < 111; seed++ {
		p := planNight(seed)
		if p != planNight(seed) {
			t.Fatalf("rerolled seed %d", seed)
		}
		seen[p] = true
		n := 0
		for c, pair := range p {
			if pair == [2]uint8{} {
				t.Fatal("empty chapter")
			}
			for j, id := range pair {
				if id == 0 {
					continue
				}
				if int(id-1)/4 != c || c < 2 && int(id-1)%4/2 != j || c >= 2 && j != 0 {
					t.Fatalf("invalid draw %v", p)
				}
				n++
				count[id]++
			}
		}
		if n < 5 || n > 6 {
			t.Fatalf("wrong length %v", p)
		}
	}
	if len(seen) < 30 {
		t.Fatal("too many repeats", len(seen))
	}
	for i, n := range count[1:] {
		if n == 0 || n == 40 {
			t.Errorf("scene %d seen %d times", i+1, n)
		}
	}
	t.Logf("%d nights in 40 seeds, %v", len(seen), count[1:])
}

func TestNightDeckValidity(t *testing.T) {
	_, r := newGame(t, 51)
	d := r.d.deck
	d.Scene[8].Time = d.Scene[8].Hold
	if d.validate() == nil {
		t.Fatal("unplayable window accepted")
	}
	d = r.d.deck
	d.Parts.Interval = 0
	if d.validate() == nil {
		t.Fatal("infinite delay accepted")
	}
}

func TestNightDeckNoCombatDraw(t *testing.T) {
	r, a, b := nightPair(t, 18, 1)
	ctrl, _, _ := nightPair(t, 18, 1)
	r.dealNight()
	r.s.Quests[r.ch.quest("axe")].Done = true
	nightTicks(r, 1)
	if r.g.Rand.Int63() != ctrl.g.Rand.Int63() {
		t.Fatal("drawing encounters perturbed combat")
	}
	a.Who, b.Who = b.Who, a.Who
	before := r.s.Deck.Plan
	r.dealNight()
	if before != r.s.Deck.Plan {
		t.Fatal("swapping seats rerolled the night")
	}
	seen := map[string]int{}
	r.Log = func(what string, _ *game.Player) { seen[what]++ }
	for range 2 {
		r.nightSeen(2)
		r.nightEnd(2, true)
		r.nightEnd(2, false)
	}
	if seen["night:seen:2"] != 1 || seen["night:won:2"] != 1 || len(seen) != 2 {
		t.Fatal(seen)
	}
}
