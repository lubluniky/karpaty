package host

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync"
	"testing"
	"testing/fstest"
	"time"
)

func get(t *testing.T, h http.Handler, path string, head map[string]string) *http.Response {
	t.Helper()
	q := httptest.NewRequest("GET", "http://localhost"+path, nil)
	for k, v := range head {
		q.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, q)
	return w.Result()
}

func TestStatic(t *testing.T) {
	s := &Server{Files: fstest.MapFS{
		PackedName:         {Data: []byte(`{"build":"b1","files":{"index.html":"h0","js/a-1.js":"h1","assets/x.glb":"h2","assets/x.m4a":"h3","data/x.json":"h4"},"br":{"js/a-1.js":3}}`)},
		"index.html":       {Data: []byte("page")},
		"js/a-1.js":        {Data: []byte("0123456789")},
		"js/a-1.js.br":     {Data: []byte("xyz")},
		"assets/x.glb":     {Data: []byte("glb")},
		"assets/x.m4a":     {Data: []byte("0123456789")},
		"data/x.json":      {Data: []byte("{}")},
		"assets/secret.md": {Data: []byte("not listed")},
	}}
	for _, c := range []struct {
		path string
		head map[string]string
		code int
		body string
		want map[string]string
	}{
		{"/", nil, 200, "page", map[string]string{"Cache-Control": "no-cache", "ETag": `"h0"`, "Content-Type": "text/html; charset=utf-8", "Vary": ""}},
		{"/js/a-1.js", map[string]string{"Accept-Encoding": "gzip, deflate, br"}, 200, "xyz", map[string]string{"Content-Encoding": "br", "Content-Length": "3", "ETag": `"h1-br"`, "Vary": "Accept-Encoding", "Cache-Control": "public, max-age=31536000, immutable"}},
		{"/js/a-1.js", map[string]string{"Accept-Encoding": "gzip"}, 200, "0123456789", map[string]string{"Content-Encoding": "", "ETag": `"h1"`, "Vary": "Accept-Encoding"}},
		{"/js/a-1.js", map[string]string{"Accept-Encoding": "br;q=0"}, 200, "0123456789", nil},
		{"/js/a-1.js", map[string]string{"Accept-Encoding": "br", "If-None-Match": `"h1-br"`}, 304, "", map[string]string{"ETag": `"h1-br"`}},
		{"/js/a-1.js", map[string]string{"Accept-Encoding": "br", "Range": "bytes=2-4"}, 206, "234", map[string]string{"Content-Encoding": "", "ETag": `"h1"`}},
		{"/assets/x.m4a", map[string]string{"Range": "bytes=0-1"}, 206, "01", map[string]string{"Content-Range": "bytes 0-1/10", "Content-Type": "audio/mp4", "Accept-Ranges": "bytes"}},
		{"/assets/x.m4a", map[string]string{"Range": "bytes=0-1", "If-Range": `"old"`}, 200, "0123456789", nil},
		{"/assets/x.glb", map[string]string{"If-None-Match": `"h2"`}, 304, "", nil},
		{"/assets/x.glb", map[string]string{"If-None-Match": `"old"`}, 200, "glb", map[string]string{"Content-Type": "model/gltf-binary", "Cache-Control": "no-cache"}},
		{"/js/a-1.js.br", nil, 404, "", nil},
		{"/" + PackedName, nil, 404, "", nil},
		{"/assets/secret.md", nil, 404, "", nil},
		{"/assets", nil, 404, "", nil},
	} {
		r := get(t, s, c.path, c.head)
		b, _ := io.ReadAll(r.Body)
		if r.StatusCode != c.code || c.code < 400 && string(b) != c.body {
			t.Errorf("%s %v: %d %q, not %d %q", c.path, c.head, r.StatusCode, b, c.code, c.body)
		}
		for k, v := range c.want {
			if r.Header.Get(k) != v {
				t.Errorf("%s %v: %s is %q, not %q", c.path, c.head, k, r.Header.Get(k), v)
			}
		}
	}
}

func TestDoorTells(t *testing.T) {
	addr, stop := start(t, filepath.Join(t.TempDir(), "s.json"), 0)
	defer stop()
	_ = addr
	var mu sync.Mutex
	var got []string
	door := theDoor
	door.Seen = func(g Guest, here bool) {
		mu.Lock()
		defer mu.Unlock()
		got = append(got, fmt.Sprintf("%s-%d-%v", g.Name, g.Hero, here))
	}
	a := dial(t, addr, "", "Оля", 1)
	until(t, "in", a, func() bool { return a.Me != 0 })
	b := dial(t, addr, "wrong", "Чужий", 1)
	until(t, "refusal", b, func() bool { return b.Refused == "hero_taken" })
	a.Close()
	for range 2000 {
		mu.Lock()
		n := len(got)
		mu.Unlock()
		if n == 2 {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	mu.Lock()
	defer mu.Unlock()
	if fmt.Sprint(got) != "[Оля-1-true Оля-1-false]" {
		t.Errorf("the door told %v", got)
	}
}

func TestLetter(t *testing.T) {
	own, empty := &fstest.MapFile{Data: []byte("made up")}, &fstest.MapFile{Data: []byte("empty")}
	list := func(more string) *fstest.MapFile {
		return &fstest.MapFile{Data: []byte(`{"build":"b","files":{"data/personal.json":"h1"` + more + `},"br":{"data/personal.json":2}}`)}
	}
	for name, c := range map[string]struct {
		files fstest.MapFS
		want  string
	}{
		"folder with a letter":  {fstest.MapFS{letter: empty, ownLetter: own}, "made up"},
		"folder without":        {fstest.MapFS{letter: empty}, "empty"},
		"program with a letter": {fstest.MapFS{PackedName: list(`,"data/personal.local.json":"h2"`), letter: empty, letter + ".br": {Data: []byte("zz")}, ownLetter: own}, "made up"},
		"program without":       {fstest.MapFS{PackedName: list(""), letter: empty, letter + ".br": {Data: []byte("zz")}}, "zz"},
	} {
		s := &Server{Files: c.files}
		r := get(t, s, "/"+letter, map[string]string{"Accept-Encoding": "br"})
		if b, _ := io.ReadAll(r.Body); string(b) != c.want || r.Header.Get("Cache-Control") != "no-store" || r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("%s: %q %v", name, b, r.Header)
		}
		if r := get(t, s, "/"+ownLetter, nil); r.StatusCode != 404 {
			t.Errorf("%s: the private name answers %d", name, r.StatusCode)
		}
	}
}
