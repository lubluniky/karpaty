package rules

import (
	"math/bits"

	"karpaty/internal/proto"
)

// Quests of a chapter. Owned by forge-ch1.

// questState is where a quest is; saved.
type questState struct {
	On, Done bool
	Step     int
	N        int // the most that was counted, so that it never goes back
}

// checkQuests looks at the steps five times a second: they are read from the state of the
// world, nobody has to report anything.
func (r *Rules) checkQuests() {
	changed := false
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
		st := &q.Steps[s.Step]
		if n := r.progress(st); n > s.N {
			s.N, changed = n, true
		}
		if s.N < int(st.N) {
			continue
		}
		s.N, changed = 0, true
		if s.Step++; s.Step < len(q.Steps) {
			r.happen("step:" + q.ID + "." + string(rune('0'+s.Step)))
			continue
		}
		s.Step, s.Done = len(q.Steps)-1, true
		r.emit(ev{what: proto.WhatQuest, key: q.key})
		r.log("quest "+q.ID, nil)
		r.happen("done:" + q.ID)
	}
	if changed {
		r.showQuests()
	}
}

// progress counts how much of a step there is now, up to N.
func (r *Rules) progress(st *step) int {
	yes := func(b bool) int {
		if b {
			return int(st.N)
		}
		return 0
	}
	have := func(item uint16) (n int) {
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
	switch st.Do {
	case "take":
		if st.What == "ticket" {
			return have(r.d.tickets[0]) + have(r.d.tickets[1])
		}
		return have(st.item) + r.spent(st.item)
	case "gather":
		return have(st.item)
	case "hold_up":
		n := 0
		for _, p := range r.g.Players {
			m := r.mate(p)
			if p.Online && p.State&heroTicket != 0 && (m == nil || between(p.Entity, m.Entity) < st.R && r.turn(p.Entity, m.WX, m.WZ) < 0.7) {
				n++
			}
		}
		return yes(n > 0 && n >= r.online())
	case "use":
		n := bits.OnesCount8(r.s.Used[st.What])
		if r.online() < 2 && n > 0 {
			n = int(st.N)
		}
		if st.What == "handbrake" {
			return yes(!r.s.Engine.Hand)
		}
		if st.What == "throttle" {
			return yes(r.s.Engine.Throttle > 0 || r.s.Engine.V > 0.2)
		}
		return n
	case "stoke":
		return r.s.Stoked
	case "pressure":
		return int(r.s.Engine.Pressure)
	case "aboard":
		return yes(r.aboard())
	case "reach":
		return yes(r.s.Stop >= st.stop)
	case "clear":
		return yes(r.tree == nil)
	case "craft":
		return r.s.Crafted[st.Item]
	case "build":
		n := 0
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

func (r *Rules) showQuests() {
	r.quest = r.quest[:0]
	for i := range r.ch.Quests {
		q, s := &r.ch.Quests[i], &r.s.Quests[i]
		if s.On && !s.Done {
			st := &q.Steps[s.Step]
			r.quest = append(r.quest, proto.Quest{Id: q.key, Step: uint8(s.Step), N: uint16(min(s.N, int(st.N))), Need: st.N})
		}
	}
	for _, p := range r.g.Players {
		p.Quests = append(p.Quests[:0], r.quest...)
		p.Touch()
	}
}
