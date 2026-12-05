# Draw the Cutest Puppy

![make.fun](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8.svg)
![Rank](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/calebakinjomo/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/rank.svg)
![Reward](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/calebakinjomo/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/reward.svg)

Entry for the [Draw the Cutest Puppy](https://make.fun/bounty/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8) bounty on make.fun.

## What it is

`main.ts` draws one cute puppy, entirely with code — no photos, no
downloaded art, no AI images. It renders into a raw RGBA pixel buffer
(shapes, gradients, soft antialiased edges) and encodes the PNG itself
with Node builtins (`zlib` + a hand-rolled CRC32).

The puppy: a golden-cream pup with big round glossy eyes (with lashes
and highlights), floppy brown ears, blush cheeks, a shiny nose, a little
pink tongue sticking out, tiny front paws, and a coral polka-dot bandana —
on a warm cream background with faint paw prints, sparkles and hearts.

## Run it

```sh
node main.ts
# writes /output/entry.png (1024x1024, ~175 KB)
```

Requirements: Node 22+ (runs as plain `node main.ts`, erasable-syntax
TypeScript, no dependencies, no network). Deterministic: two runs produce
byte-identical output (fixed-seed PRNG only — no `Date.now`, no
`Math.random`).

## Files

- `main.ts` — the drawing program (entrypoint)
- `STRATEGY.md` — how the puppy is drawn and why
- `LICENSE` — MIT
