// Package own reads what the owner wrote to the other one. The real file lives outside the
// repository, on the Mac where the game runs, and is never copied, packed or served as a file.
// Nothing here ever prints a word of it, not even a piece of a broken line.
package own

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Env names another place for the file; tests use it and never touch the real one.
const Env = "KINTSEVA_PERSONAL"

// Example is the empty form in the repository. The real file never has this name.
const Example = "data/personal.example.json"

const most = 64 << 10

// Book is all the owner can write. An empty or a broken field is an ordinary game.
type Book struct {
	Names  Names
	Letter Letter
	Photos []Photo // after the letter
	Places map[string]Place
	Radio  []string // subtitles only: nobody's voice service ever gets them
}

type Names struct {
	Mustard string `json:"mustard"`
	Blue    string `json:"blue"`
}

type Letter struct {
	Text []string `json:"text"`
	Sign string   `json:"sign"`
}

type Photo struct {
	File    string `json:"file"`
	Caption string `json:"caption"`
}

type Place struct {
	Text  string `json:"text"`
	Photo string `json:"photo"`
}

// Path is where the real file is looked for.
func Path() string {
	if p := os.Getenv(Env); p != "" {
		return p
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "Kintseva", "personal.json")
}

// File reads everything anew when its moment comes: it can be written while the game runs.
// A nil File is an empty one.
type File struct {
	Path string
	Stub fs.FS // has the empty example of the repository, read only when there is no real file
	said map[string]bool

	shown // pics.go
}

// Book never fails: a file that cannot be read is an empty book, and the page has its own words for that.
// The log gets the reason and not a word of the file. The example is for no file at all.
func (f *File) Book() (k Book) {
	if f == nil {
		return
	}
	b, why := f.own()
	if why == "" {
		bad, ok := parse(b, &k)
		if ok && len(bad) > 0 {
			why = "these fields are not what we expect: " + strings.Join(bad, ", ")
		} else if !ok {
			why = "it is not the JSON we expect"
		}
		if ok {
			f.say(why)
			return
		}
	}
	f.say(why)
	if why == absent && f.Stub != nil {
		if b, err := fs.ReadFile(f.Stub, Example); err == nil {
			_, _ = parse(b, &k)
		}
	}
	return
}

// say writes one line for one trouble, and never what is inside.
func (f *File) say(why string) {
	if why == "" || why == absent || f.said[why] {
		return
	}
	if f.said == nil {
		f.said = map[string]bool{}
	}
	f.said[why] = true
	log.Printf("the personal file: %s", why)
}

const absent = "absent"

func (f *File) own() (b []byte, why string) {
	if f.Path == "" {
		return nil, absent
	}
	h, err := os.Open(f.Path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, absent
	} else if err != nil {
		return nil, "it does not open"
	}
	defer h.Close()
	st, err := h.Stat()
	switch {
	case err != nil || !st.Mode().IsRegular():
		return nil, "it is not a file"
	case st.Mode().Perm()&0o077 != 0:
		return nil, "others can read it, it needs chmod 600"
	case st.Size() > most:
		return nil, "it is too long"
	}
	if b, err = io.ReadAll(io.LimitReader(h, most)); err != nil {
		return nil, "it cannot be read"
	}
	return b, ""
}

// parse takes every field by itself, so that a slip in one does not cost the others. It names the
// broken ones and keeps the reason to itself: errors of JSON quote what they stumble on.
func parse(b []byte, k *Book) (bad []string, ok bool) {
	var all map[string]json.RawMessage
	if json.Unmarshal(b, &all) != nil || all == nil {
		return nil, false
	}
	var places map[string]json.RawMessage
	for _, f := range []struct {
		name  string
		v     any
		clear func()
	}{
		{"names", &k.Names, func() { k.Names = Names{} }},
		{"letter", &k.Letter, func() { k.Letter = Letter{} }},
		{"photos", &k.Photos, func() { k.Photos = nil }},
		{"places", &places, func() { places = nil }},
		{"radio", &k.Radio, func() { k.Radio = nil }},
	} {
		if v, here := all[f.name]; here && json.Unmarshal(v, f.v) != nil {
			f.clear() // half of a field is not a field
			bad = append(bad, f.name)
		}
	}
	k.Places = map[string]Place{}
	for i := 1; i <= 5; i++ {
		n := fmt.Sprintf("ch%d", i)
		var p Place
		if v, here := places[n]; here && json.Unmarshal(v, &p) != nil {
			p = Place{}
			bad = append(bad, "places."+n)
		}
		p.Text = strings.TrimSpace(p.Text)
		k.Places[n] = p
	}
	k.Names.Mustard, k.Names.Blue = short(k.Names.Mustard, 40), short(k.Names.Blue, 40)
	k.Letter.Text, k.Radio = full(k.Letter.Text), full(k.Radio)
	k.Photos = k.Photos[:min(len(k.Photos), 40)]
	return bad, true
}

func short(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	return string(r[:min(len(r), n)])
}

// full leaves out the lines with nothing in them.
func full(l []string) []string {
	return slices.DeleteFunc(l, func(s string) bool { return strings.TrimSpace(s) == "" })
}
