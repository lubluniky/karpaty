#!/bin/bash
# tools/host.sh — собрать программу-хост для MacBook Air: out/host/kintseva и «Кінцева.command».
# Клиент, сжатие и Go собирает сервер через Builder, на маке остаётся только подпись.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
AS=$(git branch --show-current | tr / - | tr -cd 'a-z0-9-'); AS=${AS:-kintseva-host}; [[ $AS == *-* ]] || AS=kintseva-$AS
STAMP="$(git rev-parse --short HEAD)$([ -z "$(git status --porcelain)" ] || echo +)-$(date +%m%d-%H%M)"
OUT=out/host; TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
builder run --as "$AS" --cpu 2 --mem 2 --disk 6 --timeout 15m --wait 30m --boat never --collect kintseva --out "$TMP" -- "set -e; export PATH=\$PATH:/usr/local/go/bin
npm ci --silent --no-audit --no-fund; npx vite build --logLevel warn; node tools/pack.mjs dist server/internal/web/site
cd server; CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags '-s -w -X main.stamp=$STAMP' -o ../kintseva ./cmd/karpaty"
BIN=$(find "$TMP" -type f -name kintseva); [ -s "$BIN" ] || { echo "сервер не вернул файл"; exit 1; }
rm -rf "$OUT"; mkdir -p "$OUT"; cp "$BIN" "$OUT/kintseva"; cp tools/host.command "$OUT/Кінцева.command"
chmod 755 "$OUT"/*
codesign --force --sign - --identifier local.kintseva "$OUT/kintseva" 2>&1 | grep -v replacing || true
codesign --verify --strict "$OUT/kintseva"
echo "готово: $PWD/$OUT, $(du -h "$OUT/kintseva" | cut -f1 | tr -d ' '), версия $("$OUT/kintseva" -version)"
