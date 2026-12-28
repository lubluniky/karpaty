package rules

import "testing"

func TestRoofRadio(t *testing.T) {
	for _, tc := range []struct {
		name string
		cue  talk
		live int
		want string
	}{
		{"gone", talk{Name: "roof"}, 0, ""},
		{"empty-at-milepost", talk{Scene: "roof"}, 0, ""},
		{"left-between-lines", talk{Scene: "roof", Line: 1}, 0, ""},
		{"present", talk{Name: "roof"}, 1, "vira.roof.1"},
		{"still-there", talk{Scene: "roof", Line: 1}, 1, "scene.ch1.roof.2"},
		{"only-one", talk{Name: "roof"}, 1, "vira.roof.3"},
		{"three", talk{Name: "roof"}, 3, "vira.roof.2"},
		{"other-speech", talk{Name: "window"}, 0, "vira.window.1"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r, _, _ := nightPair(t, 7, 2)
			r.g.Now = 20
			r.talker.tape = true
			r.talker.last = nil
			a := &r.s.Air
			a.Queue, a.Free = nil, r.g.Now+1
			a.Turn["roof"] = 0
			if tc.name == "only-one" || tc.name == "three" {
				a.Turn["roof"] = 1
			}
			r.talker.push(r, tc.cue)
			for i := 0; i < max(1, tc.live); i++ {
				e := r.appear(modeRoof, 0, 0)
				r.g.SetFrame(e, 2, 0, r.d.train.Frames[1].Roof, float32(i))
				if tc.live == 0 {
					// Left this tick. The director's tally still includes it.
					r.count.roof = 1
					r.become(e, modeHang)
				}
			}
			r.speak(false)
			r.g.Now += 3
			r.speak(false)
			got := ""
			if l := r.talker.last; len(l) != 0 {
				got = l[0].key
			}
			if got != tc.want || len(a.Queue) != 0 {
				t.Fatalf("heard %q, want %q, remaining %+v", got, tc.want, a.Queue)
			}
		})
	}
}

func TestRoofRadioArrival(t *testing.T) {
	r, _, _ := nightPair(t, 7, 2)
	r.s.Engine.S = 430
	r.s.Air.Queue = nil
	r.notice(.25, false)
	if r.s.Fired["scene:roof"] {
		t.Error("crossing the marker without a guest spent the roof conversation")
	}
	r.s.Air.Queue = nil
	e := r.appear(modeRoof, 0, 0)
	r.g.SetFrame(e, 2, 0, r.d.train.Frames[1].Roof, 0)
	r.s.Engine.S = 650
	r.notice(.25, false)
	if !r.s.Fired["scene:roof"] {
		t.Fatal("no conversation after arrival")
	}
	r.talker.tape = true
	r.talker.last = nil
	for i, want := range []string{"scene.ch1.roof.1", "scene.ch1.roof.2"} {
		r.s.Air.Free = r.g.Now - 5
		r.speak(false)
		if got := r.talker.last; len(got) != i+1 || got[i].key != want {
			t.Fatalf("want %s, got %+v", want, got)
		}
	}
}
