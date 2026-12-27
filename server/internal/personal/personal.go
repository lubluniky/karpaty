// Package personal reads what the owner wrote to the other one. The real file lives outside the
// repository, on the Mac where the game runs, and is never copied, packed or served as a file.
// Nothing here ever prints a word of it, not even a piece of a broken line.
package personal

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"os"
	"path/filepath"
)

// Env names another place for the file; tests use it and never touch the real one.
const Env = "KINTSEVA_PERSONAL"

const most = 64 << 10

type Letter struct {
	Text []string `json:"text"`
	Sign string   `json:"sign"`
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

// File reads the letter anew every time it is opened: it can be written while the game runs.
type File struct {
	Path string
	Stub fs.FS // has the empty data/personal.json of the repository
	said string
}

// Letter never fails: without a good file it is the empty one, and the page has its own words for that.
func (f *File) Letter() Letter {
	b, why := f.own()
	if why == "" {
		if l, ok := parse(b); ok {
			f.said = ""
			return l
		}
		why = "it is not the JSON we expect"
	}
	if why != absent && why != f.said {
		log.Printf("the personal file is not used: %s", why)
	}
	f.said = why
	if f.Stub != nil {
		if b, err := fs.ReadFile(f.Stub, "data/personal.json"); err == nil {
			l, _ := parse(b)
			return l
		}
	}
	return Letter{}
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

// parse keeps the reason to itself: errors of JSON quote what they stumble on.
func parse(b []byte) (Letter, bool) {
	var v struct{ Letter Letter }
	if json.Unmarshal(b, &v) != nil {
		return Letter{}, false
	}
	return v.Letter, true
}
