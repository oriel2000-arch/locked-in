// LOCKED IN — signal study. One London tower that forms out of noise as the signal rises and dissolves back as it falls.
// The tower exists only as marks: dithered window cells, crosses at the structural nodes, broken dashes along the
// frame, railings, a lit stair seen through a slot. Each mark has a home in the tower and a drifting place in the
// noise; signal strength decides, mark by mark, which one it's nearer. Darkness moves across the building in large
// slow patches, so whole sections fall away. The frame is ordered-dithered in sodium on black.
import * as THREE from 'three';
import { createLCD, toLCD, measure, CELL } from './lcd.js';
import { EffectComposer } from './vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from './vendor/three/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from './vendor/three/jsm/postprocessing/UnrealBloomPass.js';

THREE.ColorManagement.enabled = true;

/* ---------------- palette: amber on black. deep amber and sodium orange carry the light ---------------- */
const P = { slate: '#0F1626', haze: '#4E3A33', dim: '#B4581C', sodium: '#FF7A1A', deep: '#C0611C', amber: '#FF9A3A', brown: '#8A4416', red: '#D2402E', pink: '#B8455E', tv: '#4F74C8', beacon: '#FF3026' };
const C = k => new THREE.Color(P[k]);

let seed = 2211995;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (i, j) => (BAYER[(i & 3) + (j & 3) * 4] + 0.5) / 16;

/* ---------------- controls (temporary, for development) ---------------- */
const ctl = { auto: false, density: 1, size: 1, eq: 1, camera: 1, neg: 0.56, dither: 0.9, cell: 1.5, react: 2.5 };

/* ---------------- renderer ---------------- */
const host = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputEncoding = THREE.LinearEncoding;
renderer.setClearColor(0x000000, 1);
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const FOV = 42;
const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 3000);

/* =====================================================================
   MARKS
   kind: 0 lit window cell, 1 window trim, 2 slab line, 3 column/edge/node, 4 concrete (dithered wash), 5 stair light,
         6 roof/mast, 7 lamp, 8 low-rise, 9 dust, 10 survey grid, 11 railing, 12 far city
   mark: 0 dot, 1 cross, 2 dash (oriented along dir), 3 cell (square), 4 diagonal cross
   ===================================================================== */
const MK = { dot: 0, cross: 1, dash: 2, cell: 3, x: 4 };
const home = [], colr = [], attr = [], winId = [], mark = [], extra = [], towerIx = [];
let curWin = 0, curTower = 0, THR_SHIFT = 0, TAG = 0;   // TAG marks lamp light: 2 a lamp head, 3 its pool
function pt(x, y, z, c, kind, bright, ord, m = MK.dot, dir = [0, 0, 0], size = 0.2, cell = rnd()) {
  home.push(x, y, z); colr.push(c.r, c.g, c.b);
  attr.push(Math.min(0.98, ord[0] + rnd() * (ord[1] - ord[0]) + THR_SHIFT), rnd() * 6.283, kind, bright);
  winId.push(kind === 0 ? curWin : TAG || rnd()); mark.push(m, dir[0], dir[1], dir[2]); extra.push(cell, size); towerIx.push(curTower);
}
// formation order: the beacon and the lit flats first, then the stair, the grid; the concrete last.
// Dissolution runs in reverse, so the frame goes first and a few lit windows linger.
const ORDER = { beacon: [0.06, 0.1], lit: [0.16, 0.55], stair: [0.22, 0.55], lamp: [0.2, 0.5], far: [0.15, 0.6], survey: [0.1, 0.45], rail: [0.45, 0.8], trim: [0.45, 0.8], slab: [0.5, 0.85], edge: [0.5, 0.85], mass: [0.6, 0.95], roof: [0.55, 0.9], low: [0.35, 0.8] };
const dim = C('dim');

/* ---------------- geometry helpers ---------------- */
// a face of a box: centre at ground, u runs along it, n points out
function box(cx, cz, w, d) {
  return [
    { c: [cx, 0, cz + d / 2], u: [1, 0, 0], n: [0, 0, 1], len: w, name: 'front' },
    { c: [cx + w / 2, 0, cz], u: [0, 0, -1], n: [1, 0, 0], len: d, name: 'right' },
    { c: [cx, 0, cz - d / 2], u: [-1, 0, 0], n: [0, 0, -1], len: w, name: 'back' },
    { c: [cx - w / 2, 0, cz], u: [0, 0, 1], n: [-1, 0, 0], len: d, name: 'left' },
  ];
}
const at = (F, u, y, o = 0) => [F.c[0] + F.u[0] * u + F.n[0] * o, y, F.c[2] + F.u[2] * u + F.n[2] * o];
// a broken line of dashes: runs of marks with gaps, so the frame reads as fragments of a grid
function fragH(F, u0, u1, y, o, kind, bright, ord, size = 0.9, keep = 0.62) {
  let u = u0, on = rnd() < keep;
  while (u < u1) { const run = 1 + Math.floor(rnd() * 5); for (let k = 0; k < run && u < u1; k++, u += size * 1.15) if (on) pt(...at(F, u + size / 2, y, o), dim, kind, bright * (0.7 + rnd() * 0.6), ord, MK.dash, F.u, size); on = rnd() < keep; }
}
function fragV(F, u, y0, y1, o, kind, bright, ord, size = 0.9, keep = 0.6) {
  let y = y0, on = rnd() < keep;
  while (y < y1) { const run = 1 + Math.floor(rnd() * 5); for (let k = 0; k < run && y < y1; k++, y += size * 1.15) if (on) pt(...at(F, u, y + size / 2, o), dim, kind, bright * (0.7 + rnd() * 0.6), ord, MK.dash, [0, 1, 0], size); on = rnd() < keep; }
}
// light colours for flats: deep amber and sodium orange dominate; red curtains, the odd pink lampshade, a few TVs
const WIN = [C('deep'), C('sodium'), C('amber'), C('brown'), C('red'), C('pink'), C('tv')];
let SITE_TV = 0;
function pickCol() { if (SITE_TV && rnd() < SITE_TV) return WIN[6]; const r = rnd(); return WIN[r < 0.38 ? 0 : r < 0.70 ? 1 : r < 0.76 ? 2 : r < 0.88 ? 3 : r < 0.93 ? 4 : r < 0.95 ? 5 : 6]; }
// a window: a recessed field of cells, lit by ordered dither (brightness decides how many cells are on)
function windowAt(F, uc, y0, w, h, recess, pLit, opt = {}) {
  const lit = rnd() < pLit;
  const nx = Math.max(2, Math.round(w / 0.2)), ny = Math.max(2, Math.round(h / 0.2));
  if (lit) {
    curWin = rnd();
    const col = opt.col || pickCol();
    const b = (opt.b0 ?? 0.18) + Math.pow(rnd(), 1.6) * (opt.b1 ?? 0.6);
    const drawn = rnd() < 0.35, mull = rnd() < 0.55 ? Math.floor(nx / 2) : -1, tran = rnd() < 0.5 ? Math.floor(ny * 0.72) : -1;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      if (i === mull || j === tran) continue;                      // glazing bars: a mullion, a top-hung fanlight
      const fx = (i + 0.5) / nx;
      const shape = drawn ? 0.8 : 0.5 + 0.5 * Math.sin(fx * Math.PI);  // open curtains glow in the middle
      pt(...at(F, uc - w / 2 + (i + 0.5) * w / nx, y0 + (j + 0.5) * h / ny, -recess), col, 0, b * shape, ORDER.lit, MK.cell, [0, 0, 0], 0.14, bay(i, j));
    }
    // a concrete sill catches a little of the light
    for (let u = -w / 2; u < w / 2; u += 0.7) pt(...at(F, uc + u + 0.35, y0 - 0.08, 0.12), dim, 1, 0.06, ORDER.trim, MK.dash, F.u, 0.6);
  } else if (rnd() < 0.4) {
    // dark flats leave only the corners of the opening
    pt(...at(F, uc - w / 2, y0 + h, -recess * 0.5), dim, 1, 0.05, ORDER.trim, MK.cross, [0, 0, 0], 0.35);
    pt(...at(F, uc + w / 2, y0 + h, -recess * 0.5), dim, 1, 0.05, ORDER.trim, MK.cross, [0, 0, 0], 0.35);
  }
}
// concrete as dither: a regular grid of dots, kept where an ordered threshold says the wash of light reaches
function wash(F, u0, u1, y0, y1, o, f, skip) {
  for (let i = 0, u = u0; u < u1; u += 0.55, i++) for (let j = 0, y = y0; y < y1; y += 0.55, j++) {
    if (skip && skip(u, y)) continue;
    if (bay(i, j) < f(u, y)) pt(...at(F, u, y, o), C('dim'), 4, 0.07, ORDER.mass, MK.dot, [0, 0, 0], 0.09);
  }
}

/* ---------------- low-rise: a deck-access block and a terrace, suggested by windows and a broken roofline ---------------- */
function lowRise(x0, z0, len, floors, ax, pLit) {
  const F = ax ? { c: [x0 + len / 2, 0, z0], u: [1, 0, 0], n: [0, 0, 1] } : { c: [x0, 0, z0 + len / 2], u: [0, 0, 1], n: [1, 0, 0] };
  for (let f = 0; f < floors; f++) for (let c = 0; c < len / 3.2; c++) {
    const u = -len / 2 + c * 3.2 + 1.6, y = 1.0 + f * 2.8;
    if (rnd() < pLit) { curWin = rnd(); const col = pickCol(), b = 0.1 + Math.pow(rnd(), 1.5) * 0.3;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) if (i !== 4 && j !== 4 && bay(i, j) < 0.25 + b * 1.2) pt(...at(F, u - 0.8 + i * 0.2, y + j * 0.2, 0), col, 8, b, ORDER.low, MK.cell, [0, 0, 0], 0.14, bay(i, j)); }
  }
  fragH(F, -len / 2, len / 2, floors * 2.8 + 0.6, 0, 8, 0.07, ORDER.low, 0.9, 0.55);
}
/* =====================================================================
   THE BLOCK: a 1960s London slab of maisonettes, 24 storeys over an open undercroft,
   with a detached service tower joined by bridges every third floor
   ===================================================================== */
const FH = 2.75, BASE = 5.5;
const lampWash = (u, y) => 0.55 * Math.exp(-y / 13) + 0.06;            // sodium from the street, fading up the wall
// one estate: the block, its lamps, its low-rise neighbours, its survey grid. Built in local space, then placed.
function slabType(P) {
const TW = P.TW, TD = P.TD, FLOORS = P.FLOORS, TH = BASE + FLOORS * FH, L = P.lit;
const SX = TW / 2 + 9.5, SW = 7, SD = 7, SH = TH + 6;                 // service tower, when there is one
const slab = box(0, 0, TW, TD);

slab.forEach(F => {
  const isFront = F.name === 'front', isBack = F.name === 'back', gable = !isFront && !isBack;
  const bays = isFront || isBack ? Math.round(F.len / 3) : Math.max(3, Math.round(F.len / 3.5)), bw = F.len / bays;
  // the undercroft: pilotis set back under the first floor, a lit entrance on the front
  if (!gable) for (let c = 0; c <= bays; c += 2) fragV(F, -F.len / 2 + c * bw, 0, BASE, -2.2, 3, 0.09, ORDER.edge, 0.9, 0.75);
  if (isFront) {
    curWin = rnd();
    for (let i = 0; i < 28; i++) for (let j = 0; j < 13; j++) if (bay(i, j) < 0.55) pt(...at(F, -2.8 + i * 0.2, 0.3 + j * 0.2, -2.6), C('amber'), 0, 0.38, ORDER.lit, MK.cell, [0, 0, 0], 0.14, bay(i, j));
  }
  for (let f = 0; f < FLOORS; f++) {
    const y0 = BASE + f * FH;
    if (isFront) for (let c = 0; c < bays; c++) {
      const uc = -F.len / 2 + (c + 0.5) * bw, grp = Math.floor(c / 2);
      // maisonettes: balconies stack on alternate floors, shifted between pairs of bays
      const balcony = (f + grp) % 2 === 0 && rnd() < P.balc;
      if (balcony) {
        windowAt(F, uc, y0 + 0.15, 2.4, 2.1, 0.55, 0.34 * L);            // french window behind the balcony
        const o = 1.35;
        fragH(F, uc - bw / 2 + 0.1, uc + bw / 2 - 0.2, y0, o, 2, 0.12, ORDER.rail, 0.7, 0.8);      // balcony slab edge
        for (let u = uc - bw / 2 + 0.2; u < uc + bw / 2 - 0.1; u += 0.24) if (rnd() < 0.85) pt(...at(F, u, y0 + 0.55, o), dim, 11, 0.07 + rnd() * 0.04, ORDER.rail, MK.dash, [0, 1, 0], 1.0);  // railings
        for (let k = 0; k < 3; k++) pt(...at(F, uc - bw / 2 + 0.1, y0 + 0.55, o * (k + 0.5) / 3), dim, 11, 0.06, ORDER.rail, MK.dash, F.n, 0.5);
      } else windowAt(F, uc, y0 + 0.85, 2.2, 1.4, 0.35, 0.3 * L);
    }
    if (isBack) {
      if (f % 3 === 1) for (let c = 0; c < bays; c++) {             // access deck: a long corridor of glazing, dimly lit
        windowAt(F, -F.len / 2 + (c + 0.5) * bw, y0 + 0.9, 2.8, 1.0, 0.3, 0.62 * L, { col: rnd() < 0.7 ? C('deep') : C('brown'), b0: 0.16, b1: 0.25 });
      } else for (let c = 0; c < bays; c++) windowAt(F, -F.len / 2 + (c + 0.5) * bw, y0 + 1.1, 1.2, 1.0, 0.3, 0.28 * L);
    }
    if (F.name === 'left') windowAt(F, 3, y0 + 1.2, 0.6, 0.9, 0.25, 0.25);   // a single stack of bathroom windows
  }
  // the frame: floor slabs and fins, broken into fragments, with a cross wherever they meet
  for (let f = 0; f <= FLOORS; f++) fragH(F, -F.len / 2, F.len / 2, BASE + f * FH, 0.15, 2, gable ? 0.06 : 0.075, ORDER.slab, 0.9, gable ? 0.3 : 0.5);
  for (let c = 0; c <= bays; c++) fragV(F, -F.len / 2 + c * bw, BASE, TH, 0.2, 3, 0.06, ORDER.edge, 0.9, 0.42);
  if (!gable) for (let f = 0; f <= FLOORS; f++) for (let c = 0; c <= bays; c++) if (rnd() < 0.5) pt(...at(F, -F.len / 2 + c * bw, BASE + f * FH, 0.25), dim, 3, 0.11, ORDER.edge, MK.cross, [0, 0, 0], 0.6);
  // the corner: a strong vertical
  fragV(F, -F.len / 2, 0, TH + 1, 0.3, 5, 0.17, ORDER.edge, 0.9, 0.95);
  // concrete: the blank gables take the full sodium wash; the long faces only between window rows
  const skip = gable ? null : (u, y) => { const r = (y - BASE) % FH; return y > BASE && r > 0.7 && r < 2.35 && Math.abs(((u + F.len / 2) % bw) - bw / 2) < bw / 2 - 0.3; };
  wash(F, -F.len / 2, F.len / 2, BASE, TH, 0, gable ? (u, y) => 0.7 * Math.exp(-y / 20) + 0.05 : lampWash, skip);
});
// roof: broken parapet, lift motor room, TV aerials
slab.forEach(F => fragH(F, -F.len / 2, F.len / 2, TH + 1, 0, 5, 0.12, ORDER.roof, 0.9, 0.9));
box(-TW / 6, 0, 6, 5).forEach(F => { fragH(F, -F.len / 2, F.len / 2, TH + 3.6, 0, 6, 0.07, ORDER.roof, 0.8, 0.6); fragV(F, -F.len / 2, TH, TH + 3.6, 0, 6, 0.07, ORDER.roof, 0.8, 0.8); });
for (let i = 0; i < Math.floor(TW / 4.5); i++) { const x = -TW / 2 + 2 + i * 4 + rnd() * 2, z = -4 + rnd() * 8, hh = 1.5 + rnd() * 2;
  fragV({ c: [x, 0, z], u: [1, 0, 0], n: [0, 0, 1] }, 0, TH, TH + hh, 0, 6, 0.08, ORDER.roof, 0.6, 1);
  pt(x, TH + hh, z, dim, 6, 0.1, ORDER.roof, MK.cross, [0, 0, 0], 0.9); }

/* ---------------- the service tower: stairs seen through a full-height slot, a plant room head ---------------- */
let beacon = [TW / 4, TH + 8, 0], mid = 0;
if (P.svc) {
mid = (SX + SW / 2 - TW / 2) / 2;
const svc = box(SX, 0, SW, SD);
svc.forEach(F => {
  fragV(F, -F.len / 2, 0, SH - 4, 0.2, 5, 0.15, ORDER.edge, 0.9, 0.92);
  wash(F, -F.len / 2, F.len / 2, 0, SH - 4, 0, (u, y) => 0.6 * Math.exp(-y / 18) + 0.05, F.name === 'front' ? (u) => Math.abs(u) < 1.2 : null);
  if (F.name === 'front') {
    for (const u of [-1.05, 1.05]) fragV(F, u, 1, SH - 5, 0.1, 3, 0.12, ORDER.edge, 0.9, 0.85);
    // the stair: a flight up to each half-landing and back, a zigzag of light; some landings' lamps are out
    for (let f = 0; f < FLOORS + 1; f++) for (let half = 0; half < 2; half++) {
      const yb = BASE + f * FH + half * FH / 2, on = rnd() < 0.72, br = on ? 0.22 + rnd() * 0.3 : 0.02;
      const col = rnd() < 0.8 ? C('sodium') : C('amber');
      for (let k = 0; k <= 14; k++) { const t = k / 14, u = (half ? 0.8 - 1.6 * t : -0.8 + 1.6 * t); pt(...at(F, u, yb + t * FH / 2, -1.2), col, 5, br, ORDER.stair, MK.cell, [0, 0, 0], 0.16); }
      for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) if (on && bay(i, j) < 0.7) pt(...at(F, -0.8 + i * 0.2, yb + FH / 2 + 0.1 + j * 0.2, -0.8), col, 5, br * 0.8, ORDER.stair, MK.cell, [0, 0, 0], 0.14);
    }
  }
});
box(SX, 0, SW + 2.4, SD + 2.4).forEach(F => {                       // the head is wider than the shaft
  for (const y of [SH - 4, SH]) fragH(F, -F.len / 2, F.len / 2, y, 0, 6, 0.11, ORDER.roof, 0.9, 0.8);
  if (F.name === 'front' || F.name === 'left') windowAt(F, -1.5, SH - 2.8, 3.2, 0.5, 0.2, 0.8, { col: C('deep'), b0: 0.2, b1: 0.2 });
});
for (let y = SH; y < SH + 7; y += 1.0) pt(SX, y + 0.5, 0, dim, 6, 0.1, ORDER.roof, MK.dash, [0, 1, 0], 0.9);
beacon = [SX, SH + 7.4, 0];
// bridges to the slab every third floor
for (let f = 1; f < FLOORS; f += 3) {
  const y = BASE + f * FH, Fb = { c: [(TW / 2 + SX - SW / 2) / 2, 0, 1.3], u: [1, 0, 0], n: [0, 0, 1] }, len = SX - SW / 2 - TW / 2;
  for (const yy of [y, y + 2.5]) fragH(Fb, -len / 2, len / 2, yy, 0, 2, 0.12, ORDER.slab, 0.8, 0.85);
  windowAt(Fb, 0, y + 0.8, len - 0.6, 1.0, 0.1, 0.55, { col: C('deep'), b0: 0.15, b1: 0.2 });
}
} else {
  // no service tower: a mast and its light on the roof instead
  for (let y = TH; y < TH + 8; y += 1.0) pt(TW / 4, y + 0.5, 0, dim, 6, 0.1, ORDER.roof, MK.dash, [0, 1, 0], 0.9);
}
return { beacon, mid, TH, W: TW + 16 };
}

