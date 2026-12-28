package rules

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The radio. There is one air for everybody: whoever speaks is heard to the end. The story
// waits for its turn and for the end of a fight, alarms go first, small talk is dropped.
// Everything said is in data/dialogs, the client finds the words by the key.

type line struct {
	Who, Key string
	Wait     float32 // seconds until the next line, from the beginning of this one
	Until    string  // as in a scene: this one line is left out after it
}

type scene struct {
	On    string // what starts it, see data/README.md
	Until string // after this it makes no sense any more
	Delay float32
	Solo  bool // only the one it happened to hears it
	Pri   int  // 3 if not said; from alarm on it is said in a fight too
	Lines []line

	id, at string // at: the stop of at:
	kind   string // at, ride, siege, hear; "" waits for happen
	num    float32
}

type often struct {
	Priority int
	Cooldown float32
	Lines    []string
}

type hearLine struct {
	On, Key string
	Once    bool
	After   float32 // metres of the way
}

// talk is one thing to say: a scene from Line on, or a single key.
type talk struct {
	Scene string  `json:",omitempty"`
	Line  int     `json:",omitempty"`
	Key   string  `json:",omitempty"`
	Name  string  `json:",omitempty"` // of the frequent words
	Pri   int     // 0–5 as in vira.json; the story is 3
	At    float64 // not before
	Till  float64 // worth nothing after
	To    uint8   `json:",omitempty"` // for hero To-1 only
	From  uint16  `json:",omitempty"` // who it is about
	Of    string  `json:",omitempty"` // quest.step it helps with: worth nothing once that is done
}

// air is what the save keeps of the radio.
type air struct {
	Queue  []talk
	Free   float64            // when the last word ends
	Calm   float64            // when the last fight ended
	Said   map[string]float64 // the frequent words: when
	Turn   map[string]int     // and which line comes next
	Hear   [2]float64         // when each hero heard something for themselves
	Whisp  float64
	Siege  bool
	Broken int
	Alone  float32 // seconds one of them sits alone in the cab
	Apart  float32
	Halves int
	Echo   float64 // when both woke up again after a fall, 0 once they heard what there was to hear
	Figure float64 // when somebody stood behind a window
	Third  float64 // and one more was in the glass
}

// spoken is one line as it went out: for tests and the log.
type spoken struct {
	at, till float64
	key      string
	to       uint8
	fight    bool
	pri      int
	name     string
}

type talker struct {
	scenes  []scene
	byID    map[string]*scene
	often   map[string]*often
	gap     float64
	hears   []hearLine
	hearGap float64
	whisper struct {
		Gap   float64
		Near  float32
		Lines []string
	}
	notes noteBook
	long  map[string]float32 // seconds a line takes to say
	who   map[string]string
	last  []spoken
	tape  bool // keep last
}

const (
	storyWaits = 25 // seconds the story waits for the end of a fight
	alarm      = 4  // from this priority on a word is part of the fight
)

func (t *talker) load(g *game.Game) error {
	var v struct {
		Gap    float64
		Events map[string]*often
	}
	var h struct {
		Cooldown float64
		Lines    []hearLine
	}
	var voice struct {
		Lines []struct{ ID, Who, Text string }
	}
	for _, f := range []struct {
		name string
		v    any
	}{{"dialogs/vira", &v}, {"dialogs/hear", &h}, {"dialogs/passenger", &t.whisper}, {"dialogs/notes", &t.notes}, {"voice", &voice}} {
		if err := g.Data(f.name, f.v); err != nil {
			return err
		}
	}
	t.often, t.gap, t.hears, t.hearGap = v.Events, v.Gap, h.Lines, h.Cooldown
	for n, o := range t.often {
		if len(o.Lines) == 0 {
			return fmt.Errorf("dialogs/vira.json: %s says nothing", n)
		}
	}
	t.long, t.who = map[string]float32{}, map[string]string{}
	for _, l := range voice.Lines {
		t.long[l.ID] = 1 + float32(utf8.RuneCountInString(l.Text))/13
		t.who[l.ID] = l.Who
	}
	return nil
}

