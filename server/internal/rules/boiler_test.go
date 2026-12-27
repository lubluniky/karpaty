package rules

import (
	"encoding/json"
	"os"
	"testing"
)

func trainFile(t testing.TB) (v struct {
	MaxSpeed float32
	Boiler   boilerDef
}) {
	b, err := os.ReadFile("../../../data/train.json")
	if err == nil {
		err = json.Unmarshal(b, &v)
	}
	if err != nil {
		t.Fatal(err)
	}
	return
}

// One log every few seconds must raise the steam in one to two minutes, not faster and not slower.
func TestRaiseSteam(t *testing.T) {
	f := trainFile(t)
	d := &f.Boiler
	e := Engine{Fire: d.StartFire, Water: d.StartWater, Pressure: d.StartPressure}
	sec, logs := 0, 0
	for e.Pressure < d.DepartAt && sec < 600 {
		if e.Fire < 60 && sec%4 == 0 {
			e.Fire += 14
			logs++
		}
		for range 20 {
			e.step(d, f.MaxSpeed, 0, 9999, 0.05)
		}
		sec++
	}
	t.Logf("steam %.0f after %d s with %d logs", e.Pressure, sec, logs)
	if sec < 50 || sec > 130 || logs < 4 || logs > 12 {
		t.Fatal("too fast or too slow")
	}
}

// A ride of 1380 m takes about two minutes, costs wood and ends at the closed place.
func TestRide(t *testing.T) {
	f := trainFile(t)
	d := &f.Boiler
	e := Engine{S: 120, Fire: 60, Water: 80, Pressure: d.DepartAt + 5, Throttle: 100}
	sec, logs := 0, 0
	for e.S < 1499 && sec < 600 {
		if e.Fire < 55 {
			e.Fire += 14
			logs++
		}
		for range 20 {
			e.step(d, f.MaxSpeed, 0, 1500, 0.05)
		}
		sec++
		if sec == 20 || sec == 60 {
			t.Logf("%d s: %.1f m/s, pressure %.0f", sec, e.V, e.Pressure)
		}
	}
	t.Logf("%d s, %d logs, pressure %.0f, water %.0f, v %.1f", sec, logs, e.Pressure, e.Water, e.V)
	if sec < 100 || sec > 200 || logs < 3 || e.V > 1.5 || e.Pressure < 10 {
		t.Fatal("not that ride")
	}
	// Without fire it dies on the way and stands.
	e = Engine{S: 120, Fire: 10, Water: 80, Pressure: d.DepartAt + 5, Throttle: 100}
	for range 20 * 300 {
		e.step(d, f.MaxSpeed, 0, 9999, 0.05)
	}
	if e.V > 1 || e.S > 1500 {
		t.Fatalf("a cold engine runs: %.0f m, %.1f m/s", e.S, e.V)
	}
	// A dry one is slow, but gets there.
	e = Engine{Fire: 60, Pressure: 20, Throttle: 60}
	for range 20 * 60 * 8 {
		e.Fire = 70
		if e.Throttle = 60; e.V == 0 && e.Pressure < d.DepartAt {
			e.Throttle = 0
		}
		e.step(d, f.MaxSpeed, 0, 1500, 0.05)
	}
	if e.S < 1400 {
		t.Fatalf("a dry engine is stuck at %.0f m", e.S)
	}
	// The hand brake holds, and so does low pressure.
	for _, e := range []Engine{{Fire: 50, Water: 50, Pressure: 90, Throttle: 100, Hand: true}, {Fire: 0, Water: 50, Pressure: 30, Throttle: 100}} {
		for range 100 {
			e.step(d, f.MaxSpeed, 0, 9999, 0.05)
		}
		if e.V != 0 {
			t.Fatalf("it moved: %+v", e)
		}
	}
}

func TestStep(t *testing.T) {
	f := trainFile(t)
	e := Engine{Fire: 80, Water: 80, Pressure: 80, Throttle: 60, V: 5}
	if n := testing.AllocsPerRun(100, func() { e.step(&f.Boiler, f.MaxSpeed, 0, 9999, 0.05) }); n != 0 {
		t.Fatalf("%v allocations", n)
	}
}
