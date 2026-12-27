package proto

import (
	"encoding/hex"
	"encoding/json"
	"flag"
	"math"
	"math/rand"
	"os"
	"reflect"
	"testing"
)

var update = flag.Bool("update", false, "write proto/golden.json anew")

type golden struct {
	Name string `json:"name"`
	Hex  string `json:"hex"`
	Tag  bool   `json:"tag"`
}
type message interface {
	Write(*W)
	Read(*R)
}

var tagged = []message{&Hello{}, &Move{}, &Act{}, &Ping{}, &Welcome{}, &Refuse{}, &Snap{}, &Events{}, &Objects{}, &State{}, &Me{}, &Quests{}, &Place{}, &Note{}, &Pong{}, &Roster{}, &Rail{}}
var plain = []message{&Ent{}, &Event{}, &World{}, &Self{}, &Quest{}, &Mate{}, &Slot{}, &Obj{}}

// fill puts something into every field, so that no two neighbours can be swapped unnoticed.
func fill(v reflect.Value, r *rand.Rand, k int) {
	switch v.Kind() {
	case reflect.Struct:
		for i := range v.NumField() {
			fill(v.Field(i), r, k)
		}
		if f := v.FieldByName("Has"); f.IsValid() && k > 0 {
			f.SetUint([]uint64{0, 0xffff, uint64(r.Intn(1 << 16))}[k%3])
		}
	case reflect.Slice:
		v.Set(reflect.MakeSlice(v.Type(), k%3+1, k%3+1))
		for i := range v.Len() {
			fill(v.Index(i), r, k)
		}
	case reflect.String:
		v.SetString([]string{"", "Жар ґї", "x"}[k%3])
	case reflect.Bool:
		v.SetBool(k%2 == 0)
	case reflect.Float32:
		v.SetFloat(float64(UnQ(int16(r.Intn(8000) - 4000))))
	case reflect.Int8, reflect.Int16:
		v.SetInt(int64(r.Intn(256) - 128))
	default:
		v.SetUint(uint64(r.Uint32()) & (1<<v.Type().Bits() - 1))
	}
}

// known drops the bits of fields the message does not have.
func known(m message) {
	v := reflect.ValueOf(m).Elem()
	var walk func(reflect.Value)
	walk = func(v reflect.Value) {
		switch v.Kind() {
		case reflect.Struct:
			for i := range v.NumField() {
				walk(v.Field(i))
			}
			if f := v.FieldByName("Has"); f.IsValid() {
				n := map[string]int{"Ent": 12, "Event": 8, "Act": 7}[v.Type().Name()]
				f.SetUint(f.Uint() & (1<<n - 1))
			}
		case reflect.Slice:
			for i := range v.Len() {
				walk(v.Index(i))
			}
		}
	}
	walk(v)
}

func TestGolden(t *testing.T) {
	const path = "../../../proto/golden.json"
	if *update {
		var out []golden
		r := rand.New(rand.NewSource(1))
		for i, m := range append(append([]message{}, tagged...), plain...) {
			for k := range 3 {
				fill(reflect.ValueOf(m).Elem(), r, k)
				known(m)
				var w W
				m.Write(&w)
				out = append(out, golden{reflect.TypeOf(m).Elem().Name(), hex.EncodeToString(w.B), i < len(tagged)})
			}
		}
		b, _ := json.MarshalIndent(out, "", " ")
		if err := os.WriteFile(path, append(b, '\n'), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var list []golden
	if err := json.Unmarshal(b, &list); err != nil {
		t.Fatal(err)
	}
	kinds := map[string]message{}
	for _, m := range append(append([]message{}, tagged...), plain...) {
		kinds[reflect.TypeOf(m).Elem().Name()] = m
	}
	for i, g := range list {
		m := reflect.New(reflect.TypeOf(kinds[g.Name]).Elem()).Interface().(message)
		raw, _ := hex.DecodeString(g.Hex)
		r := R{B: raw}
		if g.Tag {
			r.U8()
		}
		m.Read(&r)
		if r.Err != nil || len(r.B) != 0 {
			t.Errorf("%d %s: %v, %d bytes left", i, g.Name, r.Err, len(r.B))
		}
		var w W
		m.Write(&w)
		if hex.EncodeToString(w.B) != g.Hex {
			t.Errorf("%d %s: %x, want %s", i, g.Name, w.B, g.Hex)
		}
		// Cut anywhere: an error, never a panic.
		for n := range raw {
			r := R{B: raw[:n]}
			reflect.New(reflect.TypeOf(kinds[g.Name]).Elem()).Interface().(message).Read(&r)
		}
	}
}

func TestQuantum(t *testing.T) {
	for _, v := range []float32{0, 0.01, -0.01, 3000.7, -2999.99, 9000} {
		var w W
		w.Far(v)
		r := R{B: w.B}
		if d := math.Abs(float64(r.Far() - v)); d > 0.5/PosUnit+0.001 || r.Err != nil {
			t.Errorf("far %v is off by %v", v, d)
		}
	}
	for _, v := range []float32{0, 0.01, -0.01, 255.99, -256, 511} {
		if d := math.Abs(float64(UnQ(Q(v)) - v)); d > 0.5/PosUnit {
			t.Errorf("%v is off by %v", v, d)
		}
	}
	for _, v := range []float32{0, 1, -1, 3.14159, -3.14159, 7} {
		d := math.Remainder(float64(UnQA(QA(v))-v), 2*math.Pi)
		if math.Abs(d) > math.Pi/255 {
			t.Errorf("angle %v is off by %v", v, d)
		}
	}
}