// chapter reads the scenes of a chapter and checks every name in them.
func (t *talker) chapter(g *game.Game, c *chapter) error {
	name := fmt.Sprintf("dialogs/ch%d", c.Chapter)
	var f struct{ Scenes map[string]*scene }
	if err := g.Data(name, &f); err != nil {
		return err
	}
	t.scenes, t.byID, t.last = t.scenes[:0], map[string]*scene{}, nil
	for id, s := range f.Scenes {
		s.id = id
		t.scenes = append(t.scenes, *s)
	}
	slices.SortFunc(t.scenes, func(a, b scene) int { return strings.Compare(a.id, b.id) })
	stop := func(id string) bool { _, ok := c.Stops[id]; return ok }
	known := func(on string) bool {
		k, v, _ := strings.Cut(on, ":")
		switch k {
		case "depart":
			return v == ""
		case "siege":
			return stop(v)
		case "ev": // what the script of the chapter tells: r.happen("ev:name")
			return v != ""
		case "start", "done":
			return c.quest(v) >= 0
		case "stop":
			for i := range c.Track.Stops {
				if c.Track.Stops[i].ID == v {
					return true
				}
			}
		case "after":
			return f.Scenes[v] != nil
		case "hear":
			return v == "cabin_alone"
		case "step":
			q, n, _ := strings.Cut(v, ".")
			i := c.quest(q)
			k, err := strconv.Atoi(n)
			return i >= 0 && err == nil && k > 0 && k < len(c.Quests[i].Steps)
		case "at":
			id, sec, _ := strings.Cut(v, ":")
			_, err := strconv.ParseFloat(sec, 32)
			return err == nil && stop(id)
		case "ride":
			_, err := strconv.ParseFloat(v, 32)
			return err == nil
		}
		return false
	}
	for i := range t.scenes {
		s := &t.scenes[i]
		t.byID[s.id] = s
		if !known(s.On) || s.Until != "" && !known(s.Until) || len(s.Lines) == 0 {
			return fmt.Errorf("%s.json: scene %s: on %q, until %q, %d lines", name, s.id, s.On, s.Until, len(s.Lines))
		}
		for _, l := range s.Lines {
			if l.Until != "" && !known(l.Until) {
				return fmt.Errorf("%s.json: %s: until %q", name, l.Key, l.Until)
			}
		}
		k, v, _ := strings.Cut(s.On, ":")
		switch k {
		case "at":
			id, sec, _ := strings.Cut(v, ":")
			n, _ := strconv.ParseFloat(sec, 32)
			s.kind, s.at, s.num = k, id, float32(n)
		case "ride":
			n, _ := strconv.ParseFloat(v, 32)
			s.kind, s.num = k, float32(n)
		}
	}
	return nil
}

func (t *talker) idle(r *Rules) bool { return len(r.s.Air.Queue) == 0 && r.g.Now > r.s.Air.Free }

func (t *talker) push(r *Rules, k talk) {
	a := &r.s.Air
	if k.Till == 0 {
		k.Till = r.g.Now + 30
	}
	for i := range a.Queue {
		if q := &a.Queue[i]; k.Name != "" && q.Name == k.Name || k.Scene != "" && q.Scene == k.Scene {
			return
		}
	}
	a.Queue = append(a.Queue, k)
}

// happen tells the scenes that something took place: start:<quest>, step:<quest>.<n>,
// done:<quest>, stop:<stop>, siege:<stop>, depart, after:<scene>, hear:cabin_alone, ev:<name>.
func (r *Rules) happen(what string) { r.happenTo(what, nil) }

func (r *Rules) happenTo(what string, p *game.Player) {
	r.log(what, p)
	r.s.Fired[what] = true
	for i := range r.talker.scenes {
		if s := &r.talker.scenes[i]; s.kind == "" && s.On == what {
			r.begins(s, p)
		}
	}
}

