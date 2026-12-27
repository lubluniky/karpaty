// bot walks two heroes around the camp and tells what it costs: go run ./cmd/bot -addr 127.0.0.1:7777 -for 30s
package main

import (
	"flag"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"time"

	"karpaty/internal/proto"
	"karpaty/internal/wsc"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:7777", "")
	long := flag.Duration("for", 30*time.Second, "")
	n := flag.Int("n", 2, "")
	flag.Parse()
	var bots []*wsc.Bot
	for i := range *n {
		b, err := wsc.Dial(*addr, "", fmt.Sprintf("бот %d", i+1), uint8(i))
		if err != nil {
			log.Fatal(err)
		}
		bots = append(bots, b)
	}
	time.Sleep(500 * time.Millisecond)
	for _, b := range bots {
		b.Send(&proto.Act{Do: proto.DoReady})
	}
	t := time.NewTicker(50 * time.Millisecond)
	from := time.Now()
	x0, z0 := bots[0].X, bots[0].Z
	for time.Since(from) < *long {
		<-t.C
		s := time.Since(from).Seconds()
		for i, b := range bots {
			a := s*0.6 + float64(i)*2
			r := math.Min(s*2, 6)
			b.Walk(x0+float32(r*math.Sin(a)), z0+float32(r*math.Cos(a)), float32(a+math.Pi/2), proto.AnimRun)
		}
	}
	for i, b := range bots {
		b.Mu.Lock()
		fmt.Printf("бот %d: %.1f КБ/с, существ %d, вернули на место %d, ошибка %v\n", i+1, float64(b.Bytes)/long.Seconds()/1024, len(b.Ents), b.Places-1, b.Err)
		b.Mu.Unlock()
	}
	if r, err := http.Get("http://" + *addr + "/stats"); err == nil {
		b, _ := io.ReadAll(r.Body)
		fmt.Printf("%s", b)
	}
}