/* ---------------- shared pieces for the estates ---------------- */
// railings: a comb of short verticals along a face
function rail(F, u0, u1, y, o, step = 0.24, keep = 0.85) { for (let u = u0; u < u1; u += step) if (rnd() < keep) pt(...at(F, u, y + 0.55, o), dim, 11, 0.07 + rnd() * 0.04, ORDER.rail, MK.dash, [0, 1, 0], 1.0); }
// a solid concrete parapet: its two edges and a faint dither between
function parapet(F, u0, u1, y, o, h = 1.0, fill = 0.25, o2 = {}) {
  fragH(F, u0, u1, y + h, o, 11, o2.top ?? 0.11, ORDER.rail, 0.8, 0.85);
  fragH(F, u0, u1, y, o, 11, 0.08, ORDER.rail, 0.8, 0.6);
  for (let i = 0, u = u0; u < u1; u += 0.4, i++) for (let j = 0; j < 2; j++) if (bay(i, j) < fill) pt(...at(F, u, y + 0.3 + j * 0.4, o), dim, 11, 0.06, ORDER.rail, MK.dot, [0, 0, 0], 0.09);
}
// a glazed balcony front: a sparse dither of cells, glass catching the street light
function glassFront(F, u0, u1, y, o) {
  fragH(F, u0, u1, y + 1.0, o, 11, 0.1, ORDER.rail, 0.7, 0.9);
  for (let i = 0, u = u0 + 0.1; u < u1; u += 0.2, i++) for (let j = 0; j < 5; j++) if (bay(i, j) < 0.3) pt(...at(F, u, y + 0.1 + j * 0.2, o), C('dim'), 11, 0.07, ORDER.rail, MK.cell, [0, 0, 0], 0.1);
}
// the structure of a face: floor lines, fins, crosses at the joints, a strong corner
function frameGrid(F, y0, y1, fh, bays, o = {}) {
  const bw = F.len / bays;
  for (let y = y0; y <= y1 + 0.01; y += fh) fragH(F, -F.len / 2, F.len / 2, y, 0.15, 2, o.sb ?? 0.075, ORDER.slab, 0.9, o.sk ?? 0.5);
  for (let c = 0; c <= bays; c++) fragV(F, -F.len / 2 + c * bw, y0, y1, 0.2, 3, o.fb ?? 0.06, ORDER.edge, 0.9, o.fk ?? 0.42);
  if (o.nodes) for (let y = y0; y <= y1 + 0.01; y += fh) for (let c = 0; c <= bays; c++) if (rnd() < o.nodes) pt(...at(F, -F.len / 2 + c * bw, y, 0.25), dim, 3, 0.11, ORDER.edge, MK.cross, [0, 0, 0], 0.6);
  fragV(F, -F.len / 2, o.corner0 ?? 0, y1 + 1, 0.3, 5, 0.17, ORDER.edge, 0.9, 0.95);   // the corner, firm enough to hold the silhouette
}
const washUp = (k = 0.55, fall = 13, base = 0.06) => (u, y) => k * Math.exp(-y / fall) + base;
const bandSkip = (B, fh) => (u, y) => { const r = (y - B) % fh; return y > B && r > 0.75 && r < 2.25; };
function roofline(faces, y) { faces.forEach(F => fragH(F, -F.len / 2, F.len / 2, y, 0, 5, 0.12, ORDER.roof, 0.9, 0.9)); }
function plant(cx, cz, w, d, y, h) { box(cx, cz, w, d).forEach(F => { fragH(F, -F.len / 2, F.len / 2, y + h, 0, 6, 0.08, ORDER.roof, 0.8, 0.7); fragV(F, -F.len / 2, y, y + h, 0, 6, 0.08, ORDER.roof, 0.8, 0.8); }); }
function mast(x, z, y, h) { for (let k = 0; k < h; k++) pt(x, y + k + 0.5, z, dim, 6, 0.1, ORDER.roof, MK.dash, [0, 1, 0], 0.9); }
const FACE = (cx, cz, nx, nz) => ({ c: [cx, 0, cz], u: [-nz, 0, nx], n: [nx, 0, nz] });
const TYPES = {};

/* 1. The everyday point block: sixteen storeys, a panel grid, a recessed balcony stack wrapping one corner, a plant room on top */
TYPES.point = P => {
  const W = 20, D = 18, N = 16, B = 3.2, TH = B + N * FH, faces = box(0, 0, W, D);
  faces.forEach(F => {
    const front = F.name === 'front', right = F.name === 'right', back = F.name === 'back';
    const bays = Math.round(F.len / 3.3), bw = F.len / bays;
    for (let f = 0; f < N; f++) {
      const y0 = B + f * FH;
      for (let c = 0; c < bays; c++) {
        const uc = -F.len / 2 + (c + 0.5) * bw;
        if ((front && c === bays - 1) || (right && c === 0)) {      // the corner loggias: deep, dark, railed at the face
          windowAt(F, uc, y0 + 0.15, bw - 0.6, 2.1, 1.6, 0.4 * P.lit);
          rail(F, uc - bw / 2 + 0.1, uc + bw / 2 - 0.1, y0, 0.05);
          fragH(F, uc - bw / 2, uc + bw / 2, y0, 0.05, 2, 0.1, ORDER.rail, 0.7, 0.85);
        } else if (back && c === Math.floor(bays / 2)) windowAt(F, uc, y0 + FH / 2 + 0.3, 0.7, 0.9, 0.2, 0.55, { col: C('sodium'), b0: 0.2, b1: 0.25 });  // the stair, at the half-landings
        else windowAt(F, uc, y0 + 0.85, front || back ? 2.4 : 1.5, 1.35, 0.25, 0.3 * P.lit);
      }
    }
    frameGrid(F, B, TH, FH, bays, { sk: 0.45, fk: 0.35, nodes: 0.35 });
    wash(F, -F.len / 2, F.len / 2, B, TH, 0, washUp(0.5, 14), bandSkip(B, FH));
    if (front) windowAt(F, -4, 0.4, 3, 2.2, 0.8, 1, { col: C('amber'), b0: 0.3, b1: 0.1 });   // the lobby
  });
  roofline(faces, TH + 0.8); plant(0, -2, 7, 6, TH, 4);
  return { beacon: [0, TH + 4.6, -2], mid: 0, TH, W };
};

/* 2. The cluster: three shafts pushed together at offsets, every floor a heavy balcony band, the top stepping */
TYPES.cluster = P => {
  const B = 4, S = [{ cx: -10, cz: 0, w: 10, d: 16, n: 28 }, { cx: 0, cz: 3, w: 10, d: 16, n: 32 }, { cx: 10, cz: -1, w: 10, d: 16, n: 25 }];
  S.forEach((s, k) => {
    const TH = B + s.n * FH, faces = box(s.cx, s.cz, s.w, s.d);
    faces.forEach(F => {
      const side = F.name === 'left' || F.name === 'right';
      const nb = F.name === 'left' ? S[k - 1] : F.name === 'right' ? S[k + 1] : null;
      const f0 = nb ? Math.min(s.n, nb.n) : 0;                        // a side face only shows above its neighbour
      for (let f = f0; f < s.n; f++) {
        const y0 = B + f * FH;
        if (!side) {
          parapet(F, -F.len / 2, F.len / 2, y0, 1.5, 1.0, f % 4 === 0 ? 0.45 : 0.28, { top: 0.17 });
          for (let c = 0; c < 3; c++) windowAt(F, -F.len / 2 + (c + 0.5) * F.len / 3, y0 + 0.2, 2.6, 2.0, 0.4, 0.33 * P.lit);
          for (const u of [-F.len / 2, F.len / 2]) pt(...at(F, u, y0 + 0.5, 0.75), dim, 11, 0.07, ORDER.rail, MK.dash, F.n, 1.4);   // band returns
        } else {
          for (let c = 0; c < 3; c++) windowAt(F, -F.len / 2 + (c + 0.5) * F.len / 3, y0 + 0.8, 1.7, 1.4, 0.25, 0.3 * P.lit);
          fragH(F, -F.len / 2, F.len / 2, y0, 0.15, 2, 0.08, ORDER.slab, 0.9, 0.6);
          for (const u of [-F.len / 2 + F.len / 3, F.len / 2 - F.len / 3]) if (rnd() < 0.5) pt(...at(F, u, y0, 0.25), dim, 3, 0.1, ORDER.edge, MK.cross, [0, 0, 0], 0.6);
        }
      }
      if (f0 < s.n) {
        const yb = B + f0 * FH;
        fragV(F, -F.len / 2, f0 ? yb : 0, TH + 1, 0.3, 5, 0.17, ORDER.edge, 0.9, 0.95);
        if (side) { wash(F, -F.len / 2, F.len / 2, yb, TH, 0, washUp(0.5, 20, 0.05), bandSkip(B, FH)); fragV(F, F.len / 2, f0 ? yb : 0, TH + 1, 0.3, 5, 0.17, ORDER.edge, 0.9, 0.95); }
        else for (let y = yb; y <= TH; y += FH) fragH(F, -F.len / 2, F.len / 2, y, 0.15, 2, 0.06, ORDER.slab, 0.9, 0.4);
      }
    });
    roofline(faces, TH + 1);
    if (k === 1) for (let c = 0; c < 2; c++) windowAt(faces[0], -2.5 + c * 5, 0.4, 3.4, 2.4, 1.2, 1, { col: C('amber'), b0: 0.3, b1: 0.1 });
  });
  const TH = B + 32 * FH; mast(0, 3, TH, 5);
  return { beacon: [0, TH + 5.4, 3], mid: 0, TH, W: 30 };
};

/* 3. The service tower and its bridges: the approved block */
TYPES.slab = P => slabType(P);

/* 4. The deck block on legs: a wide block lifted over a road, glazed and solid balconies in a checkerboard, upper floors stepping back */
TYPES.deck = P => {
  const W = 50, D = 12, B = 6.5, N = 7, TH0 = B + N * FH, N2 = 3, TH = TH0 + N2 * FH, faces = box(0, 0, W, D);
  for (const x of [-7.2, -6.4, 6.4, 7.2]) for (const z of [-4.5, 4.5]) fragV({ c: [x, 0, z], u: [1, 0, 0], n: [0, 0, 1] }, 0, 0, B, 0, 3, 0.2, ORDER.edge, 0.9, 1);
  for (const z of [-6, 6]) fragH({ c: [0, 0, z], u: [1, 0, 0], n: [0, 0, 1] }, -7.2, 7.2, B, 0, 2, 0.14, ORDER.slab, 0.8, 0.95);   // the underside over the road
  faces.forEach(F => {
    const longF = F.name === 'front' || F.name === 'back', bays = longF ? 14 : 4, bw = F.len / bays;
    if (longF) wash(F, -F.len / 2, F.len / 2, 0, B, 0, washUp(0.5, 6, 0.05), u => Math.abs(u) < 8);   // closed ground floor, open over the road
    for (let f = 0; f < N; f++) {
      const y0 = B + f * FH;
      for (let c = 0; c < bays; c++) {
        const uc = -F.len / 2 + (c + 0.5) * bw;
        if (longF && c % 2 === 0) {
          windowAt(F, uc, y0 + 0.15, 2.6, 2.1, 0.5, 0.36 * P.lit);
          if ((c / 2 + f) % 2 === 0) glassFront(F, uc - bw / 2 + 0.1, uc + bw / 2 - 0.1, y0, 1.2); else parapet(F, uc - bw / 2 + 0.1, uc + bw / 2 - 0.1, y0, 1.2, 1.0, 0.3);
        } else windowAt(F, uc, y0 + 0.9, longF ? 1.4 : 1.2, 1.3, 0.2, 0.3 * P.lit);
      }
    }
    frameGrid(F, B, TH0, FH, bays, { sk: 0.4, fk: 0.25, nodes: 0.15, corner0: B });
    // pebbledash: a rougher, denser wash
    wash(F, -F.len / 2, F.len / 2, B, TH0, 0, (u, y) => 0.2 + 0.3 * rnd() * Math.exp(-y / 30), longF ? bandSkip(B, FH) : null);
  });
  const up = box(8, -1.5, 26, 9);
  up.forEach(F => {
    const bays = Math.round(F.len / 3.2), bw = F.len / bays;
    for (let f = 0; f < N2; f++) for (let c = 0; c < bays; c++) windowAt(F, -F.len / 2 + (c + 0.5) * bw, TH0 + f * FH + 0.9, 1.4, 1.3, 0.2, 0.32 * P.lit);
    frameGrid(F, TH0, TH, FH, bays, { sk: 0.5, fk: 0.3, corner0: TH0 });
    wash(F, -F.len / 2, F.len / 2, TH0, TH, 0, (u, y) => 0.2 + 0.2 * rnd(), bandSkip(TH0, FH));
  });
  roofline(faces, TH0 + 0.6); roofline(up, TH + 0.8); mast(14, -1.5, TH, 6);
  for (let z = -70; z < 70; z += 3) pt(0, 0.03, z, C('dim'), 7, 0.08, ORDER.lamp, MK.dash, [0, 0, 1], 1.4);   // the road, through and under
  return { beacon: [14, TH + 6.4, -1.5], mid: 0, TH, W };
};

