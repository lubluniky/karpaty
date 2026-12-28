package game

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"karpaty/internal/proto"
)

// noted remembers what the rules were told of the choice.
type noted struct {
	Demo
	told []uint16 // place·10 + Who
	used int      // abilities the rules heard of
}

func (n *noted) Act(p *Player, a *proto.Act) {
	if a.Do == proto.DoChoose {
		n.told = append(n.told, uint16(p.Hero)*10+a.N)
		p.Loading, p.Paused, p.Blind = false, false, 0 // as the real ones do with any act
		return
	}
	if a.Do == proto.DoAbility {
		n.used++
	}
	n.Demo.Act(p, a)
}

type table struct {
	t *testing.T
	g *Game
	n *noted
	c [2]*Client
}

const cast = `{"heroes":[{"id":1,"fig":0},{"id":2,"fig":0},{"id":3,"fig":1},{"id":4,"fig":0},{"id":5,"fig":1},{"id":6,"fig":1}]}`

func newTable(t *testing.T, heroes, save string) *table {
	t.Helper()
	fs := fstest.MapFS{}
	if heroes != "" {
		fs["data/heroes.json"] = &fstest.MapFile{Data: []byte(heroes)}
	}
	n := &noted{}
	g, err := New(fs, n, 1, save)
	if err != nil {
		t.Fatal(err)
	}
	g.Tick = 100 // Heard 0 means no network
	return &table{t: t, g: g, n: n}
}

// in opens a page at a place; fig is the other one than the place, to tell them apart.
func (b *table) in(i int) *Player {
	token := ""
	if b.c[i] != nil {
		token = b.c[i].p.token
	}
	b.c[i] = NewClient(func(string) {})
	b.g.handle(&input{c: b.c[i], what: proto.TagHello, hello: proto.Hello{Version: proto.Version, Token: token, Hero: uint8(i), Fig: uint8(1 - i)}})
	return b.c[i].p
}
func (b *table) out(i int) { b.g.handle(&input{c: b.c[i]}) }
func (b *table) act(i int, do, item uint8, n uint16) {
	b.g.handle(&input{c: b.c[i], what: proto.TagAct, act: &proto.Act{Do: do, Has: proto.ActHasItem | proto.ActHasN, Item: uint16(item), N: n}})
}
func (b *table) look(i int, n uint16) { b.act(i, proto.DoChoose, 0, n) }
func (b *table) take(i int, n uint16) { b.act(i, proto.DoChoose, 1, n) }
func (b *table) back(i int)           { b.act(i, proto.DoChoose, 2, 0) }
func (b *table) ride(i int)           { b.act(i, proto.DoChoose, 3, 0) }

// want: whom they have, what the rules heard, whether the world stands now.
func (b *table) want(when string, a, c uint8, told string, stands bool) {
	b.t.Helper()
	was := b.g.Now
	for _, c := range b.c {
		if c != nil {
			c.p.Heard = b.g.Tick
		}
	}
	if err := b.g.Advance(); err != nil {
		b.t.Fatal(err)
	}
	who := [2]uint8{}
	for _, p := range b.g.Players {
		who[p.Hero] = p.Who
	}
	js, _ := json.Marshal(b.n.told)
	if told == "" {
		told = "null"
	}
	if who != [2]uint8{a, c} || string(js) != told || b.g.World.Paused != stands || (b.g.Now == was) != stands {
		b.t.Errorf("%s: %v play %v, the rules heard %s, the world stands %v; wanted %v, %s, %v", when, b.t.Name(), who, js, b.g.World.Paused, [2]uint8{a, c}, told, stands)
	}
}

// fails counts the refusals that wait for a client.
func (b *table) fails(i int) (n int) {
	for _, e := range b.c[i].events {
		if e.What == proto.WhatFail && e.Key == "fail.hero_taken" {
			n++
		}
	}
	return
}

