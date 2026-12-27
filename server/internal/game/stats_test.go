package game

import (
	"context"
	"testing"
	"time"
)

// The page builds the right chapter at once only if the host names it before the first one comes in.
func TestChapterBeforeAnybody(t *testing.T) {
	g := fresh(t, 0)
	g.World.Chapter = 5
	last.Store(nil)
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- g.Run(ctx) }()
	for end := time.Now().Add(5 * time.Second); Look().Chapter != 5; time.Sleep(time.Millisecond) {
		if time.Now().After(end) {
			t.Fatalf("nobody has come in and the host says chapter %d", Look().Chapter)
		}
	}
	stop()
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}
