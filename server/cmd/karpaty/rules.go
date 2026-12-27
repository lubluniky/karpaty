package main

import (
	"karpaty/internal/game"
	"karpaty/internal/personal"
	"karpaty/internal/rules"
)

// newRules picks the rules of the game. game.Demo is the other choice, to measure the core alone.
<<<<<<< HEAD
// mate: one who came alone is joined by a hero the server plays, until somebody takes the place.
func newRules(mate bool) game.Rules {
	r := rules.New()
	r.Mate = mate
=======
func newRules(own *personal.File) game.Rules {
	r := rules.New()
	r.Letter = own.Letter
>>>>>>> main
	return r
}
