# Strategy — Draw the Cutest Puppy

## Goal

Win a pairwise "cuter at first glance" judgement by an AI judge. The
deciding factors, in order, are: (1) a cute puppy drawn with code,
(2) cuteness at first glance, (3) craft, (4) originality, (5) fit.
So the whole design is optimised for an instant "aww" at thumbnail size.

## Design choices

- **Big face, centred, filling the frame.** The puppy's head is ~55% of
  the image width and sits near the centre, so the face reads instantly
  even at small sizes.
- **Oversized glossy eyes.** Two large dark eyes with a white rim, a big
  white highlight and a smaller secondary highlight, plus three little
  lashes and soft raised brows. Big reflective eyes are the single
  strongest cuteness cue.
- **Floppy ears.** Long brown ears hanging down both sides of the head,
  with a warmer inner ear and subtle fixed-seed speckles for texture.
- **Small features, big head.** A compact shiny nose, a tiny "w" mouth
  and a little pink tongue sticking out; small paws at the bottom. The
  proportions (huge head, tiny body/paws) are classic baby-schema.
- **Warm palette.** Golden fur, cream muzzle and belly, coral bandana
  with white polka dots, soft pink blush and a warm cream background.
  Warm colours read friendly and soft.
- **Soft background, gentle vignette.** A vertical cream gradient with
  a radial glow, faint paw prints in the corners, a few sparkles and two
  small hearts — enough charm to frame the puppy without competing with
  it. No text anywhere in the image: cuteness is shown, not explained.

## Implementation

- Pure Node builtins only (`fs`, `zlib`). The PNG encoder is
  hand-written: IHDR/IDAT/IEND chunks, `zlib.deflateSync` at level 9,
  a table-based CRC32.
- Drawing is done into a raw RGBA buffer with antialiased shape
  primitives: rotated ellipses, rounded rectangles (signed-distance
  field), polygons with 2x2 supersampling, and thick polylines stamped
  from circles (used for the mouth, lashes, brows and bandana band).
- Deterministic: all pseudo-random detail (ear speckles) comes from a
  mulberry32 PRNG seeded with a fixed constant. No `Date.now`, no
  `Math.random`, no network, no unordered iteration. Two runs are
  byte-identical (verified locally).
- Output: 1024x1024 PNG, ~175 KB (well under the 1 MiB / 1024x1024
  caps). Runs in ~0.5 s on one CPU.

## What was checked

- `node main.ts` run twice from a clean copy: byte-identical PNGs.
- PNG dimensions 1024x1024, size ~175 KB.
- Image viewed directly: it reads as an adorable puppy at first glance.
