package main

import (
	"karpaty/internal/game"
	"karpaty/internal/rules"
)

// newRules picks the rules of the game. game.Demo is the other choice, to measure the core alone.
func newRules() game.Rules { return rules.New() }
