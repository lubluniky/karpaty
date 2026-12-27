package main

import (
	"fmt"
	"log"
	"os"
	"strings"
	"sync"
	"time"
	"unicode"

	"rsc.io/qr"
)

// Words of the terminal. The owner reads them, not a developer: what happened and what to press.
var words = map[string]map[string]string{
	"uk": {
		"title":      "К І Н Ц Е В А",
		"scan":       "Наведи камеру айпада й айфона або відкрий у Safari:",
		"foot":       "Кришку мака не закривай. Ctrl+C — зберегти й вийти.",
		"changed":    "Адреса змінилась, відскануй ще раз:",
		"same":       "Знову на зв'язку, адреса та сама.",
		"wait":       "Подаю поїзд… Перший раз це до хвилини.",
		"ts_none":    "На цьому маку немає Tailscale, без нього айпад сюди не зайде.\nВстанови з tailscale.com/download і увійди. Я зачекаю.",
		"ts_off":     "Tailscale вимкнено. Натисни його значок угорі праворуч → Connect.\nЯ зачекаю, перезапускати не треба.",
		"ts_certs":   "У Tailscale не ввімкнено https. Відкрий login.tailscale.com/admin/dns,\nунизу «HTTPS Certificates» → Enable. Я зачекаю.",
		"ts_serve":   "Tailscale не показує гру: %v\nПробую ще.",
		"ts_lost":    "Tailscale зник. Гра стоїть і нічого не втрачає, чекаю на нього.",
		"unproven":   "Адреса поки не відповідає. Якщо сторінка не відкриється, зачекай хвилину й онови її.",
		"other_port": "Звичний порт зайнятий, тепер %d. Іконку на екрані «Додому» треба додати заново.",
		"no_devices": "У твоєму Tailscale немає ні айпада, ні айфона. Постав його на обидва з App Store.",
		"one_device": "У Tailscale видно лише один пристрій. Для другого гравця постав Tailscale і йому.",
		"asleep":     "%s не на зв'язку: відкрий на ньому Tailscale й увімкни.",
		"direct":     "%s — напряму, %d мс",
		"silent":     "%s не відповідає: розблокуй його й відкрий Tailscale.",
		"relay":      "%s іде в обхід, через ретранслятор (%s): гра смикатиметься.\nТой самий Wi-Fi, що й у мака? Не гостьовий? Інший VPN вимкнено?\nВимкни й увімкни Tailscale на пристрої. Перевіряю сам кожні пів хвилини.",
		"woke":       "Мак прокинувся, їдемо далі з того самого місця.",
		"moved":      "Мережа змінилась. Адреса гри та сама, сканувати не треба.",
		"in":         "%s у поїзді",
		"out":        "%s: зв'язок зник, місце тримаю",
		"both":       "Обидві лампочки горять. Можна їхати.",
		"hero0":      "Гірчична куртка", "hero1": "Синя куртка",
		"saving":  "Зберігаю…",
		"bye":     "Збережено. До зустрічі.",
		"untidy":  "Не вдалося прибрати адресу в Tailscale. Приберу наступного разу.",
		"running": "Гра вже запущена в іншому вікні. Знайди його, адреса там.",
		"ports":   "Порт %d і дев'ятнадцять наступних зайняті. Перезавантаж мак і спробуй ще.",
		"empty":   "У цьому файлі немає самої гри. Потрібен той, що зібрав tools/host.sh.",
		"start":   "Не вдалося запустити: %v",
	},
	"ru": {
		"title":      "К І Н Ц Е В А",
		"scan":       "Наведи камеру айпада и айфона или открой в Safari:",
		"foot":       "Крышку мака не закрывай. Ctrl+C — сохранить и выйти.",
		"changed":    "Адрес сменился, отсканируй ещё раз:",
		"same":       "Снова на связи, адрес тот же.",
		"wait":       "Подаю поезд… Первый раз это до минуты.",
		"ts_none":    "На этом маке нет Tailscale, без него айпад сюда не зайдёт.\nУстанови с tailscale.com/download и войди. Я подожду.",
		"ts_off":     "Tailscale выключен. Нажми его значок вверху справа → Connect.\nЯ подожду, перезапускать не надо.",
		"ts_certs":   "В Tailscale не включён https. Открой login.tailscale.com/admin/dns,\nвнизу «HTTPS Certificates» → Enable. Я подожду.",
		"ts_serve":   "Tailscale не показывает игру: %v\nПробую ещё.",
		"ts_lost":    "Tailscale пропал. Игра стоит и ничего не теряет, жду его.",
		"unproven":   "Адрес пока не отвечает. Если страница не откроется, подожди минуту и обнови её.",
		"other_port": "Обычный порт занят, теперь %d. Значок на экране «Домой» надо добавить заново.",
		"no_devices": "В твоём Tailscale нет ни айпада, ни айфона. Поставь его на оба из App Store.",
		"one_device": "В Tailscale видно только одно устройство. Для второго игрока поставь Tailscale и ему.",
		"asleep":     "%s не на связи: открой на нём Tailscale и включи.",
		"direct":     "%s — напрямую, %d мс",
		"silent":     "%s не отвечает: разблокируй его и открой Tailscale.",
		"relay":      "%s идёт в обход, через ретранслятор (%s): игра будет дёргаться.\nТот же Wi-Fi, что у мака? Не гостевой? Другой VPN выключен?\nВыключи и включи Tailscale на устройстве. Проверяю сам каждые полминуты.",
		"woke":       "Мак проснулся, едем дальше с того же места.",
		"moved":      "Сеть сменилась. Адрес игры прежний, сканировать не надо.",
		"in":         "%s в поезде",
		"out":        "%s: связь пропала, место держу",
		"both":       "Обе лампочки горят. Можно ехать.",
		"hero0":      "Горчичная куртка", "hero1": "Синяя куртка",
		"saving":  "Сохраняю…",
		"bye":     "Сохранено. До встречи.",
		"untidy":  "Не удалось убрать адрес в Tailscale. Уберу в следующий раз.",
		"running": "Игра уже запущена в другом окне. Найди его, адрес там.",
		"ports":   "Порт %d и девятнадцать следующих заняты. Перезагрузи мак и попробуй ещё.",
		"empty":   "В этом файле нет самой игры. Нужен тот, что собрал tools/host.sh.",
		"start":   "Не удалось запустить: %v",
	},
}

