package main

import (
	"karpaty/internal/game"
	"karpaty/internal/personal"
	"karpaty/internal/rules"
)

// newRules picks the rules of the game. game.Demo is the other choice, to measure the core alone.
// mate: one who came alone is joined by a hero the server plays, until somebody takes the place.
// own: the owner's private file, read from the disk of this Mac only.
func newRules(mate bool, own *personal.File) game.Rules {
	r := rules.New()
	r.Mate = mate
	r.Letter = own.Letter
	return r
}
