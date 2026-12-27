package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"karpaty/internal/host"
	"karpaty/internal/tailnet"
)

// station keeps the game reachable: Tailscale up, our entry in place, the way to the players
// straight. It wakes up every few seconds and mostly finds nothing to do.
type station struct {
	ts    *tailnet.Net
	scr   *screen
	local int
	https int
	state atomic.Pointer[tailnet.State]
	mu    sync.Mutex
	here  map[string]int // address of a playing device → its connections
	again chan string    // look at the way to this device; "" is all of them
}

const beat = 3 * time.Second

func (s *station) name() string {
	if st := s.state.Load(); st != nil {
		return st.Host
	}
	return ""
}

func (s *station) run(ctx context.Context) {
	s.mu.Lock()
	s.again = make(chan string, 16)
	s.mu.Unlock()
	var wg sync.WaitGroup
	defer wg.Wait()
	wg.Go(func() { s.ways(ctx) })
	for first := true; ; first = false {
		if !s.connect(ctx, first) {
			return
		}
		if !s.watch(ctx) {
			return
		}
		s.scr.say("ts_lost")
	}
}

// connect waits for Tailscale as long as it takes and puts the address on the screen.
func (s *station) connect(ctx context.Context, first bool) bool {
	told := ""
	tell := func(k string, a ...any) {
		if k != told {
			s.scr.say(k, a...)
			told = k
		}
	}
	for ; ; pause(ctx, beat) {
		if ctx.Err() != nil {
			return false
		}
		c, done := context.WithTimeout(ctx, 30*time.Second)
		st, err := s.ts.State(c)
		if err == nil {
			s.state.Store(st)
			if first && told != "wait" {
				tell("wait")
			}
			var port int
			if port, err = s.ts.Show(c, st.Host, s.https, s.local); err == nil {
				done()
				err = s.proven(ctx, st, port)
				if ctx.Err() != nil {
					return false
				}
				s.scr.address(fmt.Sprintf("https://%s:%d", st.Host, port), first)
				if err != nil {
					log.Printf("the address does not answer: %v", err)
					s.scr.say("unproven")
				}
				if port != s.https {
					s.scr.say("other_port", port)
				}
				s.devices(st)
				return true
			}
		}
		done()
		if ctx.Err() != nil {
			return false
		}
		log.Print(err)
		switch {
		case errors.Is(err, tailnet.ErrNone):
			tell("ts_none")
		case errors.Is(err, tailnet.ErrOff):
			tell("ts_off")
		case errors.Is(err, tailnet.ErrCerts):
			tell("ts_certs")
		default:
			tell("ts_serve", err)
		}
	}
}

// proven opens the game the way a phone does. The first time Tailscale fetches a certificate for it.
func (s *station) proven(ctx context.Context, st *tailnet.State, port int) (err error) {
	ctx, done := context.WithTimeout(ctx, 75*time.Second)
	defer done()
	d := &net.Dialer{Timeout: 10 * time.Second}
	c := &http.Client{Timeout: 45 * time.Second, Transport: &http.Transport{
		DisableKeepAlives: true,
		TLSClientConfig:   &tls.Config{ServerName: st.Host},
		DialContext: func(ctx context.Context, n, _ string) (net.Conn, error) {
			return d.DialContext(ctx, n, fmt.Sprintf("%s:%d", st.IP, port)) // works without MagicDNS on this Mac
		},
	}}
	for range 4 {
		q, _ := http.NewRequestWithContext(ctx, "GET", fmt.Sprintf("https://%s:%d/stats", st.Host, port), nil)
		var r *http.Response
		if r, err = c.Do(q); err == nil {
			var who struct{ Pid int }
			err = json.NewDecoder(r.Body).Decode(&who)
			r.Body.Close()
			if err == nil && who.Pid != os.Getpid() {
				err = fmt.Errorf("status %d, pid %d answers", r.StatusCode, who.Pid)
			}
			if err == nil {
				return nil
			}
		}
		if !pause(ctx, 2*time.Second) {
			break
		}
	}
	return err
}

func (s *station) devices(st *tailnet.State) {
	if len(st.Devices) == 0 {
		s.scr.say("no_devices")
		return
	}
	for _, d := range st.Devices {
		if d.Online {
			s.look(d.IP)
		} else {
			s.scr.say("asleep", d.Name)
		}
	}
	if len(st.Devices) == 1 {
		s.scr.say("one_device")
	}
}

