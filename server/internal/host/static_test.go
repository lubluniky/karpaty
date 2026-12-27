package host

import (
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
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

// A page tells why it opens itself anew: one word of ours into the journal, nothing else.
func TestWhy(t *testing.T) {
	var b strings.Builder
	log.SetOutput(&b)
	defer log.SetOutput(os.Stderr)
	s := &Server{Files: fstest.MapFS{}}
	ask := func(method, path, origin string) int {
		q := httptest.NewRequest(method, "http://127.0.0.1/why?"+path, strings.NewReader("whatever a page likes to say"))
		if origin != "" {
			q.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, q)
		return w.Code
	}
	for _, x := range []struct {
		method, path, origin string
		code                 int
		log                  string
	}{
		{"POST", "w=gl&n=2", "", 204, "page opens itself anew: gl, 2 in five minutes"},
		{"POST", "w=gl&back=7", "http://127.0.0.1", 204, "page is back: gl, 7 s"},
		{"POST", "w=gl&stop=1", "", 204, "page gives up: gl"},
		{"POST", "w=load&n=99999999", "", 204, "load, 9999 in"},
		{"POST", "w=Rubbish%0Ahere", "", 204, ""},
		{"GET", "w=gl", "", 405, ""},
		{"POST", "w=gl", "https://evil.example", 403, ""},
	} {
		b.Reset()
		if c := ask(x.method, x.path, x.origin); c != x.code || !strings.Contains(b.String(), x.log) || x.log == "" && b.Len() > 0 {
			t.Errorf("%s %s: %d %q", x.method, x.path, c, b.String())
		}
	}
	for range 600 {
		ask("POST", "w=gl", "")
	}
	b.Reset()
	if ask("POST", "w=gl", ""); b.Len() > 0 {
		t.Error("a page gone mad fills the journal")
	}
}