func TestChooseBothOrders(t *testing.T) {
	for _, first := range []int{0, 1} {
		b, second := newTable(t, cast, ""), 1-first
		b.in(0)
		b.in(1)
		b.want("nobody asks", 0, 0, "", false) // bots and tests never open the choice
		b.look(0, 0)
		b.look(1, 5)
		b.want("both look", 0, 0, "", true)
		if b.g.Players[1].Eye != 5 {
			t.Error("the light of the second is not seen")
		}
		b.take(first, 3)
		if first == 0 {
			b.want("the first took", 3, 0, "", true)
		} else {
			b.want("the first took", 0, 3, "", true)
		}
		if p := b.c[first].p; p.Eye != 3 || p.Fig != 1 {
			t.Errorf("eye %d, figure %d after taking the third", p.Eye, p.Fig)
		}
		b.ride(first)
		b.ride(second)
		if b.c[first].p.Eye == 0 || b.n.told != nil {
			t.Error("gone without the other")
		}
		b.take(second, 3)
		if b.fails(second) != 1 || b.fails(first) != 0 {
			t.Errorf("refusals: %d to the one who asked, %d to the other", b.fails(second), b.fails(first))
		}
		b.take(second, 4)
		b.want("both took, nobody said go", 3+uint8(first), 4-uint8(first), "", true)
		b.ride(second)
		b.ride(first) // the count of the other page ends as well
		if first == 0 {
			b.want("both took", 3, 4, "[3,14]", false)
		} else {
			b.want("both took", 4, 3, "[4,13]", false)
		}
		for _, p := range b.g.Players {
			if p.Eye != 0 || !p.Loading {
				t.Errorf("it is over: eye %d, loading %v", p.Eye, p.Loading)
			}
		}
		b.back(first)
		b.take(first, 6)
		if p := b.c[first].p; p.Who != 3 {
			t.Error("changed after it was over")
		}
	}
}

func TestChooseThinksAgain(t *testing.T) {
	b := newTable(t, cast, "")
	b.in(0)
	b.in(1)
	b.look(0, 1)
	b.look(1, 1)
	b.take(0, 1)
	b.look(0, 0)
	if p := b.c[0].p; p.Eye != 1 {
		t.Errorf("eye %d: it must not look as if it was over", p.Eye)
	}
	b.back(0)
	b.want("thought again", 0, 0, "", true)
	if p := b.c[0].p; p.Fig != 1 {
		t.Error("their own figure is not back")
	}
	b.take(1, 1)
	b.want("the other has the first now", 0, 1, "", true)
	for _, n := range []uint16{0, 7, 300} {
		b.take(0, n)
	}
	b.want("there is no such hero", 0, 1, "", true)
	b.take(0, 2)
	b.back(1)
	b.ride(0)
	b.want("the other thought again before it", 2, 0, "", true)
	b.take(1, 1)
	b.ride(0)
	b.want("both", 2, 1, "[2,11]", false)
}

func TestChooseAlone(t *testing.T) {
	b := newTable(t, cast, "")
	b.in(0)
	b.look(0, 0)
	b.act(0, proto.DoMode, 0, 2)
	b.act(0, proto.DoMode, 0, 3)
	b.want("alone", 0, 0, "", true)
	b.take(0, 5)
	b.want("takes and waits for the other", 5, 0, "", true)
	b.ride(0)
	b.want("goes alone", 5, 0, "[5]", false)
	b.in(1)
	b.look(1, 0)
	b.want("the second looks, the world waits", 5, 0, "[5]", true)
	b.act(1, proto.DoMode, 0, 1)
	if b.g.World.Mode != 2 {
		t.Errorf("mode %d after somebody has gone in with 2", b.g.World.Mode)
	}
	b.take(1, 5)
	if b.fails(1) != 1 {
		t.Error("two of the same")
	}
	b.take(1, 6)
	b.ride(1)
	b.want("the second took", 5, 6, "[5,16]", false)
}