// watch returns true when Tailscale has gone or lost our entry, false at the end.
func (s *station) watch(ctx context.Context) bool {
	st := s.state.Load()
	w := watcher{addrs: host.Addresses, up: func() bool { return hasIP(st.IP) }}
	w.step(time.Now().Round(0))
	for n := 1; pause(ctx, beat); n++ {
		switch w.step(time.Now().Round(0)) { // the clock on the wall: the other one stands still in sleep
		case woke:
			s.scr.say("woke")
			s.look("")
		case moved:
			s.scr.say("moved")
			s.look("")
		case lost:
			return true
		}
		if n%40 == 0 {
			c, done := context.WithTimeout(ctx, 10*time.Second)
			ok := s.ts.Shown(c)
			done()
			if !ok && ctx.Err() == nil {
				return true
			}
		}
	}
	return false
}

type event int

const (
	calm event = iota
	woke
	moved
	lost
)

// watcher notices sleep, another network and Tailscale switched off, without asking anybody.
type watcher struct {
	addrs func() []string
	up    func() bool
	last  time.Time
	at    []string // where we were
	next  []string // where we seem to be: believed when seen twice
	down  int
}

func (w *watcher) step(now time.Time) event {
	slept := !w.last.IsZero() && now.Sub(w.last) > beat+15*time.Second
	w.last = now
	as := w.addrs()
	if w.up() {
		w.down = 0
	} else if w.down++; w.down == 4 && !slept { // it also blinks while the network changes
		return lost
	}
	if slept {
		return woke
	}
	same := slices.Equal(as, w.next)
	w.next = as
	if same && len(as) > 0 && !slices.Equal(as, w.at) {
		was := w.at
		w.at = as
		if was != nil {
			return moved
		}
	}
	return calm
}

func hasIP(ip string) bool {
	as, err := net.InterfaceAddrs()
	return err != nil || slices.ContainsFunc(as, func(a net.Addr) bool {
		n, ok := a.(*net.IPNet)
		return ok && n.IP.String() == ip
	})
}

// seen is told by the door.
func (s *station) seen(g host.Guest, here bool) {
	s.mu.Lock()
	if s.here == nil {
		s.here = map[string]int{}
	}
	if here {
		s.here[g.IP]++
	} else if s.here[g.IP]--; s.here[g.IP] <= 0 {
		delete(s.here, g.IP)
	}
	s.mu.Unlock()
	s.scr.seen(g.Name, g.Hero, here)
	if st := s.state.Load(); here && g.IP != "" && st != nil && g.IP != st.IP { // the Mac itself may play too
		s.look(g.IP)
	}
}

func (s *station) look(ip string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.again != nil {
		select {
		case s.again <- ip:
		default:
		}
	}
}

// ways asks how packets travel. A device that plays through a relay is asked again until it is straight.
func (s *station) ways(ctx context.Context) {
	said := map[string]string{}
	bad := map[string]bool{}
	for {
		var ip string
		var retry <-chan time.Time
		if len(bad) > 0 {
			retry = time.After(30 * time.Second)
		}
		var list []string
		select {
		case <-ctx.Done():
			return
		case ip = <-s.again:
			if ip != "" {
				list = []string{ip}
			} else {
				clear(said)
				s.mu.Lock()
				for k := range s.here {
					if k != "" {
						list = append(list, k)
					}
				}
				s.mu.Unlock()
			}
		case <-retry:
			for k := range bad {
				s.mu.Lock()
				on := s.here[k] > 0
				s.mu.Unlock()
				if on {
					list = append(list, k)
				} else {
					delete(bad, k)
				}
			}
		}
		for _, ip := range list {
			c, done := context.WithTimeout(ctx, 15*time.Second)
			p := s.ts.Ping(c, ip)
			done()
			if ctx.Err() != nil {
				return
			}
			name := s.state.Load().NameOf(ip)
			if name == "" {
				name = ip
			}
			delete(bad, ip)
			key, arg := "direct", any(p.Ms)
			switch {
			case !p.OK:
				key = "silent"
			case !p.Direct:
				key, arg = "relay", p.Relay
				bad[ip] = true
			}
			log.Printf("way to %s: %+v", name, p)
			if said[ip] != key {
				said[ip] = key
				if key == "silent" {
					s.scr.say(key, name)
				} else {
					s.scr.say(key, name, arg)
				}
			}
		}
	}
}

func pause(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}
