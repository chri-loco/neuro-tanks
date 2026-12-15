# The README animation

`pnpm gif` records the GIF at the top of the README: the game playing itself, the Warden rule bot
in the player's seat against two evolved networks on Hard (campaign level 3). Nothing is drawn by
hand and no image library is used: the game's own renderer draws every frame in headless Chromium,
and a small encoder written for this project turns them into a GIF.

```mermaid
flowchart LR
    Vite[Vite dev server] --> Page["game page ?demo=3&enemies=hard&capture"]
    Page -->|advance 3 ticks, read canvas| Script[scripts/gif.ts]
    Script --> Encoder[scripts/gif-encoder.ts] --> Gif[(docs/media/demo.gif)]
```

## Recording — `scripts/gif.ts`

`openInBrowser` starts a Vite dev server on a free port (the repository's own `vite.config.ts`),
launches headless Chromium through Playwright (browsers in `PLAYWRIGHT_BROWSERS_PATH`, on this
machine `D:\Cache\ms-playwright`) and opens the game with `?demo=<level>&enemies=<mode>&capture`.
In that mode the page runs no real-time loop (`src/game/demo.ts`): each `advance(ticks, width)`
evaluates `stepScript` in the page, which runs the fixed ticks, scales the canvas to `width` and
returns the pixels as base64.

`record` takes the first frame without advancing (the briefing), then one frame every `--every`
ticks (default 3, so 20 frames per second of game time), and stops `--tail` frames (default 45)
after the level ends, or at `--max-frames` (default 600). `main` encodes the frames with a delay of
`every × 100 / 60` hundredths of a second, so the GIF plays at game speed, writes `--out` (default
`docs/media/demo.gif`) and prints the frame count, the size and how the level ended.

The simulation and the browser's drawing are deterministic: two runs with the same options gave a
byte-identical file (258 frames, 755 KiB). Options: `--level` (1-based), `--enemies`
(`easy`, `medium`, `hard`, `rules`), `--width` (default 480), `--every`, `--max-frames`, `--tail`,
`--out`. Exit code 0 on success, 1 if the browser or the recording fails (the page is closed
either way), 2 on bad arguments.

**Why level 3.** Levels are short (10–13 s with the briefing). On level 7 the Warden pilot wins; on
level 9 it is destroyed by its own bounced shot; on level 3 the two Hard networks corner it and win,
which is what the animation should show.

## Encoding — `scripts/gif-encoder.ts`

- `buildPalette` counts every pixel of every frame in 15-bit buckets (5 bits per channel) and keeps
  the 256 most common, each averaged: one global palette. The game's flat procedural shapes and
  their anti-aliased edges fit in it.
- `indexFrame` maps each pixel to the nearest palette colour, cached per bucket across frames.
- `changedBox`: after the first frame, only the bounding box of the pixels that changed is stored,
  drawn over the previous frame (disposal "do not dispose"); an unchanged frame lengthens the
  previous delay instead. The static arena is stored once.
- `lzw` compresses indices with GIF's variable-length codes (9 to 12 bits, minimum code size 8),
  emitting a clear code when the 4096-entry table is full.
- `encodeGif` writes GIF89a with the global palette, a NETSCAPE2.0 block that loops forever, and
  per image a graphic control extension (delay) and the LZW data in 255-byte sub-blocks.

The test decodes what the encoder writes with an independent LZW decoder (including inputs that
fill the table and force a clear) and checks frames, boxes, delays and palette colours. A second
test opens the real game in headless Chromium, so CI installs `chromium-headless-shell`.
