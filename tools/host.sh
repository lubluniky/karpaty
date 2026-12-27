#!/bin/bash
# tools/host.sh — собрать программу-хост для MacBook Air: out/host/kintseva и «Кінцева.command».
# Клиент, сжатие и Go собирает сервер через Builder, на маке остаётся только подпись.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
AS=$(git branch --show-current | tr / - | tr -cd 'a-z0-9-'); AS=${AS:-forge-host}; [[ $AS == *-* ]] || AS=forge-$AS
STAMP="$(git rev-parse --short HEAD)$([ -z "$(git status --porcelain)" ] || echo +)-$(date +%m%d-%H%M)"
# Личное владельца (письмо, снимки) git не видит и на серверы оно не едет. Есть — последний шаг сборки делает этот мак.
OWN=; if [ -z "${NO_PERSONAL:-}" ]; then for d in "$PWD" ~/ensemble-work/karpaty; do [ -f "$d/data/personal.local.json" ] || [ -d "$d/assets/personal" ] || continue; OWN=$d; break; done; fi
OUT=out/host; TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
builder run --as "$AS" --cpu 2 --mem 2 --disk 6 --timeout 15m --wait 30m --boat never --collect kintseva ${OWN:+--collect site.tar} --out "$TMP" -- "set -e; export PATH=\$PATH:/usr/local/go/bin
npm ci --silent --no-audit --no-fund; npx vite build --logLevel warn; node tools/pack.mjs dist server/internal/web/site
cd server; CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags '-s -w -X main.stamp=$STAMP' -o ../kintseva ./cmd/karpaty
${OWN:+tar -cf ../site.tar -C internal/web/site .}"
BIN=$(find "$TMP" -type f -name kintseva); [ -s "$BIN" ] || { echo "сервер не вернул файл"; exit 1; }
if [ -n "$OWN" ]; then # своя папка и свой кэш Go: оба исчезнут вместе с TMP
  mkdir "$TMP/b"; git ls-files -co --exclude-standard server | tar -cf - -T - | tar -x -C "$TMP/b"; tar -xf "$(find "$TMP" -name site.tar)" -C "$TMP/b/server/internal/web/site"
  node tools/personal.mjs "$OWN" "$TMP/b/server/internal/web/site"
  (cd "$TMP/b/server" && GOCACHE="$TMP/cache" CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "-s -w -X main.stamp=$STAMP" -o "$BIN" ./cmd/karpaty)
fi
echo "личный файл: $([ -n "$OWN" ] && echo есть || echo нет)"
rm -rf "$OUT"; mkdir -p "$OUT"; cp "$BIN" "$OUT/kintseva"; cp tools/host.command "$OUT/Кінцева.command"
chmod 755 "$OUT"/*
codesign --force --sign - --identifier local.kintseva "$OUT/kintseva" 2>&1 | grep -v replacing || true
codesign --verify --strict "$OUT/kintseva"
echo "готово: $PWD/$OUT, $(du -h "$OUT/kintseva" | cut -f1 | tr -d ' '), версия $("$OUT/kintseva" -version)"
