package rules

import (
	"encoding/json"
	"os"
	"testing"
)

func TestRoster(t *testing.T) {
	var roster rosterDef
	b, err := os.ReadFile("../../../data/heroes.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(b, &roster); err != nil {
		t.Fatal(err)
	}
	if err = roster.validate(); err != nil {
		t.Fatal(err)
	}
	for i := uint8(1); i <= 6; i++ {
		if roster.person(i).ID != i {
			t.Fatalf("person %d", i)
		}
		if roster.pair(i, i) != nil || roster.pair(i, 0) != nil {
			t.Fatalf("invalid pair accepted for %d", i)
		}
		for j := i + 1; j <= 6; j++ {
			p := roster.pair(i, j)
			if p == nil || p != roster.pair(j, i) || p.A != i || p.B != j {
				t.Fatalf("pair %d and %d", i, j)
			}
		}
	}
	if roster.person(0) != nil || roster.person(255) != nil {
		t.Fatal("unknown hero")
	}
	for name, breakIt := range map[string]func(*rosterDef){
		"short":     func(d *rosterDef) { d.Pairs = d.Pairs[:14] },
		"duplicate": func(d *rosterDef) { d.Pairs[1].B = d.Pairs[0].B },
		"swap":      func(d *rosterDef) { d.Heroes[0].Key, d.Heroes[1].Key = d.Heroes[1].Key, d.Heroes[0].Key },
		"zero":      func(d *rosterDef) { d.Heroes[1].Cooldown = 0 },
		"window":    func(d *rosterDef) { d.ComboWindow = 0 },
		"radius":    func(d *rosterDef) { d.ComboRadius = 0 },
		"heal":      func(d *rosterDef) { d.Heroes[2].Heal = 0 },
		"delay":     func(d *rosterDef) { d.Pairs[0].Delay = d.Pairs[0].Duration + 1 },
	} {
		t.Run(name, func(t *testing.T) {
			var broken rosterDef
			if err := json.Unmarshal(b, &broken); err != nil {
				t.Fatal(err)
			}
			breakIt(&broken)
			if broken.validate() == nil {
				t.Fatal("broken roster accepted")
			}
		})
	}
}
