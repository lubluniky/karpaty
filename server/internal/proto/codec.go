// Package proto is the wire format of the game. The shapes live in proto/karpaty.txt.
package proto

import (
	"encoding/binary"
	"errors"
	"math"
)

const PosUnit = 64 // steps in a metre

var ErrShort = errors.New("proto: message is cut short or malformed")

// W appends to B. It never fails.
type W struct{ B []byte }

func (w *W) Reset()       { w.B = w.B[:0] }
func (w *W) U8(v uint8)   { w.B = append(w.B, v) }
func (w *W) U16(v uint16) { w.B = binary.LittleEndian.AppendUint16(w.B, v) }
func (w *W) U32(v uint32) { w.B = binary.LittleEndian.AppendUint32(w.B, v) }
func (w *W) I8(v int8)    { w.B = append(w.B, uint8(v)) }
func (w *W) I16(v int16)  { w.U16(uint16(v)) }
func (w *W) F32(v float32) {
	w.U32(math.Float32bits(v))
}
func (w *W) Pos(v float32) { w.I16(Q(v)) }
func (w *W) Far(v float32) { q := Q32(v); w.Var(uint32(q<<1) ^ uint32(q>>31)) }
func (w *W) Ang(v float32) { w.U8(QA(v)) }
func (w *W) Bool(v bool) {
	if v {
		w.U8(1)
	} else {
		w.U8(0)
	}
}
func (w *W) Var(v uint32) { w.B = binary.AppendUvarint(w.B, uint64(v)) }
func (w *W) Str(s string) {
	w.Var(uint32(len(s)))
	w.B = append(w.B, s...)
}

// Q is a coordinate as it goes over the wire.
func Q(v float32) int16 {
	return int16(math.Floor(math.Max(-32768, math.Min(32767, float64(v)*PosUnit)) + 0.5))
}

// Q32 is Q without the limit of 512 metres.
func Q32(v float32) int32 { return int32(math.Floor(float64(v)*PosUnit + 0.5)) }

// UnQ is what the other side gets.
func UnQ(v int16) float32 { return float32(v) / PosUnit }

// QA is an angle as it goes over the wire.
func QA(v float32) uint8 {
	return uint8(int64(math.Floor(float64(v)*128/math.Pi+0.5)) & 255)
}

// UnQA is in [0, 2π).
func UnQA(v uint8) float32 { return float32(float64(v) * math.Pi / 128) }

// R reads B. After an error it returns zeroes; look at Err at the end.
type R struct {
	B   []byte
	Err error
}

func (r *R) take(n int) []byte {
	if r.Err != nil || len(r.B) < n {
		r.Err = ErrShort
		r.B = nil
		return nil
	}
	b := r.B[:n]
	r.B = r.B[n:]
	return b
}
func (r *R) U8() uint8 {
	if b := r.take(1); b != nil {
		return b[0]
	}
	return 0
}
func (r *R) U16() uint16 {
	if b := r.take(2); b != nil {
		return binary.LittleEndian.Uint16(b)
	}
	return 0
}
func (r *R) U32() uint32 {
	if b := r.take(4); b != nil {
		return binary.LittleEndian.Uint32(b)
	}
	return 0
}
func (r *R) I8() int8     { return int8(r.U8()) }
func (r *R) I16() int16   { return int16(r.U16()) }
func (r *R) F32() float32 { return math.Float32frombits(r.U32()) }
func (r *R) Pos() float32 { return UnQ(r.I16()) }
func (r *R) Far() float32 { v := r.Var(); return float32(int32(v>>1)^-int32(v&1)) / PosUnit }
func (r *R) Ang() float32 { return UnQA(r.U8()) }
func (r *R) Bool() bool   { return r.U8() != 0 }
func (r *R) Var() uint32 {
	v, n := binary.Uvarint(r.B)
	if r.Err != nil || n <= 0 || v > math.MaxUint32 {
		r.Err = ErrShort
		r.B = nil
		return 0
	}
	r.B = r.B[n:]
	return uint32(v)
}

// Count is the length of a list. Every element takes a byte at least, so a lie is caught here.
func (r *R) Count() int {
	n := int(r.Var())
	if n > len(r.B) {
		r.Err = ErrShort
		r.B = nil
		return 0
	}
	return n
}
func (r *R) Str() string { return string(r.take(r.Count())) }
