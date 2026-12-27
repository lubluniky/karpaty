# Сервер и сеть

| Где | Что |
| --- | --- |
| `proto/karpaty.txt` | все сообщения. Поменял — подними `version` и `cd server && go run ./cmd/protogen && go test ./internal/proto -run Golden -update` |
| `internal/game` | ядро: 20 тактов в секунду, один поток. Что оно даёт правилам — в `api.go`, поезд и путь — `rail.go`, мир — `world.go` и `docs/world.md`, погоня — `nav.go`, отправка разницы — `snap.go`, сохранение — `save.go` |
| `internal/rules` | сама игра |
| `internal/ws`, `internal/host` | WebSocket, статика, кого пускаем |
| `client/src/net` | клиент сети. Договор — `types.ts`, сглаживание — `smooth.ts`, путь и вагоны — `rail.ts` (близнец `rail.go`, сверяются по `proto/rail.json`) |

**Системы отсчёта.** `frame` 0 — мир, 1–3 — паровоз и вагоны. В мире `y` — высота над землёй, в вагоне — над рельсом. +Z вперёд по ходу, +X влево. В `g.Near`, `g.Sees`, `Dist` всё мировое: `WX`, `WY`, `WZ`.

**Свой герой.** Ходит клиент, сервер проверяет скорость и место. Не поверил — шлёт `Place` с новой `epoch`; ходы со старой `epoch` пропускает. Тащат героя — `g.Lead`, тогда ведёт сервер.

**Проверить руками** (в `server/`):

```
go run ./cmd/karpaty -demo 60 -new -quiet -addr 127.0.0.1:7790   # без правил, Do.throttle трогает поезд
go run ./cmd/karpaty -dir .. -new -chapter 2 -save /tmp/ch2.json   # новая игра сразу с главы 2; без -new поверх сохранения не пустит
go run ./cmd/bot -addr 127.0.0.1:7790 -for 30s                # двое ходят по вагону, КБ/с и /stats
KARPATY=127.0.0.1:7790 node --test ../client/src/net/live.test.ts # два настоящих клиента: езда, прыжок, обрыв; 27 с, только на свежем хосте
go test ./internal/game -run xx -bench Tick60                 # цена такта
```

27.12 на Mini, 60 преследователей и двое игроков: 0,7 % ядра, 19 МБ, 6,3 КБ/с на игрока.