/* 5. Twin slabs and a core: one concrete stair core between two towers, bridges stepping out to both */
TYPES.twin = P => {
  const B = 3.5, N = 16, TH = B + N * FH, coreH = TH + 6;
  const L = box(-15, 0, 16, 12), R = box(15, 0, 16, 12);
  [L, R].forEach((faces, side) => faces.forEach(F => {
    const longF = F.name === 'front' || F.name === 'back', bays = longF ? 5 : 4, bw = F.len / bays;
    const inner = (side === 0 && F.name === 'right') || (side === 1 && F.name === 'left');
    for (let f = 0; f < N; f++) {
      const y0 = B + f * FH;
      if (F.name === 'front') {
        for (let c = 0; c < bays; c++) windowAt(F, -F.len / 2 + (c + 0.5) * bw, y0 + 0.2, 2.6, 2.0, 0.45, 0.34 * P.lit);
        rail(F, -F.len / 2 + 0.2, F.len / 2 - 0.2, y0, 0.9); fragH(F, -F.len / 2, F.len / 2, y0, 0.9, 2, 0.1, ORDER.rail, 0.8, 0.8);
      } else if (longF) for (let c = 0; c < bays; c++) windowAt(F, -F.len / 2 + (c + 0.5) * bw, y0 + 0.9, 1.4, 1.2, 0.25, 0.3 * P.lit);
      else if (!inner) windowAt(F, 0, y0 + 1, 1, 1, 0.2, 0.25 * P.lit);
    }
    frameGrid(F, B, TH, FH, bays, { sk: 0.5, fk: 0.35, nodes: longF ? 0.3 : 0 });
    wash(F, -F.len / 2, F.len / 2, B, TH, 0, washUp(longF ? 0.45 : 0.7, longF ? 13 : 20), longF ? bandSkip(B, FH) : null);
  }));
  roofline(L, TH + 0.8); roofline(R, TH + 0.8);
  const core = box(0, -2, 6, 6);
  core.forEach(F => {
    fragV(F, -F.len / 2, 0, coreH, 0.2, 5, 0.15, ORDER.edge, 0.9, 0.92);
    wash(F, -3, 3, 0, coreH, 0, washUp(0.6, 18, 0.05));
    if (F.name === 'front' || F.name === 'back') for (let k = 0; k < 26; k++) windowAt(F, [-1.5, 0, 1.5][k % 3], 3 + rnd() * (coreH - 6), 0.25, 1.1, 0.1, 0.6, { col: C('sodium'), b0: 0.2, b1: 0.3 });   // slit windows
  });
  roofline(core, coreH);
  for (let f = 2; f < N; f += 3) {
    const y = B + f * FH;
    for (const s of [-1, 1]) {
      for (const zz of [-3.2, -0.8]) {
        const G = { c: [0, 0, zz], u: [1, 0, 0], n: [0, 0, 1] };
        for (let x = 3.3; x < 5.5; x += 0.6) pt(...at(G, s * x, y + 1.1, 0), dim, 2, 0.12, ORDER.slab, MK.dash, [1, 0, 0], 0.55);    // the deck out of the core
        for (let k = 0; k < 6; k++) pt(...at(G, s * (5.5 + k * 0.28), y + 1.1 - k * 0.24, 0), dim, 2, 0.12, ORDER.slab, MK.dash, [s, -0.85, 0], 0.42);  // and the flight down to the flats
      }
      windowAt({ c: [s * 4.4, 0, -0.8], u: [1, 0, 0], n: [0, 0, 1] }, 0, y + 0.2, 2.0, 0.8, 0.1, 0.5, { col: C('deep'), b0: 0.15, b1: 0.2 });
    }
  }
  return { beacon: [0, coreH + 2, -2], mid: 0, TH: coreH, W: 46 };
};

/* 6. The system-built slabs: a blunt panel grid, tiny repeated windows, a footbridge high between two blocks. The darkest of them */
TYPES.system = P => {
  const B = 3, N = 22, TH = B + N * FH, N2 = 18, TH2 = B + N2 * FH;
  const A = box(-6, 0, 24, 14), Bx = box(19, 6, 14, 12);
  const doFaces = (faces, n, th) => faces.forEach(F => {
    const bays = Math.round(F.len / 3), bw = F.len / bays, longF = F.name === 'front' || F.name === 'back';
    for (let f = 0; f < n; f++) for (let c = 0; c < bays; c++) if (longF || c % 2 === 0)
      windowAt(F, -F.len / 2 + (c + 0.5) * bw + (c % 2 ? 0.5 : -0.5), B + f * FH + 1.0, 0.9, 1.1, 0.15, 0.22 * P.lit, { b1: 0.5 });
    frameGrid(F, B, th, FH, bays, { sb: 0.06, sk: 0.7, fb: 0.05, fk: 0.6, nodes: 0.6 });   // every panel joint
  });
  doFaces(A, N, TH); doFaces(Bx, N2, TH2);
  roofline(A, TH + 0.6); roofline(Bx, TH2 + 0.6); plant(-6, 0, 6, 5, TH, 3);
  const y = B + 3 * FH;
  for (const zz of [3, 5.4]) for (const yy of [y, y + 2.4]) fragH({ c: [9, 0, zz], u: [1, 0, 0], n: [0, 0, 1] }, -3, 3, yy, 0, 2, 0.12, ORDER.slab, 0.8, 0.9);
  windowAt({ c: [9, 0, 5.4], u: [1, 0, 0], n: [0, 0, 1] }, 0, y + 0.8, 5.4, 0.9, 0.1, 0.5, { col: C('deep'), b0: 0.12, b1: 0.15 });
  return { beacon: [-6, TH + 3.4, 0], mid: 3, TH, W: 44 };
};

/* 7. The long frame block: a concrete grid that is the whole facade, infill panels shading lighter up the storeys,
   a railed street-in-the-sky every third floor, a brick stair tower with bridges out into the dark */
TYPES.frame = P => {
  const W = 64, D = 12, B = 4, N = 8, TH = B + N * FH, faces = box(4, 0, W, D);
  faces.forEach(F => {
    const longF = F.name === 'front' || F.name === 'back', nb = longF ? 15 : 3, bw = F.len / nb;
    if (longF) for (let f = 0; f < N; f++) {
      const y0 = B + f * FH;
      for (let c = 0; c < nb; c++) {
        const uc = -F.len / 2 + (c + 0.5) * bw, g = 0.55 - f * 0.05;
        for (let i = 0; i < Math.floor((bw - 0.4) / 0.35); i++) for (let j = 0; j < 3; j++) if (bay(i + c * 3, j + f * 3) < g) pt(...at(F, uc - bw / 2 + 0.3 + i * 0.35, y0 + 0.15 + j * 0.3, 0.05), dim, 4, 0.06, ORDER.mass, MK.dot, [0, 0, 0], 0.09);
        if (F.name === 'front' && rnd() < 0.25) { windowAt(F, uc, y0 + 0.15, bw - 0.8, 2.1, 1.4, 0.4 * P.lit); rail(F, uc - bw / 2 + 0.2, uc + bw / 2 - 0.2, y0, 0.05); }
        else windowAt(F, uc, y0 + 1.1, bw - 1.2, 1.3, 0.3, 0.3 * P.lit);
      }
      if (f % 3 === 1 && F.name === 'front') { rail(F, -F.len / 2, F.len / 2, y0, 1.6, 0.26, 0.9); fragH(F, -F.len / 2, F.len / 2, y0, 1.6, 2, 0.12, ORDER.rail, 0.9, 0.85); }
    } else wash(F, -F.len / 2, F.len / 2, B, TH, 0, washUp(0.7, 20, 0.05));
    frameGrid(F, B, TH, FH, nb, { sb: 0.1, sk: 0.75, fb: 0.09, fk: 0.75, nodes: 0.5 });
    // the outline (kind 5, so the drifting dark spares it like a lit window), drawn firmly so the long low shape holds against the dark: corners, roof edge, the line over the open ground floor
    for (const u of [-F.len / 2 + 0.05, F.len / 2 - 0.05]) fragV(F, u, 0, TH + 0.5, 0.3, 5, 0.2, ORDER.edge, 0.9, 1);
    fragH(F, -F.len / 2, F.len / 2, TH + 0.5, 0.2, 5, 0.17, ORDER.roof, 0.9, 1);
    fragH(F, -F.len / 2, F.len / 2, B, 0.25, 5, 0.14, ORDER.slab, 0.9, 1);
    fragH(F, -F.len / 2, F.len / 2, 0.05, 0.1, 2, 0.08, ORDER.slab, 0.9, 0.85);
    if (longF) for (let c = 0; c <= nb; c += 2) fragV(F, -F.len / 2 + c * bw, 0, B, -1.5, 3, 0.12, ORDER.edge, 0.9, 0.9);   // pilotis under the first floor
    else for (const u of [-F.len / 2 + 1.2, F.len / 2 - 1.2]) fragV(F, u, B, TH, 0.1, 3, 0.1, ORDER.edge, 0.9, 0.8);       // end walls: an inset edge either side
  });
  const tx = 4 - W / 2 - 4, tH = TH + 7, tower = box(tx, -2, 6, 6);
  tower.forEach(F => {
    for (let j = 0, y = 0.2; y < tH; y += 0.45, j++) for (let i = 0, u = -2.8 + (j % 2) * 0.3; u < 2.8; u += 0.6, i++) if (bay(i, j) < 0.5 * Math.exp(-y / 30) + 0.08) pt(...at(F, u, y, 0), dim, 4, 0.07, ORDER.mass, MK.dash, F.u, 0.4);   // brick coursing
    fragV(F, -3, 0, tH, 0.2, 5, 0.18, ORDER.edge, 0.9, 1);
    fragH(F, -3, 3, tH, 0.1, 5, 0.16, ORDER.roof, 0.8, 1);
    if (F.name === 'front') windowAt(F, 0, tH - 2.4, 1.6, 1.4, 0.3, 0.9, { col: C('sodium'), b0: 0.25, b1: 0.2 });
  });
  for (let f = 1; f < N; f += 3) { const y = B + f * FH; for (const zz of [-3.2, -0.8]) for (const yy of [y, y + 2.4]) fragH({ c: [tx - 9, 0, zz], u: [1, 0, 0], n: [0, 0, 1] }, -6, 6, yy, 0, 2, 0.1, ORDER.slab, 0.8, 0.6); }
  return { beacon: [tx, tH + 3, -2], mid: 4, TH, W };
};


/* ---------------- estates: a hero tower with the aerial, siblings that form a beat later ---------------- */
// a point tower anywhere: panel grid, a recessed balcony stack on one corner, a plant room on the roof
function pointTower(cx, cz, W, D, N, P, o = {}) {
  const B = 3.2, TH = B + N * FH, faces = box(cx, cz, W, D);
  faces.forEach(F => {
    const front = F.name === 'front', right = F.name === 'right', back = F.name === 'back';
    const bays = Math.round(F.len / 3.3), bw = F.len / bays;
    for (let f = 0; f < N; f++) {
      const y0 = B + f * FH;
      for (let c = 0; c < bays; c++) {
        const uc = -F.len / 2 + (c + 0.5) * bw;
        if ((front && c === bays - 1) || (right && c === 0) || (o.stacks && ((back && c === bays - 1) || (F.name === 'left' && c === 0)))) {
          windowAt(F, uc, y0 + 0.15, bw - 0.6, 2.1, 1.6, 0.4 * P.lit);
          rail(F, uc - bw / 2 + 0.1, uc + bw / 2 - 0.1, y0, 0.05);
          fragH(F, uc - bw / 2, uc + bw / 2, y0, 0.05, 2, 0.1, ORDER.rail, 0.7, 0.85);
        } else if (back && c === Math.floor(bays / 2)) windowAt(F, uc, y0 + FH / 2 + 0.3, 0.7, 0.9, 0.2, 0.55, { col: C('sodium'), b0: 0.2, b1: 0.25 });
        else windowAt(F, uc, y0 + 0.85, front || back ? 2.4 : 1.5, 1.35, 0.25, 0.3 * P.lit);
      }
    }
    frameGrid(F, B, TH, FH, bays, { sk: 0.45, fk: 0.35, nodes: 0.35 });
    wash(F, -F.len / 2, F.len / 2, B, TH, 0, washUp(0.5, 14), bandSkip(B, FH));
    if (front) windowAt(F, -W / 5, 0.4, 3, 2.2, 0.8, 1, { col: C('amber'), b0: 0.3, b1: 0.1 });
  });
  roofline(faces, TH + 0.8); plant(cx, cz - 2, 7, 6, TH, 4);
  return { TH, roof: [cx, TH + 4, cz - 2] };
}
// brick: coursing as rows of tiny dashes, thinning with height, broken around the windows
function brick(F, u0, u1, y0, y1, k = 0.45, skip) {
  for (let j = 0, y = y0 + 0.2; y < y1; y += 0.5, j++) for (let i = 0, u = u0 + 0.2 + (j % 2) * 0.32; u < u1 - 0.2; u += 0.64, i++)
    if ((!skip || !skip(u, y)) && bay(i, j) < k * Math.exp(-(y) / 34) + 0.06) pt(...at(F, u, y, 0), dim, 4, 0.065, ORDER.mass, MK.dash, F.u, 0.42);
}
function hero(fn) { THR_SHIFT = 0; return fn(); }
function sibling(fn) { THR_SHIFT = 0.07; const r = fn(); THR_SHIFT = 0; return r; }

/* Ice FM: three tall point blocks standing apart in a row. The same building three times is what makes an estate */
TYPES.trio = P => {
  sibling(() => pointTower(-42, 6, 18, 18, 24, P, { stacks: true }));
  sibling(() => pointTower(42, -4, 18, 18, 24, P, { stacks: true }));
  const h = hero(() => pointTower(0, 0, 18, 18, 26, P, { stacks: true }));
  mast(0, -2, h.TH + 4, 6);
  return { beacon: [0, h.TH + 10.4, -2], mid: 0, TH: h.TH, W: 104 };
};

/* Mission FM: a brick tower with white balconies stacked on its corners, a shorter sister behind, a long low block at their feet */
function balconyTower(cx, cz, W, D, N, P) {
  const B = 3.2, TH = B + N * FH, faces = box(cx, cz, W, D);
  faces.forEach(F => {
    const bays = Math.round(F.len / 3.2), bw = F.len / bays, front = F.name === 'front';
    const winSkip = (u, y) => { const r = (y - B) % FH; return y > B && r > 0.7 && r < 2.3 && Math.abs(((u + F.len / 2) % bw) - bw / 2) < 1.2; };
    for (let f = 0; f < N; f++) {
      const y0 = B + f * FH;
      for (let c = 1; c < bays - 1; c++) {
        const uc = -F.len / 2 + (c + 0.5) * bw;
        if (front && c === Math.floor(bays / 2)) windowAt(F, uc, y0 + 0.5, 0.9, 1.8, 0.15, 0.6, { col: C('amber'), b0: 0.18, b1: 0.2 });   // the pale stair strip up the middle
        else windowAt(F, uc, y0 + 0.9, 1.6, 1.3, 0.25, 0.3 * P.lit);
      }
      // white balcony slabs, L-shaped round each corner, every floor: the pale stripes that make this building
      for (const end of [-1, 1]) {
        const u0 = end < 0 ? -F.len / 2 - 1.3 : F.len / 2 - 3.2, u1 = end < 0 ? -F.len / 2 + 3.2 : F.len / 2 + 1.3;
        for (const yy of [y0, y0 + 1.0]) fragH(F, u0, u1, yy, 1.3, 11, yy === y0 ? 0.16 : 0.12, ORDER.rail, 0.7, 0.95);
        windowAt(F, end * (F.len / 2 - 1.6), y0 + 0.15, 2.4, 2.0, 0.3, 0.38 * P.lit);
      }
    }
    brick(F, -F.len / 2, F.len / 2, B, TH, 0.5, winSkip);
    frameGrid(F, B, TH, FH, bays, { sb: 0.05, sk: 0.3, fb: 0.04, fk: 0.2 });
  });
  roofline(faces, TH + 1.2); plant(cx, cz, 6, 5, TH, 3.5);
  return { TH, roof: [cx, TH + 3.5, cz] };
}
TYPES.brickpair = P => {
  sibling(() => balconyTower(-24, -26, 15, 15, 14, P));
  const h = hero(() => balconyTower(6, 0, 16, 16, 22, P));
  sibling(() => {   // the low block in front: three storeys, a long row of windows, a broken roofline
    const F = { c: [-14, 0, 24], u: [1, 0, 0], n: [0, 0, 1] };
    for (let f = 0; f < 3; f++) for (let c = 0; c < 12; c++) windowAt(F, -26 + c * 4.4 + 2.2, 1.0 + f * 2.8, 2.2, 1.3, 0.2, 0.3 * P.lit);
    fragH(F, -27, 27, 9.0, 0, 5, 0.12, ORDER.roof, 0.9, 0.9);
    brick(F, -27, 27, 0, 9, 0.35, (u, y) => (y % 2.8) > 0.9 && (y % 2.8) < 2.4);
    for (const u of [-27, 27]) fragV(F, u, 0, 9, 0.2, 5, 0.15, ORDER.edge, 0.9, 0.95);
  });
  mast(6, 0, h.TH + 3.5, 6);
  return { beacon: [6, h.TH + 9.9, 0], mid: -4, TH: h.TH, W: 60 };
};