func TestChooseBreaks(t *testing.T) {
	b := newTable(t, cast, "")
	b.in(0)
	b.in(1)
	b.look(0, 0)
	b.look(1, 0)
	b.take(0, 3)
	b.in(0) // the page opens anew: the old one is replaced, not dropped
	b.want("a new page of the one who took", 3, 0, "", true)
	if b.c[0].p.Eye != 3 {
		t.Error("the new page would think that it is over")
	}
	b.out(0)
	b.want("the one who took is gone", 3, 0, "", true)
	b.take(1, 3)
	b.ride(1)
	b.want("what they held is free", 0, 3, "[13]", false)
	b.in(0)
	b.look(0, 0)
	b.want("back at the choice", 0, 3, "[13]", true)
	b.out(0)
	b.want("gone again: nobody waits", 0, 3, "[13]", false)

	b = newTable(t, cast, "")
	b.in(0)
	b.in(1)
	b.look(0, 0)
	b.look(1, 0)
	b.take(0, 3)
	b.out(1)
	b.want("the other left: still at the choice", 3, 0, "", true)
	b.ride(0)
	b.want("and goes alone", 3, 0, "[3]", false)

	// Asleep, not gone: one who has gone in does not stand for them.
	b = newTable(t, cast, "")
	b.in(0)
	b.take(0, 3)
	b.ride(0)
	b.in(1)
	b.look(1, 0)
	b.c[1].p.Loading = false
	b.want("waits", 3, 0, "[3]", true)
	b.g.Tick += 3 * Rate
	b.c[0].p.Heard = b.g.Tick
	if b.g.stands() {
		t.Error("the world stands for a tablet that sleeps")
	}
}

func TestChooseSaved(t *testing.T) {
	path := filepath.Join(t.TempDir(), "save.json")
	b := newTable(t, cast, path)
	b.in(0)
	b.in(1)
	b.act(0, proto.DoMode, 0, 2)
	b.take(0, 3)
	keep := func() string {
		s, err := b.g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, s, 0o600); err != nil {
			t.Fatal(err)
		}
		return string(s)
	}
	keep()
	b = newTable(t, cast, path)
	b.want("not over yet: it begins anew", 0, 0, "", false)
	b.in(0)
	b.in(1)
	b.take(0, 3)
	b.take(1, 2)
	b.ride(1)
	s := keep()
	b = newTable(t, cast, path)
	p := b.in(0)
	b.want("over: nobody asks and the rules know", 3, 2, "", false)
	if p.Eye != 0 || p.Fig != 1 || b.g.World.Mode != 2 {
		t.Errorf("eye %d, figure %d, mode %d", p.Eye, p.Fig, b.g.World.Mode)
	}
	// A save of before knows no Who and no mode.
	old := strings.NewReplacer(`"Who":3,`, "", `"Who":2,`, "", `,"Mode":2`, "").Replace(s)
	if strings.Contains(old, `"Who"`) || strings.Contains(old, `"Mode"`) {
		t.Fatal("the old save is not old")
	}
	if err := os.WriteFile(path, []byte(old), 0o600); err != nil {
		t.Fatal(err)
	}
	b = newTable(t, cast, path)
	if p = b.in(0); p.Who != 0 || p.Fig != 1 || len(b.g.Players) != 2 {
		t.Errorf("an old save: who %d, figure %d, %d players", p.Who, p.Fig, len(b.g.Players))
	}
	b.look(0, 0)
	b.want("an old save asks", 0, 0, "", true)
	b.take(0, 4)
	b.ride(0)
	b.want("and goes on", 4, 0, "[4]", false)
}

func TestChooseWithoutFile(t *testing.T) {
	b := newTable(t, "", "")
	p := b.in(0)
	b.take(0, 2)
	if p.Who != 2 || p.Fig != 1 {
		t.Errorf("who %d, figure %d: without the file they keep their own", p.Who, p.Fig)
	}
}

// The friend the server plays holds a hero only until a person sits down.
func TestChooseHelper(t *testing.T) {
	b := newTable(t, cast, "")
	b.in(0)
	b.take(0, 3)
	b.ride(0)
	h := b.g.Enter("", 1)
	h.Bot = true
	b.g.Cast(h, 2)
	b.want("a helper", 3, 2, "[3]", false)
	if h.Fig != 0 {
		t.Error("a helper in the wrong figure")
	}
	b.in(1)
	b.look(1, 0)
	b.want("a person in its place", 3, 0, "[3]", true)
	b.take(1, 2)
	b.ride(1)
	b.want("may take the same", 3, 2, "[3,12]", false)
}

