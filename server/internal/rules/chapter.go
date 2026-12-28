package rules

import (
	"fmt"
	"math/bits"
	"strconv"
	"strings"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Quests of a chapter: data/chapters. The steps are read from the state of the world five times
// a second, so it does not matter who did what and in which order.

// questState is where a quest is; saved.
type questState struct {
	On, Done bool
	One      bool // one of two had to do
	Again    bool // it was done before the train fell back: no fanfare for the second time
	Step     int
	N        int     // the most that was counted, so that it never goes back
	T        float32 // seconds on this step without anything new
	Told     int     // how many times it was reminded of
	Idle     float32 // seconds nobody did a thing for it
	Near     float32 // the nearest they were to where it is done
}

const (
	patience = 90 // seconds on a step for two, then one of them is enough: the other fell asleep
	gone     = 20 // seconds without a connection before the other goes on alone
	hintAt   = 45
	farAway  = 110 // metres from the train
	sayAt    = 80
	sayEvery = 100
	helpAt   = 40 // seconds of getting nowhere, then Vira says where; and as many again before the second time
)

// crew is how many the steps for two have to wait for. A page that reloads is still here.
func (r *Rules) crew() (n int) {
	for _, p := range r.g.Players {
		if r.expected(p) {
			n++
		}
	}
	if len(r.g.Players) < 2 && r.g.Now < 2*gone {
		n++ // the second one is still opening the page
	}
	return
}

// need is how much a step asks for now.
func (r *Rules) need(q *quest, s *questState) int {
	st := &q.Steps[s.Step]
	if st.N == 2 && (st.Do == "use" || st.What == "ticket") && r.oneIsEnough(s) {
		return 1
	}
	return int(st.N)
}
func (r *Rules) oneIsEnough(s *questState) bool { return s.One || r.crew() < 2 || s.T > patience }

func (r *Rules) checkQuests() {
	const dt = 5.0 / game.Rate
	if !r.up1() {
		return // nobody looks: a train without people is not a step back
	}
	changed := r.fallBack(dt)
	r.overtake()
	for i := range r.ch.Quests {
		q, s := &r.ch.Quests[i], &r.s.Quests[i]
		if s.Done {
			continue
		}
		if !s.On {
			if q.After != "" && !r.s.Quests[r.ch.quest(q.After)].Done {
				continue
			}
			s.On, changed = true, true
			r.happen("start:" + q.ID)
		}
		s.T += dt
		if q.Live { // what was undone has to be done again
			for k := range s.Step {
				if q.Steps[k].Do == "aboard" && r.inside() {
					continue // one is down, but on the train: they have to raise them, not to look for the train
				}
				if r.progress(&q.Steps[k], s) < int(q.Steps[k].N) && !(q.Steps[k].N == 2 && s.One && r.progress(&q.Steps[k], s) > 0) {
					s.Step, s.N, changed = k, 0, true
					break
				}
			}
		}
		if q.Until != "" && r.s.Fired[q.Until] || q.Loose && i+1 < len(r.ch.Quests) && r.did(i+1) {
			s.Again, changed = true, true
			r.finish(i)
			continue
		}
		before := s.Step
		if last := len(q.Steps) - 1; s.Step < last && r.progress(&q.Steps[last], s) >= int(q.Steps[last].N) {
			s.Step, s.N = last, 0                             // the goal is reached some other way
			if q.Steps[last].Least > 0 && !r.oneIsEnough(s) { // who waited in vain does not begin to wait anew
				s.T = 0
			}
		}
		st := &q.Steps[s.Step]
		if n := r.progress(st, s); n > s.N {
			s.N, s.Idle, changed = n, 0, true
			if n < r.need(q, s) {
				s.T = 0
			}
		}
		need := r.need(q, s)
		if s.N >= need {
			s.One = s.One || need < int(st.N) || st.Do == "hold_up" && s.T > patience
			s.N, s.T, s.Told, s.Idle, s.Near, changed = 0, 0, 0, 0, 0, true
			if s.Step++; s.Step < len(q.Steps) {
				if q.Steps[s.Step].Do == "hold_up" {
					r.halves(true)
				}
				if e := "step:" + q.ID + "." + strconv.Itoa(s.Step); !r.s.Fired[e] {
					r.happen(e)
				}
				continue
			}
			r.finish(i)
			continue
		}
		if s.Step != before {
			changed = true
		}
		r.nudge(q, s)
	}
	if changed {
		r.showQuests()
	}
}

// did: all of a quest is there although nobody asked for it yet.
func (r *Rules) did(i int) bool {
	q, s := &r.ch.Quests[i], r.s.Quests[i]
	s.Step = len(q.Steps) - 1
	return r.progress(&q.Steps[s.Step], &s) >= r.need(q, &s)
}

// reserve fills the box of the chapter once, when its quest is done.
func (r *Rules) reserve(id string) {
	v := &r.ch.Reserve
	if v.N == 0 || v.After != id || r.s.Fired["reserve"] {
		return
	}
	it, err := r.d.item(v.Item)
	if err != nil {
		return
	}
	for f := range r.fix {
		for _, e := range r.fix[f] {
			if r.d.types[e.Type] == v.Box && len(fixed(e).Slots) > 0 {
				r.s.Fired["reserve"] = true
				e.Value += v.N - put(fixed(e).Slots, it, v.N, r.d.it(it).Stack)
				return
			}
		}
	}
}

// halves: both have theirs in hand by themselves, and afterwards what was there before.
func (r *Rules) halves(up bool) {
	for _, p := range r.g.Players {
		h, t := hero(p), r.d.tickets[p.Hero&1]
		switch {
		case up && p.Self.Held != t && count(p.Self.Slots, t) > 0:
			h.was, p.Self.Held = p.Self.Held, t
			p.Touch()
		case !up:
			r.pocket(p)
		}
	}
}

// pocket puts the ticket away. Whoever took it with an empty hand gets the lamp: paper is not left
// before the eyes.
func (r *Rules) pocket(p *game.Player) {
	h := hero(p)
	if !r.ticket(p.Self.Held) {
		return
	}
	back := h.was
	if back == 0 || r.ticket(back) || count(p.Self.Slots, back) == 0 {
		back = r.d.flashlight
	}
	if count(p.Self.Slots, back) == 0 {
		back = 0
	}
	p.Self.Held, h.was, h.paper = back, 0, 0
	p.Touch()
}

// shown: the chapter had its scene with the ticket, and it is over. From then on the ticket is only
// read: it goes back by itself, and no save or new page finds it in the hand.
func (r *Rules) shown() bool {
	for i := range r.ch.Quests {
		if q := &r.ch.Quests[i]; q.Steps[len(q.Steps)-1].Do == "hold_up" && r.s.Quests[i].Done {
			return true
		}
	}
	return false
}

func (r *Rules) finish(i int) {
	q, s := &r.ch.Quests[i], &r.s.Quests[i]
	s.Step, s.Done, s.On = len(q.Steps)-1, true, true
	r.reserve(q.ID)
	if q.Steps[len(q.Steps)-1].Do == "hold_up" {
		r.halves(false)
	}
	if !s.Again {
		r.emit(ev{what: proto.WhatQuest, key: q.key})
	}
	r.log("quest "+q.ID, nil)
	r.happen("done:" + q.ID)
}

// up1: somebody who can do something looks at the screen.
func (r *Rules) up1() bool {
	for _, p := range r.g.Players {
		if r.plays(p) {
			return true
		}
	}
	return false
}

// overtake closes what is behind when the train itself went past it: those who know the way
// need not board the windows first.
func (r *Rules) overtake() {
	for i := len(r.ch.Quests) - 1; i > 0; i-- {
		q := &r.ch.Quests[i]
		st := &q.Steps[len(q.Steps)-1]
		past := st.Do == "reach" || st.Do == "clear" || st.Do == "use" && st.What == "throttle" && r.s.Engine.V > 0.2
		if q.Side || !past || r.s.Quests[i].Done || r.progress(st, &r.s.Quests[i]) < int(st.N) {
			continue
		}
		for k := range i {
			if !r.ch.Quests[k].Side && !r.s.Quests[k].Done {
				r.s.Quests[k].Again = true
				r.finish(k)
			}
		}
		return
	}
}

// fallBack: the train stands where the quest wants it to go. What sets it going is open again.
func (r *Rules) fallBack(dt float32) bool {
	for i := range r.ch.Quests {
		q, s := &r.ch.Quests[i], &r.s.Quests[i]
		if q.Back == "" || !s.On || s.Done {
			continue
		}
		if r.s.Phase != proto.PhaseStop {
			r.s.Stand = 0
			return false
		}
		if r.s.Stand += dt; r.s.Stand < 4 {
			return false
		}
		r.s.Stand, r.s.Stoked = 0, 0
		for k := r.ch.quest(q.Back); k <= i; k++ {
			r.s.Quests[k] = questState{Again: true}
		}
		return true
	}
	return false
}

// nudge helps those who are stuck: the hint first, then Vira says it again.
func (r *Rules) nudge(q *quest, s *questState) {
	if q.Side || r.fighting() || r.hush() {
		return
	}
	r.turnOf(q, s)
	st := &q.Steps[s.Step]
	r.tip(st, s)
	if len(st.Help) > 0 {
		r.stuck(q, s)
		return
	}
	if s.Told == 0 && s.T > hintAt {
		s.Told = 1
		r.emit(ev{what: proto.WhatToast, key: "quest." + q.key + ".hint"})
	}
	if s.Told > 0 && s.T > sayAt+sayEvery*float32(s.Told-1) {
		s.Told++
		if k := r.reminder(q, s); k != "" {
			r.talker.push(r, talk{Key: k, Pri: 3, Name: "remind", Of: of(q, s)})
		}
	}
}

// of names a step, pending says whether it is still to be done.
func of(q *quest, s *questState) string { return fmt.Sprintf("%s.%d", q.ID, s.Step) }

func (r *Rules) pending(step string) bool {
	for i := range r.ch.Quests {
		if s := &r.s.Quests[i]; s.On && !s.Done && of(&r.ch.Quests[i], s) == step {
			return true
		}
	}
	return false
}

// onRoad: the step is to get somewhere, so its help is for a train that stands.
func (r *Rules) onRoad(step string) bool {
	q, s := r.current()
	return q != nil && of(q, s) == step && q.Steps[s.Step].Do == "reach"
}

// stuck counts how long they get nowhere and has Vira say where to look, twice at most for a step.
// Whoever cuts, carries, stokes or comes nearer to the place is about it and hears nothing.
func (r *Rules) stuck(q *quest, s *questState) {
	st := &q.Steps[s.Step]
	const dt = 5.0 / game.Rate
	if d, ok := r.toGo(st); ok && (s.Near == 0 || d < s.Near-1) {
		s.Near, s.Idle = max(d, 0.01), 0
	}
	if r.g.Now-r.worked < 2 || r.moving() {
		s.Idle = 0
		return
	}
	if s.Idle += dt; s.Idle < helpAt || s.Told >= len(st.Help) {
		return
	}
	if k := st.Help[s.Told]; strings.HasPrefix(k, "hint.") { // there is no radio yet, nobody says it
		r.emit(ev{what: proto.WhatToast, key: k})
	} else {
		r.talker.push(r, talk{Key: k, Pri: 3, Name: "remind", Of: of(q, s)})
	}
	r.log("help:"+st.Help[s.Told], nil)
	s.Told, s.Idle, s.Near = s.Told+1, 0, 0
}

// toGo is how far the nearest of them is from where a step is done; false: anywhere.
func (r *Rules) toGo(st *step) (best float32, ok bool) {
	var at []*game.Entity
	switch st.Do {
	case "stoke", "pressure":
		at = append(at, r.gauges.fire)
	case "clear":
		at = append(at, r.tree)
	case "use", "craft":
		for f := range r.fix {
			for _, e := range r.fix[f] {
				if n := r.d.types[e.Type]; n == st.What || st.Do == "craft" && n == "workbench" {
					at = append(at, e)
				}
			}
		}
	case "take":
		for _, e := range r.items {
			if e.Type == st.item || st.What == "ticket" && r.ticket(e.Type) {
				at = append(at, e)
			}
		}
	case "aboard":
		if len(r.fix) > 2 && len(r.fix[2]) > 0 {
			at = append(at, r.fix[2][0])
		}
	}
	for _, e := range at {
		if e == nil {
			continue
		}
		for _, p := range r.g.Players {
			if d := hyp(p.WX-e.WX, p.WZ-e.WZ); r.up(p) && (st.Do != "aboard" || p.Frame == 0) && (!ok || d < best) {
				best, ok = d, true
			}
		}
	}
	return
}

// tip goes to each of them once: whoever holds no tool has something to do as well.
func (r *Rules) tip(st *step, s *questState) {
	if st.Tip == nil || s.T < 4 {
		return
	}
	for _, p := range r.g.Players {
		key := st.Tip.Without
		if st.Tip.tool != 0 && count(p.Self.Slots, st.Tip.tool) > 0 {
			key = st.Tip.With
		}
		if st.Tip.Outside != "" && p.Frame == 0 {
			key = st.Tip.Outside
		}
		if id := "tip:" + key + strconv.Itoa(int(p.Hero)); key != "" && r.up(p) && !r.s.Fired[id] {
			r.s.Fired[id] = true
			r.emitTo(p, ev{what: proto.WhatToast, dst: p.ID, key: key})
			r.log(id, p)
		}
	}
	r.idle(st, s)
}

// idle gives the one who does nothing something to do, to each their own and once.
func (r *Rules) idle(st *step, s *questState) {
	if len(st.Tip.Idle) == 0 || s.T < 10 || st.Do != "pressure" && r.g.Now-r.worked > 6 {
		return
	}
	for _, p := range r.g.Players {
		if !r.up(p) || r.g.Now-hero(p).did < 10 || r.g.Now-hero(p).told < 25 {
			continue
		}
		// The axe may have changed hands since the other player went to work.
		if tool := st.Tip.tool; tool != 0 && count(p.Self.Slots, tool) != 0 {
			continue
		}
		for _, t := range st.Tip.Idle {
			if i := r.ch.quest(t.While); r.s.Fired["idle:"+t.Say] || i >= 0 && (!r.s.Quests[i].On || r.s.Quests[i].Done) {
				continue
			}
			r.s.Fired["idle:"+t.Say] = true
			hero(p).told = r.g.Now
			r.emitTo(p, ev{what: proto.WhatToast, dst: p.ID, key: t.Say})
			r.log("idle:"+t.Say, p)
			break
		}
	}
}

// turnOf: one of two did it. Both are told whose turn it is, for they may sit in two rooms.
func (r *Rules) turnOf(q *quest, s *questState) {
	st := &q.Steps[s.Step]
	at, every := float32(20), 25.0
	if st.Do == "use" { // whoever pressed sees at once that it was not in vain, and for as long as it takes
		at, every = 0, 12
	}
	if s.T < at || r.g.Now < r.turnAt && r.turnFor == of(q, s) || r.need(q, s) != 2 {
		return
	}
	did := func(p *game.Player) bool {
		if st.What == "ticket" {
			return count(p.Self.Slots, r.d.tickets[p.Hero&1]) > 0
		}
		return r.s.Used[st.What]&(1<<(p.Hero&7)) != 0
	}
	var yes, no *game.Player
	for _, p := range r.g.Players {
		if r.here(p) && did(p) {
			yes = p
		} else if r.here(p) {
			no = p
		}
	}
	if yes == nil || no == nil {
		return
	}
	r.turnAt, r.turnFor = r.g.Now+every, of(q, s)
	r.emitTo(yes, ev{what: proto.WhatToast, dst: no.ID, key: "hint.mate_turn"})
	r.emitTo(no, ev{what: proto.WhatToast, dst: no.ID, key: "hint.your_turn"})
	r.log("turn", no)
}

func (r *Rules) reminder(q *quest, s *questState) string {
	if h := q.Steps[s.Step].Help; len(h) > 0 && !(q.Steps[s.Step].Do == "reach" && r.moving()) && strings.HasPrefix(h[0], "vira.") { // who asks hears where it is
		return h[min(s.Told, len(h)-1)]
	}
	if k := q.Steps[s.Step].Say; k != "" {
		return k
	}
	return q.Say
}

// current is the first open quest of the main line, nil at the end.
func (r *Rules) current() (*quest, *questState) {
	for i := range r.ch.Quests {
		if s := &r.s.Quests[i]; !r.ch.Quests[i].Side && s.On && !s.Done {
			return &r.ch.Quests[i], s
		}
	}
	return nil, nil
}

// questDone is also true for no quest at all.
func (r *Rules) questDone(id string) bool {
	i := r.ch.quest(id)
	return i < 0 || r.s.Quests[i].Done
}

// clock: the time of a stop runs. The night does not come before somebody has told of it.
func (r *Rules) clock() bool { return r.questDone(r.stopDef().Clock) }

// rush is the least the clock of the stop may show: some things call them sooner. The hand
// brake does so, but not before the queue was seen: it is what the chapter is about.
func (r *Rules) rush() (t float32) {
	d := r.stopDef()
	if !r.clock() || r.hush() {
		return 0
	}
	for k := range r.ch.Quests {
		if r.s.Quests[k].On {
			t = max(t, d.Rush[r.ch.Quests[k].ID])
		}
	}
	if q := r.talker.byID["queue"]; !r.s.Engine.Hand && r.ch.Track.Stops[r.s.Stop].siege == d && (q == nil || q.at != r.ch.Track.Stops[r.s.Stop].ID || r.s.Fired["after:queue"]) {
		t = max(t, d.Rush["handbrake"])
	}
	return
}

// have counts an item in all bags and boxes.
func (r *Rules) have(item uint16) (n int) {
	for _, p := range r.g.Players {
		n += count(p.Self.Slots, item)
	}
	for f := range r.fix {
		for _, e := range r.fix[f] {
			n += count(fixed(e).Slots, item)
		}
	}
	return
}

// progress counts how much of a step there is now, up to N.
func (r *Rules) progress(st *step, s *questState) (n int) {
	yes := func(b bool) int {
		if b {
			return int(st.N)
		}
		return 0
	}
	switch st.Do {
	case "take":
		if st.What == "ticket" {
			for _, p := range r.g.Players { // in a chest nobody reads it
				for _, t := range r.d.tickets {
					if p.Online && count(p.Self.Slots, t) > 0 {
						n++
					}
				}
			}
			return min(n, 2)
		}
		return r.have(st.item) + r.spent(st.item)
	case "gather":
		n = r.have(st.item)
		if st.item == r.d.wood {
			n += r.s.Stoked // what is in the fire was gathered too
		}
		return n
	case "hold_up":
		if st.Most > 0 && s.Step > 0 && s.T > st.Most {
			return 1
		}
		if s.T < st.Least {
			return 0
		}
		for _, p := range r.g.Players {
			m := r.mate(p)
			if !p.Online || p.State&heroTicket == 0 {
				continue
			}
			if d := float32(0); m == nil || r.oneIsEnough(s) {
				n++
			} else if d = between(p.Entity, m.Entity); d < 0.8 || d < st.R && r.turn(p.Entity, m.WX, m.WZ) < 0.7 {
				n++
			}
		}
		// Nobody is held here for ever: the night does not begin before it.
		return yes(n >= 2 || n > 0 && r.oneIsEnough(s) || s.T > 2*patience)
	case "use":
		switch st.What {
		case "handbrake":
			return yes(!r.s.Engine.Hand)
		case "throttle":
			return yes(r.s.Engine.Throttle > 0 || r.s.Engine.V > 0.2)
		}
		n = bits.OnesCount8(r.s.Used[st.What])
		if st.What == "radio" && n == 1 && st.N == 2 && s.Step > 0 && s.T > 12 {
			// The cab is narrow: who stands at the radio may hide it. The one beside them is heard too.
			for _, p := range r.g.Players {
				if m := r.mate(p); m != nil && r.up(p) && r.up(m) && p.Frame == 1 && m.Frame == 1 {
					return 2
				}
			}
		}
		return n
	case "stoke":
		if r.full() { // after a fall the fire may still be high: nobody is asked for what it does not take
			return max(r.s.Stoked, int(st.N))
		}
		return r.s.Stoked
	case "pressure":
		return int(r.s.Engine.Pressure)
	case "aboard":
		return yes(r.aboard())
	case "reach":
		if st.S > 0 {
			return yes(r.s.Engine.S >= st.S)
		}
		return yes(r.s.Stop >= st.stop)
	case "clear":
		return yes(r.tree == nil)
	case "event":
		return yes(r.s.Fired["ev:"+st.What])
	case "craft":
		if it, err := r.d.item(st.Item); err == nil && r.have(it) > 0 { // got it some other way: nobody is sent to make it
			return max(r.s.Crafted[st.Item], int(st.N))
		}
		return r.s.Crafted[st.Item]
	case "build":
		if st.build == r.d.shutter {
			for _, w := range r.wins {
				if w.State&buildBoarded != 0 {
					n++
				}
			}
			return n
		}
		for f := range r.fix {
			for _, e := range r.fix[f] {
				if e.Type == st.build {
					n++
				}
			}
		}
		return n
	}
	return 0
}

const boilerDial = 16 // the last number on the gauge in the cab, see gauges in loco-cab.json

func (r *Rules) showQuests() {
	r.quest = r.quest[:0]
	for i := range r.ch.Quests {
		q, s := &r.ch.Quests[i], &r.s.Quests[i]
		if s.On && !s.Done {
			n := r.need(q, s)
			have := min(s.N, n)
			if q.Steps[s.Step].Do == "pressure" { // what the needle shows, not our percents
				k := (n*boilerDial + 50) / 100
				have, n = have*k/n, k
			}
			r.quest = append(r.quest, proto.Quest{Id: q.key, Step: uint8(s.Step), N: uint16(have), Need: uint16(n)})
		}
	}
	for _, p := range r.g.Players {
		p.Quests = append(p.Quests[:0], r.quest...)
		p.Touch()
	}
}

// keepSafe is called once a second: nobody gets lost. Things are kept by supply.
func (r *Rules) keepSafe() {
	for _, p := range r.g.Players {
		h := hero(p)
		if !r.here(p) {
			continue
		}
		r.seen(p)
		// One fell asleep on the ground and the other waits for them on the train.
		if h.speed > 0.3 && h.Down == 0 || r.g.Now-h.acted < 20 || p.Frame != 0 {
			h.idle = 0
		} else if q, s := r.current(); q != nil && q.Steps[s.Step].Do == "aboard" {
			if h.idle++; h.idle > 40 && h.Down == 0 {
				h.idle = 0
				r.seat(p)
				r.log("asleep", p)
			}
		}
		// Whoever goes too far into the wood wakes up in the car again. It is that kind of night.
		if p.Frame != 0 || p.Loading || h.Down > 0 || r.fromTrain(p.Entity) < farAway {
			h.lost = 0
		} else if h.lost++; h.lost > 15 {
			h.lost = 0
			r.seat(p)
			r.vira("wake_again", p)
			r.log("lost", p)
		}
	}
}

func (r *Rules) fromTrain(e *game.Entity) float32 {
	d := float32(1e9)
	for f := 1; f < game.Frames; f++ {
		d = min(d, hyp(e.WX-r.g.Pose[f].X, e.WZ-r.g.Pose[f].Z))
	}
	return d
}

// theEnd: the last stop is reached and everything is said. The next chapter, if there is one.
func (r *Rules) theEnd(dt float32) {
	if !r.s.Done {
		return
	}
	was := r.s.Over
	if r.s.Over += dt; r.s.Over < 6 || !r.talker.idle(r) && r.s.Over < 40 {
		r.s.Over = min(r.s.Over, 39.9)
		return
	}
	next := r.ch.Next
	if was < 100 {
		r.s.Over = 100
		var c struct{ Draft bool }
		if next != 0 && (r.g.Data("chapters/ch"+strconv.Itoa(int(next)), &c) != nil || c.Draft) {
			next = 0
		}
		r.s.Next = next
		r.log("over", nil)
		for _, p := range r.g.Players {
			r.sum(p)
		}
	} else if was < 112 && r.s.Over >= 112 && r.s.Next != 0 {
		r.pack()
		r.g.Travel(r.s.Next)
	}
}

// sum is the last page of a chapter.
func (r *Rules) sum(p *game.Player) {
	r.log("last page", p)
	r.g.Note(p, "chapter_end", map[string]any{"chapter": r.g.World.Chapter, "next": r.s.Next, "sec": int(r.g.Now), "stats": r.s.Stats})
}
