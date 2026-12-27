# Текстуры

Держит forge-2-tex. Наборы: `tools/tex/sets.mjs`. Упаковка: `tools/tex/pack.mjs`, на сервере, команда в шапке. Загрузчик: `client/src/engine/textures.ts`, счёт видеопамяти: `client/src/engine/vram.ts`.

## Как взять

```ts
const tx = textures(engine.renderer);
const c = tx.load('ground/color', { owner: 'земля', layers: 7, priority: 10, flat: ['#34382a', …] });
material.uniforms.tGround = c;          // сперва ровный цвет, потом скан: меняется value, шейдер тот же
const b = tx.load('hut/wall', { owner: 'хижина' }).bind(mat, 'map');   // обычный материал
await c.ready;                          // если без неё нельзя начать
c.release();                            // кусок мира ушёл: загрузка отменяется, память освобождается
```

- `priority` можно менять на ходу. Одна и та же карта у двух хозяев грузится один раз.
- Нормаль лежит как x в rgb и y в альфе: в шейдере `texture(t, uv).xw`.
- `?fmt=astc|bc7|etc2|rgba` заставляет распаковать в другой вид, если видеокарта его умеет.
- Кто сколько занял: `textures(engine.renderer).memory.report(engine.world, engine.scene)`. Число целиком — `engine.stats.mb`. Выше 250 МБ раз в полминуты пишет предупреждение.

## Как упаковать и проверить

```sh
# упаковать набор: результат в out/textures, потом скопировать в assets/textures и node tools/tex/pack.mjs --docs
builder run --as forge-2-ИМЯ --cpu 4 --mem 6 --collect out -- 'npm i --no-save --silent sharp@0.34 && node tools/tex/pack.mjs ground --out out/textures'
# сравнить кодировки на своём наборе: числа и лист кропов
builder run --as forge-2-ИМЯ --cpu 4 --mem 6 --collect out -- 'npm i --no-save --silent sharp@0.34 && node tools/tex/compare.mjs ground color out/cmp.png'
# загрузка в Хромиуме и WebKit, обрыв сети, потеря контекста, утечки; по http и не с localhost, как на iPad
builder run --as forge-2-ИМЯ --image mcr.microsoft.com/playwright:v1.66.1-noble --cpu 4 --mem 6 --collect out -- 'npm ci --silent; npm i --no-save --silent playwright@1.66.1; npx vite build --logLevel warn && node tools/tex/check.mjs out'
```

Новый набор: запись в `tools/tex/sets.mjs`, упаковка, `--docs`. Проверка `npm run check` сверяет вес файлов с записанным, источники слоёв и потолки: старт 30 МБ, глава 12 МБ.

