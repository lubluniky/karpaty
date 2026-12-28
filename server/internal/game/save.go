package game

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"slices"
	"sync/atomic"

	"karpaty/internal/proto"
)

// The save is one JSON file. Numbers of types and items may change with the data, so their
// names are written along and everything is translated on reading.
type saved struct {
	Version int             `json:"version"`
	Tables  Tables          `json:"tables"`
	World   proto.World     `json:"world"`
	Train   proto.Train     `json:"train"`
	Now     float64         `json:"now"`
	Players []savedPlayer   `json:"players"`
	Ents    []savedEntity   `json:"entities"`
	Objects []savedObject   `json:"objects"`
	Rules   json.RawMessage `json:"rules"`
}
type savedEntity struct {
	ID           uint16
	Kind         uint8
	Type         uint16
	Frame        uint8
	X, Y, Z, Yaw float32
	HP, HPMax    uint16
	State, Value uint16
	Owner        uint16
	R, Long      float32
	Solid        bool
	Data         json.RawMessage `json:",omitempty"`
}
type savedPlayer struct {
	savedEntity
	Name, Token string
	Hero, Fig   uint8
	Who         uint8 // 0 in the saves of before: they choose on entry
	Self        proto.Self
	Quests      []proto.Quest
	PData       json.RawMessage `json:",omitempty"`
}
type savedObject struct {
	I         int
	State, HP uint8
}

func pack(e *Entity) (savedEntity, error) {
	s := savedEntity{ID: e.ID, Kind: e.Kind, Type: e.Type, Frame: e.Frame, X: e.X, Y: e.Y, Z: e.Z, Yaw: e.Yaw, HP: e.HP, HPMax: e.HPMax, State: e.State, Value: e.Value, Owner: e.Owner, R: e.R, Long: e.Long, Solid: e.Solid}
	var err error
	if e.Data != nil {
		s.Data, err = json.Marshal(e.Data)
	}
	return s, err
}

// Snapshot is the whole game as bytes.
func (g *Game) Snapshot() ([]byte, error) {
	s := saved{Version: 2, Tables: g.tables, World: g.World, Train: g.Train, Now: g.Now}
	for _, e := range g.ents {
		if e.Kind == proto.KindPlayer {
			continue
		}
		x, err := pack(e)
		if err != nil {
			return nil, err
		}
		s.Ents = append(s.Ents, x)
	}
	for _, p := range g.Players {
		x, err := pack(p.Entity)
		if err != nil {
			return nil, err
		}
		sp := savedPlayer{savedEntity: x, Name: p.Name, Token: p.token, Hero: p.Hero, Fig: p.Fig, Who: p.kept(), Self: p.Self, Quests: p.Quests}
		if p.Data != nil {
			if sp.PData, err = json.Marshal(p.Data); err != nil {
				return nil, err
			}
		}
		s.Players = append(s.Players, sp)
	}
	for i := range g.dirty {
		s.Objects = append(s.Objects, savedObject{i, g.Objects[i].State, g.Objects[i].HP})
	}
	slices.SortFunc(s.Objects, func(a, b savedObject) int { return a.I - b.I })
	var err error
	if s.Rules, err = json.Marshal(g.rules.Save()); err != nil {
		return nil, err
	}
	return json.Marshal(s)
}

func (g *Game) save(wait bool) {
	if g.saveTo == "" {
		return
	}
	b, err := g.Snapshot()
	if err != nil {
		log.Printf("the game is not saved: %v", err)
		return
	}
	if wait {
		g.saving <- b
		return
	}
	select {
	case g.saving <- b:
	default: // the disk is still at the last one
	}
}

// writer keeps the disk away from the game.
func (g *Game) writer() {
	// What a killed process has left half written.
	if old, _ := filepath.Glob(filepath.Join(filepath.Dir(g.saveTo), ".save-*")); g.saveTo != "" {
		for _, p := range old {
			_ = os.Remove(p)
		}
	}
	for b := range g.saving {
		if err := replace(g.saveTo, b); err != nil {
			log.Printf("the game is not saved: %v", err)
		}
	}
}

func replace(path string, b []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".save-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(b)
	if err = errors.Join(err, f.Sync(), f.Close()); err != nil {
		return err
	}
	if _, err := os.Stat(path); err == nil {
		_ = os.Rename(path, path+".bak")
	}
	return os.Rename(f.Name(), path)
}

// restore brings back a save; nil means a new game.
func (g *Game) restore() (json.RawMessage, error) {
	if g.saveTo == "" {
		return nil, nil
	}
	var s saved
	for _, p := range []string{g.saveTo, g.saveTo + ".bak"} {
		b, err := os.ReadFile(p)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		s = saved{}
		if err == nil {
			err = json.Unmarshal(b, &s)
		}
		if err == nil && s.Version != 2 {
			err = fmt.Errorf("version %d", s.Version)
		}
		if err == nil {
			err = s.sound()
		}
		if err == nil {
			break
		}
		log.Printf("%s cannot be read: %v", p, err)
		s = saved{}
	}
	if s.Version == 0 {
		return nil, nil
	}
	return s.Rules, g.load(&s)
}

