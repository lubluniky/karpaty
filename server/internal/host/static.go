package host

import (
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
)

// Packed is what tools/pack.mjs writes next to the client: a hash of every file, and whether
// a compressed twin lies beside it. The Mac of the players never compresses or hashes.
type Packed struct {
	Build string            `json:"build"`
	Files map[string]string `json:"files"` // name → hash
	Br    map[string]int64  `json:"br"`    // name → length of name.br
}

const PackedName = ".pack.json"

// ReadPacked returns an empty list for a client that was not packed: a folder of a developer.
func ReadPacked(files fs.FS) (p Packed) {
	if b, err := fs.ReadFile(files, PackedName); err == nil {
		_ = json.Unmarshal(b, &p)
	}
	return
}

var types = map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".ktx2": "image/ktx2",
	".bin": "application/octet-stream", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webmanifest": "application/manifest+json"}

func (s *Server) static(w http.ResponseWriter, q *http.Request) {
	if q.Method != "GET" && q.Method != "HEAD" {
		http.Error(w, "only reading here", http.StatusMethodNotAllowed)
		return
	}
	p := strings.TrimPrefix(path.Clean("/"+q.URL.Path), "/")
	if p == "" {
		p = "index.html"
	}
	private := p == letter || strings.HasPrefix(p, "assets/personal/")
	if p == ownLetter {
		http.NotFound(w, q)
		return
	}
	if p == letter && s.has(ownLetter) {
		p = ownLetter
	}
	hash, known := s.packed.Files[p]
	if s.packed.Files != nil && !known {
		http.NotFound(w, q)
		return
	}
	// A part of a file is a part of the file itself, never of its compressed twin.
	size, small := s.packed.Br[p]
	small = small && q.Header.Get("Range") == "" && takesBr(q.Header.Get("Accept-Encoding"))
	name := p
	if small {
		name += ".br"
	}
	f, err := s.Files.Open(name)
	if err != nil {
		http.NotFound(w, q)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	rs, ok := f.(io.ReadSeeker)
	if err != nil || st.IsDir() || !ok {
		http.NotFound(w, q)
		return
	}
	h := w.Header()
	t := types[path.Ext(p)]
	if t == "" {
		t = "application/octet-stream"
	}
	h.Set("Content-Type", t)
	h.Set("X-Content-Type-Options", "nosniff")
	if _, twin := s.packed.Br[p]; twin {
		h.Set("Vary", "Accept-Encoding")
	}
	switch {
	case small:
		h.Set("Content-Encoding", "br")
		h.Set("Content-Length", strconv.FormatInt(size, 10)) // ServeContent leaves it out for an encoded body
		h.Set("ETag", `"`+hash+`-br"`)
	case known:
		h.Set("ETag", `"`+hash+`"`)
	case !st.ModTime().IsZero():
		h.Set("ETag", fmt.Sprintf(`"%x-%x"`, st.Size(), st.ModTime().UnixNano()))
	}
	if private {
		h.Set("Cache-Control", "no-store") // leaves nothing behind on the phone
	} else if known && strings.HasPrefix(p, "js/") {
		h.Set("Cache-Control", "public, max-age=31536000, immutable") // the name has a hash in it
	} else {
		h.Set("Cache-Control", "no-cache") // kept, but asked about every time: usually a 304
	}
	http.ServeContent(w, q, p, time.Time{}, rs)
}

// What the owner writes to the other one lives in a file git does not see. The page asks for the
// empty one of the repository and gets the real one if there is any. Never log what is inside.
const letter, ownLetter = "data/personal.json", "data/personal.local.json"

func (s *Server) has(name string) bool {
	if s.packed.Files != nil {
		_, ok := s.packed.Files[name]
		return ok
	}
	f, err := s.Files.Open(name)
	if err == nil {
		f.Close()
	}
	return err == nil
}

func takesBr(accept string) bool {
	for e := range strings.SplitSeq(accept, ",") {
		n, v, _ := strings.Cut(strings.TrimSpace(e), ";")
		if strings.TrimSpace(n) == "br" {
			v = strings.ReplaceAll(v, " ", "")
			return v != "q=0" && v != "q=0.0"
		}
	}
	return false
}
