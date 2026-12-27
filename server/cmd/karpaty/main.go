// karpaty is the host of the game: one file with the client inside.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"syscall"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/host"
	"karpaty/internal/web"

	"rsc.io/qr"
)

var stamp = "dev" // set by tools/host.sh

func main() {
	home, _ := os.UserConfigDir()
	addr := flag.String("addr", ":7777", "порт")
	dir := flag.String("dir", "", "корень репозитория: брать assets, data и dist оттуда, а не изнутри программы")
	save := flag.String("save", filepath.Join(home, "Karpaty", "save.json"), "файл сохранения")
	fresh := flag.Bool("new", false, "начать заново; прежнее сохранение остаётся рядом")
	chapter := flag.Int("chapter", 1, "с какой главы начать новую игру")
	seed := flag.Int64("seed", time.Now().UnixNano(), "зерно случайностей")
	demo := flag.Int("demo", 0, "без правил: столько монстров гонятся за игроками")
	quiet := flag.Bool("quiet", false, "без QR и не держать мак бодрым")
	flag.Parse()
	log.SetFlags(log.Ltime)
	debug.SetGCPercent(50) // small heap, memory matters more than processor here
	debug.SetMemoryLimit(48 << 20)

	files := web.Files()
	if *dir != "" {
		files = tree{os.DirFS(*dir), os.DirFS(filepath.Join(*dir, "dist"))}
	}
	if *fresh {
		if err := os.Rename(*save, *save+time.Now().Format(".2006-01-02-150405")); err != nil && !errors.Is(err, os.ErrNotExist) {
			log.Fatal(err)
		}
		_ = os.Remove(*save + ".bak")
	}
	if *chapter != 1 {
		if err := playable(files, *chapter); err != nil {
			log.Fatal(err)
		}
		for _, f := range []string{*save, *save + ".bak"} {
			if _, err := os.Stat(f); err == nil {
				log.Fatal("игра уже начата, а -chapter только для новой: добавь -new")
			}
		}
	}
	rules := newRules()
	if *demo > 0 {
		rules = &game.Demo{Monsters: *demo}
	}
	g, err := game.New(files, rules, *seed, *save)
	if err != nil {
		log.Fatal(err)
	}
	if *chapter != 1 {
		g.Travel(uint8(*chapter))
		if err := g.Advance(); err != nil {
			log.Fatal(err)
		}
	}
	l, err := host.Listen(*addr)
	if err != nil {
		log.Fatalf("порт занят, игра уже запущена? %v", err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer stop()
	if !*quiet {
		host.Awake()
		hello(l.Addr().(*net.TCPAddr).Port)
	}
	srv := &http.Server{Handler: &host.Server{Game: g, Files: files, Stamp: stamp}, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute}
	go func() {
		if err := srv.Serve(l); !errors.Is(err, http.ErrServerClosed) {
			log.Print(err)
			stop()
		}
	}()
	err = g.Run(ctx)
	_ = srv.Close()
	if err != nil {
		log.Fatal(err)
	}
	log.Print("сохранено, до встречи")
}

// playable: a chapter without its files would be an empty wood.
func playable(files fs.FS, n int) error {
	for _, f := range []string{"data/chapters/ch%d.json", "assets/world/ch%d.json"} {
		if _, err := fs.Stat(files, fmt.Sprintf(f, n)); err != nil {
			return fmt.Errorf("главы %d нет: не хватает "+f, n, n)
		}
	}
	return nil
}

// tree looks into the repository first and then into the built client.
type tree struct{ root, dist fs.FS }

func (t tree) Open(n string) (fs.File, error) {
	if f, err := t.dist.Open(n); err == nil {
		return f, nil
	}
	if len(n) > 5 && (n[:5] == "data/" || len(n) > 7 && n[:7] == "assets/") {
		return t.root.Open(n)
	}
	return nil, &fs.PathError{Op: "open", Path: n, Err: fs.ErrNotExist}
}

func hello(port int) {
	as := host.Addresses()
	if len(as) == 0 {
		fmt.Println("\n  Нет домашней сети: включи Wi-Fi и запусти снова.")
		return
	}
	url := fmt.Sprintf("http://%s:%d", as[0], port)
	fmt.Printf("\n  Поезд подан. Открой на айпаде и айфоне в Safari:\n\n    %s\n", url)
	if n := host.Name(); n != "" {
		fmt.Printf("    http://%s:%d\n", n, port)
	}
	for _, a := range as[1:] {
		fmt.Printf("    http://%s:%d\n", a, port)
	}
	fmt.Println("\n  или наведи камеру:")
	show(url)
	fmt.Println("  Крышку мака не закрывай. Ctrl+C — сохранить и выйти.")
	fmt.Println()
}

// show draws a QR code of half blocks, dark on light in any theme of the terminal.
func show(text string) {
	c, err := qr.Encode(text, qr.L)
	if err != nil {
		return
	}
	for y := -2; y < c.Size+2; y += 2 {
		fmt.Print("    \x1b[30;107m")
		for x := -2; x < c.Size+2; x++ {
			fmt.Print([]string{" ", "▀", "▄", "█"}[b(c.Black(x, y))+2*b(c.Black(x, y+1))])
		}
		fmt.Println("\x1b[0m")
	}
}
func b(v bool) int {
	if v {
		return 1
	}
	return 0
}