// begins puts a scene into the queue, each once in a chapter.
func (r *Rules) begins(s *scene, p *game.Player) {
	if r.s.Fired["scene:"+s.id] {
		return
	}
	// The milepost opens a window for the conversation. A guest may
	// arrive later, or never make it onto the roof on this journey.
	if s.id == "roof" && (r.past(s.Until) || r.onRoofNow() == 0) {
		return
	}
	r.s.Fired["scene:"+s.id] = true
	k := talk{Scene: s.id, Pri: max(s.Pri, 3), At: r.g.Now + float64(s.Delay), Till: r.g.Now + float64(s.Delay) + 150}
	if s.kind != "" {
		k.Till = k.At + 60 // it was about that very place
	}
	if s.Solo && p != nil {
		k.To = p.Hero + 1
	}
	r.talker.push(r, k)
}

// vira is one of the frequent words of Vira, data/dialogs/vira.json. It may be called every
// tick: pauses and importance are kept here. p is whom it is about, nil: everybody.
func (r *Rules) vira(name string, p *game.Player) {
	o := r.talker.often[name]
	if o == nil || !r.questDone(r.ch.Radio) {
		return
	}
	if (name == "low_fire" || name == "low_water") && r.hush() {
		return
	}
	a := &r.s.Air
	if t, ok := a.Said[name]; ok && r.g.Now-t < float64(max(3, o.Cooldown)) {
		return
	}
	k := talk{Name: name, Pri: o.Priority, Till: r.g.Now + 5}
	switch {
	case name == "answer": // who asks what to do hears just that
		if q, s := r.current(); q != nil && r.g.Now-a.Said["asked"] > 8 {
			if k.Key = r.reminder(q, s); k.Key != "" {
				k.Pri, k.Name, k.Of = 3, "asked", of(q, s)
			}
		}
		for i := range a.Queue {
			if a.Queue[i].Scene != "" {
				return // she is telling something already
			}
		}
	case o.Priority >= alarm:
		k.Till += 5
	case r.fighting():
		return
	}
	if p != nil {
		k.From = p.ID
	}
	r.talker.push(r, k)
}

// fighting: one of them is close to somebody, or was hit just now.
func (r *Rules) fighting() bool {
	for _, p := range r.g.Players {
		if !r.here(p) {
			continue
		}
		if hero(p).calm < 3 {
			return true
		}
		for _, e := range r.mons {
			switch mon(e).Mode {
			case modeWatch, modeQueue, modeJump, modeFlee, modeFade:
				continue
			}
			if between(p.Entity, e) < 5 && (p.Frame == e.Frame || p.Frame == 0 || e.Frame == 0) {
				return true
			}
		}
	}
	return false
}

// listen runs the scenes on, four times a second.
func (r *Rules) listen(dt float32) {
	a, now := &r.s.Air, r.g.Now
	if !r.up1() {
		return
	}
	if r.g.Tick%game.Rate == 0 {
		r.keepSafe()
	}
	r.theEnd(dt)
	fight := r.fighting()
	if fight {
		a.Calm = now + 2
	}
	r.notice(dt, fight)
	r.speak(fight || now < a.Calm)
	if !fight && now > a.Free+1 {
		r.sounds()
		r.figures()
		r.thirds()
	}
}

// boarding: the queue is over, they come. Until then they stand, whatever the hand brake does.
func (r *Rules) boarding() bool { return r.s.Air.Siege }

// onWay: the work itself leads them through the doors, to the hand brake, back to the train and to the throttle.
// "Do not open" would be heard as an order about the door before them.
func (r *Rules) onWay() bool {
	q, s := r.current()
	if q == nil {
		return false
	}
	st := &q.Steps[s.Step]
	return st.Do == "aboard" || st.Do == "use" && (st.What == "handbrake" || st.What == "throttle")
}

