package host

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestHolds(t *testing.T) {
	var h holds
	t0 := time.Now()
	ask := func(what, page, seat string, after time.Duration, a, b int, first bool) {
		t.Helper()
		r := h.see(page, seat, t0.Add(after))
		if r == nil {
			t.Fatalf("%s: no answer", what)
		}
		if want := (Held{[2]int{a, b}, first}); *r != want {
			t.Fatalf("%s: %+v, want %+v", what, *r, want)
		}
	}
	ask("alone", "a", "0", 0, 0, 0, true)
	ask("the second on the same seat", "b", "0", time.Second, 1, 0, false)
	ask("the first stays the first", "a", "0", 2*time.Second, 1, 0, true)
	ask("the second gives way", "b", "1", 3*time.Second, 1, 0, true)
	ask("the first sees it", "a", "0", 4*time.Second, 0, 1, true)
	ask("coming after", "a", "1", 5*time.Second, 0, 1, false)
	ask("and back", "a", "0", 6*time.Second, 0, 1, true)
	ask("still there", "a", "0", 9*time.Second-1, 0, 1, true)
	ask("silent for six seconds", "a", "0", 9*time.Second, 0, 0, true)
	ask("a seat is not kept for the silent", "b", "0", 10*time.Second, 1, 0, false)
	ask("the first went away", "b", "0", 15*time.Second, 0, 0, true)
	ask("and is the second now", "a", "0", 15*time.Second, 1, 0, false)
}

func TestHoldsAreFew(t *testing.T) {
	var h holds
	t0 := time.Now()
	for i := range 40 {
		h.see(fmt.Sprint(i), "0", t0)
	}
	if len(h.list) != holdMost {
		t.Fatalf("%d holds", len(h.list))
	}
	if r := h.see("late", "1", t0); r.Holds != [2]int{holdMost, 0} || !r.First {
		t.Fatalf("one too many hears %+v", *r)
	}
	if r := h.see("0", "0", t0.Add(time.Second)); r.Holds != [2]int{holdMost - 1, 0} || !r.First {
		t.Fatalf("the first hears %+v", *r)
	}
	if r := h.see("late", "1", t0.Add(holdFor)); r.Holds != [2]int{1, 0} || len(h.list) != 2 {
		t.Fatalf("room again: %+v, %d", *r, len(h.list))
	}
	for _, x := range [][2]string{{"", "0"}, {"x", ""}, {"x", "2"}, {"x", "-1"}, {"x", "00"}, {strings.Repeat("x", holdName+1), "0"}} {
		if r := h.see(x[0], x[1], t0.Add(holdFor)); r != nil || len(h.list) != 2 {
			t.Fatalf("%q: %+v, %d", x, r, len(h.list))
		}
	}
}

// The page asks through the same address as before; without a hold the answer is the old one.
func TestHoldsInStats(t *testing.T) {
	addr, stop := start(t, "", 0)
	defer stop()
	get := func(q string) map[string]any {
		t.Helper()
		r, err := http.Get("http://" + addr + "/stats" + q)
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(r.Body)
		var m map[string]any
		if err := json.Unmarshal(b, &m); err != nil || r.StatusCode != 200 || m["seats"] == nil || m["pid"] == nil {
			t.Fatalf("%s: %d %s", q, r.StatusCode, b)
		}
		if strings.Contains(string(b), "page-") {
			t.Fatalf("%s tells the number of a page: %s", q, b)
		}
		return m
	}
	get("?hold=page-a&seat=0")
	if m := get("?hold=page-b&seat=0"); fmt.Sprint(m["holds"], m["first"]) != "[1 0] false" {
		t.Fatalf("the second hears %v %v", m["holds"], m["first"])
	}
	for _, q := range []string{"", "?seat=0", "?hold=page-c", "?hold=page-c&seat=7"} {
		if m := get(q); m["holds"] != nil || m["first"] != nil {
			t.Fatalf("%q: %v %v", q, m["holds"], m["first"])
		}
	}
	// A held seat is still free: the door asks nobody about holds.
	b := dial(t, addr, "", "Дві", 0)
	until(t, "in", b, func() bool { return b.Me != 0 })
}
