package proto

import (
	"bytes"
	"testing"
)

// Whatever comes, reading ends, and what was read can be written and read again.
func FuzzClient(f *testing.F) {
	for _, m := range []message{&Hello{Version: Version, Name: "Ї", Token: "k"}, &Move{Frame: 2, X: -1, Z: 700}, &Act{Has: 255, Key: "door", N: 3}, &Ping{T: 9}} {
		var w W
		m.Write(&w)
		f.Add(w.B)
	}
	f.Add([]byte{TagHello, 0, 0, 0xff, 0xff, 0xff, 0xff, 0x0f})
	f.Fuzz(func(t *testing.T, in []byte) {
		r := R{B: in}
		for len(r.B) > 0 && r.Err == nil {
			left := len(r.B)
			var m, again message
			switch r.U8() {
			case TagHello:
				m, again = &Hello{}, &Hello{}
			case TagMove:
				m, again = &Move{}, &Move{}
			case TagAct:
				m, again = &Act{}, &Act{}
			case TagPing:
				m, again = &Ping{}, &Ping{}
			default:
				return
			}
			m.Read(&r)
			if r.Err != nil {
				return
			}
			if len(r.B) >= left {
				t.Fatal("stands still")
			}
			var a, b W
			m.Write(&a)
			q := R{B: a.B[1:]}
			again.Read(&q)
			again.Write(&b)
			if q.Err != nil || len(q.B) != 0 || !bytes.Equal(a.B, b.B) {
				t.Fatalf("% x became % x", a.B, b.B)
			}
		}
	})
}
