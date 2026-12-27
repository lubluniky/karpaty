// Package ws is the server side of WebSocket (RFC 6455), as much of it as a browser needs.
package ws

import (
	"bufio"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const MaxMessage = 16 << 10 // what a client may send at once

var (
	ErrClosed = errors.New("ws: closed")
	ErrQuiet  = errors.New("ws: nothing came") // the connection is whole, Read may be called again
)

type Conn struct {
	c    net.Conn
	r    *bufio.Reader
	mu   sync.Mutex // one writer at a time
	head [10]byte
	bufs net.Buffers
	in   []byte
}

func has(h http.Header, key, want string) bool {
	for _, v := range h.Values(key) {
		for p := range strings.SplitSeq(v, ",") {
			if strings.EqualFold(strings.TrimSpace(p), want) {
				return true
			}
		}
	}
	return false
}

// Upgrade answers the handshake.
func Upgrade(w http.ResponseWriter, q *http.Request) (*Conn, error) {
	key := q.Header.Get("Sec-WebSocket-Key")
	if q.Method != "GET" || !has(q.Header, "Connection", "upgrade") || !has(q.Header, "Upgrade", "websocket") || q.Header.Get("Sec-WebSocket-Version") != "13" || key == "" {
		http.Error(w, "this is a WebSocket", http.StatusBadRequest)
		return nil, errors.New("ws: not a handshake")
	}
	c, rw, err := http.NewResponseController(w).Hijack()
	if err != nil {
		return nil, err
	}
	sum := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	_ = c.SetDeadline(time.Time{})
	_, err = c.Write([]byte("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + base64.StdEncoding.EncodeToString(sum[:]) + "\r\n\r\n"))
	if err != nil {
		c.Close()
		return nil, err
	}
	return &Conn{c: c, r: rw.Reader}, nil
}

// Read returns the next message; it is good until the next Read. Silence longer than idle is ErrQuiet,
// a message that stops halfway for as long is the end.
func (c *Conn) Read(idle time.Duration) ([]byte, error) {
	c.in = c.in[:0]
	// Once for the whole message: neither pings nor a byte now and then are a sign of life.
	_ = c.c.SetReadDeadline(time.Now().Add(idle))
	for started := false; ; {
		var h [14]byte
		if n, err := io.ReadFull(c.r, h[:2]); err != nil {
			if n == 0 && !started && errors.Is(err, os.ErrDeadlineExceeded) {
				return nil, ErrQuiet
			}
			return nil, err
		}
		fin, op, n := h[0]&0x80 != 0, h[0]&15, uint64(h[1]&127)
		if h[1]&0x80 == 0 || h[0]&0x70 != 0 {
			return nil, c.fail(1002)
		}
		switch n {
		case 126:
			if _, err := io.ReadFull(c.r, h[2:4]); err != nil {
				return nil, err
			}
			n = uint64(binary.BigEndian.Uint16(h[2:]))
		case 127:
			if _, err := io.ReadFull(c.r, h[2:10]); err != nil {
				return nil, err
			}
			n = binary.BigEndian.Uint64(h[2:])
		}
		if n > MaxMessage || uint64(len(c.in))+n > MaxMessage || op >= 8 && (n > 125 || !fin) {
			return nil, c.fail(1009)
		}
		var mask [4]byte
		if _, err := io.ReadFull(c.r, mask[:]); err != nil {
			return nil, err
		}
		var small [125]byte
		var b []byte
		if op >= 8 {
			b = small[:n]
		} else {
			at := len(c.in)
			if cap(c.in) < at+int(n) {
				c.in = append(make([]byte, 0, at+int(n)+256), c.in...)
			}
			c.in = c.in[:at+int(n)]
			b = c.in[at:]
		}
		if _, err := io.ReadFull(c.r, b); err != nil {
			return nil, err
		}
		for i := range b {
			b[i] ^= mask[i&3]
		}
		switch op {
		case 8:
			_ = c.write(8, b)
			return nil, ErrClosed
		case 9:
			if err := c.write(10, b); err != nil {
				return nil, err
			}
			continue
		case 10:
			continue
		case 0:
			if !started {
				return nil, c.fail(1002)
			}
		case 1, 2:
			if started {
				return nil, c.fail(1002)
			}
			started = true
		default:
			return nil, c.fail(1002)
		}
		if fin {
			return c.in, nil
		}
	}
}

// Write sends one binary message.
func (c *Conn) Write(b []byte) error { return c.write(2, b) }

func (c *Conn) write(op byte, b []byte) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	h := append(c.head[:0], 0x80|op)
	switch {
	case len(b) < 126:
		h = append(h, byte(len(b)))
	case len(b) < 1<<16:
		h = binary.BigEndian.AppendUint16(append(h, 126), uint16(len(b)))
	default:
		h = binary.BigEndian.AppendUint64(append(h, 127), uint64(len(b)))
	}
	_ = c.c.SetWriteDeadline(time.Now().Add(10 * time.Second))
	c.bufs = append(c.bufs[:0], h, b)
	v := c.bufs // WriteTo eats its receiver
	_, err := v.WriteTo(c.c)
	return err
}

func (c *Conn) fail(code uint16) error {
	_ = c.write(8, binary.BigEndian.AppendUint16(nil, code))
	return ErrClosed
}

// Close says why, in the words of the game: the browser gives them to the page.
func (c *Conn) Close(reason string) {
	_ = c.write(8, append(binary.BigEndian.AppendUint16(nil, 4000), reason...))
	_ = c.c.Close()
}
