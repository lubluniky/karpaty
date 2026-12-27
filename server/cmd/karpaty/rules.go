package main

import (
	"log"
	"strings"

	"karpaty/internal/game"
	"karpaty/internal/own"
	"karpaty/internal/rules"
)

// newRules picks the rules of the game. game.Demo is the other choice, to measure the core alone.
// mate: one who came alone is joined by a hero the server plays, until somebody takes the place.
// private: the owner's private file, read from the disk of this Mac only.
func newRules(mate bool, private *own.File) game.Rules {
	r := rules.New()
	r.Mate = mate
	r.Personal = private
	r.Log = func(what string, p *game.Player) {
		if head, _, _ := strings.Cut(what, " "); told[strings.TrimSuffix(head, ":")] {
			log.Print("game: ", what)
		}
	}
	return r
}

// told is what the journal keeps of the game: where they are and why somebody fell.
var told = map[string]bool{"blow": true, "down": true, "up": true, "restart": true, "depart": true, "halt": true, "inside": true, "quest": true, "clear": true}
