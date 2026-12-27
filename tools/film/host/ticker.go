// Для съёмки: такт сервера идёт не от часов, а по зову. Файл подкладывает tools/film/host.sh через go build -overlay, в игре его нет.
package game

import (
	"net/http"
	"os"
	"sync/atomic"
	"time"
)

type filmTicker struct{ C chan time.Time }

func (filmTicker) Stop()               {}
func (filmTicker) Reset(time.Duration) {}

var filmC = make(chan time.Time)

func newFilmTicker(d time.Duration) filmTicker {
	var manual atomic.Bool
	// Пока страницы грузятся, время обычное. Первый зов /tick забирает его себе.
	go func() {
		for !manual.Load() {
			time.Sleep(d)
			select {
			case filmC <- time.Now():
			case <-time.After(d):
			}
		}
	}()
	go func() {
		_ = http.ListenAndServe("127.0.0.1:"+os.Getenv("FILM_TICK"), http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			manual.Store(true)
			was := Look().Ticks
			select {
			case filmC <- time.Now():
			case <-time.After(300 * time.Millisecond):
				http.Error(w, "никого нет", http.StatusServiceUnavailable)
				return
			}
			for i := 0; i < 2000 && Look().Ticks == was; i++ {
				time.Sleep(50 * time.Microsecond)
			}
		}))
	}()
	return filmTicker{filmC}
}
