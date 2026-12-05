// Draw the Cutest Puppy — a pure-code puppy portrait.
//
// Runs as plain `node /bot/main.ts` (Node 22, no network, no npm packages).
// Draws into a raw RGBA buffer with shapes only, then encodes a PNG with
// Node builtins (zlib + a hand-rolled CRC32). Fully deterministic: every
// random-looking detail comes from a fixed-seed PRNG, no Date, no Math.random.
//
// The puppy: a golden-cream pup, big glossy eyes, floppy ears, tiny paws,
// blush cheeks, a little pink tongue and a coral bandana, on a warm cream
// background with soft bokeh, sparkles and a gentle vignette.
import * as fs from "node:fs";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;
const px = Buffer.alloc(W * H * 4);

// ---------------------------------------------------------------- utilities
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
// Fixed-seed PRNG (mulberry32). Deterministic by construction.
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261205);

// Blend one pixel (source-over). r,g,b in 0..255, a in 0..1.
function setPx(x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 4;
  if (a >= 1) {
    px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    return;
  }
  const inv = 1 - a;
  px[i] = Math.round(r * a + px[i] * inv);
  px[i + 1] = Math.round(g * a + px[i + 1] * inv);
  px[i + 2] = Math.round(b * a + px[i + 2] * inv);
  px[i + 3] = 255;
}
type RGB = [number, number, number];
function C(r: number, g: number, b: number): RGB {
  return [r, g, b];
}

// Filled ellipse (optionally rotated) with 1px antialiased edge.
function ellipse(cx: number, cy: number, rx: number, ry: number, col: RGB, alpha: number, rot: number): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const R = Math.max(rx, ry) + 3;
  const x0 = Math.max(0, Math.floor(cx - R));
  const x1 = Math.min(W - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R));
  const y1 = Math.min(H - 1, Math.ceil(cy + R));
  const edgeScale = Math.min(rx, ry);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const d = Math.sqrt((lx / rx) * (lx / rx) + (ly / ry) * (ly / ry));
      const cov = clamp(0.5 + (1 - d) * edgeScale, 0, 1);
      if (cov > 0) setPx(x, y, col[0], col[1], col[2], alpha * cov);
    }
  }
}
function circle(cx: number, cy: number, r: number, col: RGB, alpha: number): void {
  ellipse(cx, cy, r, r, col, alpha, 0);
}

// Rounded rectangle via signed-distance field, 1px AA edge.
function rrect(cx: number, cy: number, hw: number, hh: number, rad: number, col: RGB, alpha: number): void {
  const x0 = Math.max(0, Math.floor(cx - hw - 2));
  const x1 = Math.min(W - 1, Math.ceil(cx + hw + 2));
  const y0 = Math.max(0, Math.floor(cy - hh - 2));
  const y1 = Math.min(H - 1, Math.ceil(cy + hh + 2));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const qx = Math.abs(x + 0.5 - cx) - (hw - rad);
      const qy = Math.abs(y + 0.5 - cy) - (hh - rad);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const d = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - rad;
      const cov = clamp(0.5 - d, 0, 1);
      if (cov > 0) setPx(x, y, col[0], col[1], col[2], alpha * cov);
    }
  }
}

// Filled polygon with 2x2 supersampling (small shapes only: hearts, tufts).
function poly(pts: Array<[number, number]>, col: RGB, alpha: number): void {
  let minX = 1e9;
  let minY = 1e9;
  let maxX = -1e9;
  let maxY = -1e9;
  for (const p of pts) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  const x0 = Math.max(0, Math.floor(minX));
  const x1 = Math.min(W - 1, Math.ceil(maxX));
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(H - 1, Math.ceil(maxY));
  const inside = (sx: number, sy: number): boolean => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0];
      const yi = pts[i][1];
      const xj = pts[j][0];
      const yj = pts[j][1];
      if (yi > sy !== yj > sy && sx < ((xj - xi) * (sy - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let hits = 0;
      if (inside(x + 0.25, y + 0.25)) hits++;
      if (inside(x + 0.75, y + 0.25)) hits++;
      if (inside(x + 0.25, y + 0.75)) hits++;
      if (inside(x + 0.75, y + 0.75)) hits++;
      if (hits > 0) setPx(x, y, col[0], col[1], col[2], (alpha * hits) / 4);
    }
  }
}

