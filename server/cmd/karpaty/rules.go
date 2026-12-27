package main

import (
	"karpaty/internal/game"
	"karpaty/internal/personal"
	"karpaty/internal/rules"
)

// newRules picks the rules of the game. game.Demo is the other choice, to measure the core alone.
func newRules(own *personal.File) game.Rules {
	r := rules.New()
	r.Letter = own.Letter
	return r
}