// notice sees what nobody reports.
func (r *Rules) notice(dt float32, fight bool) {
	a := &r.s.Air
	stop := r.ch.Track.Stops[r.s.Stop].ID
	standing := r.s.Phase == proto.PhaseStop
	for i := range r.talker.scenes {
		s := &r.talker.scenes[i]
		switch s.kind {
		case "at":
			if standing && stop == s.at && r.s.T >= s.num && r.clock() {
				r.begins(s, nil)
			}
		case "ride":
			if r.s.Engine.S >= s.num {
				r.begins(s, nil)
			}
		}
	}
	siege := standing && r.s.T >= r.stopDef().Quiet
	if siege && !a.Siege {
		r.happen("siege:" + stop)
	}
	a.Siege = siege

	n := 0
	for _, w := range r.wins {
		if w.State&buildBroken != 0 {
			n++
		}
	}
	if n > a.Broken {
		r.vira("window", nil)
		if r.pane > 1 && r.g.Now > r.paneAt+20 { // she does not say which one
			r.paneAt = r.g.Now
			r.emit(ev{what: proto.WhatToast, key: "hint.window." + strconv.Itoa(int(r.pane)-1)})
		}
	}
	a.Broken = n
	switch c := &r.count; {
	case c.roof > 0:
		r.vira("roof", nil)
	case c.attackers >= 5:
		r.vira("crowd", nil)
	default:
		for _, e := range r.mons {
			if m := mon(e); m.Mode == modeHang && m.T > 1 && !r.onWay() {
				r.vira("knock", nil)
			}
		}
	}

	// They want to leave before they know what they came with.
	if q, s := r.current(); q != nil && q.Steps[s.Step].What == "ticket" && !r.s.Fired["ticket?"] {
		for _, p := range r.g.Players {
			if r.up(p) && s.T > 5 && (p.Frame != 2 || abs32(p.Z) > r.d.train.Frames[1].Len/2-1.5) {
				r.s.Fired["ticket?"] = true
				r.emitTo(p, ev{what: proto.WhatToast, dst: p.ID, key: "quest." + q.key + ".hint"})
				r.log("ticket?", p)
				break
			}
		}
	}

	var up []*game.Player
	for _, p := range r.g.Players {
		if r.up(p) {
			up = append(up, p)
		}
	}
	if len(up) == 2 {
		d := between(up[0].Entity, up[1].Entity)
		if d > 30 && standing {
			if a.Apart += dt; a.Apart > 12 {
				r.vira("apart", nil)
			}
		} else {
			a.Apart = 0
		}
		// The voice comes to the one who is alone at the lever while the queue stands behind.
		in, out := up[0], up[1]
		if in.Frame != 1 {
			in, out = out, in
		}
		if in.Frame == 1 && out.Frame != 1 && d > 10 && standing && !fight && r.s.Fired["after:queue"] {
			if a.Alone += dt; a.Alone > 4 && !r.s.Fired["hear:cabin_alone"] {
				r.happenTo("hear:cabin_alone", in)
			}
		} else {
			a.Alone = 0
		}
	}
	if !standing && !fight && r.s.Engine.V > 4 && r.g.Now > a.Free+25 {
		r.vira("talk", nil)
	}
	r.murmur(fight)
}

// past: the until of a scene or a line took place, or the train is past that metre.
func (r *Rules) past(until string) bool {
	if at, ok := strings.CutPrefix(until, "ride:"); ok {
		s, _ := strconv.ParseFloat(at, 32)
		return r.s.Engine.S >= float32(s)
	}
	return until != "" && r.s.Fired[until]
}

// leaving: the train goes, or only the lever is left to do. Nobody is told then that they stand too long.
func (r *Rules) leaving() bool {
	if r.moving() || r.s.Engine.Throttle > 0 {
		return true
	}
	q, s := r.current()
	return q != nil && q.Steps[s.Step].What == "throttle"
}

// A climber may have slipped off or reached a window since the last
// knock, even in the same tick. The director counts before that move.
func (r *Rules) onRoofNow() int {
	n := 0
	for _, e := range r.mons {
		if e.HP > 0 && e.Frame != 0 && mon(e).Mode == modeRoof {
			n++
		}
	}
	return n
}

