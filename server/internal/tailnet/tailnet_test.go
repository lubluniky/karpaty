package tailnet

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// fake is a Tailscale with somebody else's entries in it.
type fake struct {
	c      config
	calls  []string
	status string
}

const others = `{"TCP":{"443":{"HTTPS":true},"7777":{"HTTPS":true}},"Web":{"air.t.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:4100"}}},"air.t.ts.net:7777":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:3000"}}}},"Foreground":{"x":{"TCP":{"7778":{"HTTPS":true}}}}}`

func (f *fake) run(_ context.Context, a ...string) ([]byte, error) {
	l := strings.Join(a, " ")
	switch {
	case l == "status --json":
		return []byte(f.status), nil
	case l == "serve status --json":
		return json.Marshal(f.c)
	}
	f.calls = append(f.calls, l)
	port := strings.TrimPrefix(a[len(a)-2], "--https=")
	if a[len(a)-1] == "off" {
		delete(f.c.TCP, port)
		delete(f.c.Web, "air.t.ts.net:"+port)
		return nil, nil
	}
	var add config
	_ = json.Unmarshal([]byte(`{"Web":{"air.t.ts.net:`+port+`":{"Handlers":{"/":{"Proxy":"`+a[len(a)-1]+`"}}}}}`), &add)
	f.c.TCP[port] = json.RawMessage(`{"HTTPS":true}`)
	for k, v := range add.Web {
		f.c.Web[k] = v
	}
	return nil, nil
}

func TestOnlyOurs(t *testing.T) {
	f := &fake{}
	_ = json.Unmarshal([]byte(others), &f.c)
	before, _ := json.Marshal(f.c)
	n := &Net{Run: f.run, Note: filepath.Join(t.TempDir(), "serve")}
	ctx := context.Background()
	p, err := n.Show(ctx, "air.t.ts.net", 7777, 7790)
	if err != nil || p != 7779 {
		t.Fatalf("port %d, %v: 7777 and 7778 belong to others", p, err)
	}
	// It crashed here. The next start finds the note and comes back to the same port.
	n = &Net{Run: f.run, Note: n.Note}
	if p, err = n.Show(ctx, "air.t.ts.net", 7777, 7791); err != nil || p != 7779 || !n.Shown(ctx) {
		t.Fatalf("after a crash: port %d, %v", p, err)
	}
	if err := n.Clean(ctx); err != nil {
		t.Fatal(err)
	}
	if after, _ := json.Marshal(f.c); string(after) != string(before) {
		t.Errorf("others were touched:\n%s\n%s", before, after)
	}
	if _, err := os.Stat(n.Note); err == nil {
		t.Error("the note stays")
	}
	for _, c := range f.calls {
		if strings.Contains(c, "reset") || strings.Contains(c, "funnel") {
			t.Errorf("never: %s", c)
		}
	}
	// Somebody has taken our port over since: hands off.
	if p, err = n.Show(ctx, "air.t.ts.net", 7777, 7790); err != nil {
		t.Fatal(err)
	}
	w := f.c.Web["air.t.ts.net:7779"]
	w.Handlers = map[string]struct{ Proxy string }{"/": {"http://127.0.0.1:9999"}}
	f.c.Web["air.t.ts.net:7779"] = w
	if err := n.Clean(ctx); err != nil || f.c.Web["air.t.ts.net:7779"].Handlers["/"].Proxy != "http://127.0.0.1:9999" {
		t.Errorf("removed what became somebody else's: %v", err)
	}
}

func TestState(t *testing.T) {
	f := &fake{status: `{"BackendState":"Running","Self":{"DNSName":"Air.t.ts.net.","TailscaleIPs":["100.64.0.1","fd7a::1"]},"CertDomains":["air.t.ts.net"],"Peer":{"a":{"HostName":"localhost","DNSName":"ipad.t.ts.net.","OS":"iOS","TailscaleIPs":["100.64.0.2"],"Online":true},"b":{"DNSName":"mini.t.ts.net.","OS":"macOS","TailscaleIPs":["100.64.0.3"]}}}`}
	n := &Net{Run: f.run}
	s, err := n.State(context.Background())
	if err != nil || s.Host != "air.t.ts.net" || s.IP != "100.64.0.1" || len(s.Devices) != 1 || s.Devices[0] != (Device{"ipad", "100.64.0.2", true}) || s.NameOf("100.64.0.3") != "mini" {
		t.Errorf("%+v %v", s, err)
	}
	f.status = strings.Replace(f.status, `"CertDomains":["air.t.ts.net"]`, `"CertDomains":null`, 1)
	if _, err = n.State(context.Background()); !errors.Is(err, ErrCerts) {
		t.Error(err)
	}
	f.status = `{"BackendState":"Stopped"}`
	if _, err = n.State(context.Background()); !errors.Is(err, ErrOff) {
		t.Error(err)
	}
}

func TestPing(t *testing.T) {
	for out, want := range map[string]Path{
		"pong from ipad (100.64.0.2) via DERP(waw) in 41ms\npong from ipad (100.64.0.2) via 192.168.1.20:41641 in 4ms\n": {Direct: true, Ms: 4, OK: true},
		"pong from ipad (100.64.0.2) via DERP(waw) in 41ms\ndirect connection not established\n":                         {Relay: "waw", Ms: 41, OK: true},
		"pong from ipad (100.64.0.2) via [2001:db8::1]:41641 in 36ms\n":                                                 {Direct: true, Ms: 36, OK: true},
		"pong from ipad (100.64.0.2) via peer-relay(1.2.3.4:5:vni:6) in 1.2s\n":                                          {Relay: "peer", Ms: 1200, OK: true},
		"ping \"100.64.0.2\" timed out\nno reply\n":                                                                      {},
	} {
		if got := readPing(out); got != want {
			t.Errorf("%q: %+v", out, got)
		}
	}
}
