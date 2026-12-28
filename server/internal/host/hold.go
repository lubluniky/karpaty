package host

import (
	"slices"
	"sync"
	"time"
)

const (
	holdFor  = 6 * time.Second // a page asks every 2.5 s, so one lost answer is forgiven
	holdMost = 16              // a home has two players; the rest is somebody's noise
	holdName = 32              // bytes
)

// Held is what a page with a ticket in hand hears about the others. Only the ticket reads it, the
// door does not: a hold turns nobody away.
type Held struct {
	Holds [2]int `json:"holds"` // how many OTHER pages hold each seat
	First bool   `json:"first"` // nobody took the seat of this page before it
}

type hold struct {
	page string
	seat int
	seen time.Time
}

// holds remembers which half of the ticket every open page has in hand, before anybody is seated.
type holds struct {
	mu   sync.Mutex
	list []hold // who took the seat earlier stands earlier
}

// see writes a page down and tells it about the others; nil for a question that is not about a seat.
func (h *holds) see(page, seat string, now time.Time) *Held {
	if page == "" || len(page) > holdName || seat != "0" && seat != "1" {
		return nil
	}
	n := int(seat[0] - '0')
	h.mu.Lock()
	defer h.mu.Unlock()
	h.list = slices.DeleteFunc(h.list, func(x hold) bool {
		return now.Sub(x.seen) >= holdFor || x.page == page && x.seat != n
	})
	r, at := &Held{First: true}, -1
	for i, x := range h.list {
		if x.page == page {
			at = i
			continue
		}
		r.Holds[x.seat]++
		if x.seat == n && at < 0 {
			r.First = false
		}
	}
	if at >= 0 {
		h.list[at].seen = now
	} else if len(h.list) < holdMost {
		h.list = append(h.list, hold{page, n, now})
	}
	return r
}