// speak gives the air to the next one.
func (r *Rules) speak(fight bool) {
	a, now := &r.s.Air, r.g.Now
	var over []string
	for i := 0; i < len(a.Queue); {
		k := &a.Queue[i]
		stale := now > k.Till && k.Line == 0 || k.Of != "" && !r.pending(k.Of) ||
			k.Name == "remind" && k.Of != "" && now-r.worked < 2 || // they are about it already
			k.Name == "long_stop" && r.leaving() ||
			(k.Name == "roof" || k.Scene == "roof") && r.onRoofNow() == 0 ||
			r.moving() && strings.HasPrefix(k.Key, "vira.help.") && r.onRoad(k.Of) // they do not stand any more
		if k.Scene != "" {
			s := r.talker.byID[k.Scene]
			stale = stale || s == nil || k.Line >= len(s.Lines) || r.past(s.Until)
			for !stale && r.past(s.Lines[k.Line].Until) {
				if k.Line++; k.Line == len(s.Lines) {
					stale, over = true, append(over, "after:"+s.id)
				}
			}
		}
		if k.To != 0 && !stale {
			for _, p := range r.g.Players {
				stale = stale || p.Hero+1 == k.To && !p.Online
			}
		}
		if stale {
			a.Queue = slices.Delete(a.Queue, i, i+1)
			continue
		}
		i++
	}
	for _, what := range over {
		r.happen(what)
	}
	if now < a.Free || !r.ready() {
		return
	}
	best := -1
	for i := range a.Queue {
		k := &a.Queue[i]
		if now < k.At || fight && k.Pri < alarm && !(k.Scene != "" && now > k.At+storyWaits) {
			continue
		}
		if k.Name != "" && k.Pri < alarm && now < a.Free+min(r.talker.gap, 1.5) {
			continue
		}
		// Alarms, then the scene that was begun, then the others in their order.
		w := func(k *talk) int {
			if k.Pri >= alarm {
				return 10 + k.Pri
			}
			if k.Line > 0 {
				return 5
			}
			return k.Pri
		}
		if best < 0 || w(k) > w(&a.Queue[best]) {
			best = i
		}
	}
	if best < 0 {
		return
	}
	k := &a.Queue[best]
	if k.Scene != "" {
		s := r.talker.byID[k.Scene]
		l := &s.Lines[k.Line]
		r.say(l.Who, l.Key, l.Wait, k, fight)
		k.Line++
		if k.Till = now + 200; k.Line == len(s.Lines) {
			a.Queue = slices.Delete(a.Queue, best, best+1)
			r.happen("after:" + s.id)
		}
		return
	}
	key := k.Key
	if key == "" {
		l := r.talker.often[k.Name].Lines
		key = l[a.Turn[k.Name]%len(l)]
		a.Turn[k.Name]++
		if key == "vira.roof.2" && r.onRoofNow() != 3 { // "There are three of them."
			key = l[a.Turn[k.Name]%len(l)]
			a.Turn[k.Name]++
		}
	}
	a.Said[k.Name] = now
	r.say("vira", key, 0, k, fight)
	a.Queue = slices.Delete(a.Queue, best, best+1)
}

// ready: the one who still loads the chapter should not miss the words.
func (r *Rules) ready() bool {
	for _, p := range r.g.Players {
		if p.Online && p.Loading && r.g.Now-hero(p).acted < 10 {
			return false
		}
	}
	return true
}

// aired is a line and where it is heard from: the radio, unless the one who speaks is right there.
func (r *Rules) aired(who, key string, long float32) ev {
	v := ev{what: proto.WhatRadio, key: key, n: int(long * 10)}
	if r.gauges.radio != nil {
		v.src = r.gauges.radio.ID
	}
	if who == "speaker" {
		v.what, v.src = proto.WhatSay, 0
		if e := r.prop("speaker"); e != nil {
			v.src, v.at = e.ID, e
		}
	}
	if c, ok := r.play.(*ch5); ok && who == "vira" && c.host() != nil {
		v.what, v.src, v.at = proto.WhatSay, c.host().ID, c.host()
	}
	return v
}

func (r *Rules) say(who, key string, wait float32, k *talk, fight bool) {
	long := max(wait, r.talker.long[key]+0.4, 1.5)
	r.s.Air.Free = r.g.Now + float64(long)
	v := r.aired(who, key, long)
	v.dst = k.From
	if r.talker.tape {
		r.talker.last = append(r.talker.last, spoken{r.g.Now, r.s.Air.Free, key, k.To, fight, k.Pri, k.Name})
	}
	if k.To == 0 {
		r.emit(v)
		return
	}
	for _, p := range r.g.Players {
		if p.Hero+1 == k.To {
			r.emitTo(p, v)
		}
	}
}
