package main

import (
	"errors"
	"path/filepath"
	"testing"
	"time"
)

func TestWatcher(t *testing.T) {
	now := time.Date(2026, 12, 27, 3, 33, 0, 0, time.UTC)
	at, up := []string{"192.168.1.5"}, true
	w := &watcher{addrs: func() []string { return at }, up: func() bool { return up }}
	step := func(d time.Duration, want event) {
		t.Helper()
		now = now.Add(d)
		if got := w.step(now); got != want {
			t.Fatalf("%s: %d, not %d", now.Format(time.TimeOnly), got, want)
		}
	}
	step(0, calm)
	step(beat, calm)
	step(beat, calm)
	at = []string{"192.168.1.9"}
	step(beat, calm) // may be gone in a moment
	step(beat, moved)
	step(beat, calm)
	at = nil // Wi-Fi blinks and brings the same address
	step(beat, calm)
	step(beat, calm)
	at = []string{"192.168.1.9"}
	step(beat, calm)
	step(beat, calm)
	step(time.Hour, woke) // the lid
	step(beat, calm)
	up = false
	step(beat, calm)
	step(beat, calm)
	step(beat, calm)
	step(beat, lost)
}

func TestLock(t *testing.T) {
	p := filepath.Join(t.TempDir(), "l")
	free, err := lock(p)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := lock(p); !errors.Is(err, errRunning) {
		t.Errorf("two games on one save: %v", err)
	}
	free()
	if free, err = lock(p); err != nil {
		t.Error(err)
	} else {
		free()
	}
}

func TestWords(t *testing.T) {
	for k := range words["uk"] {
		if words["ru"][k] == "" {
			t.Errorf("no Russian for %s", k)
		}
	}
	if s := plain("Оля\x1b[2J\a", 24); s != "Оля[2J" {
		t.Errorf("%q", s)
	}
}