/* Flex FM: four brick towers at different heights, packed close, each with its top stepping in */
function steppedTower(cx, cz, W, N, P) {
  const B = 3.2, steps = 3, TH = B + N * FH;
  for (let s = 0; s <= steps; s++) {
    const w = W - s * 3.2, f0 = s === 0 ? 0 : N - steps + s - 1, f1 = s === 0 ? N - steps : N - steps + s, y0 = B + f0 * FH, y1 = B + f1 * FH;
    if (w < 6) break;
    const faces = box(cx, cz, w, w);
    faces.forEach(F => {
      const bays = Math.max(2, Math.round(F.len / 3.4)), bw = F.len / bays;
      for (let f = f0; f < f1; f++) for (let c = 0; c < bays; c++) {
        const uc = -F.len / 2 + (c + 0.5) * bw, yb = B + f * FH;
        windowAt(F, uc, yb + 0.6, 1.1, 1.7, 0.25, 0.32 * P.lit);   // tall pairs of narrow windows
      }
      brick(F, -F.len / 2, F.len / 2, y0, y1, 0.45, (u, y) => { const r = (y - B) % FH; return y > B && r > 0.5 && r < 2.4 && Math.abs(((u + F.len / 2) % bw) - bw / 2) < 0.8; });
      frameGrid(F, y0, y1, FH, bays, { sb: 0.05, sk: 0.35, fb: 0.04, fk: 0.25, corner0: s ? y0 : 0 });
    });
    roofline(faces, y1 + 0.6);
  }
  return { TH };
}
TYPES.stepcluster = P => {
  sibling(() => steppedTower(-20, 4, 16, 18, P));
  sibling(() => steppedTower(18, 6, 15, 16, P));
  sibling(() => steppedTower(-2, -22, 15, 19, P));
  const h = hero(() => steppedTower(0, 0, 16, 23, P));
  mast(0, 0, h.TH, 7);
  return { beacon: [0, h.TH + 7.4, 0], mid: 0, TH: h.TH, W: 56 };
};

/* Upfront FM: a lone tower whose corner balconies cantilever out, longer and shorter on alternate floors,
   so the outline steps in and out all the way up */
TYPES.cornerbalc = P => {
  const W = 18, D = 16, N = 20, B = 3.2, TH = B + N * FH, faces = box(0, 0, W, D);
  faces.forEach(F => {
    const bays = Math.round(F.len / 3.2), bw = F.len / bays;
    for (let f = 0; f < N; f++) {
      const y0 = B + f * FH, out = f % 2 ? 1.2 : 2.2;
      const top = f >= N - 3 ? 1.5 : 1;                                // the top floors are lived in too
      for (let c = 1; c < bays - 1; c++) windowAt(F, -F.len / 2 + (c + 0.5) * bw, y0 + 0.85, 2.3, 1.35, 0.25, 0.32 * P.lit * top);
      for (const end of [-1, 1]) {
        const uc = end * (F.len / 2 - bw / 2);
        windowAt(F, uc, y0 + 0.15, bw - 0.6, 2.1, 0.5, 0.38 * P.lit);
        const u0 = end < 0 ? -F.len / 2 - out : F.len / 2 - bw, u1 = end < 0 ? -F.len / 2 + bw : F.len / 2 + out;
        fragH(F, u0, u1, y0, out, 11, 0.13, ORDER.rail, 0.7, 0.95);
        glassFront(F, u0 + 0.1, u1 - 0.1, y0, out);
      }
    }
    frameGrid(F, B, TH, FH, bays, { sk: 0.35, fk: 0.3, nodes: 0.25 });
    wash(F, -F.len / 2, F.len / 2, B, TH, 0, (u, y) => 0.25 + 0.25 * rnd() * Math.exp(-y / 30), bandSkip(B, FH));   // pebble concrete
  });
  // the crown: a firm parapet band all round, and a plant room drawn as a solid cap with a lit slit
  faces.forEach(F => { for (const y of [TH + 0.2, TH + 1.4]) fragH(F, -F.len / 2, F.len / 2, y, 0.2, 5, 0.17, ORDER.roof, 0.9, 1); fragV(F, -F.len / 2, TH - 2, TH + 1.4, 0.3, 5, 0.18, ORDER.edge, 0.9, 1); });
  box(0, 0, 7, 6).forEach(F => { fragH(F, -F.len / 2, F.len / 2, TH + 3.6, 0, 5, 0.15, ORDER.roof, 0.8, 1); fragV(F, -F.len / 2, TH + 1.4, TH + 3.6, 0, 5, 0.15, ORDER.roof, 0.8, 1);
    if (F.name === 'front') windowAt(F, 0, TH + 2.2, 3.4, 0.5, 0.1, 1, { col: C('deep'), b0: 0.22, b1: 0.1 }); });
  mast(0, 0, TH + 3.6, 5);
  return { beacon: [0, TH + 9.0, 0], mid: 0, TH, W: 26 };
};

function buildSite(P) {
const first = home.length / 3;
seed = P.seed || seed;             // each estate has its own seed, so adding a station never reshuffles the others
SITE_TV = P.tv || 0;
const R0 = TYPES[P.type](P), TH = R0.TH;
SITE_TV = 0;

/* ---------------- survey grid: a sparse lattice of crosses, strongest while the block is forming ---------------- */
for (let x = -64; x <= 64; x += 8) for (let z = -64; z <= 64; z += 8) for (let y = 0; y <= TH + 24; y += 8) if (rnd() < 0.22) pt(x, y, z, C('dim'), 10, 0.09, ORDER.survey, MK.cross, [0, 0, 0], 0.5);

/* ---------------- sodium lamps: crosses for heads, dithered pools on the ground ---------------- */
const LAMPS = P.lamps || [[-30, 24], [0, 26], [30, 24], [-56, 42], [52, 40], [24, -32]];
for (const [x, z] of LAMPS) {
  const L = { c: [x, 0, z], u: [1, 0, 0], n: [0, 0, 1] };
  fragV(L, 0, 0, 7.4, 0, 7, 0.06, ORDER.lamp, 0.8, 0.9);
  TAG = 2;
  pt(x, 7.7, z, C('sodium'), 7, 1.0, ORDER.lamp, MK.cross, [0, 0, 0], 0.8);
  pt(x, 7.7, z, C('amber'), 7, 0.6, ORDER.lamp, MK.cell, [0, 0, 0], 0.25);
  TAG = 3;
  for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) { const r2 = (i * i + j * j) * 0.2; if (rnd() < 0.3 * Math.exp(-r2 / 18)) pt(x + i * 0.45 + (rnd() - .5) * 0.4, 0.02, z + j * 0.45 + (rnd() - .5) * 0.4, C('sodium'), 7, 0.1 + rnd() * 0.1, ORDER.lamp, MK.dot, [0, 0, 0], 0.05); }
  TAG = 0;
}
for (const a of P.low || []) lowRise(...a);
/* ---------------- street mist: a thin low layer of motes, dark unless something lights it. Each lamp throws
   a cone of light down through it, widening towards the ground; the tower lights the air around its foot
   once it locks. The light is worked out here; the tower's share is switched on in the shader. ---------------- */
for (let k = 0; k < 1500; k++) {
  const x = (rnd() - .5) * 170, z = (rnd() - .5) * 170, y = 0.4 + Math.pow(rnd(), 1.5) * 9;
  let lamp = 0;
  for (const [lx, lz] of LAMPS) { const sg = 2.2 + Math.max(0, 7.7 - y) * 0.75, d2 = (x - lx) ** 2 + (z - lz) ** 2; if (y < 8.4) lamp += Math.exp(-d2 / (2 * sg * sg)) * (1.15 - y / 9); }
  const tw = Math.exp(-Math.hypot(x, z) / 26);
  if (lamp < 0.04 && tw < 0.08 && rnd() < 0.7) continue;               // the dark air needs only a few motes
  const c = C('sodium');
  home.push(x, y, z); colr.push(c.r, c.g, c.b); attr.push(tw, rnd() * 6.283, 14, Math.min(1, lamp));
  winId.push(rnd()); mark.push(MK.dot, 0, 0, 0); extra.push(rnd(), 0.05); towerIx.push(curTower);
}
// place the whole estate: rotate, then move to its spot on the walk
const c = Math.cos(P.rot), sn = Math.sin(P.rot);
for (let k = first; k < home.length / 3; k++) {
  const x = home[k * 3], z = home[k * 3 + 2]; home[k * 3] = c * x - sn * z + P.x; home[k * 3 + 2] = sn * x + c * z + P.z;
  const dx = mark[k * 4 + 1], dz = mark[k * 4 + 3]; mark[k * 4 + 1] = c * dx - sn * dz; mark[k * 4 + 3] = sn * dx + c * dz;
}
const place = ([x, y, z]) => new THREE.Vector3(c * x - sn * z + P.x, y, sn * x + c * z + P.z);
return { beacon: place(R0.beacon), mid: place([R0.mid, 0, 0]), TH, size: Math.max(TH, R0.W * 0.8), first, last: home.length / 3 };
}

/* =====================================================================
   THE STATIONS: estates strung along the dial. Moving through the city is moving through the band.
   Stand-in towers for now; each will get its own architecture.
   ===================================================================== */
const STATIONS = [   // the stations; dial order is walk order, sorted below
  { f: 89.4, name: 'London Underground', tapes: [['tapes/lu.mp3', 'DJ Ramsey (Desire) · Garage classics · 3 March 1996']], site: { type: 'deck', lit: 0.95, rot: 0.2, x: 1260, z: -60, lamps: [[-30, 20], [-12, 22], [12, 22], [30, 20], [-4, 50], [4, -40]], low: [[-90, 34, 50, 2, true, 0.25]] } },
  { f: 92.3, name: 'Déjà Vu FM', tapes: [['tapes/deja.mp3', 'DJs Poisonous V & Mickey Style Lewis · MC Darkie · July 1998']], site: { type: 'cluster', lit: 1.05, rot: -0.3, x: 420, z: -110, low: [[24, 26, 60, 3, true, 0.32], [-80, 30, 50, 3, false, 0.28]] } },
  { f: 92.5, name: 'Weekend Rush', tapes: [['tapes/rush.mp3', 'DJ Red Ant · Hardcore anthems · 1992']], site: { type: 'twin', lit: 1, rot: -0.1, x: 1680, z: 90, low: [[-70, -40, 50, 3, true, 0.28], [50, 40, 40, 2, true, 0.3]] } },
  { f: 94.5, name: 'Kool FM', tapes: [['tapes/kool.mp3', 'DJ Trend · Skibadee, Shabba D, Shockin B · December 1997']], site: { type: 'slab', TW: 30, TD: 12, FLOORS: 24, svc: true, balc: 0.88, lit: 1, rot: -0.15, x: 840, z: 30,
      lamps: [[-24, 21], [4, 25], [31, 19], [-48, 42], [-74, 60], [42, -22], [57, 30]], low: [[-75, -34, 72, 4, true, 0.3], [48, -64, 66, 5, false, 0.28]] } },
  { f: 100.3, name: 'Rinse FM', tapes: [['tapes/rinse.mp3', 'Tubby · Newham Generals, Dizzee Rascal, Esco · January 2006'], ['tapes/rinse2.mp3', 'DJ Slimzee · MC Plague & MC Major Ace (Pay As You Go) · 1999'], ['tapes/rinse3.mp3', 'Slimzee · Wiley, Major Ace, Plague, Maxwell D (Pay As You Go) · 2000']], site: { type: 'system', lit: 1.9, rot: 0.3, x: 2100, z: -30, low: [[-80, 30, 60, 4, true, 0.24]] } },
  { f: 101.8, name: 'Freek FM', tapes: [['tapes/freek.mp3', 'DJ Karl Tuff Enuff Brown · Old school house & garage · 1997']], site: { type: 'point', lit: 1.1, rot: 0.4, x: 0, z: 0, low: [[-70, -30, 54, 3, true, 0.3], [36, 46, 60, 2, true, 0.25]] } },
  { f: 103.0, name: 'Delight FM', tapes: [['tapes/delight.mp3', 'So Solid Crew · DJ Swiss, MC Romeo, MC Harvey · 1999']], site: { type: 'frame', lit: 1, tv: 0.18, rot: -0.2, x: 2520, z: 60, lamps: [[-30, 22], [0, 24], [30, 22], [55, 26], [-60, 30]], low: [[-60, 60, 70, 2, true, 0.26]] } },
  { f: 88.4, name: 'Ice FM', tapes: [['tapes/ice.mp3', 'Roll Deep · Flowdan, Breeze, Stryder · Karnage b2b Bionics · 2003']], site: { type: 'trio', lit: 1, rot: 0.15 } },
  { f: 90.6, name: 'Mission FM', tapes: [['tapes/mission.mp3', 'Heartless Crew & SLT Mob · Old school garage · 4 May 1998']], site: { type: 'brickpair', lit: 1.05, rot: -0.25 } },
  { f: 99.3, name: 'Upfront FM', tapes: [['tapes/upfront.mp3', 'DJ Hatcha · UK garage classics · 1999']], site: { type: 'cornerbalc', lit: 1, rot: 0.35 } },
  { f: 103.6, name: 'Flex FM', tapes: [['tapes/flex.mp3', 'DJ Deekline & MC Hyperactive with MC Sparks · 2000']], site: { type: 'stepcluster', lit: 1, rot: -0.1, tv: 0.08 } },
];
const NS = STATIONS.length;
// dial order is walk order: sort by frequency, then lay the estates out along a wandering line
STATIONS.sort((a, b) => a.f - b.f);
const WANDER = [0, -110, 30, -60, 90, -30, 60, -90, 20, -50, 70, -20];
STATIONS.forEach((S, i) => { S.site.x = i * 420; S.site.z = WANDER[i % WANDER.length]; S.site.seed = 1 + Math.round(S.f * 10) * 7919 % 2147483646; });
STATIONS.forEach((S, i) => { curTower = i; Object.assign(S, buildSite(S.site)); });
curTower = NS;                                                         // everything after this answers to the strongest station

/* =====================================================================
   THE JOURNEY: the stretches between stations. A road with its lamps, a terrace, a garage row. None of it forms from the signal; it fades up as you pass and away behind you, like streets seen
   from a night bus between stops. Kept to the middle of each gap so the towers keep their stage.
   ===================================================================== */
