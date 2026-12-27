package main

import "karpaty/internal/game"

// newRules picks the rules of the game. Until package rules is ready the demo plays.
func newRules() game.Rules { return &game.Demo{Monsters: 12} }