// Thick polyline with round caps: stamp circles along the path.
function strokePath(pts: Array<[number, number]>, width: number, col: RGB, alpha: number): void {
  const r = width / 2;
  for (let s = 0; s < pts.length - 1; s++) {
    const ax = pts[s][0];
    const ay = pts[s][1];
    const bx = pts[s + 1][0];
    const by = pts[s + 1][1];
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(len / 1.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      circle(lerp(ax, bx, t), lerp(ay, by, t), r, col, alpha);
    }
  }
}
// Quadratic bezier sampled into a polyline.
function quad(p0: [number, number], p1: [number, number], p2: [number, number], n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

// ---------------------------------------------------------------- palette
const FUR = C(240, 178, 92); // golden fur
const FUR_DARK = C(196, 132, 58); // outline / shading tone
const EAR = C(168, 104, 46); // floppy ear brown
const EAR_IN = C(214, 150, 88); // inner ear
const CREAM = C(251, 227, 176); // muzzle / belly cream
const DARK = C(46, 27, 14); // eyes / nose brown-black
const NOSE = C(58, 35, 24);
const BLUSH = C(245, 163, 163);
const TONGUE = C(242, 140, 160);
const TONGUE_D = C(214, 104, 128);
const BANDANA = C(228, 87, 46);
const WHITE = C(255, 255, 255);

// ---------------------------------------------------------------- background
// Warm vertical gradient + soft radial glow.
for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  const top: RGB = [253, 240, 213];
  const bot: RGB = [248, 217, 168];
  for (let x = 0; x < W; x++) {
    const dx = (x - 512) / 512;
    const dy = (y - 430) / 430;
    const glow = Math.max(0, 1 - (dx * dx + dy * dy) * 0.55);
    const r = lerp(top[0], bot[0], t) + glow * 10;
    const g = lerp(top[1], bot[1], t) + glow * 8;
    const b = lerp(top[2], bot[2], t) + glow * 6;
    const i = (y * W + x) * 4;
    px[i] = clamp(Math.round(r), 0, 255);
    px[i + 1] = clamp(Math.round(g), 0, 255);
    px[i + 2] = clamp(Math.round(b), 0, 255);
    px[i + 3] = 255;
  }
}
// Soft bokeh dots (fixed positions, deterministic).
const bokeh: Array<[number, number, number, number]> = [
  [150, 190, 46, 0.10], [880, 160, 60, 0.09], [905, 700, 40, 0.10],
  [110, 760, 34, 0.09], [840, 880, 52, 0.08], [210, 900, 30, 0.09],
  [700, 120, 26, 0.10], [330, 130, 22, 0.09],
];
for (const b of bokeh) circle(b[0], b[1], b[2], C(255, 244, 214), b[3]);
// Faint paw prints in the corners.
function pawPrint(cx: number, cy: number, s: number, alpha: number): void {
  ellipse(cx, cy + 8 * s, 16 * s, 12 * s, C(190, 140, 90), alpha, 0);
  circle(cx - 15 * s, cy - 6 * s, 6.5 * s, C(190, 140, 90), alpha);
  circle(cx, cy - 12 * s, 6.5 * s, C(190, 140, 90), alpha);
  circle(cx + 15 * s, cy - 6 * s, 6.5 * s, C(190, 140, 90), alpha);
}
pawPrint(120, 130, 1.0, 0.10);
pawPrint(910, 120, 0.9, 0.10);
pawPrint(110, 880, 0.9, 0.10);
pawPrint(915, 880, 1.0, 0.10);
// Little four-point sparkles.
function sparkle(cx: number, cy: number, s: number, alpha: number): void {
  poly([[cx, cy - 16 * s], [cx + 4 * s, cy - 4 * s], [cx + 16 * s, cy], [cx + 4 * s, cy + 4 * s], [cx, cy + 16 * s], [cx - 4 * s, cy + 4 * s], [cx - 16 * s, cy], [cx - 4 * s, cy - 4 * s]], C(255, 250, 225), alpha);
}
sparkle(170, 320, 1.0, 0.75);
sparkle(858, 330, 0.8, 0.7);
sparkle(830, 800, 0.7, 0.6);