const ROUTE = 13;
function routeWin(F, uc, y0, w, h, lit) {
  const nx = Math.max(2, Math.round(w / 0.2)), ny = Math.max(2, Math.round(h / 0.2));
  if (rnd() < lit) {
    const col = pickCol(), b = 0.18 + Math.pow(rnd(), 1.5) * 0.4, mull = rnd() < 0.5 ? Math.floor(nx / 2) : -1;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (i !== mull && bay(i, j) < 0.3 + b) pt(...at(F, uc - w / 2 + (i + 0.5) * w / nx, y0 + (j + 0.5) * h / ny, -0.15), col, ROUTE, b, ORDER.low, MK.cell, [0, 0, 0], 0.14);
  }
}
function routeLine(F, u0, u1, y, o, b, keep = 0.6, size = 0.9) {
  let u = u0, on = rnd() < keep;
  while (u < u1) { const run = 1 + Math.floor(rnd() * 5); for (let k = 0; k < run && u < u1; k++, u += size * 1.15) if (on) pt(...at(F, u + size / 2, y, o), dim, ROUTE, b * (0.7 + rnd() * 0.6), ORDER.low, MK.dash, F.u, size); on = rnd() < keep; }
}
for (let i = 0; i < NS - 1; i++) {
  const A = STATIONS[i].mid, Bm = STATIONS[i + 1].mid, dx = Bm.x - A.x, dz = Bm.z - A.z, len = Math.hypot(dx, dz);
  const d = [dx / len, 0, dz / len], n = [-d[2], 0, d[0]];
  const P = t => [A.x + dx * t, A.z + dz * t];
  const road = { c: [A.x + dx / 2, 0, A.z + dz / 2], u: d, n };
  // the road: a dashed centre line, and lamps either side in a staggered rhythm
  for (let t = 0.18; t < 0.82; t += 6 / len) { const [x, z] = P(t); pt(x, 0.03, z, C('dim'), ROUTE, 0.06, ORDER.low, MK.dash, d, 2.2); }
  for (let t = 0.22, k = 0; t < 0.78; t += 32 / len, k++) {
    const side = k % 2 ? 1 : -1, [x0, z0] = P(t), x = x0 + n[0] * 9 * side, z = z0 + n[2] * 9 * side;
    for (let y = 0; y < 7.4; y += 0.9) pt(x, y + 0.45, z, dim, ROUTE, 0.06, ORDER.low, MK.dash, [0, 1, 0], 0.8);
    TAG = 2;
    pt(x, 7.7, z, C('sodium'), ROUTE, 0.9, ORDER.low, MK.cross, [0, 0, 0], 0.8);
    pt(x, 7.7, z, C('amber'), ROUTE, 0.5, ORDER.low, MK.cell, [0, 0, 0], 0.25);
    TAG = 3;
    for (let q = 0; q < 30; q++) { const r = Math.sqrt(rnd()) * 7, a = rnd() * 6.283; pt(x + Math.cos(a) * r, 0.02, z + Math.sin(a) * r, C('sodium'), ROUTE, 0.08 + rnd() * 0.08, ORDER.low, MK.dot, [0, 0, 0], 0.05); }
    TAG = 0;
  }
  // a terrace either side: two storeys of houses facing the road, a few lights on, a broken roofline
  for (const [t, side, houses] of [[0.32 + rnd() * 0.06, 1, 9 + Math.floor(rnd() * 5)], [0.58 + rnd() * 0.06, -1, 8 + Math.floor(rnd() * 5)]]) {
    const off = 28 + rnd() * 16, [x0, z0] = P(t), w = houses * 5;
    const F = { c: [x0 + n[0] * off * side, 0, z0 + n[2] * off * side], u: side > 0 ? [-d[0], 0, -d[2]] : d, n: [-n[0] * side, 0, -n[2] * side] };
    for (let h = 0; h < houses; h++) for (let f = 0; f < 2; f++) routeWin(F, -w / 2 + h * 5 + 2.5 + (f ? 0 : -0.8), 1.1 + f * 2.7, f ? 1.4 : 1.2, 1.1, 0.3);
    routeLine(F, -w / 2, w / 2, 5.6, 0, 0.07, 0.55);
    for (let h = 0; h <= houses; h += 2) pt(...at(F, -w / 2 + h * 5, 6.4, 0), dim, ROUTE, 0.06, ORDER.low, MK.dash, [0, 1, 0], 0.9);   // chimney stacks
  }
  // a garage row, low and dark, one lamp over it
  { const t = 0.46 + rnd() * 0.06, side = rnd() < 0.5 ? 1 : -1, off = 22, [x0, z0] = P(t);
    const F = { c: [x0 + n[0] * off * side, 0, z0 + n[2] * off * side], u: d, n: [-n[0] * side, 0, -n[2] * side] };
    routeLine(F, -15, 15, 2.4, 0, 0.07, 0.75);
    for (let g = 0; g <= 10; g++) pt(...at(F, -15 + g * 3, 1.2, 0), dim, ROUTE, 0.05, ORDER.low, MK.dash, [0, 1, 0], 2.2);
    TAG = 2; pt(...at(F, 0, 3.4, 0.4), C('sodium'), ROUTE, 0.7, ORDER.low, MK.cross, [0, 0, 0], 0.6); TAG = 0; }

}
/* ---------------- far city: other estates on the horizon, a few lit windows each, two red aircraft lights ---------------- */
for (let k = 0; k < 18; k++) {
  const a = rnd() * 6.283, r = 260 + rnd() * 380, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
  const w = 12 + rnd() * 30, hgt = 18 + Math.pow(rnd(), 1.3) * 85, nrm = [-Math.cos(a), 0, -Math.sin(a)], u = [-nrm[2], 0, nrm[0]];
  const F = { c: [cx, 0, cz], u, n: nrm };
  for (let y = 3; y < hgt; y += 2.8) for (let x = -w / 2; x < w / 2; x += 3) if (rnd() < 0.2) {
    const col = pickCol(), b = 0.2 + rnd() * 0.45; for (let i = 0; i < 3; i++) pt(...at(F, x + i * 0.6, y, 0), col, 12, b, ORDER.far, MK.dot, [0, 0, 0], 0.05);
  }
  for (let x = -w / 2; x < w / 2; x += 1.1) if (rnd() < 0.3) pt(...at(F, x, hgt, 0), dim, 12, 0.08, ORDER.far, MK.dot, [0, 0, 0], 0.05);
  if (hgt > 70) pt(...at(F, 0, hgt + 3, 0), C('beacon'), 12, 0.9, ORDER.far, MK.cell, [0, 0, 0], 0.6);
}

/* ---------------- dust in three depths: near, among the blocks, far. Each drifts at its own speed ---------------- */
const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.4;
function dust(x, y, z, layer, b, m, size) { home.push(x, y, z); const c = rnd() < 0.88 ? C('sodium') : C('haze').multiplyScalar(2); colr.push(c.r, c.g, c.b); attr.push(layer, rnd() * 6.283, 9, b); winId.push(rnd()); mark.push(m, 0, 0, 0); extra.push(rnd(), size); towerIx.push(NS); }
// near: a loose field around the camera, crosses and dots close enough to slide past
for (let k = 0; k < 400; k++) { dust((rnd() - .5) * 180, 1 + Math.pow(rnd(), 1.4) * 70, (rnd() - .5) * 180, 0, 0.06 + rnd() * 0.16, ...(rnd() < 0.4 ? [MK.cross, 0.3] : [MK.dot, 0.025])); }
// among the blocks: an even, sparse scatter
for (let k = 0; k < 6000; k++) {
  dust((rnd() - .5) * 420, 1 + rnd() * 95, (rnd() - .5) * 420, 1, 0.03 + rnd() * rnd() * 0.2, MK.dot, 0.05);   // evenly, no clumps
}
// far: a faint shell low on the horizon, almost still
for (let k = 0; k < 2000; k++) { const a = rnd() * 6.283, r = 220 + rnd() * 500; dust(Math.cos(a) * r, Math.pow(rnd(), 2.2) * 120, Math.sin(a) * r, 2, 0.04 + rnd() * rnd() * 0.2, MK.dot, 0.05); }

/* ---------------- London from the air: only seen from the sky the opening hangs in. Streets as dotted sodium lines on a few
   competing grids, lit windows in loose clusters, and the river as a dark band winding through with a little light on its
   banks. Kept in its own layer and drawn only while you're up there. ---------------- */
const AIR_FIRST = home.length / 3;
{
  const C0 = STATIONS[0].mid, R = 1700;
  const river = (x, z) => z - (180 * Math.sin(x / 520 + 0.6) + 90 * Math.sin(x / 210 + 2.1) + 120);   // signed distance-ish to the Thames
  const air = (x, y, z, c, b, m, size) => { home.push(C0.x + x, y, C0.z + z); colr.push(c.r, c.g, c.b); attr.push(0, rnd() * 6.283, 15, b); winId.push(rnd()); mark.push(m, 0, 0, 0); extra.push(rnd(), size); towerIx.push(NS); };
  const grids = [0.35, 1.05, 2.4];
  for (let k = 0; k < 420; k++) {                                                   // streets
    const r = 60 + Math.pow(rnd(), 0.7) * R, a = rnd() * 6.283, x0 = Math.cos(a) * r, z0 = Math.sin(a) * r;
    const dir = grids[Math.floor(rnd() * 3)] + (rnd() - .5) * 0.5, len = 60 + rnd() * 260, b = 0.18 + rnd() * 0.25;
    for (let t = 0; t < len; t += 5 + rnd() * 3) {
      const x = x0 + Math.cos(dir) * t, z = z0 + Math.sin(dir) * t;
      if (Math.abs(river(x, z)) < 34) break;
      air(x, 0.2, z, C('sodium'), b * (0.7 + 0.6 * rnd()), MK.dot, 0.5);
    }
  }
  for (let k = 0; k < 1700; k++) {                                                  // lit windows, in clusters
    const r = 40 + Math.pow(rnd(), 0.8) * R, a = rnd() * 6.283, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    if (Math.abs(river(cx, cz)) < 40) continue;
    const n = 2 + Math.floor(rnd() * 9), hgt = Math.pow(rnd(), 2) * 40, c = pickCol();
    for (let i = 0; i < n; i++) air(cx + (rnd() - .5) * 14, rnd() * hgt, cz + (rnd() - .5) * 14, c, 0.25 + rnd() * 0.55, MK.dot, 0.6);
  }
  for (let x = -R; x < R; x += 7) for (const side of [-1, 1]) if (rnd() < 0.55) {   // the river's banks catch a little light
    const z = 180 * Math.sin(x / 520 + 0.6) + 90 * Math.sin(x / 210 + 2.1) + 120 + side * (36 + rnd() * 6);
    air(x, 0.2, z, C('amber'), 0.14 + rnd() * 0.2, MK.dot, 0.5);
  }
}

