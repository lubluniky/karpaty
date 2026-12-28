package rules

import (
	"fmt"
	"math/rand"
	"strconv"
)

// Each pair of slots is a stop and a stretch of track in chapters 1–2.
// The last two chapters use only their first slot.
type nightPlan [4][2]uint8
type sceneState struct {
	Pending                  bool `json:",omitzero"` // wait for the end of the current line before showing the hint
	Seen, Done, Won, Witness bool
	A, B                     uint16
	Held, Left               float64
	At                       float32
}
type nightDeck struct {
	Seed    int64
	Plan    nightPlan
	Parts   uint8
	Mounted [4]uint8
	Scene   [17]sceneState
	Legacy  bool // finish events already scheduled by an older save, this chapter only
}
type deckDef struct {
	LostTrail, WitnessRange float32
	Scene                   [17]struct {
		Hold, Time, Rest    float64
		Range, Reward, Near float32
	}
	Parts struct {
		Wood, Bench, Cap, Range, Drive, Cab, Interval, Raise, Pressure float32
	}
}

func (d *deckDef) validate() error {
	for _, i := range []int{2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16} {
		s := d.Scene[i]
		if (i == 7 || i == 11) && s.Reward > 25 || s.Hold <= 0 || s.Range <= 0 || s.Time < 0 || s.Rest < 0 || s.Reward < 0 || s.Near < 0 ||
			(i == 4 || i == 7 || i == 8) && s.Time <= s.Hold ||
			(i == 4 || i == 8 || i == 9) && s.Rest <= 0 ||
			(i == 5 || i == 9 || i == 10 || i == 12) && s.Near <= 0 ||
			(i != 4 && i != 8 && i != 9 && i != 15) && s.Reward <= 0 {
			return fmt.Errorf("night-deck.json: invalid encounter %d", i)
		}
	}
	p := d.Parts
	if d.LostTrail <= 0 || d.WitnessRange <= 0 || p.Wood <= 1 || p.Bench <= 0 || p.Cap <= 0 || p.Range <= 0 || p.Drive <= 1 || p.Cab <= 0 || p.Interval <= p.Cab || p.Raise <= 1 || p.Pressure <= 0 {
		return fmt.Errorf("night-deck.json: invalid upgrade")
	}
	return nil
}

// The choices are independent of combat, chapter entry and seating order.
// Draw all four chapters together so that travel cannot reroll the night.
func planNight(seed int64) (plan nightPlan) {
	rng := rand.New(rand.NewSource(seed))
	extra := rng.Intn(2)
	both := rng.Intn(2) == 0
	for i := range plan {
		first := uint8(4*i + 1)
		if i >= 2 {
			plan[i][0] = first + uint8(rng.Intn(4))
			continue
		}
		slot := rng.Intn(2)
		for j := range plan[i] {
			if slot == j || i == extra || both {
				plan[i][j] = first + uint8(2*j+rng.Intn(2))
			}
		}
	}
	return
}

func (r *Rules) dealNight() {
	n := &r.s.Deck
	if n.Plan[2][0] != 0 || r.g.World.Chapter > 4 {
		return
	}
	for _, p := range r.g.Players {
		if p.Who != 0 {
			n.Seed = r.g.Seed
			n.Plan = planNight(n.Seed)
			// Entries of a pre-deck save refer to real entities. Retain them
			// even when a fresh draw would point at a different stop.
			e := &r.s.Events
			n.Legacy = e.Cache != 0 || e.Glass.At != 0
			return
		}
	}
}

func (r *Rules) dealt(id uint8) bool {
	c := r.g.World.Chapter
	if id == 0 || c < 1 || c > 4 || r.s.Deck.Legacy {
		return false
	}
	a := r.s.Deck.Plan[c-1]
	return a[0] == id || a[1] == id
}

func (r *Rules) drawNight(salt int) *rand.Rand {
	return rand.New(rand.NewSource(r.s.Deck.Seed + int64(r.g.World.Chapter)*1000003 + int64(salt)*7919))
}

func (r *Rules) nightSeen(id uint8) {
	s := &r.s.Deck.Scene[id]
	if s.Seen || s.Done {
		return
	}
	s.Seen = true
	r.log("night:seen:"+strconv.Itoa(int(id)), nil)
}

func (r *Rules) nightEnd(id uint8, won bool) {
	s := &r.s.Deck.Scene[id]
	if !s.Seen || s.Done {
		return
	}
	s.Done, s.Won = true, won
	key := "night:lost:"
	if won {
		key = "night:won:"
	}
	r.log(key+strconv.Itoa(int(id)), nil)
}
