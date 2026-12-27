package game

import (
	"math/rand"

	"karpaty/internal/proto"
)

// Placeholder: the real core comes from forge-lead within the hour, the names stay.
type pl struct{}
type Map struct{ ObjectTypes []string }
type Game struct {
	World   proto.World
	Now     float64
	Players []*Player
	Objects []Object
	Map     *Map
	Rand    *rand.Rand
}
