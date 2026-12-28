// Package host lets the devices of one home in and nobody else.
package host

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/exec"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/own"
	"karpaty/internal/proto"
	"karpaty/internal/ws"
)

// ours says whether a page may talk to the game: only one that came from this very Mac, under its
// name in Tailscale or as localhost. Everything else is somebody's page trying its luck.
func (s *Server) ours(hostport string) bool {
	h := hostport
	if x, _, err := net.SplitHostPort(hostport); err == nil {
		h = x
	}
	h = strings.ToLower(strings.TrimSuffix(strings.Trim(h, "[]"), "."))
	if h == "localhost" {
		return true
	}
	if a, err := netip.ParseAddr(h); err == nil {
		return a.IsLoopback()
	}
	return s.Name != nil && h != "" && h == strings.ToLower(s.Name())
}

type Server struct {
	Game     *game.Game
	Files    fs.FS                      // the client, with assets and data
	Name     func() string              // of this Mac in Tailscale, "" while it is off; nil: only localhost
	Seen     func(who Guest, here bool) // somebody came in or went away; called from many goroutines
	Personal http.Handler               // pictures of the owner, by addresses the game has told to the players; may be nil
	open     atomic.Int32
	told     atomic.Int32
	once     sync.Once
	packed   Packed
	holds    holds
}

// Guest is a player as the door sees them.
type Guest struct {
	Name string
	Hero uint8
	IP   string // in Tailscale; "" for this Mac
}

func (s *Server) ServeHTTP(w http.ResponseWriter, q *http.Request) {
	s.once.Do(func() { s.packed = ReadPacked(s.Files) })
	// Tailscale marks what came through a funnel, that is from the internet. The game is not for it.
	if q.Header.Get("Tailscale-Funnel-Request") != "" || !s.ours(q.Host) {
		http.Error(w, "not here", http.StatusForbidden)
		return
	}
	switch q.URL.Path {
	case "/ws":
		s.play(w, q)
	case "/why":
		s.why(w, q)
	case "/stats":
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		v := q.URL.Query()
		_ = json.NewEncoder(w).Encode(struct {
			game.Stats
			*Held
			Goroutines int    `json:"goroutines"`
			Build      string `json:"build"`
			Pid        int    `json:"pid"`
		}{game.Look(), s.holds.see(v.Get("hold"), v.Get("seat"), time.Now()), runtime.NumGoroutine(), s.packed.Build, os.Getpid()})
	default:
		if s.Personal != nil && strings.HasPrefix(q.URL.Path, own.Prefix) {
			s.Personal.ServeHTTP(w, q)
			return
		}
		s.static(w, q)
	}
}

var whys = []string{"gl", "load", "start", "guard", "build", "hand", "exit", "other", "script"}

// why writes down that a page opens itself anew: one word of ours and numbers, nothing a person wrote.
func (s *Server) why(w http.ResponseWriter, q *http.Request) {
	if q.Method != http.MethodPost {
		http.Error(w, "POST", http.StatusMethodNotAllowed)
		return
	}
	if _, h, _ := strings.Cut(q.Header.Get("Origin"), "://"); q.Header.Get("Origin") != "" && !s.ours(h) {
		http.Error(w, "not from there", http.StatusForbidden)
		return
	}
	w.WriteHeader(http.StatusNoContent)
	v := q.URL.Query()
	num := func(k string) int { n, _ := strconv.Atoi(v.Get(k)); return min(max(n, 0), 9999) }
	if i := slices.Index(whys, v.Get("w")); i >= 0 && s.told.Add(1) <= 500 { // a page gone mad must not fill the disk
		switch {
		case v.Has("back"):
			log.Printf("page is back: %s, %d s", whys[i], num("back"))
		case v.Has("stop"):
			log.Printf("page gives up: %s, a person has to press", whys[i])
		default:
			log.Printf("page opens itself anew: %s, %d in five minutes", whys[i], num("n"))
		}
	}
}

// idle is how long a client may be silent; its own patience is four seconds.
var idle = 7 * time.Second

// loads is the same for one who still loads the chapter: a tablet that unpacks the models does nothing
// else, not even a ping.
var loads = 60 * time.Second

func (s *Server) play(w http.ResponseWriter, q *http.Request) {
	if o := q.Header.Get("Origin"); o != "" {
		if _, h, _ := strings.Cut(o, "://"); !s.ours(h) {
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
	// A page left open since the last build must not go on with its old code.
	if v := q.URL.Query().Get("build"); v != "" && s.packed.Build != "" && v != s.packed.Build {
		c.Close("build")
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	who := Guest{IP: from(q)}
	in := make(chan struct{}) // closed when the game has let them in
	why := make(chan string, 1)
	cl := game.NewClient(func(r string) {
		select {
		case why <- r:
		default:
		}
	})
	go func() {
		defer cancel()
		welcome := false
		for {
			select {
			case b := <-cl.Out():
				if !welcome && len(b) > 0 && b[0] == proto.TagWelcome {
					welcome = true
					close(in)
				}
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
	told := make(chan struct{})
	for first := true; ; first = false {
		// A playing client says something every second, a page in the background nothing. The
		// socket itself proves nothing: behind `tailscale serve` it outlives the device.
		from := time.Now()
		b, err := c.Read(idle)
		for errors.Is(err, ws.ErrQuiet) && cl.Loading() && time.Since(from) < loads {
			b, err = c.Read(idle)
		}
		if first {
			var h proto.Hello
			if r := (proto.R{B: b}); err == nil && r.U8() == proto.TagHello {
				h.Read(&r)
			}
			who.Name, who.Hero = h.Name, h.Hero&1
			go func() {
				defer close(told)
				select {
				case <-in:
					if s.Seen != nil {
						s.Seen(who, true)
						<-ctx.Done()
						s.Seen(who, false)
					}
				case <-ctx.Done():
				}
			}()
		}
		if err != nil || s.Game.Receive(ctx, cl, b) != nil {
			break
		}
	}
	bye, done := context.WithTimeout(context.Background(), 5*time.Second)
	defer done()
	s.Game.Gone(bye, cl)
	cancel()
	<-told
}

// from is the address of the device: Tailscale passes requests on and writes it down.
func from(q *http.Request) string {
	h := q.Header.Get("X-Forwarded-For")
	if i := strings.LastIndexByte(h, ','); i >= 0 {
		h = h[i+1:]
	}
	if a, err := netip.ParseAddr(strings.TrimSpace(h)); err == nil && !a.IsLoopback() {
		return a.String()
	}
	return ""
}

// Listen opens a port for this Mac alone: Tailscale brings the players to it. When the port is
// busy the next one is taken, players never see its number.
func Listen(port int) (l net.Listener, err error) {
	for i := range 20 {
		l, err = net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", port+i))
		if err == nil || port == 0 || !errors.Is(err, syscall.EADDRINUSE) {
			break
		}
	}
	return
}

// Addresses of this computer at home. When they change, the Mac has moved to another network.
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

// Awake keeps the Mac from falling asleep until this process ends. A closed lid still wins.
func Awake() {
	if runtime.GOOS == "darwin" {
		if err := exec.Command("caffeinate", "-ims", "-w", fmt.Sprint(os.Getpid())).Start(); err != nil {
			log.Printf("the Mac may fall asleep: %v", err)
		}
	}
}
