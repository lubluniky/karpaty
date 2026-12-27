package rules

import "karpaty/internal/game"

type script interface {
	start()
	tick(dt float32)
	restart()
	use(p *game.Player, e *game.Entity, obj int) bool
	craft(p *game.Player, n int) bool
	work(p *game.Player, h *Hero, dt float32) bool
	wall() float32
	hush() bool
}

type plain struct{}

func (plain) start()                                   {}
func (plain) tick(float32)                             {}
func (plain) restart()                                 {}
func (plain) use(*game.Player, *game.Entity, int) bool { return false }
func (plain) craft(*game.Player, int) bool             { return false }
func (plain) work(*game.Player, *Hero, float32) bool   { return false }
func (plain) wall() float32                            { return 1e9 }
func (plain) hush() bool                               { return false }

var scripts = map[uint8]func(*Rules) script{}