/* ---------------- the point material: formation, drift, darkness, audio, marks ---------------- */
const U = {
  uTime: { value: 0 }, uSignal: { value: 0 }, uSig: { value: new Array(16).fill(0) }, uCtr: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) }, uCam: { value: new THREE.Vector3() }, uFocus: { value: new THREE.Vector3() }, uNear: { value: new Array(16).fill(1) }, uStatic: { value: 1 }, uDensity: { value: 1 }, uProj: { value: 1000 }, uPR: { value: 1 }, uAspect: { value: 1.7 },
  uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uReact: { value: 1 }, uNeg: { value: 0.5 },
  uSize: { value: 1 }, uKick: { value: 0 }, uSnare: { value: 0 }, uEq: { value: new Array(16).fill(0) }, uEqAmt: { value: 0.8 }, uAudio: { value: 0 }, uAir: { value: 0 },
};
// one geometry per estate, so only the ones near you on the dial are drawn; one more for the dust and the horizon
function sliceGeo(a, b) {
  const g = new THREE.BufferGeometry(), A = (arr, n) => new THREE.Float32BufferAttribute(arr.slice(a * n, b * n), n);
  g.setAttribute('position', A(home, 3)); g.setAttribute('aColor', A(colr, 3)); g.setAttribute('aAttr', A(attr, 4)); g.setAttribute('aWin', A(winId, 1));
  g.setAttribute('aMark', A(mark, 4)); g.setAttribute('aX', A(extra, 2)); g.setAttribute('aTower', A(towerIx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); return g;
}
STATIONS.forEach((S, i) => U.uCtr.value[i].copy(S.mid));
const pointsMat = new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    uniform float uTime, uSignal, uDensity, uProj, uPR, uAspect, uBass, uMid, uHigh, uReact, uNeg, uSize, uKick, uSnare, uEqAmt, uAudio, uAir; uniform float uEq[16]; uniform float uStatic; uniform float uSig[16]; uniform float uNear[16]; uniform vec3 uCtr[16]; uniform vec3 uCam, uFocus;
    attribute float aTower; attribute vec3 aColor; attribute vec4 aAttr; attribute float aWin; attribute vec4 aMark; attribute vec2 aX;
    varying vec3 vC; varying float vA; varying float vM; varying float vPx; varying vec2 vDir;
    float h(float n){ return fract(sin(n)*43758.5453); }
    vec3 h3(float n){ return vec3(h(n), h(n+17.31), h(n+43.7)); }
    float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f); float n = i.x + i.y*57.0 + i.z*113.0;
      return mix(mix(mix(h(n), h(n+1.0), f.x), mix(h(n+57.0), h(n+58.0), f.x), f.y),
                 mix(mix(h(n+113.0), h(n+114.0), f.x), mix(h(n+170.0), h(n+171.0), f.x), f.y), f.z); }
    vec3 drift(vec3 p, float ph, float t){
      float s = 0.5 + h(ph*3.1);
      return vec3(sin(t*0.031*s + ph + p.z*0.02) + 0.5*sin(t*0.077*s + ph*2.3),
                  0.6*sin(t*0.023*s + ph*1.7 + p.x*0.015) + 0.25*sin(t*0.061 + ph),
                  cos(t*0.027*s + ph*0.7 + p.x*0.02) + 0.5*cos(t*0.069*s + ph*3.1));
    }
    // unformed marks wait spread evenly through a wide volume of dark, sparse enough that the dark leads
    vec3 cloud(float id){
      vec3 r = h3(id);
      return vec3((r.x - 0.5)*300.0, 2.0 + r.y*100.0, (r.z - 0.5)*300.0);
    }
    vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z); }
    void main(){
      float thr = aAttr.x, ph = aAttr.y, kind = aAttr.z, bright = aAttr.w;
      float id = ph*1000.0 + thr*97.0 + aX.x*13.0;
      if (h(id*1.3) > uDensity) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
      vec3 homeP = position; vec3 p; float e = 0.0; float b = bright;
      int ti = int(aTower + 0.5); float sig = uSig[ti]; float wv = 1.0;
      if (kind > 11.5 && kind < 12.5) homeP += uFocus*0.85;                            // the far city keeps to the horizon, with a little parallax
      bool isDust = kind > 8.5 && kind < 9.5; bool isRoute = kind > 12.5 && kind < 13.5; bool isMist = kind > 13.5 && kind < 14.5; bool isAir = kind > 14.5;
      if (isRoute) {
        p = homeP; e = 1.0;
        float df = length(homeP.xz - uFocus.xz);
        b *= (1.0 - smoothstep(70.0, 240.0, df)) * (1.0 - 0.75*uSig[${NS}]);   // up as you pass, away behind you, quiet when you're locked in
      } else if (isAir) {
        // London from the sky: steady, a slow shimmer, there only while you're up high
        p = homeP; e = 1.0;
        b = 1.5 * bright * uAir * (0.8 + 0.2*sin(uTime*0.7 + ph*5.0));
      } else if (isMist) {
        // street mist: drifts slowly, mostly sideways. Lamp light comes with the estate; the tower's light with the lock
        p = homeP + drift(homeP, ph, uTime*0.35) * vec3(3.0, 0.5, 3.0); e = 1.0;
        float lockG = smoothstep(0.85, 1.0, sig);
        b = (bright*0.5*smoothstep(0.15, 0.7, sig) + thr*lockG*0.4) * (0.75 + 0.25*sin(uTime*0.5 + ph*3.0));
      } else if (isDust) {
        // three depths, three speeds: the near layer slides past, the far layer barely moves
        float spd = thr < 0.5 ? 2.0 : thr < 1.5 ? 1.0 : 0.25;
        float amp = thr < 0.5 ? 5.0 : thr < 1.5 ? 8.0 : 3.0;
        float rot = thr < 0.5 ? -0.009 : thr < 1.5 ? 0.0035 : 0.0004;
        p = rotY(homeP, uTime*rot) + drift(homeP, ph, uTime*spd)*amp;
        // near and middle dust tile around the camera, so you travel through it; the far shell rides with the view
        if (thr < 1.5) { float T = thr < 0.5 ? 180.0 : 420.0; vec2 rel = p.xz - uCam.xz; rel = mod(rel + T*0.5, T) - T*0.5; p.xz = uCam.xz + rel; }
        else p += uFocus;
        b *= (0.55 + 0.45*sin(uTime*(0.3 + h(id)*0.8) + ph) + uHigh*uReact*1.2*step(0.93, h(id*7.0))) * 1.6;
      } else {
        float s = sig + 0.035*sin(uTime*0.4 + ph) + 0.02*sin(uTime*1.3 + ph*2.0);
        float th = thr*0.7; e = smoothstep(th, th + 0.3, s); e = e*e*(3.0 - 2.0*e);
        vec3 lattice = floor(homeP/1.4 + 0.5)*1.4;                       // the coarse grid arrives before the detail
        vec3 target = mix(lattice, homeP, smoothstep(0.55, 1.0, e));
        target += (h3(id + floor(uTime*2.0)) - 0.5) * uMid * uReact * 0.12 * step(kind, 5.5);
        vec3 noiseP = kind > 11.5 ? homeP + (h3(id) - 0.5)*60.0 + drift(homeP, ph, uTime)*6.0
                                  : cloud(id) + uFocus + drift(homeP, ph, uTime)*10.0;
        vec3 swirl = normalize(h3(id + 9.0) - 0.5) * 12.0 * sin(e*3.14159);
        p = mix(noiseP, target, e) + swirl*(1.0 - e*e);
        b *= mix(0.08, 1.0, e);
        // most of the block stays dark while it waits: a fifth drift as visible noise, the rest light up as they head home
        wv = (h(id*5.1) < 0.12 ? 1.0 : smoothstep(0.55, 0.85, e)) * mix(uNear[ti], 1.0, smoothstep(0.1, 0.5, e));   // waiting noise only from the estates you're near
        // darkness: large slow patches that take whole sections of the building away; lit flats hold on longer
        float n = vn(homeP*0.12 + vec3(0.0, uTime*0.008, uTime*0.012))*0.55 + vn(homeP*0.33 + 11.0)*0.45;   // small scattered patches, never a missing chunk
        float lim = (kind < 0.5 || (kind > 4.5 && kind < 5.5)) ? uNeg*0.45 : (kind > 6.5 && kind < 7.5) || kind > 11.5 ? uNeg*0.35 : uNeg;
        b *= mix(1.0, smoothstep(lim - 0.06, lim + 0.06, n), e);
        if (kind > 9.5 && kind < 10.5) b *= mix(1.0, 0.3, smoothstep(0.75, 1.0, sig));   // the survey grid steps back once the block is whole
        if (kind > 11.5) b *= 2.4;
      }
      if (kind < 0.5) {
        float l = b;
        if (aColor.b > aColor.r) {                                       // a television: its own restless light
          float ft = uTime*(6.0 + 5.0*h(aWin*3.7)) + aWin*40.0;
          l *= 0.7 + 0.2*sin(ft) + 0.15*sin(ft*2.3 + 1.0) + 0.25*step(0.86, h(floor(uTime*3.0) + aWin*17.0));
        }
        l *= 1.0 + uBass*uReact*0.15;
        float formed = smoothstep(0.85, 1.0, e);
        float g = h(aWin*91.7), amt = 0.25 + 0.35*h(aWin*13.1);
        // the tower as the station's meter: floors map to frequencies, bass at the bottom, highs at the top
        float band = clamp((position.y - 5.5) / 75.0, 0.0, 1.0) * 15.0 + (h(aWin*7.7) - 0.5) * 2.5;
        int bi = int(clamp(floor(band + 0.5), 0.0, 15.0));
        float follows = step(h(aWin*29.3), 0.35 + 0.5*uEqAmt);
        l *= mix(1.0, 0.45 + 1.4*uEq[bi], follows * uEqAmt * min(uReact, 1.5) * formed * uAudio);
        if (g < 0.26) l *= 1.0 + uKick*uReact*amt*1.4*formed;
        else if (g < 0.36) l *= 1.0 + uSnare*uReact*amt*1.1*formed;
        // ordered dither: the light level decides how many of the window's cells are on
        float vis = mix(1.0, step(aX.x, clamp(l*1.25, 0.0, 1.0)), smoothstep(0.5, 0.9, e));
        b = (0.45 + 0.6*min(l, 1.4)) * vis * mix(0.3, 1.0, e);
      }
      // street lamps swell as you pass them, then settle behind you: the head bright enough to glow, its pool lifting with it
      if (aWin > 1.5) { float pass = 1.0 - smoothstep(18.0, 80.0, length(p.xz - uFocus.xz)); pass *= pass;
        b *= aWin < 2.5 ? mix(0.6, 4.0, pass) : 1.0 + 2.0*pass; }
      b *= wv;                                                          // waiting points stay dark until they're nearly home (windows included)
      // the air fizzes with the static: every floating particle flickers on its own fast rhythm, livelier the more static
      // there is, settling as a station comes clear. Now and then one sparks. Formed marks and the street stay steady.
      float loose = isDust ? 1.0 : (isRoute || isAir) ? 0.0 : 1.0 - smoothstep(0.5, 0.95, e);
      if (loose > 0.0) {
        float rate = 11.0 + 14.0*h(id*2.7);
        float r = h(floor(uTime*rate) + id*0.31);
        float amt = (0.35 + 0.65*uStatic) * loose;
        float spark = step(0.992, h(floor(uTime*9.0) + id*1.7)) * (0.4 + 0.6*uStatic) * loose;
        b *= max(0.05, 1.0 + amt*(r*2.0 - 1.0)) * (1.0 + 3.2*spark);
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float d = max(-mv.z, 0.1);
      b *= exp(-d*(isAir ? 0.0009 : 0.0028));
      if (isDust) b *= smoothstep(3.0, 14.0, d);                          // nothing pops right in front of the lens
      // the mark: noise is dots; a formed point takes its own shape
      float fm = isDust || isRoute ? 1.0 : smoothstep(0.6, 0.95, e);
      float mk = fm > 0.5 ? aMark.x : 0.0;
      float px = aX.y * uSize * uProj / d;
      float minPx = mk < 0.5 ? uPR : mk > 2.5 && mk < 3.5 ? uPR : uPR*3.0;
      float sizePx = clamp(mix(uPR*(1.0 + h(id*3.3)), max(px, minPx), fm), uPR*0.9, 11.0*uPR);
      vec4 c0 = projectionMatrix * mv;
      vec4 c1 = projectionMatrix * modelViewMatrix * vec4(p + aMark.yzw, 1.0);
      vec2 sd = (c1.xy/c1.w - c0.xy/c0.w) * vec2(uAspect, 1.0);
      vDir = length(sd) > 1e-6 ? normalize(sd) : vec2(1.0, 0.0);
      vC = aColor; vA = b; vM = mk; vPx = 1.0/sizePx;
      gl_PointSize = sizePx;
      gl_Position = c0;
    }`,
  fragmentShader: `uniform float uPR; varying vec3 vC; varying float vA; varying float vM; varying float vPx; varying vec2 vDir;
    void main(){
      vec2 q = gl_PointCoord - 0.5; q.y = -q.y;
      float t = 0.5*uPR*vPx + 0.001;                                    // a line one screen pixel wide
      bool on;
      if (vM < 0.5) on = vPx < 0.3 ? length(q) < 0.5 : true;            // dot
      else if (vM < 1.5) on = abs(q.x) <= t || abs(q.y) <= t;           // cross
      else if (vM < 2.5) { float r = dot(q, vec2(-vDir.y, vDir.x)); on = abs(r) <= t && abs(dot(q, vDir)) < 0.5; }   // dash
      else if (vM < 3.5) { float g = vPx > 0.34 ? 0.0 : vPx*0.5; on = max(abs(q.x), abs(q.y)) < 0.5 - g; }      // cell
      else on = abs(abs(q.x) - abs(q.y)) <= t*1.4;                      // diagonal cross
      if (!on) discard;
      gl_FragColor = vec4(vC*vA, 1.0);
    }`,
});
const estatePts = STATIONS.map(S => { const p = new THREE.Points(sliceGeo(S.first, S.last), pointsMat); p.frustumCulled = false; scene.add(p); return p; });
{ const p = new THREE.Points(sliceGeo(STATIONS[NS - 1].last, AIR_FIRST), pointsMat); p.frustumCulled = false; scene.add(p); }
const airPts = new THREE.Points(sliceGeo(AIR_FIRST, home.length / 3), pointsMat); airPts.frustumCulled = false; airPts.visible = false; scene.add(airPts);

/* ---------------- the beacon on the service tower: appears first, blinks slowly ---------------- */
const beaconMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uSig: U.uSig, uPR: U.uPR, uCol: { value: C('beacon') } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uTime, uPR; uniform float uSig[16]; attribute float aTower; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0);
    float on = smoothstep(0.06, 0.16, uSig[int(aTower + 0.5)]); float blink = step(0.62, fract(uTime*0.42)); vA = on * mix(0.12, 1.0, blink);
    gl_PointSize = 7.0*uPR; gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uCol; uniform float uPR; varying float vA; void main(){ vec2 q = abs(gl_PointCoord - 0.5);
    float core = step(max(q.x, q.y), 0.22); float arm = step(min(q.x, q.y), 0.08);
    gl_FragColor = vec4(uCol*vA*(core*1.6 + arm*0.5), 1.0); }`,
});
{ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(STATIONS.flatMap(S => [S.beacon.x, S.beacon.y, S.beacon.z]), 3)); g.setAttribute('aTower', new THREE.Float32BufferAttribute(STATIONS.map((S, i) => i), 1)); const b = new THREE.Points(g, beaconMat); b.frustumCulled = false; scene.add(b); }

/* ---------------- atmosphere: darkness with a low sodium haze, stronger as the signal arrives ---------------- */
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { uSignal: U.uSignal, uHaze: { value: C('haze') }, uSod: { value: C('sodium') }, uSlate: { value: C('slate') }, uTime: U.uTime },
  depthTest: false, depthWrite: false,
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`,
  fragmentShader: `uniform float uSignal, uTime; uniform vec3 uHaze, uSod, uSlate; varying vec2 vUv;
    void main(){ float y = vUv.y; float s = smoothstep(0.0, 1.0, uSignal);
      vec3 c = vec3(0.00009, 0.00006, 0.00004)*(0.3 + 0.7*y);       // true black, a breath warm: the dither leaves only a sparse grain
      // no painted haze any more: the street mist is in the scene, lit by the lamps
      gl_FragColor = vec4(c, 1.0); }`,
}));
sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

/* =====================================================================
   PRINT: tone, then ordered dither. Light is quantised to a few levels and the steps are broken up
   by a Bayer pattern, so haze becomes a fine checker of pixels and the marks stay crisp.
   ===================================================================== */
const Dither = {
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uCell: { value: 1.5 }, uAmt: { value: 0.9 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uCell, uAmt; varying vec2 vUv;
    float b2(vec2 a){ a = floor(a); return fract(dot(a, vec2(0.5, a.y*0.75))); }
    float b4(vec2 a){ return b2(0.5*a)*0.25 + b2(a); }
    float b8(vec2 a){ return b4(0.5*a)*0.25 + b2(a); }
    vec3 tone(vec3 c){ return 1.0 - exp(-c*1.5); }
    void main(){
      vec3 src = pow(tone(texture2D(tDiffuse, vUv).rgb), vec3(1.0/2.2));
      float L = max(max(src.r, src.g), src.b);
      vec3 hue = src / max(L, 1e-4);
      // quantise in a square-root space: fine steps in the dark, so near-black breaks into sparse grain
      float N = 7.0, M = sqrt(L);
      float Mq = min(1.0, floor(M*N + b8(floor(vUv*uRes/uCell))) / N);
      gl_FragColor = vec4(mix(src, hue*Mq*Mq, uAmt), 1.0);
    }`,
};
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const dith = new ShaderPass(Dither);
composer.addPass(dith);
// the earned glow: only a locked-in tower blooms, and only its brightest light (windows, the lit stair).
// It comes after the print, so the grain survives underneath. Off entirely the rest of the time.
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0, 0.55, 0.52);
{ const ss = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => ss(Math.ceil(w / 2), Math.ceil(h / 2)); }   // half size: soft light needs no detail
composer.addPass(bloom);
let glow = 0;

function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio(); dith.uniforms.uRes.value.set(w * pr, h * pr);
  // marks are sized in device pixels, so a Retina screen gets finer grain rather than the same grain at double the light
  U.uPR.value = 1; U.uAspect.value = w / h; U.uProj.value = (h * pr / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
}
new ResizeObserver(resize).observe(host); resize();

/* =====================================================================
   SOUND: placeholder broadcast (generated locally), static between stations, smoothed analysis
   ===================================================================== */
let ac = null, masterG = null, musicG, staticG, analyser, fft, stG = [], rx = [], whistle, whistleG, flutterLfo;
// each placeholder station gets its own loop: a different tempo, bassline and chord
const LOOPS = [   // placeholder broadcasts, one per station, in the station's genre
  { style: 'house', bpm: 124, bass: [0, 0, 3, 0, 5, 3, 0, -2], root: 110 },     // London Underground: house, garage
  { style: 'garage', bpm: 134, bass: [0, 3, 5, 3, 0, -2, 0, 3], root: 104 },    // Déjà Vu: garage, grime
  { style: 'jungle', bpm: 172, bass: [0, 3, 0, -2, 0, 3, 5, 7], root: 98 },     // Weekend Rush: jungle
  { style: 'jungle', bpm: 168, bass: [0, 0, -2, 3, 0, 0, 5, -2], root: 110 },   // Kool FM: jungle, drum & bass
  { style: 'garage', bpm: 132, bass: [0, 5, 3, 0, -2, 0, 3, -5], root: 117 },   // Heat FM
  { style: 'grime', bpm: 140, bass: [0, 0, 0, -5, 0, 0, -7, -5], root: 82 },    // Rinse FM: jungle, garage, grime
  { style: 'garage', bpm: 132, bass: [0, 7, 5, 3, 0, 3, 5, 10], root: 123 }];   // Delight FM: UK garage, 2-step
