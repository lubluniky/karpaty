// Package tailnet shows the game to the devices of the owner through `tailscale serve`: https
// with a real certificate, and nobody outside. It never runs `serve reset` or `funnel`, and it
// takes away only the entry it has made itself.
package tailnet

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/netip"
	"os"
	"os/exec"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
)

var (
	ErrNone  = errors.New("tailscale is not installed")
	ErrOff   = errors.New("tailscale is off")
	ErrCerts = errors.New("https certificates are not enabled in the tailnet")
	ErrBusy  = errors.New("all the ports are taken by others")
)

// Net talks to the command line of Tailscale.
type Net struct {
	Run  func(ctx context.Context, args ...string) ([]byte, error)
	Note string // file that remembers our entry in case we do not get to remove it
}

// Find looks for the command: a Mac often has it only inside the application.
func Find() (string, error) {
	if p, err := exec.LookPath("tailscale"); err == nil {
		return p, nil
	}
	for _, p := range []string{"/usr/local/bin/tailscale", "/opt/homebrew/bin/tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale"} {
		if st, err := os.Stat(p); err == nil && st.Mode()&0o111 != 0 {
			return p, nil
		}
	}
	return "", ErrNone
}

func New(note string) *Net {
	return &Net{Note: note, Run: func(ctx context.Context, args ...string) ([]byte, error) {
		bin, err := Find() // every time: it may be installed while we wait
		if err != nil {
			return nil, err
		}
		c := exec.CommandContext(ctx, bin, args...)
		c.Env = append(os.Environ(), "TAILSCALE_BE_CLI=1")  // the application is the same file
		c.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} // Ctrl+C is for the game, not for this
		c.WaitDelay = time.Second
		out, err := c.Output()
		if x := (*exec.ExitError)(nil); errors.As(err, &x) {
			err = fmt.Errorf("tailscale %s: %w: %s", args[0], err, strings.TrimSpace(string(x.Stderr)))
		}
		return out, err
	}}
}

// Device is a phone or a tablet of the tailnet.
type Device struct {
	Name, IP string
	Online   bool
}

// State is this Mac in the tailnet.
type State struct {
	Host    string // name.tailnet.ts.net
	IP      string
	Devices []Device // iPhones and iPads
	names   map[string]string
}

// NameOf says which device has the address.
func (s *State) NameOf(ip string) string {
	if s == nil {
		return ""
	}
	return s.names[ip]
}

type peer struct {
	HostName, DNSName, OS string
	TailscaleIPs          []string
	Online                bool
}

func (p *peer) name() string {
	n, _, _ := strings.Cut(p.DNSName, ".") // HostName of an iPhone is often just "localhost"
	if n == "" {
		n = p.HostName
	}
	return n
}

func (n *Net) State(ctx context.Context) (*State, error) {
	b, err := n.Run(ctx, "status", "--json")
	if errors.Is(err, ErrNone) {
		return nil, err
	}
	var j struct {
		BackendState string
		Self         *peer
		CertDomains  []string
		Peer         map[string]*peer
	}
	if json.Unmarshal(b, &j) != nil || j.BackendState != "Running" || j.Self == nil || j.Self.DNSName == "" {
		return nil, errors.Join(ErrOff, err)
	}
	s := &State{Host: strings.ToLower(strings.TrimSuffix(j.Self.DNSName, ".")), names: map[string]string{}}
	for _, p := range j.Self.TailscaleIPs {
		if a, err := netip.ParseAddr(p); err == nil && a.Is4() {
			s.IP = p
		}
	}
	for _, p := range j.Peer {
		for _, ip := range p.TailscaleIPs {
			s.names[ip] = p.name()
		}
		if (p.OS == "iOS" || p.OS == "iPadOS") && len(p.TailscaleIPs) > 0 {
			s.Devices = append(s.Devices, Device{p.name(), p.TailscaleIPs[0], p.Online})
		}
	}
	slices.SortFunc(s.Devices, func(a, b Device) int { return strings.Compare(a.Name, b.Name) })
	if !slices.Contains(j.CertDomains, s.Host) {
		return s, ErrCerts
	}
	return s, nil
}

// entry is one line of `tailscale serve`: https on Port of Host goes to To.
type entry struct {
	Host string `json:"host"`
	Port int    `json:"port"`
	To   string `json:"to"`
}

func (e entry) key() string { return e.Host + ":" + strconv.Itoa(e.Port) }

type config struct {
	TCP map[string]json.RawMessage
	Web map[string]struct {
		Handlers map[string]struct{ Proxy string }
	}
	AllowFunnel map[string]bool
	Foreground  map[string]*config
}

