// bot walks two heroes up and down the car and tells what it costs: go run ./cmd/bot -addr 127.0.0.1:7777 -for 30s
package main

import (
	"flag"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"strings"
	"time"

	"karpaty/internal/proto"
	"karpaty/internal/wsc"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:7777", "")
	long := flag.Duration("for", 30*time.Second, "")
	n := flag.Int("n", 2, "")
	proof := flag.Bool("check", false, "вместо прогулки проверить, что глава идёт; код 1, если нет")
	one := flag.Bool("alone", false, "зайти одному и дождаться напарника; код 1, если не пришёл")
	flag.Parse()
	if *one {
		*n = 1
	}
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
	if *one {
		if err := alone(bots[0]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if *proof {
		if err := check(bots); err != nil {
			log.Fatal(err)
		}
		return
	}
	t := time.NewTicker(50 * time.Millisecond)
	from := time.Now()
	for time.Since(from) < *long {
		<-t.C
		s := time.Since(from).Seconds()
		for i, b := range bots {
			a := s*0.6 + float64(i)*2
			b.Walk(b.Frame, float32(0.5*math.Sin(a)), b.Y, float32(2.5*math.Cos(a)), float32(a+math.Pi/2), proto.AnimWalk)
		}
	}
	for i, b := range bots {
		b.Mu.Lock()
		fmt.Printf("бот %d: %.1f КБ/с, существ %d, вернули на место %d, ошибка %v\n", i+1, float64(b.Bytes)/long.Seconds()/1024, len(b.Ents), b.Places-1, b.Err)
		b.Mu.Unlock()
	}
	if r, err := http.Get(stats(*addr)); err == nil {
		b, _ := io.ReadAll(r.Body)
		fmt.Printf("%s", b)
	}
}

func stats(addr string) string {
	if strings.HasPrefix(addr, "https://") {
		return strings.TrimSuffix(addr, "/") + "/stats"
	}
	return "http://" + addr + "/stats"
}