// ---------------------------------------------------------------- puppy
// Ground shadow.
ellipse(512, 992, 330, 24, C(120, 80, 40), 0.14, 0);

// Body (sitting), belly patch, paws.
ellipse(512, 838, 296, 168, FUR, 1, 0);
ellipse(512, 838, 296, 168, FUR_DARK, 0.10, 0); // soft shading wash
ellipse(512, 872, 190, 118, CREAM, 1, 0);
// Front paws with toe lines.
ellipse(424, 936, 78, 56, CREAM, 1, 0);
ellipse(600, 936, 78, 56, CREAM, 1, 0);
ellipse(424, 936, 78, 56, FUR_DARK, 0.12, 0);
ellipse(600, 936, 78, 56, FUR_DARK, 0.12, 0);
for (const px0 of [424, 600]) {
  strokePath([[px0 - 24, 912], [px0 - 24, 946]], 5, FUR_DARK, 0.55);
  strokePath([[px0 + 24, 912], [px0 + 24, 946]], 5, FUR_DARK, 0.55);
}

// Floppy ears (drawn before the head so the head overlaps their tops).
// Left ear: dark outline, brown body, warm inner ear.
ellipse(288, 468, 108, 198, FUR_DARK, 1, 0.30);
ellipse(288, 468, 100, 190, EAR, 1, 0.30);
ellipse(300, 500, 58, 128, EAR_IN, 1, 0.30);
// Right ear.
ellipse(736, 468, 108, 198, FUR_DARK, 1, -0.30);
ellipse(736, 468, 100, 190, EAR, 1, -0.30);
ellipse(724, 500, 58, 128, EAR_IN, 1, -0.30);
// Soft fur speckles on the ears (fixed-seed, subtle).
for (let i = 0; i < 420; i++) {
  const side = i % 2 === 0 ? -1 : 1;
  const ex = side < 0 ? 288 : 736;
  const a = rand() * Math.PI * 2;
  const rr = Math.sqrt(rand());
  const sx = ex + Math.cos(a) * rr * 88;
  const sy = 468 + Math.sin(a) * rr * 178;
  // rotate the sample the same way the ear is rotated
  const rot = side < 0 ? 0.30 : -0.30;
  const dx = sx - ex;
  const dy = sy - 468;
  const rx2 = dx * Math.cos(rot) - dy * Math.sin(rot) + ex;
  const ry2 = dx * Math.sin(rot) + dy * Math.cos(rot) + 468;
  const col = rand() < 0.5 ? EAR_IN : FUR_DARK;
  circle(rx2, ry2, 1.6 + rand() * 2.2, col, 0.10);
}

// Head: outline wash, main shape, cheek puffs, forehead tuft.
ellipse(512, 470, 278, 248, FUR_DARK, 1, 0);
ellipse(512, 470, 270, 240, FUR, 1, 0);
circle(332, 556, 74, FUR, 1);
circle(692, 556, 74, FUR, 1);
// Forehead tuft (three little spikes).
poly([[478, 246], [500, 204], [516, 246]], FUR, 1);
poly([[506, 240], [530, 202], [544, 244]], FUR, 1);
poly([[452, 252], [468, 214], [486, 250]], FUR, 1);
// Soft top-left light on the head.
ellipse(420, 330, 150, 90, WHITE, 0.07, -0.35);

// Muzzle: cream patches and chin.
ellipse(512, 566, 172, 112, CREAM, 1, 0);
ellipse(512, 600, 96, 62, CREAM, 1, 0);

// Blush cheeks: slightly larger and rosier so the pup reads warmer.
ellipse(348, 548, 50, 30, BLUSH, 0.62, -0.12);
ellipse(676, 548, 50, 30, BLUSH, 0.62, 0.12);