// The helper went away by itself: the next person must not find the place already dressed.
func TestChooseAfterHelper(t *testing.T) {
	b := newTable(t, cast, "")
	b.in(0)
	b.take(0, 3)
	b.ride(0)
	h := b.g.Enter("", 1)
	h.Bot = true
	b.g.Cast(h, 2)
	b.g.Quit(h)
	b.want("the helper has gone", 3, 0, "[3]", false)
	p := b.in(1)
	b.look(1, 0)
	b.want("a person chooses", 3, 0, "[3]", true)
	if p.Fig != 0 {
		t.Error("in the figure of the helper")
	}
	b.take(1, 4)
	b.ride(1)
	b.want("and goes", 3, 4, "[3,14]", false)
	// One who has settled stays who they are, whoever plays the place meanwhile.
	b.g.Quit(p)
	h = b.g.Enter("", 1)
	h.Bot = true
	b.g.Cast(h, 5)
	b.g.Quit(h)
	b.want("their own is kept", 3, 4, "[3,14]", false)
}

// Taken is not yet gone: a button pressed at the choice does nothing.
func TestAbilityWaitsForTheChoice(t *testing.T) {
	b := newTable(t, cast, "")
	b.in(0)
	b.in(1)
	b.take(0, 3)
	b.act(0, proto.DoAbility, 0, 0)
	if b.n.used != 0 {
		t.Error("an ability before the choice is over")
	}
	b.take(1, 2)
	b.ride(0)
	b.act(0, proto.DoAbility, 0, 0)
	b.act(1, proto.DoAbility, 0, 0)
	if b.n.used != 2 {
		t.Errorf("%d abilities after it is over, wanted 2", b.n.used)
	}
	// The friend the server plays never settles, but may help.
	c := newTable(t, cast, "")
	h := c.g.Enter("", 1)
	h.Bot = true
	c.g.Cast(h, 2)
	c.g.Do(h, &proto.Act{Do: proto.DoAbility})
	if c.n.used != 1 {
		t.Error("the helper is not let")
	}
}

// Fx goes to everybody once when it changes, for one's own hero and for things too, and costs nothing while it does not.
func TestFx(t *testing.T) {
	g, cs := fight(t, 0)
	w := g.Spawn(proto.KindBuild, 1, g.Pose[2].X, g.Pose[2].Z)
	send := func() (n int, seen []uint8) {
		g.Tick++
		g.send()
		m := <-cs[0].Out()
		n = len(m)
		cs[0].Done(m)
		cs[1].Done(<-cs[1].Out())
		for _, e := range cs[0].snap.Ents {
			if e.Has&proto.EntHasFx != 0 {
				seen = append(seen, e.Fx)
			}
		}
		return
	}
	send()
	quiet, _ := send()
	g.Players[0].Fx, g.Players[1].Fx, w.Fx = 3, 102, 25
	if _, s := send(); len(s) != 3 {
		t.Errorf("seen %v", s)
	}
	if n, s := send(); n != quiet || len(s) != 0 {
		t.Errorf("%d bytes and %v when nothing changes, before it was %d", n, s, quiet)
	}
	g.Players[1].Fx = 0
	if _, s := send(); len(s) != 1 || s[0] != 0 {
		t.Errorf("it is over: %v", s)
	}
	// Who comes later is told what works now.
	g.drop(cs[1])
	c := NewClient(func(string) {})
	g.hello(c, &proto.Hello{Version: proto.Version, Token: g.Players[1].token, Hero: 1})
	<-c.Out()
	g.send()
	<-c.Out()
	got := map[uint8]bool{}
	for _, e := range c.snap.Ents {
		got[e.Fx] = true
	}
	if !got[3] || !got[25] {
		t.Errorf("a new page knows only %v", got)
	}
}