type screen struct {
	w     map[string]string
	quiet bool
	mu    sync.Mutex
	url   string
	on    [2]int // connections of each hero
	shown [2]bool
	names [2]string
	ended bool
}

func newScreen(lang string, quiet bool) *screen {
	w := words[lang]
	if w == nil {
		w = words["uk"]
	}
	return &screen{w: w, quiet: quiet}
}

func (s *screen) open() {
	if st, err := os.Stdout.Stat(); err == nil && st.Mode()&os.ModeCharDevice != 0 {
		fmt.Print("\x1b[8;40;88t\x1b[2J\x1b[H") // room for the code
	}
	fmt.Printf("\n  \x1b[1m%s\x1b[0m\n\n", s.w["title"])
}

// say prints one event: the hour, then the words.
func (s *screen) say(k string, a ...any) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.line(k, a...)
}
func (s *screen) line(k string, a ...any) {
	t := s.w[k]
	if len(a) > 0 {
		t = fmt.Sprintf(t, a...)
	}
	if s.quiet {
		log.Print(t)
		return
	}
	at := time.Now().Format("15:04")
	for i, l := range strings.Split(plain(t, 2000), "\n") {
		if i > 0 {
			at = "     "
		}
		fmt.Printf("  \x1b[2m%s\x1b[0m  %s\n", at, l)
	}
}

// fail says why there will be no game and ends.
func (s *screen) fail(k string, a ...any) {
	if log.Writer() != os.Stderr { // the journal
		log.Printf("failed: %s %v", k, a)
	}
	fmt.Println()
	s.say(k, a...)
	fmt.Println()
	os.Exit(1)
}

func (s *screen) quit() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ended = true
	if !s.quiet {
		fmt.Print("\r") // over the ^C
	}
	s.line("saving")
}

// address shows where to go; the code is drawn again only if it has changed.
func (s *screen) address(url string, first bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if url == s.url {
		s.line("same")
		return
	}
	s.url = url
	k := "scan"
	if !first {
		k = "changed"
	}
	fmt.Printf("\n  %s\n\n    \x1b[1m%s\x1b[0m\n\n", s.w[k], url)
	show(url)
	fmt.Printf("\n  %s\n\n", s.w["foot"])
}

// seen: a page that is reloaded or a phone that blinked is not worth a line.
func (s *screen) seen(name string, hero uint8, here bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	h := hero & 1
	if name = strings.TrimSpace(plain(strings.ReplaceAll(name, "\n", " "), 24)); name != "" {
		s.names[h] = name
	} else if s.names[h] == "" {
		s.names[h] = s.w[fmt.Sprint("hero", h)]
	}
	if !here {
		s.on[h]--
		if s.on[h] == 0 {
			time.AfterFunc(4*time.Second, func() {
				s.mu.Lock()
				defer s.mu.Unlock()
				if s.on[h] == 0 && s.shown[h] && !s.ended {
					s.shown[h] = false
					s.line("out", "○ "+s.names[h])
				}
			})
		}
		return
	}
	s.on[h]++
	if s.shown[h] {
		return
	}
	s.shown[h] = true
	s.line("in", "● "+s.names[h])
	if s.shown[0] && s.shown[1] {
		s.line("both")
	}
}

// plain keeps what others have written from commanding the terminal.
func plain(t string, most int) string {
	n := 0
	return strings.Map(func(r rune) rune {
		if n++; n > most || r != '\n' && !unicode.IsPrint(r) {
			return -1
		}
		return r
	}, t)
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