// Eyes: big, round, glossy. White rim, dark glossy ball, two highlights.
for (const ex of [400, 624]) {
  circle(ex, 436, 58, C(255, 252, 244), 1);
  circle(ex, 436, 52, DARK, 1);
  circle(ex, 436, 52, C(90, 60, 35), 0.25); // warm iris sheen
  circle(ex - 17, 417, 17, WHITE, 0.95); // main highlight
  circle(ex + 16, 452, 8, WHITE, 0.85); // secondary highlight
  // Lashes: three tiny strokes fanning up-outward.
  const dir = ex < 512 ? -1 : 1;
  strokePath([[ex + dir * 34, 392], [ex + dir * 52, 372]], 6, DARK, 0.9);
  strokePath([[ex + dir * 12, 382], [ex + dir * 20, 358]], 6, DARK, 0.9);
  strokePath([[ex - dir * 14, 384], [ex - dir * 26, 362]], 6, DARK, 0.9);
  // Eyebrow: soft raised arc above the eye.
  strokePath(quad([ex - 44, 356], [ex, 330], [ex + 44, 356], 12), 9, C(214, 150, 88), 0.9);
}

// Nose: rounded triangle with shine.
ellipse(512, 540, 64, 44, NOSE, 1, 0);
circle(482, 524, 26, NOSE, 1);
circle(542, 524, 26, NOSE, 1);
ellipse(494, 526, 16, 10, WHITE, 0.8, -0.4);

// Tongue sticking out, then the little "w" mouth over it.
rrect(512, 616, 38, 48, 30, TONGUE, 1);
strokePath([[512, 596], [512, 648]], 5, TONGUE_D, 0.7);
strokePath(quad([512, 584], [488, 626], [450, 602], 14), 7, NOSE, 1);
strokePath(quad([512, 584], [536, 626], [574, 602], 14), 7, NOSE, 1);

// Bandana: coral band across the neck, knot, tails, white dots.
const bandPts = quad([306, 700], [512, 772], [718, 700], 40);
strokePath(bandPts, 62, BANDANA, 1);
circle(512, 742, 30, BANDANA, 1);
poly([[500, 760], [478, 826], [512, 806]], BANDANA, 1);
poly([[524, 760], [548, 822], [516, 804]], BANDANA, 1);
for (let i = 0; i < bandPts.length; i += 6) {
  const p = bandPts[i];
  circle(p[0], p[1] - 4, 6, WHITE, 0.9);
}

// Small pink heart floating near the puppy's head.
function heart(cx: number, cy: number, s: number, col: RGB, alpha: number): void {
  circle(cx - 11 * s, cy - 6 * s, 12 * s, col, alpha);
  circle(cx + 11 * s, cy - 6 * s, 12 * s, col, alpha);
  poly([[cx - 22 * s, cy - 2 * s], [cx + 22 * s, cy - 2 * s], [cx, cy + 20 * s]], col, alpha);
}
heart(836, 292, 1.0, C(244, 130, 150), 0.9);
heart(140, 640, 0.7, C(244, 130, 150), 0.55);

// ---------------------------------------------------------------- vignette
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = (x - 512) / 512;
    const dy = (y - 512) / 512;
    const d2 = dx * dx + dy * dy;
    if (d2 > 0.55) {
      const f = clamp((d2 - 0.55) / 0.9, 0, 1) * 0.10;
      const i = (y * W + x) * 4;
      px[i] = Math.round(px[i] * (1 - f));
      px[i + 1] = Math.round(px[i + 1] * (1 - f));
      px[i + 2] = Math.round(px[i + 2] * (1 - f));
    }
  }
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: Array<number> = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE.push(c >>> 0);
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;
const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0; // filter: none
  px.copy(raw, y * (1 + W * 4) + 1, y * W * 4, (y + 1) * W * 4);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pngChunk("IHDR", ihdr),
  pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
  pngChunk("IEND", Buffer.alloc(0)),
]);
fs.mkdirSync("/output", { recursive: true });
fs.writeFileSync("/output/entry.png", png);
