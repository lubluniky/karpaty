# Karpaty · «Кінцева»

A two-player, first-person survival horror that runs in the browser.

Two friends doze off on a night train through the Carpathians. They wake up in an empty carriage: the train has stopped in the forest, and every clock says 03:33. While the train is moving, the night falls behind. When it stops, they come.

![The cab of the locomotive](docs/look/ok.webp)

**Status:** work in progress. The first commit is from 27 December 2026.

> **Spoilers:** the whole `data` folder and the voice files in `assets/audio/voice` tell the full story, up to the ending. If you want to play, don't open them.

## What is inside

| Folder | What it is |
| --- | --- |
| `client/` | three.js on WebGL 2, TypeScript. The target is a steady 60 fps on an iPad M2 and an iPhone |
| `server/` | the host of the game in Go: one small program with the client inside, for two players |
| `data/` | chapters, items, recipes, dialogue, balance |
| `assets/` | models, textures, sound and the scripts that make them. Licences: [`assets/LICENSES.md`](assets/LICENSES.md) |
| `docs/` | how the client, the world, the fights and the look work |

## Run it

Needs Node 22+ and Go 1.27+.

```sh
npm ci
npm run build
cd server
go run ./cmd/karpaty -dir .. -quiet -mate
```

Then open the address it prints. `-mate` gives you a bot partner if you play alone.

## Check it

```sh
npm run check
```

Types, build, data, client tests, `go vet` and `go test`.