// sound looks for what would break the game later.
func (s *saved) sound() error {
	ids := map[uint16]bool{0: true}
	see := func(e *savedEntity) error {
		if ids[e.ID] || e.Frame >= Frames || e.ID > maxEnts*4 {
			return fmt.Errorf("entity %d in frame %d", e.ID, e.Frame)
		}
		ids[e.ID] = true
		return nil
	}
	var err error
	for i := range s.Ents {
		err = errors.Join(err, see(&s.Ents[i]))
	}
	for i := range s.Players {
		err = errors.Join(err, see(&s.Players[i].savedEntity))
	}
	for _, o := range s.Objects {
		if o.I < 0 {
			err = errors.Join(err, fmt.Errorf("object %d", o.I))
		}
	}
	return err
}

func (g *Game) load(s *saved) error {
	types, items := translate(s.Tables.Types, g.tables.Types), translate(s.Tables.Items, g.tables.Items)
	g.World, g.Now = s.World, s.Now
	if err := g.enter(s.World.Chapter); err != nil {
		return err
	}
	g.Train = s.Train
	g.roll()
	for _, x := range s.Objects {
		if x.I < len(g.Objects) {
			g.SetObject(x.I, x.State, x.HP)
		}
	}
	put := func(x *savedEntity) (*Entity, error) {
		typ := x.Type
		if x.Kind != proto.KindPlayer {
			t := types
			if x.Kind == proto.KindItem {
				t = items
			}
			var ok bool
			if typ, ok = t(x.Type); !ok {
				return nil, nil // there is no such thing any more
			}
		}
		// The same number: the rules may have kept it.
		for len(g.byID) <= int(x.ID) {
			g.byID = append(g.byID, nil)
		}
		g.serial++
		e := &Entity{ID: x.ID, Kind: x.Kind, Type: typ, Frame: x.Frame, X: x.X, Y: x.Y, Z: x.Z, Yaw: x.Yaw, HP: x.HP, HPMax: x.HPMax, State: x.State, Value: x.Value, Owner: x.Owner, R: x.R, Long: x.Long, serial: g.serial, cell: -1, list: int32(len(g.ents))}
		g.byID[e.ID] = e
		g.ents = append(g.ents, e)
		g.place(e)
		if x.Solid {
			g.Block(e)
		}
		if x.Data != nil {
			if e.Data = g.rules.NewData(e); e.Data != nil {
				if err := json.Unmarshal(x.Data, e.Data); err != nil {
					return nil, err
				}
			}
		}
		return e, nil
	}
	for i := range s.Ents {
		if _, err := put(&s.Ents[i]); err != nil {
			return err
		}
	}
	for i := range s.Players {
		x := &s.Players[i]
		e, err := put(&x.savedEntity)
		if err != nil {
			return err
		}
		p := &Player{Entity: e, Name: x.Name, Hero: x.Hero, Fig: x.Fig, Who: x.Who, Self: x.Self, Quests: x.Quests, SpeedK: 1}
		p.token, p.fig, p.settled = x.Token, x.Fig, x.Who != 0
		for k := range p.Self.Slots {
			it, ok := items(p.Self.Slots[k].Item)
			if !ok {
				p.Self.Slots[k] = proto.Slot{}
			}
			p.Self.Slots[k].Item = it
		}
		p.Self.Held, _ = items(p.Self.Held)
		if x.PData != nil {
			if p.Data = g.rules.NewData(e); p.Data != nil {
				if err := json.Unmarshal(x.PData, p.Data); err != nil {
					return err
				}
			}
		}
		g.Players = append(g.Players, p)
	}
	for i := 1; i < len(g.byID); i++ {
		if g.byID[i] == nil {
			g.free = append(g.free, freed{uint16(i), 0})
		}
	}
	return nil
}

// translate turns a number of the old list into one of the new.
func translate(old, now []string) func(uint16) (uint16, bool) {
	to := make([]int, len(old))
	for i, n := range old {
		to[i] = slices.Index(now, n)
	}
	return func(v uint16) (uint16, bool) {
		if v == 0 {
			return 0, true
		}
		if int(v) >= len(to) || to[v] < 0 {
			return 0, false
		}
		return uint16(to[v]), true
	}
}

var last atomic.Pointer[Stats]

func (g *Game) publish() {
	s := g.stats
	s.Ents, s.Online, s.Chapter = len(g.ents), g.online(), g.World.Chapter
	for _, p := range g.Players {
		s.Refused += p.strikes
		if !p.Bot && !g.away(p) {
			s.Seats[p.Hero&1] = p.Name
		}
	}
	last.Store(&s)
}

// Look is safe from any goroutine.
func Look() Stats {
	if s := last.Load(); s != nil {
		return *s
	}
	return Stats{}
}
