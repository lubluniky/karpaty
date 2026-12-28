package rules

import (
	"encoding/json"
	"flag"
	"os"
	"runtime"
	"strings"
	"sync"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Buttons count requests. Only the journal confirms uses, combos and saves.
// Buttons are per seat. UsesBy and SavedBy are per character (Who - 1).
type rosterMeter struct {
	Buttons              [2]int
	Uses, Combos, Events int
	Saved, Ordinary      int
	FirstAid             int // Confirmed medic uses prompted by injury alone, without a visible windup on the patient.
	SavedBy, UsesBy      [game.Heroes]int
	Night                map[string]int
}

func (m *rosterMeter) record(what string, p *game.Player) {
	switch {
	case what == "ability":
		m.Uses++
		if p != nil && p.Who > 0 && p.Who <= game.Heroes {
			m.UsesBy[p.Who-1]++
		}
	case what == "saved":
		m.Saved++
		if p != nil && p.Who > 0 && p.Who <= game.Heroes {
			m.SavedBy[p.Who-1]++
		}
	case what == "ordinary":
		m.Ordinary++ // Blows also includes other sources of damage.
	case what == "combo":
		m.Combos++
	case strings.HasPrefix(what, "night:"):
		m.Events++
		m.Night[what]++
	}
}

func TestRosterRunsMeter(t *testing.T) {
	m := rosterMeter{Night: map[string]int{}}
	for _, what := range []string{"ability", "ability", "combo", "ability:held", "combo:echo", "night:offer", "night:offer", "night:take", "nightfall", "hurt"} {
		m.record(what, nil)
	}
	if m.Uses != 2 || m.Combos != 1 || m.Events != 3 || m.Night["night:offer"] != 2 || m.Night["night:take"] != 1 {
		t.Fatalf("journal counts: %+v", m)
	}
}

// A row is one fresh game. Pair is the ID in heroes.json; Who, Skill and
// Buttons are in seat order, even when the characters swap places.
type rosterRow struct {
	Ch, Seed, Pair, Mode   int
	Who                    [2]uint8
	Skill                  [2]float64
	Ability, WaitForThreat bool
	React                  bool
	Plan                   [4][2]uint8
	pending                [2]rosterReaction
	Limit                  int
	rosterMeter
	Done, Timeout       bool
	Stuck               string
	Min, FirstDown      float64 // Minutes played, then seconds to first fall (zero when nobody fell).
	Falls, Wipes, Blows int
}

func (o *rosterRow) choose(t testing.TB, g *game.Game, r *Rules) {
	if len(g.Players) != 2 || int(g.World.Chapter) != o.Ch {
		t.Fatalf("chapter %d, players %d", g.World.Chapter, len(g.Players))
	}
	pair := r.d.roster.Pairs[o.Pair-1]
	o.Who = [2]uint8{pair.A, pair.B}
	if *rosterReverse {
		o.Who[0], o.Who[1] = o.Who[1], o.Who[0]
	}
	g.Do(g.Players[0], &proto.Act{Do: proto.DoMode, Has: proto.ActHasN, N: uint16(o.Mode)})
	for _, p := range g.Players {
		g.Do(p, &proto.Act{Do: proto.DoChoose, Has: proto.ActHasN | proto.ActHasItem, N: uint16(o.Who[p.Hero]), Item: 1})
	}
	g.Do(g.Players[0], &proto.Act{Do: proto.DoChoose, Has: proto.ActHasItem, Item: 3})
	for _, p := range g.Players {
		if !p.Online || p.Who != o.Who[p.Hero] || p.Eye != 0 || int(g.World.Mode) != o.Mode {
			t.Fatalf("choice failed: seat %d, who %d, eye %d, mode %d", p.Hero, p.Who, p.Eye, g.World.Mode)
		}
	}
}

// No schedule consumes random numbers from either bot or the world.
func (o *rosterRow) press(g *game.Game, r *Rules) {
	if !o.Ability || o.Ch == 5 || g.Tick == 0 {
		return
	}
	if o.React {
		o.react(g, r)
		return
	}
	// Original policies try together once a second.
	if g.Tick%game.Rate != 0 || r.quietHands() {
		return
	}
	for _, p := range g.Players {
		if !r.up(p) || p.Self.Cool > 0 || r.ticket(p.Self.Held) && !r.shown() {
			return
		}
	}
	if o.WaitForThreat {
		near := false
		for _, e := range r.mons {
			if !r.hearsCall(e) {
				continue
			}
			for _, p := range g.Players {
				if between(e, p.Entity) <= r.d.roster.ComboRadius {
					near = true
				}
			}
		}
		if !near || !r.closeEnough(g.Players[0], g.Players[1]) {
			return
		}
	}
	for _, p := range g.Players {
		o.Buttons[p.Hero]++
		g.Do(p, &proto.Act{Do: proto.DoAbility})
	}
}

func (o *rosterRow) play(t testing.TB) {
	o.Night = map[string]int{}
	k := runPair{two: true, a: o.Skill[0], b: o.Skill[1]}
	result := playRun(t, o.Ch, int64(o.Seed), k, o)
	o.Done, o.Stuck, o.Min = result.Done, result.Stuck, result.Min
	o.Falls, o.Wipes, o.Blows = len(result.Falls), result.Wipes, result.Blows
	if o.Falls > 0 {
		o.FirstDown = result.Falls[0].At
	}
}

var (
	rosterOut     = flag.String("rosterout", "", "enable TestRosterRuns and write JSONL to this path")
	rosterPair    = flag.Int("rosterpair", 0, "pair ID in heroes.json (0: all)")
	rosterMode    = flag.Int("rostermode", 0, "mode 1 or 2 (0: both)")
	rosterReact   = flag.Bool("rosterreact", false, "react to visible attacks and injuries instead of pressing together")
	rosterThreat  = flag.Bool("rosterthreat", false, "save the two abilities for a nearby attacker")
	rosterReverse = flag.Bool("rosterreverse", false, "swap characters between seats")
	rosterSkill   = flag.Float64("rosterskill", 0.5, "bot skill, 0 to 1")
	rosterOther   = flag.Float64("rosterskill2", -1, "second bot skill (-1: same)")
	rosterAbility = flag.String("rosterability", "on", "on, off, or both for matched games")
	rosterLimit   = flag.Int("rosterseconds", 40*60, "time limit per game in seconds")
)

// TestRosterRuns reuses the two-player TestRuns drivers and their end markers.
// From server, one game per pair, chapter and mode (150 JSON lines):
//
//	go test ./internal/rules -count=1 -timeout 25m -run '^TestRosterRuns$' -rosterout /tmp/rows.jsonl -runsn 1
//
// Add -chruns 1 -rosterpair 6 -rostermode 2 -runsfrom 17 -rosterskill 0.6
// -rosterskill2 0 -rosterability both to compare two games on one seed.
// Add -rosterreact for delayed individual reactions. React labels both rows,
// including the control (Ability=false), and supersedes -rosterthreat.
func TestRosterRuns(t *testing.T) {
	if *rosterOut == "" {
		t.Skip("no -rosterout")
	}
	skill := [2]float64{*rosterSkill, *rosterOther}
	if skill[1] == -1 {
		skill[1] = skill[0]
	}
	for _, v := range skill {
		if !(v >= 0 && v <= 1) {
			t.Fatal("bot skill must be in [0,1]")
		}
	}
	if *runsOf < 0 || *runsOf > 5 || *rosterPair < 0 || *rosterPair > 15 || *rosterMode < 0 || *rosterMode > 2 || *runsN < 1 || *rosterLimit < 1 {
		t.Fatal("expected chapter 0..5, pair 0..15, mode 0..2, positive seed count and timeout")
	}
	use, ok := map[string][]bool{"off": {false}, "on": {true}, "both": {false, true}}[*rosterAbility]
	if !ok {
		t.Fatal("-rosterability must be off, on or both")
	}
	f, err := os.Create(*rosterOut)
	if err != nil {
		t.Fatal(err)
	}
	enc := json.NewEncoder(f)
	jobs := make(chan rosterRow)
	var wg sync.WaitGroup
	var mu sync.Mutex
	rows, bad, timeouts := 0, 0, 0
	for range min(2, runtime.GOMAXPROCS(0)) {
		wg.Go(func() {
			for row := range jobs {
				row.play(t)
				if row.Done && row.Ability && !row.React && row.Ch < 5 && row.Combos == 0 && (!row.WaitForThreat || row.Uses > 0) {
					t.Errorf("no combo: chapter %d, pair %d, mode %d, seed %d", row.Ch, row.Pair, row.Mode, row.Seed)
				}
				mu.Lock()
				if err == nil {
					err = enc.Encode(row)
				}
				rows++
				if !row.Done {
					bad++
				}
				if row.Timeout {
					timeouts++
				}
				mu.Unlock()
			}
		})
	}
	rosterGrid(*runsOf, *rosterPair, *rosterMode, func(row rosterRow) {
		row.Skill, row.Limit = skill, *rosterLimit
		row.React = *rosterReact
		row.WaitForThreat = *rosterThreat && !row.React
		for n := range *runsN {
			row.Seed = *runsBy + n
			for _, row.Ability = range use {
				jobs <- row
			}
		}
	})
	close(jobs)
	wg.Wait()
	if e := f.Close(); e != nil {
		t.Error(e)
	}
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%d games, %d incomplete (%d timeouts)", rows, bad, timeouts)
	if bad > 0 {
		t.Errorf("see %s for incomplete runs", *rosterOut)
	}
}

func rosterGrid(ch, pair, mode int, visit func(rosterRow)) {
	for c := 1; c <= 5; c++ {
		if ch != 0 && ch != c {
			continue
		}
		for p := 1; p <= 15; p++ {
			if pair != 0 && pair != p {
				continue
			}
			for m := 1; m <= 2; m++ {
				if mode == 0 || mode == m {
					visit(rosterRow{Ch: c, Pair: p, Mode: m})
				}
			}
		}
	}
}

func TestRosterRunsGrid(t *testing.T) {
	seen := map[[3]int]int{}
	rosterGrid(0, 0, 0, func(o rosterRow) { seen[[3]int{o.Ch, o.Pair, o.Mode}]++ })
	if len(seen) != 150 {
		t.Fatalf("got %d distinct games", len(seen))
	}
	rosterGrid(1, 6, 2, func(o rosterRow) { seen[[3]int{o.Ch, o.Pair, o.Mode}]++ })
	for k, n := range seen {
		want := 1
		if k == [3]int{1, 6, 2} {
			want = 2
		}
		if n != want {
			t.Fatalf("game %v visited %d times, want %d", k, n, want)
		}
	}
}

// Two seconds cannot finish chapter 1. They include exactly one opportunity
// for both players to press, close enough to trigger a single answer.
func TestRosterRunsTimeout(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		o := rosterRow{Ch: 1, Pair: 6, Mode: 2, Seed: 17, Limit: 2, Ability: enabled}
		o.play(t)
		if o.Done || !o.Timeout || o.Stuck == "" || o.Min*60 < 2 || o.Min*60 > 2.05 {
			t.Fatalf("expected a timed-out game: %+v", o)
		}
		n := 0
		if enabled {
			n = 1
		}
		if o.Buttons != [2]int{n, n} || o.Uses != 2*n || o.Combos != n {
			t.Fatalf("wrong counts: %+v", o)
		}
	}
}

func TestRosterThreat(t *testing.T) {
	g, r, a, _ := castForTest(t, ranger, medic)
	g.Tick = game.Rate
	o := rosterRow{Ch: 1, Ability: true, WaitForThreat: true}
	o.press(g, r)
	if o.Buttons[0] != 0 {
		t.Fatal("spent before a threat")
	}
	e := r.appear(modeCome, a.WX+1, a.WZ)
	o.press(g, r)
	if o.Buttons[0] != 1 || !r.linked(6) || mon(e).Call.Until <= g.Now {
		t.Fatal("no response to an approach")
	}
}
