package rules

import "karpaty/internal/proto"

type stack struct{ item, n uint16 }

// Bags are plain slices of slots: of a hero and of a crate.

func count(b []proto.Slot, item uint16) (n int) {
	for i := range b {
		if b[i].Item == item {
			n += int(b[i].N)
		}
	}
	return
}

// put adds as much as fits and returns what is left.
func put(b []proto.Slot, item, n, size uint16) uint16 {
	size = max(size, 1)
	for i := range b {
		if s := &b[i]; s.Item == item && s.N < size && n > 0 {
			k := min(n, size-s.N)
			s.N += k
			n -= k
		}
	}
	for i := range b {
		if s := &b[i]; s.Item == 0 && n > 0 {
			k := min(n, size)
			*s = proto.Slot{Item: item, N: k}
			n -= k
		}
	}
	return n
}

// take removes n of an item, all or nothing, from the smallest piles first.
func take(b []proto.Slot, item uint16, n int) bool {
	if count(b, item) < n {
		return false
	}
	for n > 0 {
		best := -1
		for i := range b {
			if b[i].Item == item && (best < 0 || b[i].N < b[best].N) {
				best = i
			}
		}
		k := min(n, int(b[best].N))
		b[best].N -= uint16(k)
		n -= k
		if b[best].N == 0 {
			b[best] = proto.Slot{}
		}
	}
	return true
}

func has(b []proto.Slot, needs []stack) bool {
	for _, s := range needs {
		if count(b, s.item) < int(s.n) {
			return false
		}
	}
	return true
}

// shift moves a pile from one place to another, joins equal ones and swaps different ones.
func shift(a []proto.Slot, i int, b []proto.Slot, k int, size uint16) {
	from, to := &a[i], &b[k]
	if from == to {
		return
	}
	if from.Item == to.Item && from.Item != 0 {
		n := min(from.N, max(size, 1)-min(to.N, max(size, 1)))
		to.N += n
		if from.N -= n; from.N == 0 {
			*from = proto.Slot{}
		}
		return
	}
	*from, *to = *to, *from
}
