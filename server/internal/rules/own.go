package rules

import (
	"unicode/utf8"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// What the owner wrote for the other one, each in its moment. The words go straight to the pages
// as a Note: never into State, r.log, an event or anything that is repeated. The letter and the
// pictures after it are in ch5.go.

type ownState struct {
	Said int     // phrases of the radio so far, each is said once a game
	At   float64 // when the last one was
}

const (
	ownEvery = 180 // seconds between two of them
	ownQuiet = 15  // nobody has spoken for so long
)

// names go to everybody who comes in; without them the page shows what was typed at the door.
func (r *Rules) names(p *game.Player) {
	if n := r.Personal.Book().Names; n.Mustard != "" || n.Blue != "" {
		r.g.Note(p, "names", n)
	}
}

// unfold: one of them found the place of this chapter, both see it. By is who: that one closes the page by
// walking away at once, the other may be on the move and gets some seconds.
func (r *Rules) unfold(p *game.Player, key, name string) {
	v := map[string]any{"key": key, "personal": name, "by": p.ID}
	if o := r.Personal.Book().Places[name]; o.Text != "" || o.Photo != "" {
		v["text"], v["photo"] = o.Text, r.Personal.Show(o.Photo)
	}
	r.g.Note(nil, "place", v)
}

// murmur: on a quiet ride Vira says something only the two of them understand. The last chapter
// has its own silence.
func (r *Rules) murmur(fight bool) {
	o, now := &r.s.Own, r.g.Now
	if fight || r.s.Phase != proto.PhaseRide || r.s.Engine.V < 4 || now < o.At+ownEvery || now < r.s.Air.Free+ownQuiet ||
		len(r.s.Air.Queue) > 0 || r.hush() || !r.ready() || !r.questDone(r.ch.Radio) || r.g.World.Chapter >= 5 {
		return
	}
	o.At = now
	l := r.Personal.Book().Radio
	if o.Said >= len(l) {
		return
	}
	text := l[o.Said]
	o.Said++
	long := 2 + float32(utf8.RuneCountInString(text))/13
	r.s.Air.Free = now + float64(long)
	r.g.Note(nil, "radio", map[string]any{"text": text, "n": int(long * 10)})
	r.log("own radio", nil)
}
