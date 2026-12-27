package rules

import "karpaty/internal/game"

// What only one chapter has: its own scene, its own creature, its own machine. A chapter keeps
// it in chN*.go and puts itself on the list from init:
//
//	func init() { scripts[2] = func(r *Rules) script { return &forest{r: r} } }
//
// What must survive a save lives in State, `Ch2 *ch2State` with omitempty. A chapter without a
// script, like the first one, has a nil here.
type script interface {
	start()          // the chapter began or came back from a save, everything else is in place
	tick(dt float32) // after the monsters
	restart()        // both fell and woke up in the car

	// These come first and say true when the matter is settled. Nothing is checked before use:
	// neither the distance nor what e is; e may be nil.
	use(p *game.Player, e *game.Entity, obj int) bool
	craft(p *game.Player, n int) bool
	lever(p *game.Player, do uint8, n int) bool    // throttle and brake, DoThrottle or DoBrake
	work(p *game.Player, h *Hero, dt float32) bool // the hands go on with DoWork

	// help is the half of the bot friend in this story, see mate.go: b plays it, you is the person,
	// lead: they are stuck, take the step for them. False: there is nothing to do here, and it
	// keeps the fire and stays near.
	help(b *bot, you *game.Player, lead bool) bool

	wall() float32 // the train does not pass this place; far when the way is free
	hush() bool    // nobody comes, nobody hurries them, Vira does not nag
}

var scripts = map[uint8]func(*Rules) script{}

const far = 1e9

// plain does nothing. Embed it and write only what the chapter needs.
type plain struct{}

func (plain) start()                                   {}
func (plain) tick(float32)                             {}
func (plain) restart()                                 {}
func (plain) use(*game.Player, *game.Entity, int) bool { return false }
func (plain) craft(*game.Player, int) bool             { return false }
func (plain) work(*game.Player, *Hero, float32) bool   { return false }
func (plain) lever(*game.Player, uint8, int) bool      { return false }
func (plain) help(*bot, *game.Player, bool) bool       { return false }
func (plain) wall() float32                            { return far }
func (plain) hush() bool                               { return false }

func (r *Rules) scripted() bool { return r.play != nil && r.play.hush() }

// barred: right before a place the train cannot pass.
func (r *Rules) barred(near float32) bool {
	st, w := r.ch.Track.Stops, r.wall()
	return w < st[len(st)-1].S && r.s.Engine.S > w-near
}
