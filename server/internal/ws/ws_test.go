package ws

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"os"
	"testing"
	"time"
)

// wire is a connection that has said all it will ever say.
type wire struct {
	r    io.Reader
	sent bytes.Buffer
}

func (w *wire) Read(b []byte) (int, error)       { return w.r.Read(b) }
func (w *wire) Write(b []byte) (int, error)      { return w.sent.Write(b) }
func (w *wire) Close() error                     { return nil }
func (w *wire) LocalAddr() net.Addr              { return nil }
func (w *wire) RemoteAddr() net.Addr             { return nil }
func (w *wire) SetDeadline(time.Time) error      { return nil }
func (w *wire) SetReadDeadline(time.Time) error  { return nil }
func (w *wire) SetWriteDeadline(time.Time) error { return nil }

func over(r io.Reader) (*Conn, *wire) { w := &wire{r: r}; return &Conn{c: w, r: bufio.NewReader(w)}, w }

func frame(first byte, body []byte) []byte {
	b := []byte{first}
	switch n := len(body); {
	case n < 126:
		b = append(b, 0x80|byte(n))
	case n < 1<<16:
		b = binary.BigEndian.AppendUint16(append(b, 0x80|126), uint16(n))
	default:
		b = binary.BigEndian.AppendUint64(append(b, 0x80|127), uint64(n))
	}
	mask := [4]byte{1, 2, 3, 4}
	b = append(b, mask[:]...)
	for i, c := range body {
		b = append(b, c^mask[i&3])
	}
	return b
}
func join(p ...[]byte) []byte { return bytes.Join(p, nil) }

func TestPieces(t *testing.T) {
	big := bytes.Repeat([]byte{7}, MaxMessage)
	for name, c := range map[string]struct {
		in   []byte
		want []byte // nil: an error
		code uint16
	}{
		"whole":                 {frame(0x82, []byte("abc")), []byte("abc"), 0},
		"in pieces with a ping": {join(frame(0x02, []byte("ab")), frame(0x89, []byte("hi")), frame(0x00, nil), frame(0x80, []byte("c"))), []byte("abc"), 0},
		"the biggest":           {frame(0x82, big), big, 0},
		"a byte more":           {frame(0x82, append(big, 1)), nil, 1009},
		"more in pieces":        {join(frame(0x02, big), frame(0x80, []byte{1})), nil, 1009},
		"a lie of 2^63":         {[]byte{0x82, 0xff, 0x80, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4}, nil, 1009},
		"a lie of 2^64-1":       {append([]byte{0x82, 0xff}, bytes.Repeat([]byte{0xff}, 12)...), nil, 1009},
		"wraps around":          {join(frame(0x02, []byte("ab")), append([]byte{0x80, 0xff}, bytes.Repeat([]byte{0xff}, 12)...)), nil, 1009},
		"no mask":               {[]byte{0x82, 1, 0}, nil, 1002},
		"a long ping":           {frame(0x89, make([]byte, 126)), nil, 1009},
		"a ping in pieces":      {frame(0x09, nil), nil, 1009},
		"a piece of nothing":    {frame(0x80, []byte("c")), nil, 1002},
		"a new one inside":      {join(frame(0x02, []byte("a")), frame(0x82, []byte("b"))), nil, 1002},
		"a strange kind":        {frame(0x83, nil), nil, 1002},
		"compressed":            {frame(0xc2, []byte("abc")), nil, 1002},
		"closed in the middle":  {join(frame(0x02, []byte("a")), frame(0x88, []byte{3, 232})), nil, 1000},
		"cut":                   {frame(0x82, []byte("abc"))[:7], nil, 0},
	} {
		conn, w := over(bytes.NewReader(c.in))
		b, err := conn.Read(time.Second)
		if (err == nil) != (c.want != nil) || !bytes.Equal(b, c.want) {
			t.Errorf("%s: %d bytes, %v", name, len(b), err)
		}
		if s := w.sent.Bytes(); c.code != 0 && (len(s) < 4 || s[0] != 0x88 || binary.BigEndian.Uint16(s[2:]) != c.code) {
			t.Errorf("%s: answered % x, want %d", name, s, c.code)
		}
	}
}

func FuzzRead(f *testing.F) {
	f.Add(frame(0x82, []byte("abc")))
	f.Add(join(frame(0x02, []byte("ab")), frame(0x89, []byte("hi")), frame(0x80, []byte("c"))))
	f.Add([]byte{0x82, 0xff, 0x80, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4})
	f.Fuzz(func(t *testing.T, in []byte) {
		c, _ := over(bytes.NewReader(in))
		for {
			b, err := c.Read(time.Second)
			if len(b) > MaxMessage || cap(c.in) > 2*MaxMessage+256 {
				t.Fatalf("%d bytes, %d kept", len(b), cap(c.in))
			}
			if err != nil {
				return
			}
		}
	})
}

// One who sends a byte now and then, or only pings, says nothing: the silence counts to the end of a message.
func TestDrip(t *testing.T) {
	a, b := net.Pipe()
	defer a.Close()
	go func() {
		for {
			if _, err := a.Write(frame(0x89, nil)); err != nil {
				return
			}
			time.Sleep(20 * time.Millisecond)
		}
	}()
	go func() { _, _ = io.Copy(io.Discard, a) }()
	c, from := &Conn{c: b, r: bufio.NewReader(b)}, time.Now()
	done := make(chan error, 1)
	go func() { _, err := c.Read(150 * time.Millisecond); done <- err }()
	select {
	case err := <-done:
		if !errors.Is(err, ErrQuiet) || time.Since(from) < 100*time.Millisecond {
			t.Errorf("%v after %v", err, time.Since(from))
		}
	case <-time.After(2 * time.Second):
		t.Error("pings alone kept it alive")
	}
}

// After a silence the next message is read as if nothing had been; half a message is the end.
func TestQuiet(t *testing.T) {
	a, b := net.Pipe()
	defer a.Close()
	c := &Conn{c: b, r: bufio.NewReader(b)}
	for range 2 {
		if _, err := c.Read(20 * time.Millisecond); !errors.Is(err, ErrQuiet) {
			t.Fatalf("silence: %v", err)
		}
	}
	go func() { _, _ = a.Write(frame(0x82, []byte("here"))) }()
	if m, err := c.Read(5 * time.Second); err != nil || string(m) != "here" {
		t.Fatalf("after the silence: %q %v", m, err)
	}
	go func() { _, _ = a.Write(frame(0x82, []byte("here"))[:7]) }()
	if _, err := c.Read(100 * time.Millisecond); !errors.Is(err, os.ErrDeadlineExceeded) || errors.Is(err, ErrQuiet) {
		t.Fatalf("half a message: %v", err)
	}
}