func (n *Net) config(ctx context.Context) (*config, error) {
	b, err := n.Run(ctx, "serve", "status", "--json")
	if err != nil {
		return nil, err
	}
	c := &config{}
	if err := json.Unmarshal(b, c); err != nil {
		return nil, fmt.Errorf("serve status: %w", err)
	}
	return c, nil
}

// taken: somebody has the port, in the background or in a terminal.
func (c *config) taken(e entry) bool {
	p := strconv.Itoa(e.Port)
	if _, ok := c.TCP[p]; ok {
		return true
	}
	for k := range c.Web {
		if strings.HasSuffix(k, ":"+p) {
			return true
		}
	}
	if c.AllowFunnel[e.key()] {
		return true
	}
	for _, f := range c.Foreground {
		if f != nil && f.taken(e) {
			return true
		}
	}
	return false
}

// has: the port holds exactly this entry and nothing else.
func (c *config) has(e entry) bool {
	h := c.Web[e.key()].Handlers
	return len(h) == 1 && h["/"].Proxy == e.To && !c.AllowFunnel[e.key()]
}

// Show makes https on the first free port from port on lead to 127.0.0.1:local, and gives that port.
func (n *Net) Show(ctx context.Context, host string, port, local int) (int, error) {
	if err := n.Clean(ctx); err != nil {
		return 0, err
	}
	c, err := n.config(ctx)
	if err != nil {
		return 0, err
	}
	e := entry{Host: host, To: fmt.Sprintf("http://127.0.0.1:%d", local)}
	for e.Port = port; c.taken(e); e.Port++ {
		if e.Port == port+20 {
			return 0, ErrBusy
		}
	}
	// Written down first: a power cut between the two must not leave a nameless entry.
	b, _ := json.Marshal(e)
	if err := os.WriteFile(n.Note, b, 0o600); err != nil {
		return 0, err
	}
	if out, err := n.Run(ctx, "serve", "--bg", "--yes", fmt.Sprintf("--https=%d", e.Port), e.To); err != nil {
		return 0, fmt.Errorf("%w %s", err, strings.TrimSpace(string(out)))
	}
	if c, err = n.config(ctx); err != nil {
		return 0, err
	}
	if !c.has(e) {
		return 0, errors.New("tailscale serve did not keep the entry")
	}
	return e.Port, nil
}

// Clean removes the entry of the note if it is still there and still ours.
func (n *Net) Clean(ctx context.Context) error {
	b, err := os.ReadFile(n.Note)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	var e entry
	if err != nil {
		return err
	}
	if json.Unmarshal(b, &e) == nil && e.Port > 0 {
		c, err := n.config(ctx)
		if err != nil {
			return err
		}
		if c.has(e) {
			if _, err := n.Run(ctx, "serve", "--yes", fmt.Sprintf("--https=%d", e.Port), "off"); err != nil {
				return err
			}
		}
	}
	return os.Remove(n.Note)
}

// Shown says whether our entry is still in place.
func (n *Net) Shown(ctx context.Context) bool {
	var e entry
	b, err := os.ReadFile(n.Note)
	if err != nil || json.Unmarshal(b, &e) != nil {
		return false
	}
	c, err := n.config(ctx)
	return err != nil || c.has(e) // no answer is not a no
}

// Path is how packets get to a device.
type Path struct {
	Direct bool
	Relay  string // of the last answer that went round
	Ms     int
	OK     bool // it answered at all
}

var pong = regexp.MustCompile(`^pong from .* via (\S+) in ([\d.]+)(ms|s|µs)`)

// Ping asks a device a few times: the first answers usually go through a relay while the two
// are looking for a straight way.
func (n *Net) Ping(ctx context.Context, ip string) Path {
	out, _ := n.Run(ctx, "ping", "--c=6", "--timeout=2s", "--until-direct", ip)
	return readPing(string(out))
}

func readPing(out string) (p Path) {
	for l := range strings.Lines(out) {
		m := pong.FindStringSubmatch(strings.TrimSpace(l))
		if m == nil {
			continue
		}
		p.OK = true
		v, _ := strconv.ParseFloat(m[2], 64)
		switch m[3] {
		case "s":
			v *= 1000
		case "µs":
			v /= 1000
		}
		p.Ms = int(v + 0.5)
		if r, ok := strings.CutPrefix(m[1], "DERP("); ok {
			p.Direct, p.Relay = false, strings.TrimSuffix(r, ")")
		} else if strings.HasPrefix(m[1], "peer-relay(") {
			p.Direct, p.Relay = false, "peer"
		} else {
			p.Direct, p.Relay = true, ""
		}
	}
	return
}
