// karpaty is the host of the game: one file with the client inside. It listens on this Mac only;
// iPad and iPhone come through `tailscale serve`.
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
	"strconv"
	"sync"
	"syscall"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/host"
	"karpaty/internal/personal"
	"karpaty/internal/tailnet"
	"karpaty/internal/web"
)

var stamp = "dev" // set by tools/host.sh

func main() {
	home, _ := os.UserConfigDir()
	addr := flag.String("addr", ":7777", "порт на этом маке; занят — берётся следующий")
	https := flag.Int("https", 7777, "порт для айпада и айфона в Tailscale")
	dir := flag.String("dir", "", "корень репозитория: брать assets, data и dist оттуда, а не изнутри программы")
	save := flag.String("save", filepath.Join(home, "Kintseva", "save.json"), "файл сохранения; рядом живут журнал и замок")
	fresh := flag.Bool("new", false, "начать заново; прежнее сохранение остаётся рядом")
	chapter := flag.Int("chapter", 1, "с какой главы начать новую игру")
	seed := flag.Int64("seed", time.Now().UnixNano(), "зерно случайностей")
	demo := flag.Int("demo", 0, "без правил: столько монстров гонятся за игроками")
	mate := flag.Bool("mate", false, "кто играет один, получает напарника; придёт живой — напарник уступит")
	quiet := flag.Bool("quiet", false, "для разработки: только localhost, без Tailscale и экрана, журнал сюда же")
	own := flag.String("personal", personal.Path(), "личный файл владельца, права 600; нет его — пустая заготовка")
	lang := flag.String("lang", "uk", "язык экрана: uk или ru")
	clean := flag.Bool("clean", false, "убрать за упавшей игрой её запись в tailscale serve и выйти")
	version := flag.Bool("version", false, "какая это сборка")
	flag.Parse()
	debug.SetGCPercent(50) // small heap, memory matters more than processor here
	debug.SetMemoryLimit(48 << 20)
	log.SetFlags(log.Ltime)
	files := web.Files()
	if *dir != "" {
		files = tree{os.DirFS(*dir), os.DirFS(filepath.Join(*dir, "dist"))}
	}
	if *version {
		fmt.Println(stamp, host.ReadPacked(files).Build)
		return
	}
	scr := newScreen(*lang, *quiet)
	_, port, err := net.SplitHostPort(*addr)
	local, err2 := strconv.Atoi(port)
	if err != nil || err2 != nil {
		scr.fail("start", *addr)
	}

	if err := os.MkdirAll(filepath.Dir(*save), 0o755); err != nil {
		scr.fail("start", err)
	}
	unlock, err := lock(*save + ".lock")
	if errors.Is(err, errRunning) {
		scr.fail("running")
	} else if err != nil {
		scr.fail("start", err)
	}
	defer unlock()
	ts := tailnet.New(*save + ".serve")
	if *clean {
		if err := tidy(ts); err != nil {
			scr.fail("start", err)
		}
		return
	}
	if !*quiet {
		if f := journal(filepath.Join(filepath.Dir(*save), "log.txt")); f != nil {
			log.SetOutput(f)
			_ = debug.SetCrashOutput(f, debug.CrashOptions{})
		}
	}
	log.Printf("build %s, pid %d", stamp, os.Getpid())

	if *fresh {
		if err := os.Rename(*save, *save+time.Now().Format(".2006-01-02-150405")); err != nil && !errors.Is(err, os.ErrNotExist) {
			scr.fail("start", err)
		}
		_ = os.Remove(*save + ".bak")
	}
	if *chapter != 1 {
		if err := playable(files, *chapter); err != nil {
			scr.fail("start", err)
		}
		for _, f := range []string{*save, *save + ".bak"} {
			if _, err := os.Stat(f); err == nil {
				scr.fail("start", errors.New("игра уже начата, а -chapter только для новой: добавь -new"))
			}
		}
	}
	private := &personal.File{Path: *own, Stub: files}
	rules := newRules(*mate, private)
	if *demo > 0 {
		rules = &game.Demo{Monsters: *demo}
	}
	g, err := game.New(files, rules, *seed, *save)
	if err != nil {
		scr.fail("start", err)
	}
	if *chapter != 1 {
		g.Travel(uint8(*chapter))
		if err := g.Advance(); err != nil {
			scr.fail("start", err)
		}
	}
	if f, err := files.Open("index.html"); err == nil {
		f.Close()
	} else if !*quiet {
		scr.fail("empty")
	}
	l, err := host.Listen(local)
	if err != nil {
		if errors.Is(err, syscall.EADDRINUSE) {
			scr.fail("ports", local)
		}
		scr.fail("start", err)
	}
	local = l.Addr().(*net.TCPAddr).Port
	log.Printf("http://127.0.0.1:%d", local)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer stop()
	signal.Ignore(syscall.SIGTSTP) // Ctrl+Z would freeze both players
	st := &station{ts: ts, scr: scr, local: local, https: *https}
	door := &host.Server{Game: g, Files: files, Name: st.name, Personal: private}
	var wg sync.WaitGroup
	if !*quiet {
		host.Awake()
		scr.open()
		door.Seen = st.seen
		wg.Go(func() { st.run(ctx) })
	}
	srv := &http.Server{Handler: door, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute, ErrorLog: log.Default()}
	go func() {
		if err := srv.Serve(l); !errors.Is(err, http.ErrServerClosed) {
			log.Print(err)
			stop()
		}
	}()
	err = g.Run(ctx) // it saves at the end
	scr.quit()
	stop()
	_ = srv.Close()
	wg.Wait()
	if !*quiet {
		if err := tidy(ts); err != nil {
			log.Print(err)
			scr.say("untidy")
		}
	}
	if err != nil {
		scr.fail("start", err)
	}
	log.Print("saved")
	scr.say("bye")
}

// tidy takes away our entry of tailscale serve and nobody else's.
func tidy(ts *tailnet.Net) error {
	ctx, done := context.WithTimeout(context.Background(), 5*time.Second)
	defer done()
	return ts.Clean(ctx)
}

func journal(path string) *os.File {
	if st, err := os.Stat(path); err == nil && st.Size() > 1<<20 {
		_ = os.Rename(path, path+".old")
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return nil
	}
	return f
}

var errRunning = errors.New("already running")

// lock lets one game at a time touch a save. The system drops it when the process dies.
func lock(path string) (func(), error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		f.Close()
		if errors.Is(err, syscall.EWOULDBLOCK) {
			return nil, errRunning
		}
		return nil, err
	}
	return func() { f.Close() }, nil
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
