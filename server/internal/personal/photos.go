package personal

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Pictures lie in the folder photos beside the file. A page never asks for one by its name: when
// the moment comes the server makes up an address nobody can guess and tells it to the two of them.

const (
	Prefix  = "/personal/"
	keeps   = 15 * time.Minute // the page loads it at once, this is for a slow one
	biggest = 30 << 20
)

var kinds = map[string]string{".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".heic": "image/heic"}

type shown struct {
	mu   sync.Mutex
	open map[string]picture
}

type picture struct {
	name string
	till time.Time
}

// Show gives an address for a picture, "" if there is no such picture.
func (f *File) Show(name string) string {
	if f == nil || f.Path == "" || name == "" {
		return ""
	}
	h, _ := f.picture(name)
	if h == nil {
		f.say("a picture it names is not in photos, or is not a picture")
		return ""
	}
	h.Close()
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	key, now := hex.EncodeToString(b), time.Now()
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.open == nil {
		f.open = map[string]picture{}
	}
	for k, p := range f.open {
		if now.After(p.till) {
			delete(f.open, k)
		}
	}
	f.open[key] = picture{name, now.Add(keeps)}
	return Prefix + key
}

// picture opens one: only a plain name, and a link does not lead out of the folder either.
func (f *File) picture(name string) (*os.File, string) {
	kind := kinds[strings.ToLower(filepath.Ext(name))]
	if kind == "" || name != filepath.Base(name) || strings.ContainsAny(name, "/\\\x00") || name[0] == '.' {
		return nil, ""
	}
	dir, err := os.OpenRoot(filepath.Join(filepath.Dir(f.Path), "photos"))
	if err != nil {
		return nil, ""
	}
	defer dir.Close()
	if st, err := dir.Stat(name); err != nil || !st.Mode().IsRegular() || st.Size() > biggest { // before opening: a pipe would hold us
		return nil, ""
	}
	h, err := dir.Open(name)
	if err != nil {
		return nil, ""
	}
	return h, kind
}

// ServeHTTP answers only for an address given by Show. Errors say nothing of what there is.
func (f *File) ServeHTTP(w http.ResponseWriter, q *http.Request) {
	w.Header().Set("Cache-Control", "no-store") // leaves nothing behind on the phone
	if q.Method != "GET" && q.Method != "HEAD" {
		http.Error(w, "only reading here", http.StatusMethodNotAllowed)
		return
	}
	f.mu.Lock()
	p, ok := f.open[strings.TrimPrefix(q.URL.Path, Prefix)]
	f.mu.Unlock()
	if !ok || f.Path == "" || time.Now().After(p.till) {
		http.NotFound(w, q)
		return
	}
	h, kind := f.picture(p.name)
	if h == nil {
		http.NotFound(w, q)
		return
	}
	defer h.Close()
	w.Header().Set("Content-Type", kind)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, q, "", time.Time{}, h)
}
