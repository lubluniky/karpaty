package host

import (
	"bufio"
	"fmt"
	"io"
	"math/rand"
	"net"
	"net/http"
	"runtime"
	"sync"
	"testing"
	"time"

	"karpaty/internal/proto"
)

// Rubbish on many connections at once, while two people play: nobody notices, nothing is left behind.
func TestEvil(t *testing.T) {
	defer func(d time.Duration) { idle = d }(idle)
	idle = time.Second
	addr, stop := start(t, "", 20)
	defer stop()
	a, b := dial(t, addr, "", "Один", 0), dial(t, addr, "", "Дві", 1)
	until(t, "both in", b, func() bool { return len(b.Mates) == 2 })
	quiet := runtime.NumGoroutine()
	end := time.Now().Add(3 * time.Second)
	var wg sync.WaitGroup
	for w := range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r := rand.New(rand.NewSource(int64(w)))
			for time.Now().Before(end) {
				c, err := net.Dial("tcp", addr)
				if err != nil {
					continue
				}
				fmt.Fprintf(c, "GET /ws HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n", addr)
				res, err := http.ReadResponse(bufio.NewReader(c), nil)
				if err != nil || res.StatusCode != 101 {
					c.Close()
					continue
				}
				var out proto.W
				switch r.Intn(5) {
				case 0: // honest frames with rubbish inside
					for range 20 {
						n := r.Intn(100)
						out.B = append(out.B, 0x82, 0x80|byte(n), 0, 0, 0, 0, byte(r.Intn(6)))
						for range max(0, n-1) {
							out.B = append(out.B, byte(r.Intn(256)))
						}
					}
				case 1: // plain rubbish
					for range r.Intn(3000) {
						out.B = append(out.B, byte(r.Intn(256)))
					}
				case 2: // refused many times over in one go, then a good one
					var m proto.W
					for i := range 12 {
						(&proto.Hello{Version: uint16(i / 11 * proto.Version), Hero: uint8(r.Intn(256))}).Write(&m)
					}
					out.B = append(out.B, 0x82, 0x80|126, byte(len(m.B)>>8), byte(len(m.B)), 0, 0, 0, 0)
					out.B = append(out.B, m.B...)
				case 3: // half a frame, then the line goes dead
					out.B = []byte{0x82, 0xfe, 0x20, 0, 1, 2, 3, 4, 5}
				case 4: // acts and moves of nobody
					out.B = []byte{0x82, 0x81, 0, 0, 0, 0, proto.TagAct, 0x82, 0x81, 0, 0, 0, 0, proto.TagMove}
				}
				_, _ = c.Write(out.B)
				if r.Intn(2) == 0 {
					_ = c.SetReadDeadline(time.Now().Add(20 * time.Millisecond))
					_, _ = io.Copy(io.Discard, c)
				}
				c.Close()
			}
		}()
	}
	ticks := func() uint32 { b.Mu.Lock(); defer b.Mu.Unlock(); return b.Tick }
	was := ticks()
	for time.Now().Before(end) {
		a.Send(&proto.Ping{})
		b.Send(&proto.Ping{})
		time.Sleep(100 * time.Millisecond)
	}
	wg.Wait()
	if n := ticks() - was; n < 50 {
		t.Errorf("%d ticks in 3 seconds", n)
	}
	b.Mu.Lock()
	if b.Err != nil || len(b.Mates) != 2 || !b.Mates[0].Online {
		t.Errorf("the players noticed: %v %+v", b.Err, b.Mates)
	}
	b.Mu.Unlock()
	for range 40 {
		if runtime.NumGoroutine() <= quiet+4 {
			return
		}
		a.Send(&proto.Ping{})
		b.Send(&proto.Ping{})
		time.Sleep(100 * time.Millisecond)
	}
	t.Errorf("%d goroutines, there were %d", runtime.NumGoroutine(), quiet)
}