async function renderLoop(sr, V) {
  const bpm = V.bpm, st = 60 / bpm / 4, bars = 8, dur = bars * 16 * st;
  const c = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
  const mg = c.createGain(); mg.gain.value = .75; comp.connect(mg); mg.connect(c.destination);
  const nb = c.createBuffer(1, sr, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const env = (g, t, a, len) => { g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.001, t + len); };
  const noise = (t, len, type, f, q, a) => { const s = c.createBufferSource(); s.buffer = nb; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); env(g, t, a, len); s.connect(fl); fl.connect(g); g.connect(comp); s.start(t, Math.random() * .5); s.stop(t + len + .02); };
  const kick = t => { const os = c.createOscillator(), g = c.createGain(); os.frequency.setValueAtTime(160, t); os.frequency.exponentialRampToValueAtTime(42, t + .12); env(g, t, 1, .32); os.connect(g); g.connect(comp); os.start(t); os.stop(t + .35); };
  const snare = (t, a) => { noise(t, .18, 'bandpass', 1900, .7, .9 * a); };
  const hat = (t, a) => noise(t, .045, 'highpass', 7500, .5, .28 * a);
  const bass = V.bass;
  for (let b = 0; b < bars; b++) {
    const t0 = b * 16 * st;
    for (let i = 0; i < 16; i++) {
      const t = t0 + i * st, sw = i % 2 ? st * 0.3 : 0;                 // garage and house swing their off-sixteenths
      if (V.style === 'house') { if (i % 4 === 0) kick(t); if (i === 4 || i === 12) snare(t, .55); if (i % 4 === 2) hat(t, 1.2); else if (i % 2) hat(t + sw, .35); }
      else if (V.style === 'garage') { if (i === 0 || i === 10 || (b % 2 && i === 7)) kick(t); if (i === 4 || i === 12) snare(t, .9); if (i === 15 && b % 2) snare(t + sw, .35); if (i % 2 === 0 || i === 3 || i === 11) hat(t + sw, i % 4 === 2 ? 1 : .5); }
      else if (V.style === 'grime') { if (i === 0 || (b % 2 ? i === 6 : i === 11)) kick(t); if (i === 8) snare(t, 1.1); if (i % 2 === 0) hat(t, i % 4 === 0 ? .8 : .4); }
      else { if (i === 0 || i === 10 || (b % 2 && i === 2)) kick(t); if (i === 4 || i === 12) snare(t, 1); if (i === 7 || i === 9 || i === 15) snare(t, .3); if (i % 2 === 0) hat(t, i % 4 === 2 ? 1 : .6); }
    }
    const os = c.createOscillator(), g = c.createGain(), bt = 16 * st; os.frequency.value = 55 * Math.pow(2, bass[b] / 12);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.55, t0 + .02); g.gain.setValueAtTime(.55, t0 + bt * .85); g.gain.linearRampToValueAtTime(0, t0 + bt - .01); os.connect(g); g.connect(comp); os.start(t0); os.stop(t0 + bt);
  }
  const pf = c.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 900; const pg = c.createGain(); pg.gain.value = .05; pf.connect(pg); pg.connect(comp);
  [12, 15, 19, 24].forEach(n => [-7, 7].forEach(d => { const os = c.createOscillator(); os.type = 'sawtooth'; os.frequency.value = V.root * Math.pow(2, (n - 12) / 12); os.detune.value = d; os.connect(pf); os.start(0); os.stop(dur); }));
  return await c.startRendering();
}
async function startAudio() {
  if (ac) { if (ac.state !== 'running') await ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  analyser = ac.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.6; fft = new Uint8Array(analyser.frequencyBinCount);
  const master = ac.createGain(); master.gain.value = 0.8 * (pwr.done ? 1 : 0.12 + 0.88 * pwr.p); master.connect(ac.destination); masterG = master;
  musicG = ac.createGain(); musicG.gain.value = 0; musicG.connect(analyser); analyser.connect(master);
  staticG = ac.createGain(); staticG.gain.value = 0;
  const lp = ac.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 3200; lp.Q.value = .25; lp.connect(staticG); staticG.connect(master);
  // FM between stations: bright hiss that swells and thins, crackle, the odd pop
  const SR = ac.sampleRate, nb = ac.createBuffer(1, SR * 7, SR), d = nb.getChannelData(0); let last = 0, crack = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, swish = 0.72 + 0.18 * Math.sin(t * 2 * Math.PI / 7 * 3) + 0.1 * Math.sin(t * 2 * Math.PI / 7 * 11 + 1);
    last = last * .35 + (Math.random() * 2 - 1) * .65;
    if (Math.random() < 14 / SR) crack = (Math.random() < 0.15 ? 1.6 : 0.7) * (Math.random() < 0.5 ? -1 : 1);
    d[i] = last * swish * 0.8 + crack; crack *= 0.93;
  }
  const ns = ac.createBufferSource(); ns.buffer = nb; ns.loop = true; ns.connect(lp); ns.start();
  whistle = ac.createOscillator(); whistle.type = 'sine'; whistleG = ac.createGain(); whistleG.gain.value = 0; whistle.connect(whistleG); whistleG.connect(master); whistle.start();
  const lfo = ac.createOscillator(); lfo.frequency.value = 6.3; lfo.start(); flutterLfo = lfo;
  musicG.gain.value = 1;
  // every station is always broadcasting; tuning only decides how much of each reaches you
  // each station reaches you through its own reception: drive into a soft clipper (breaking up), a lowpass (muffled),
  // a flutter (wavering), then its level. Locked on, all of it is transparent.
  const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1, a = Math.abs(x); curve[i] = a < 0.85 ? x : Math.sign(x) * (0.85 + 0.15 * Math.tanh((a - 0.85) / 0.15)); }
  STATIONS.forEach((S, i) => {
    const g = ac.createGain(); g.gain.value = 0; g.connect(musicG); stG[i] = g;
    const drive = ac.createGain(), shaper = ac.createWaveShaper(), post = ac.createGain(), lpf = ac.createBiquadFilter(), am = ac.createGain(), depth = ac.createGain();
    shaper.curve = curve; shaper.oversample = '2x'; lpf.type = 'lowpass'; lpf.frequency.value = 18000; lpf.Q.value = 0.7; depth.gain.value = 0;
    flutterLfo.connect(depth); depth.connect(am.gain);
    drive.connect(shaper); shaper.connect(post); post.connect(lpf); lpf.connect(am); am.connect(g);
    rx[i] = { drive, post, lpf, am, depth, drop: 1 };
    if (S.el) ac.createMediaElementSource(S.el).connect(drive);
  });
  const bufs = await Promise.all(STATIONS.map((S, i) => S.el ? null : renderLoop(ac.sampleRate, S.loop || LOOPS[i % LOOPS.length])));
  bufs.forEach((buf, i) => { if (!buf) return; const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(rx[i].drive); src.start(0, (Date.now() / 1000) % buf.duration); });
}
// the tapes: one media element each, streamed only while you're near that station. They run on a broadcast clock:
// where you join is set by the time of day, so tuning away and back means you missed what played in between.
STATIONS.forEach(S => { if (!S.tapes) return; const el = new Audio(); el.preload = 'none'; el.crossOrigin = 'anonymous'; el.loop = S.tapes.length === 1; el.src = S.tapes[0][0]; el.dataset.k = 0; S.el = el; S.gapUntil = 0; });
// a station with several sets plays them in a running order on the clock: which set is on air, and how far in, depends on the time
const SETLEN = 900;
const slot = (S, i) => { const n = S.tapes.length, t = (Date.now() / 1000 + i * 311) % (n * SETLEN), k = Math.floor(t / SETLEN); return { k, t: t - k * SETLEN }; };
function unlockTapes() { STATIONS.forEach(S => { if (S.el) { const p = S.el.play(); if (p) p.then(() => S.el.pause()).catch(() => {}); } }); }
function tapes() {
  STATIONS.forEach((S, i) => {
    if (!S.el || !ac) return;
    const el = S.el, near = Math.abs(nav.u - i) < 1.15;
    if (!near) { if (!el.paused) el.pause(); return; }
    if (el.dataset.busy) return;
    const k = slot(S, i).k, changing = +el.dataset.k !== k;
    if (!el.paused && !changing) return;
    el.dataset.busy = 1;
    if (changing) { S.gapUntil = performance.now() + 1400; el.pause(); el.src = S.tapes[k][0]; el.dataset.k = k; }   // changeover: a moment of dead air
    const go = () => { try { el.currentTime = slot(S, i).t; } catch (e) {} el.play().catch(() => {}).finally(() => { delete el.dataset.busy; }); };
    if (!changing && el.readyState >= 1) go(); else { el.preload = 'auto'; el.addEventListener('loadedmetadata', go, { once: true }); el.load(); }
  });
}
const band = (lo, hi) => { const n = fft.length, f = (ac ? ac.sampleRate : 48000) / 2 / n; let s = 0, c = 0; for (let i = Math.floor(lo / f); i <= Math.min(n - 1, Math.ceil(hi / f)); i++) { s += fft[i]; c++; } return c ? s / c / 255 : 0; };
const env = { bass: 0, mid: 0, high: 0 }, slow = { k: 0, s: 0 }, beat = { k: 0, s: 0 };
const eq = new Float32Array(16), eqPk = new Float32Array(16).fill(0.3), eqFl = new Float32Array(16).fill(0.05);
function listen(dt) {
  if (REC) { if (recF) { fft = recF.fft; U.uStatic.value += (recF.st - U.uStatic.value) * Math.min(1, dt * 4); analyse(dt, U.uSignal.value); } return; }
  if (!ac || !analyser) return;
  const s = U.uSignal.value, now = ac.currentTime;
  tapes();
  const nowMs = performance.now(), T = now;
  // reception follows the dial itself (gliding), not the slower picture: you hear a station before its tower forms.
  // level: how much reaches you; q: how clean it is. Close neighbours fight, the stronger pushing the weaker in and out.
  let best = 0, clear = 0, nearD = 9;
  const lv = [], qq = [], st = [], du = []; let bi = 0;
  const fNow = freqAt(nav.view);
  for (let i = 0; i < NS; i++) {
    const d = Math.abs(nav.view - i), sm = x => x * x * (3 - 2 * x), cl = (a, b, x) => sm(Math.min(1, Math.max(0, (x - a) / (b - a))));
    // two measures of nearness: along the walk, and in megahertz. Stations close on the band (92.3 and 92.5) bleed into each other
    const dm = Math.abs(fNow - STATIONS[i].f);
    lv[i] = Math.max(1 - cl(0.05, 0.36, d), 1 - cl(0.08, 0.35, dm)); qq[i] = Math.max(1 - cl(0.015, 0.22, d), 1 - cl(0.02, 0.2, dm)); nearD = Math.min(nearD, d); du[i] = d;
    st[i] = lv[i] * (0.78 + 0.22 * Math.sin(T * 0.7 + i * 1.3) * Math.sin(T * 1.9 + i * 0.7)); if (st[i] > best) { best = st[i]; bi = i; }
  }
  for (let i = 0; i < NS; i++) {
    const g = stG[i], r = rx[i]; if (!g || !r) continue;
    // locked dead on a station, it owns the air: neighbours fall silent
    const lockOn = 1 - Math.min(1, Math.max(0, (du[bi] - 0.01) / 0.04));
    const capture = (best > 0 ? Math.min(1, Math.pow(st[i] / best, 2.2)) : 0) * (i === bi ? 1 : 1 - lockOn), q = qq[i], off = 1 - q;
    if (Math.random() < off * dt * 2.5) r.drop = 0.15 + Math.random() * 0.4;                    // the signal drops out for a moment
    r.drop += (1 - r.drop) * Math.min(1, dt * 7);
    const gap = nowMs < (STATIONS[i].gapUntil || 0) ? 0 : 1;
    g.gain.setTargetAtTime(lv[i] * capture * r.drop * gap, now, 0.06);
    r.drive.gain.setTargetAtTime(1 + off * 4.5, now, 0.08); r.post.gain.setTargetAtTime(1 / (1 + off * 1.6), now, 0.08);
    r.lpf.frequency.setTargetAtTime(700 + q * q * 17000, now, 0.08);
    r.depth.gain.setTargetAtTime(off * 0.32 * lv[i], now, 0.1);
    clear = Math.max(clear, lv[i] * q * capture);
  }
  staticG.gain.setTargetAtTime(0.015 + 0.3 * Math.pow(1 - clear, 1.3), now, 0.08);
  U.uStatic.value += ((1 - clear) - U.uStatic.value) * Math.min(1, dt * 4);
  // the heterodyne whistle: a thin tone that slides as you tune, only just off a station
  const wd = nearD, wAmt = wd > 0.04 && wd < 0.34 ? Math.sin(Math.PI * (wd - 0.04) / 0.3) : 0;
  whistle.frequency.setTargetAtTime(260 + wd * 7200, now, 0.05); whistleG.gain.setTargetAtTime(0.012 * wAmt * wAmt, now, 0.08);
  analyser.getByteFrequencyData(fft);
  analyse(dt, s);
}
// the music read off the analyser: envelopes, beats and the 16-band meter the towers light by
function analyse(dt, s) {
  // smoothed envelopes: quick to rise, slow to fall, so the city listens rather than flashes
  for (const [k, v] of [['bass', band(30, 140)], ['mid', band(300, 2000)], ['high', band(4000, 12000)]]) {
    const rate = v > env[k] ? 6 : 1.6; env[k] += (v - env[k]) * Math.min(1, dt * rate);
  }
  U.uBass.value = Math.max(0, env.bass - 0.35) * 1.8; U.uMid.value = env.mid; U.uHigh.value = env.high;
  const k = band(40, 110), sn = band(1500, 4000);
  slow.k += (k - slow.k) * Math.min(1, dt * 2.5); slow.s += (sn - slow.s) * Math.min(1, dt * 2.5);
  beat.k = Math.max(beat.k * Math.exp(-dt * 5.5), Math.min(1, Math.max(0, (k - slow.k) * 5)));
  beat.s = Math.max(beat.s * Math.exp(-dt * 6.5), Math.min(1, Math.max(0, (sn - slow.s) * 7)));
  U.uKick.value = beat.k * s; U.uSnare.value = beat.s * s; U.uAudio.value = Math.min(1, U.uAudio.value + dt * 0.5);
  for (let i = 0; i < 16; i++) {
    const lo = 40 * Math.pow(12000 / 40, i / 16), hi = 40 * Math.pow(12000 / 40, (i + 1) / 16), v = band(lo, hi);
    eqPk[i] = Math.max(v, eqPk[i] - dt * 0.05); eqFl[i] = Math.min(v, eqFl[i] + dt * 0.02);   // running range per band
    const n = Math.min(1, Math.max(0, (v - eqFl[i]) / Math.max(0.05, eqPk[i] - eqFl[i])));
    eq[i] = n > eq[i] ? n : eq[i] * Math.exp(-dt * 9);                                       // snap up, fall away fast
    U.uEq.value[i] = eq[i] * s;
  }
}
// recording mode (#rec): a page driven frame by frame from outside, for rendering clips. The audio is prepared
// offline; each step hands in the dial position, the analyser's spectrum and how much static there is.
const REC = new URLSearchParams(location.hash.slice(1)).has('rec');
let recF = null;

/* =====================================================================
   TUNING: position along the walk is the frequency. Arrows or a swipe move you; near a station the dial
   eases onto it and the tower locks in. Empty dial between stations passes quickly.
   ===================================================================== */
const BAND = [87.5, 108.0], EDGE = 0.7, EDGE_LO = 1.4;   // the bottom of the dial is longer: it's the sky the opening hangs in
function freqAt(u) {
  if (u <= 0) return STATIONS[0].f + u / EDGE_LO * (STATIONS[0].f - BAND[0]);
  if (u >= NS - 1) return STATIONS[NS - 1].f + (u - NS + 1) / EDGE * (BAND[1] - STATIONS[NS - 1].f);
  const i = Math.floor(u), t = u - i; return STATIONS[i].f + t * (STATIONS[i + 1].f - STATIONS[i].f);
}
function uAt(f) {
  if (f <= STATIONS[0].f) return (f - STATIONS[0].f) / (STATIONS[0].f - BAND[0]) * EDGE_LO;
  if (f >= STATIONS[NS - 1].f) return NS - 1 + (f - STATIONS[NS - 1].f) / (BAND[1] - STATIONS[NS - 1].f) * EDGE;
  for (let i = 0; i < NS - 1; i++) if (f <= STATIONS[i + 1].f) return i + (f - STATIONS[i].f) / (STATIONS[i + 1].f - STATIONS[i].f);
  return 0;
}
const params = new URLSearchParams(location.hash.slice(1));
for (const k of ['density', 'size', 'eq', 'camera', 'neg', 'dither', 'cell', 'react']) if (params.has(k)) ctl[k] = +params.get(k);
const freeze = params.has('t') ? +params.get('t') : null;
const nav = { u: params.has('f') ? uAt(+params.get('f')) : -EDGE_LO, v: 0, dir: 0, touched: false };
nav.view = nav.u;   // what you see and hear: glides after the dial, about half a second behind a tap
const sig = new Array(NS).fill(0);

const clampU = u => Math.max(-EDGE_LO, Math.min(NS - 1 + EDGE, u));
const keys = new Set();
// a tap nudges the dial a fraction for fine tuning; holding the key travels
let holdT = 0;
window.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); wake(); if (!e.repeat && !keys.has(e.key)) { nav.u = clampU(nav.u + (e.key === 'ArrowRight' ? 0.03 : -0.03)); holdT = 0; } keys.add(e.key); } });
window.addEventListener('keyup', e => { keys.delete(e.key); if (!keys.size) holdT = 0; });
// scroll and touch move the dial directly (a good swipe is about one station), and leave a little momentum
let held = 0;
host.addEventListener('wheel', e => { e.preventDefault(); const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : 1);
  nav.u = clampU(nav.u + d * 0.0012); nav.v = Math.max(-0.5, Math.min(0.5, nav.v * 0.7 + d * 0.004)); held = 0.2; wake(); }, { passive: false });
let tx = null, tt = 0;
host.addEventListener('touchstart', e => { tx = e.touches[0].clientX; tt = performance.now(); nav.v = 0; held = 1e9; wake(); }, { passive: true });
host.addEventListener('touchmove', e => { if (tx == null) return; e.preventDefault(); const x = e.touches[0].clientX, now = performance.now();
  const du = -(x - tx) * 1.4 / Math.max(320, innerWidth); nav.u = clampU(nav.u + du); nav.v = du / Math.max(0.008, (now - tt) / 1000); tx = x; tt = now; }, { passive: false });
host.addEventListener('touchend', () => { tx = null; held = 0; nav.v = Math.max(-0.5, Math.min(0.5, nav.v)); });

function steer(dt) {
  if (ctl.auto && !keys.size && Math.abs(nav.v) < 0.05) {          // review mode: drift to the next station every so often
    autoT += dt; if (autoT > 26) { autoT = 0; autoTarget = (Math.round(nav.u) + 1) % NS; }
    if (autoTarget != null) { const d = autoTarget - nav.u; if (Math.abs(d) > 0.005) nav.u += Math.sign(d) * Math.min(Math.abs(d), dt * Math.min(0.45, 0.2 + Math.abs(d))); else autoTarget = null; }
  }
  const dir = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  holdT = dir ? holdT + dt : 0;
  if (holdT > 0.25) nav.v += dir * dt * 1.4;
  nav.v = Math.max(-0.5, Math.min(0.5, nav.v));                      // about two seconds from one station to the next
  held = Math.max(0, held - dt);
  if (held > 0) { nav.u = clampU(nav.u); return; }                    // a finger on the glass is in charge
  if (!dir || holdT <= 0.25) nav.v *= Math.exp(-dt * 2.2);            // no pull towards stations: the dial rests where you leave it
  nav.u = Math.max(-EDGE_LO, Math.min(NS - 1 + EDGE, nav.u + nav.v * dt));
  if (nav.u <= -EDGE_LO || nav.u >= NS - 1 + EDGE) nav.v *= -0.2;
}
let autoT = 0, autoTarget = null;

