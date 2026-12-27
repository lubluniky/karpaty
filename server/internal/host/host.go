// Package host lets the devices of one home in and nobody else.
package host

import (
	"context"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/exec"
	"path"
	"runtime"
	"strings"
	"sync/atomic"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/ws"

	"encoding/json"
)

// home says whether an address belongs to a home network. Tailscale and the internet do not.
func home(a netip.Addr) bool {
	a = a.Unmap()
	return a.IsLoopback() || a.IsPrivate() || a.IsLinkLocalUnicast()
}

type listener struct{ net.Listener }

func (l listener) Accept() (net.Conn, error) {
	for {
		c, err := l.Listener.Accept()
		if err != nil {
			return nil, err
		}
		if a, err := netip.ParseAddrPort(c.RemoteAddr().String()); err == nil && home(a.Addr()) {
			return c, nil
		}
		log.Printf("a stranger was turned away")
		c.Close()
	}
}

// asked keeps pages of other sites from talking to the game through somebody's browser.
func asked(hostport string) bool {
	h := hostport
	if x, _, err := net.SplitHostPort(hostport); err == nil {
		h = x
	}
	if h == "localhost" || strings.HasSuffix(strings.ToLower(h), ".local") {
		return true
	}
	a, err := netip.ParseAddr(strings.Trim(h, "[]"))
	return err == nil && home(a)
}

type Server struct {
	Game  *game.Game
	Files fs.FS // the client, with assets and data
	Stamp string
	open  atomic.Int32
}

var types = map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".glb": "model/gltf-binary", ".ktx2": "image/ktx2",
	".bin": "application/octet-stream", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webmanifest": "application/manifest+json"}

func (s *Server) ServeHTTP(w http.ResponseWriter, q *http.Request) {
	if !asked(q.Host) {
		http.Error(w, "not here", http.StatusForbidden)
		return
	}
	switch q.URL.Path {
	case "/ws":
		s.play(w, q)
		return
	case "/stats":
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(struct {
			game.Stats
			Goroutines int `json:"goroutines"`
		}{game.Look(), runtime.NumGoroutine()})
		return
	}
	p := strings.TrimPrefix(path.Clean(q.URL.Path), "/")
	if p == "" {
		p = "index.html"
	}
	f, err := s.Files.Open(p)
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
	if t := types[path.Ext(p)]; t != "" {
		h.Set("Content-Type", t)
	}
	h.Set("X-Content-Type-Options", "nosniff")
	if strings.HasPrefix(p, "js/") {
		h.Set("Cache-Control", "public, max-age=31536000, immutable") // the name has a hash in it
	} else {
		h.Set("Cache-Control", "no-cache")
		h.Set("ETag", fmt.Sprintf(`"%s-%d-%d"`, s.Stamp, st.Size(), st.ModTime().Unix()))
	}
	http.ServeContent(w, q, p, time.Time{}, rs)
}

// idle is how long a client may be silent; its own patience is four seconds.
var idle = 7 * time.Second

func (s *Server) play(w http.ResponseWriter, q *http.Request) {
	if o := q.Header.Get("Origin"); o != "" {
		if _, h, _ := strings.Cut(o, "://"); !asked(h) {
			http.Error(w, "not from there", http.StatusForbidden)
			return
		}
	}
	if s.open.Add(1) > 16 {
		s.open.Add(-1)
		http.Error(w, "too many", http.StatusServiceUnavailable)
		return
	}
	defer s.open.Add(-1)
	c, err := ws.Upgrade(w, q)
	if err != nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	why := make(chan string, 1)
	cl := game.NewClient(func(r string) {
		select {
		case why <- r:
		default:
		}
	})
	go func() {
		defer cancel()
		for {
			select {
			case b := <-cl.Out():
				err := c.Write(b)
				cl.Done(b)
				if err != nil {
					c.Close("")
					return
				}
			case r := <-why:
				for len(cl.Out()) > 0 { // the refusal itself
					_ = c.Write(<-cl.Out())
				}
				c.Close(r)
				return
			case <-ctx.Done():
				c.Close("")
				return
			}
		}
	}()
	for {
		// A playing client says something every second, a page in the background nothing. The
		// socket itself proves nothing: behind `tailscale serve` it outlives the device.
		b, err := c.Read(idle)
		if err != nil || s.Game.Receive(ctx, cl, b) != nil {
			break
		}
	}
	bye, done := context.WithTimeout(context.Background(), 5*time.Second)
	defer done()
	s.Game.Gone(bye, cl)
}

// Listen opens the port on IPv4 only: a home router hides those addresses from the internet.
func Listen(addr string) (net.Listener, error) {
	l, err := net.Listen("tcp4", addr)
	if err != nil {
		return nil, err
	}
	return listener{l}, nil
}

// Addresses of this computer that a phone nearby can open, the best one first.
func Addresses() (out []string) {
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&(net.FlagLoopback|net.FlagPointToPoint) != 0 || strings.HasPrefix(i.Name, "bridge") || strings.HasPrefix(i.Name, "docker") {
			continue
		}
		as, _ := i.Addrs()
		for _, a := range as {
			if n, err := netip.ParsePrefix(a.String()); err == nil && n.Addr().Is4() && n.Addr().IsPrivate() {
				out = append(out, n.Addr().String())
			}
		}
	}
	return
}

// Name is what Bonjour calls this Mac; it survives a new address from the router.
func Name() string {
	if runtime.GOOS == "darwin" {
		if b, err := exec.Command("scutil", "--get", "LocalHostName").Output(); err == nil {
			return strings.TrimSpace(string(b)) + ".local"
		}
	}
	return ""
}

// Awake keeps the Mac from falling asleep until this process ends. A closed lid still wins.
func Awake() {
	if runtime.GOOS == "darwin" {
		if err := exec.Command("caffeinate", "-ims", "-w", fmt.Sprint(os.Getpid())).Start(); err != nil {
			log.Printf("the Mac may fall asleep: %v", err)
		}
	}
}
