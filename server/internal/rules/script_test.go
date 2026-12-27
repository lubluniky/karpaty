package rules

import (
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// lab is a script that says yes to everything it is asked.
type lab struct {
	plain
	r                                                   *Rules
	started, ticks, uses, crafted, levers, helps, leads int
	quiet, own                                          bool
	at                                                  float32
}

func (l *lab) start()       { l.started++ }
func (l *lab) tick(float32) { l.ticks++ }
func (l *lab) hush() bool   { return l.quiet }
func (l *lab) use(*game.Player, *game.Entity, int) bool {
	l.uses++
	return l.own
}
func (l *lab) craft(*game.Player, int) bool {
	l.crafted++
	return l.own
}
func (l *lab) lever(*game.Player, uint8, int) bool {
	l.levers++
	return l.own
}
func (l *lab) help(_ *bot, _ *game.Player, lead bool) bool {
	l.helps++
	if lead {
		l.leads++
	}
	return false
}
func (l *lab) wall() float32 {
	if l.at > 0 {
		return l.at
	}
	return far
}

func TestScript(t *testing.T) {
	l := &lab{}
	scripts[1] = func(r *Rules) script { l.r = r; return l }
	defer delete(scripts, 1)
	g, r := newGame(t, 1)
	p := g.Enter("a", 0)
	tick(t, g, 1)
	if l.started != 1 || l.ticks != 20 {
		t.Fatalf("started %d, %d ticks", l.started, l.ticks)
	}

	l.own = true
	hand := r.s.Engine.Hand
	for _, e := range r.fix[3] {
		if e.Type == r.d.handbrake {
			use(g, p, e)
		}
	}
	g.Do(p, &proto.Act{Do: proto.DoCraft, Has: proto.ActHasN, N: 1})
	g.Do(p, &proto.Act{Do: proto.DoBrake, Has: proto.ActHasN, N: 7})
	if l.uses != 1 || l.crafted != 1 || l.levers != 1 || r.s.Engine.Brake == 7 || r.s.Engine.Hand != hand {
		t.Error("the script was not asked first")
	}
	l.own = false

	end := r.wall()
	if r.barred(3) {
		t.Error("barred where the first tree is far away")
	}
	l.at = r.s.Engine.S + 1
	if w := r.wall(); w != l.at || w >= end || !r.barred(3) {
		t.Errorf("the wall of the script: %.1f", w)
	}

	// While it asks for silence nobody comes, however long it takes.
	l.quiet = true
	for i := range r.s.Quests {
		r.s.Quests[i].On, r.s.Quests[i].Done = true, true
	}
	r.s.T = 300
	n := len(r.mons)
	tick(t, g, 60)
	if len(r.mons) > n {
		t.Errorf("%d came in the silence", len(r.mons)-n)
	}

	r.happen("ev:gate")
	if n := r.progress(&step{Do: "event", What: "gate", N: 1}, &questState{}); n != 1 {
		t.Error("the event is not seen")
	}
	if n := r.progress(&step{Do: "event", What: "other", N: 1}, &questState{}); n != 0 {
		t.Error("an event nobody told of")
	}
}

// What a script leads is on its own after a save too.
func TestScriptKeepsItsOwn(t *testing.T) {
	g, r := newGame(t, 1)
	g.Enter("a", 0)
	var own []*game.Entity
	for i, n := range []string{"controller", "switchman", "deadtrain"} {
		own = append(own, g.Spawn(proto.KindMonster, r.d.tMonster+uint16(r.d.monsters.find(n)), 5+float32(i)*3, 5))
	}
	raw, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatal(err)
	}
	r2 := New()
	g2, err := game.New(os.DirFS("../../.."), r2, 1, path)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range own {
		if g2.Get(e.ID) == nil {
			t.Fatal("lost")
		}
		for _, m := range r2.mons {
			if m.ID == e.ID {
				t.Errorf("the common rules lead %d", e.Type)
			}
		}
	}
}