const smooth = t => t * t * (3 - 2 * t);
function along(u, get) {                                               // eased between stations: linger at towers, cross the gaps
  if (u <= 0) return get(0); if (u >= NS - 1) return get(NS - 1);
  const i = Math.floor(u), t = smooth(u - i); return get(i) * (1 - t) + get(i + 1) * t;
}

let camT = 0, last = performance.now();
// key-image framing, only for stills: #key hides the displays; kx/ky shift the lens, kz moves the camera in or out
const KEY = { x: +(params.get('kx') || 0), y: +(params.get('ky') || 0), z: +(params.get('kz') || 1), energy: +(params.get('ke') || 0), fizz: +(params.get('kf') || 0.2) };
if (params.has('key')) document.documentElement.classList.add('key');
const t0 = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const t = freeze ?? (REC ? window.__recT0 + now / 1000 : (now - t0) / 1000);
  if (freeze == null && !REC) steer(dt);
  nav.view = freeze != null ? nav.u : nav.view + (nav.u - nav.view) * Math.min(1, dt * 6);
  // each station's signal: strongest on its frequency, gone a third of the way to the next. Lock-in is slow, letting go quicker.
  let amb = 0;
  for (let i = 0; i < NS; i++) {
    const target = 1 - smooth(Math.min(1, Math.max(0, (Math.abs(nav.view - i) - 0.03) / 0.27)));
    sig[i] += (target - sig[i]) * Math.min(1, freeze != null ? 1 : dt * (target > sig[i] ? 0.45 : 0.8));
    U.uSig.value[i] = sig[i]; amb = Math.max(amb, sig[i]);
    U.uNear.value[i] = 1 - smooth(Math.min(1, Math.max(0, (Math.abs(nav.view - i) - 0.3) / 0.5)));
  }
  U.uSig.value[NS] = amb;
  U.uSignal.value = amb; U.uTime.value = t; U.uSize.value = ctl.size; U.uEqAmt.value = ctl.eq; U.uDensity.value = ctl.density; U.uReact.value = ctl.react; U.uNeg.value = ctl.neg;
  dith.uniforms.uAmt.value = ctl.dither; dith.uniforms.uCell.value = ctl.cell;
  if (!ac && !REC) U.uStatic.value += ((1 - amb) - U.uStatic.value) * Math.min(1, dt * 4);
  listen(dt);
  // key image only: no sound plays when rendering a still, so stand in for a loud moment of the tape,
  // the windows following the music, a kick landing, a little static in the air
  if (KEY.energy > 0) {
    const e = KEY.energy; U.uAudio.value = 1; U.uKick.value = 0.9 * e; U.uSnare.value = 0.6 * e; U.uBass.value = 0.7 * e;
    for (let i = 0; i < 16; i++) U.uEq.value[i] = e * Math.min(1, Math.max(0.15, 0.62 + 0.38 * Math.sin(i * 1.9 + 0.7) + 0.2 * Math.sin(i * 4.3)));
    U.uStatic.value = KEY.fizz;
  }
  // the camera floats around whichever estate you're nearest, pulling back as it crosses between them.
  // The lens stays level and shifts up, so verticals stay vertical.
  camT += dt * ctl.camera * (freeze != null ? 0 : 1);
  const ct = freeze != null ? freeze * ctl.camera : camT;
  const fx = along(nav.view, i => STATIONS[i].mid.x), fz = along(nav.view, i => STATIONS[i].mid.z);
  const edgeOut = nav.view < 0 ? Math.min(-nav.view, 0.45) : nav.view > NS - 1 ? nav.view - NS + 1 : 0;
  // the opening hangs high over London; tuning down from it is one long descent to street level at the first tower
  const air = 1 - smooth(Math.min(1, Math.max(0, (nav.view - TITLE_U - 0.25) / (EDGE_LO - 0.35))));
  const gap = nav.view > 0 && nav.view < NS - 1 ? Math.sin(Math.PI * (nav.view - Math.floor(nav.view))) : 0;
  const face = along(nav.view, i => STATIONS[i].site.rot);
  const ang = 0.45 - face + ct * 0.012 + 0.15 * Math.sin(ct * 0.013);
  const scale = Math.max(0.8, Math.min(1.35, along(nav.view, i => STATIONS[i].size) / 71.5));   // bigger estates, further back
  estatePts.forEach((p, i) => { p.visible = Math.abs(nav.view - i) < 1.3; });
  const rad = KEY.z * (150 * scale + 14 * Math.sin(ct * 0.017 + 1.0) + 5 * gap + 60 * edgeOut - 8 * amb) * (camera.aspect < 0.8 ? 1.2 : 1);
  const hgt = 7 + 4 * Math.sin(ct * 0.011 + 2.0) + 2 * Math.sin(ct * 0.029) + 3 * gap;
  const up = 330 * air, back = 230 * air;
  U.uAir.value = air; airPts.visible = air > 0.005;
  camera.position.set(fx + Math.sin(ang) * (rad + back), hgt + up, fz + Math.cos(ang) * (rad + back));
  camera.lookAt(fx, hgt + up * 0.42, fz);                                // up high it looks down across the city
  camera.updateProjectionMatrix();
  const focusY = along(nav.view, i => STATIONS[i].TH * 0.5 + 3) * (1 - 0.65 * gap) + 3 * Math.sin(ct * 0.009);   // between stations the view drops to street level
  camera.projectionMatrix.elements[9] = camera.projectionMatrix.elements[5] * (focusY - hgt) / rad * (1 - air);
  camera.projectionMatrix.elements[8] += KEY.x; camera.projectionMatrix.elements[9] += KEY.y;   // key-image framing: lens shift only, verticals stay vertical
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  U.uCam.value.copy(camera.position); U.uFocus.value.set(fx, 0, fz);
  // the dial: the frequency, pinned, always bright; weak signal shows only as segments dropping out.
  // On a station its name lights up to the left. What's playing you only find out by listening.
  const f = freqAt(nav.view), locked = amb > 0.85 && Math.abs(nav.view - Math.round(nav.view)) < 0.04;
  const clear = ac ? 1 - U.uStatic.value : amb;
  if (dial.live) {
    // the frequency is pinned at the centre. The station's name sits under it and is there only when you're
    // actually on the station: it assembles segment by segment on the lock and comes apart when you tune off.
    const n = Math.min(NS - 1, Math.max(0, Math.round(nav.view))), S = STATIONS[n];
    const fs = locked ? S.f.toFixed(1) : f.toFixed(1);
    if (fs !== freqLCD.text) { freqLCD.setText(fs); centre(freqLCD, lay.k); }
    if (locked && dial.on !== n) { dial.on = n; nameLCD.setPresence(0); nameLCD.setText(toLCD(S.name)); centre(nameLCD, lay.kn); nameLCD.setPresence(1); }
    else if (!locked && dial.on >= 0) { dial.on = -1; nameLCD.setPresence(0); }
    freqLCD.setQuality(0.55 + 0.45 * clear); nameLCD.setQuality(clear);
  }
  // the title sits at the start of the dial like a station with no tower. After the tap it forms segment by segment,
  // like a tower coming in; tune away and it breaks up and drifts off; come back and it rebuilds.
  const tOff = nav.view - TITLE_U;
  const tTarget = titleOn ? 1 - smooth(Math.min(1, Math.max(0, (Math.abs(tOff) - 0.2) / 0.3))) : 0;
  tsig += (tTarget - tsig) * Math.min(1, dt * (tTarget > tsig ? 0.75 : 0.9));
  powerTick(dt);
  titleLCD.setPresence(reducedMotion ? (tTarget > 0.5 ? 1 : 0) : Math.min(1, tsig / 0.9));
  titleLCD.setGhost(titleOn ? 1 - smooth(Math.min(1, Math.max(0, (Math.abs(tOff) - 0.42) / 0.15))) : 1);   // only the empty cells fade, late
  if (!reducedMotion) titleLCD.el.style.transform = `translateX(${(-tOff * innerWidth * 0.45).toFixed(1)}px)`;
  // the frequency waits until the title has gone, then comes on segment by segment; back in the sky it goes again
  if (pwr.done) { const fOn = tOff > 0.5; if (fOn && !dial.live) goLive(); freqLCD.setPresence(fOn ? 1 : 0); freqLCD.setGhost(fOn ? 1 : 0); }
  titleLCD.tick(dt); freqLCD.tick(dt); nameLCD.tick(dt);
  // glow follows the lock: grows as the station comes clear, gone quicker when you tune away
  const lockedness = smooth(Math.min(1, Math.max(0, (amb - 0.82) / 0.18))) * (1 - smooth(Math.min(1, Math.abs(nav.view - Math.round(nav.view)) / 0.08)));
  glow += (lockedness - glow) * Math.min(1, dt * (lockedness > glow ? 0.9 : 3));
  // the glow is always there for the lamps you pass; a locked tower lowers the bar so its windows join in
  bloom.strength = Math.max(0.8, 0.85 * glow); bloom.threshold = 0.88 - 0.36 * glow;
  composer.render();
  if (!REC) requestAnimationFrame(frame);
}

/* ---------------- interface and developer controls ---------------- */
const dialEl = document.getElementById('dial'), hintEl = document.getElementById('hint');
const touch = matchMedia('(pointer: coarse)').matches;
hintEl.textContent = touch ? 'Swipe to tune' : '←  →  to tune';
function wake() { if (!nav.touched) nav.touched = true; }
// the title: before the tap, only its unlit cells. A tap starts the sound and the title forms; the frequency
// display comes on at the bottom.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches, TITLE_U = -EDGE_LO;  // where the dial starts: high above the city
const titleLCD = createLCD(document.getElementById('title'), { stagger: 1.1 }), freqLCD = createLCD(dialEl, { stagger: 0.5 }), nameLCD = createLCD(dialEl, { stagger: 0.4 });
const dial = { live: false, on: -1 };
let titleOn = false, tsig = 0;
titleLCD.setText('LOCKED IN'); titleLCD.setMode('locked'); titleLCD.setPresence(0);
nameLCD.setMode('locked'); nameLCD.setPresence(0); nameLCD.setGhost(0); nameLCD.el.classList.add('name');
// one letter height for every line, chosen so the longest station line fits the screen
let lay = { k: 0.42, kn: 0.28 };
const LONGEST_NAME = Math.max(...STATIONS.map(S => measure(S.name)));
function centre(l, k) { l.el.style.transform = `translateX(${(innerWidth / 2 - measure(l.text || ' ') * k / 2).toFixed(2)}px)`; }
function layoutDisplays() {
  lay.k = Math.min(0.42, (innerWidth - 40) / measure('100.3'));
  lay.kn = Math.min(lay.k * 0.66, (innerWidth - 40) / LONGEST_NAME);
  freqLCD.setScale(lay.k); nameLCD.setScale(lay.kn);
  centre(freqLCD, lay.k); centre(nameLCD, lay.kn);
  const tk = Math.min(1.05, (innerWidth - 56) / measure('LOCKED IN'));
  titleLCD.setScale(tk);
  Object.assign(titleLCD.el.style, { left: ((innerWidth - measure('LOCKED IN') * tk) / 2).toFixed(1) + 'px', top: (innerHeight * 0.42 - 31 * tk).toFixed(1) + 'px' });
}
layoutDisplays(); addEventListener('resize', layoutDisplays);
freqLCD.setText(freqAt(nav.view).toFixed(1)); freqLCD.setMode('locked'); freqLCD.setPresence(0); freqLCD.setGhost(0); layoutDisplays();   // no dial until the title has gone
function goLive() { dial.live = true; freqLCD.setText(freqAt(nav.view).toFixed(1)); centre(freqLCD, lay.k); }
// the opening: the title answers the dial. The first nudge lights a few pieces of it; tuning on lights more, by
// how far you've moved, until LOCKED IN is spelt out. Then it holds a moment and breaks up as you head in.
// The static starts with the first key press or touch (browsers allow sound only then) and swells with the word.
const begin = document.getElementById('begin');
begin.textContent = touch ? 'Swipe to tune' : '\u2190  \u2192  to tune';
const pwr = { p: 0, done: false, started: false, BUILD: 0.1 };
function powerOn() {   // the first gesture: unlock the sound
  if (pwr.started || pwr.done) return;
  pwr.started = true; unlockTapes(); startAudio().catch(() => {});
}
function powerTick(dt) {
  if (pwr.done) return;
  const moved = Math.abs(nav.view - TITLE_U);
  if (moved < 0.002 && pwr.p === 0) return;                         // nothing until you touch the dial
  begin.classList.add('gone');
  pwr.p = Math.max(pwr.p, Math.min(1, moved / pwr.BUILD), 3 / titleLCD.litCount);   // one way: the first nudge always lights a few
  const n = Math.max(1, Math.floor(pwr.p * titleLCD.litCount + 1e-6));
  titleLCD.setBuild(n);
  if (masterG) masterG.gain.setTargetAtTime(0.8 * (0.12 + 0.88 * pwr.p), ac.currentTime, 0.05);
  if (n >= titleLCD.litCount) powerDone();
}
function powerDone() {
  pwr.done = true;
  titleLCD.setBuild(null); titleOn = true; tsig = 1; titleLCD.pulse();
  if (masterG) masterG.gain.setTargetAtTime(0.8, ac.currentTime, 0.1);
  lockClick();
}
// a short click of the signal catching
function lockClick() {
  if (!ac) return;
  const t = ac.currentTime, len = 0.05, b = ac.createBuffer(1, Math.ceil(ac.sampleRate * len), ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.008));
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = b; f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 1.2; g.gain.value = 0.5;
  src.connect(f); f.connect(g); g.connect(masterG || ac.destination); src.start(t);
}
addEventListener('keydown', e => { if (e.key.startsWith('Arrow')) powerOn(); });
addEventListener('pointerdown', powerOn); addEventListener('touchend', powerOn);

// the developer controls exist only with #dev in the address; everyone else gets the piece as it is
const panel = document.getElementById('dev');
if (!params.has('dev')) panel.remove(); else {
const defs = [['density', 0.1, 1, 0.01], ['size', 0.3, 2.5, 0.01], ['neg', 0, 0.85, 0.01], ['dither', 0, 1, 0.01], ['cell', 1, 4, 0.1], ['eq', 0, 1, 0.01], ['react', 0, 2.5, 0.01], ['camera', 0, 3, 0.01]];
const label = { density: 'Particle density', size: 'Mark size', neg: 'Negative space', dither: 'Dither', cell: 'Dither size', eq: 'Meter response', react: 'Audio reactivity', camera: 'Camera movement' };
panel.innerHTML = '<div class="row"><label><input type="checkbox" id="auto"> Auto tune</label><span class="k">D hides</span></div>' +
  defs.map(([k, a, b, s]) => `<div class="row"><span>${label[k]}</span><input type="range" min="${a}" max="${b}" step="${s}" value="${ctl[k]}" data-k="${k}"><output>${(+ctl[k]).toFixed(2)}</output></div>`).join('');
panel.querySelectorAll('input[type=range]').forEach(el => {
  el.addEventListener('input', () => { const k = el.dataset.k; ctl[k] = +el.value; el.nextElementSibling.textContent = (+el.value).toFixed(2); });
  el.addEventListener('keydown', e => { if (e.key.startsWith('Arrow')) e.preventDefault(); });   // arrows tune the radio, not the sliders
});
document.getElementById('auto').checked = ctl.auto;
document.getElementById('auto').addEventListener('change', e => { ctl.auto = e.target.checked; autoT = 30; });
window.addEventListener('keydown', e => { if (e.key === 'd' || e.key === 'D') panel.classList.toggle('hidden'); });
}
if (params.has('clean')) { begin.classList.add('gone'); pwr.done = true; titleOn = true; tsig = 1; dial.live = true; freqLCD.setMode('locked'); if (panel.isConnected) panel.classList.add('hidden'); }

if (REC) {
  // the clock starts where the key image was taken, so the camera begins at the same angle
  const T0 = +(params.get('t0') || 180); let simNow = 0; last = 0; camT = T0 * ctl.camera;
  tsig = 0;                                                         // clips start mid-dial: no title
  window.__rec = { step(ms, u, fftArr, st) { nav.u = u; recF = { fft: Uint8Array.from(fftArr), st }; simNow += ms; frame(simNow); },
    t0: T0, setView(u) { nav.u = nav.view = u; } };
  window.__recT0 = T0; document.getElementById('veil').style.display = 'none';
} else requestAnimationFrame(frame);
document.getElementById('veil').style.opacity = 0;
