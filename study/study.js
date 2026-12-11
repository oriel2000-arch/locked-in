// LOCKED IN — signal study. One London tower that forms out of noise as the signal rises and dissolves back as it falls.
// The tower exists only as marks: dithered window cells, crosses at the structural nodes, broken dashes along the
// frame, railings, a lit stair seen through a slot. Each mark has a home in the tower and a drifting place in the
// noise; signal strength decides, mark by mark, which one it's nearer. Darkness moves across the building in large
// slow patches, so whole sections fall away. The frame is ordered-dithered in sodium on black.
import * as THREE from 'three';
import { EffectComposer } from './vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from './vendor/three/jsm/postprocessing/ShaderPass.js';

THREE.ColorManagement.enabled = true;

/* ---------------- palette: amber on black. deep amber and sodium orange carry the light ---------------- */
const P = { slate: '#0F1626', haze: '#4E3A33', dim: '#B4581C', sodium: '#FF7A1A', deep: '#C0611C', amber: '#FF9A3A', brown: '#8A4416', red: '#D2402E', pink: '#B8455E', tv: '#4F74C8', beacon: '#FF3026' };
const C = k => new THREE.Color(P[k]);

let seed = 2211995;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (i, j) => (BAYER[(i & 3) + (j & 3) * 4] + 0.5) / 16;

/* ---------------- controls (temporary, for development) ---------------- */
const ctl = { signal: 0, auto: true, density: 1, size: 1, eq: 1, camera: 1, neg: 0.56, dither: 0.9, cell: 1.5, react: 2.5 };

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
const home = [], colr = [], attr = [], winId = [], mark = [], extra = [];
let curWin = 0;
function pt(x, y, z, c, kind, bright, ord, m = MK.dot, dir = [0, 0, 0], size = 0.2, cell = rnd()) {
  home.push(x, y, z); colr.push(c.r, c.g, c.b);
  attr.push(ord[0] + rnd() * (ord[1] - ord[0]), rnd() * 6.283, kind, bright);
  winId.push(kind === 0 ? curWin : rnd()); mark.push(m, dir[0], dir[1], dir[2]); extra.push(cell, size);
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
function pickCol() { const r = rnd(); return WIN[r < 0.38 ? 0 : r < 0.70 ? 1 : r < 0.76 ? 2 : r < 0.88 ? 3 : r < 0.93 ? 4 : r < 0.95 ? 5 : 6]; }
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

/* =====================================================================
   THE BLOCK: a 1960s London slab of maisonettes, 24 storeys over an open undercroft,
   with a detached service tower joined by bridges every third floor
   ===================================================================== */
const TW = 30, TD = 12, FLOORS = 24, FH = 2.75, BASE = 5.5, TH = BASE + FLOORS * FH;
const SX = 24.5, SW = 7, SD = 7, SH = TH + 6;                         // service tower
const slab = box(0, 0, TW, TD);
const lampWash = (u, y) => 0.55 * Math.exp(-y / 13) + 0.06;            // sodium from the street, fading up the wall

slab.forEach(F => {
  const isFront = F.name === 'front', isBack = F.name === 'back', gable = !isFront && !isBack;
  const bays = isFront || isBack ? 10 : 4, bw = F.len / bays;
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
      const balcony = (f + grp) % 2 === 0 && rnd() < 0.88;
      if (balcony) {
        windowAt(F, uc, y0 + 0.15, 2.4, 2.1, 0.55, 0.34);            // french window behind the balcony
        const o = 1.35;
        fragH(F, uc - bw / 2 + 0.1, uc + bw / 2 - 0.2, y0, o, 2, 0.12, ORDER.rail, 0.7, 0.8);      // balcony slab edge
        for (let u = uc - bw / 2 + 0.2; u < uc + bw / 2 - 0.1; u += 0.24) if (rnd() < 0.85) pt(...at(F, u, y0 + 0.55, o), dim, 11, 0.07 + rnd() * 0.04, ORDER.rail, MK.dash, [0, 1, 0], 1.0);  // railings
        for (let k = 0; k < 3; k++) pt(...at(F, uc - bw / 2 + 0.1, y0 + 0.55, o * (k + 0.5) / 3), dim, 11, 0.06, ORDER.rail, MK.dash, F.n, 0.5);
      } else windowAt(F, uc, y0 + 0.85, 2.2, 1.4, 0.35, 0.3);
    }
    if (isBack) {
      if (f % 3 === 1) for (let c = 0; c < bays; c++) {             // access deck: a long corridor of glazing, dimly lit
        windowAt(F, -F.len / 2 + (c + 0.5) * bw, y0 + 0.9, 2.8, 1.0, 0.3, 0.62, { col: rnd() < 0.7 ? C('deep') : C('brown'), b0: 0.16, b1: 0.25 });
      } else for (let c = 0; c < bays; c++) windowAt(F, -F.len / 2 + (c + 0.5) * bw, y0 + 1.1, 1.2, 1.0, 0.3, 0.28);
    }
    if (F.name === 'left') windowAt(F, 3, y0 + 1.2, 0.6, 0.9, 0.25, 0.25);   // a single stack of bathroom windows
  }
  // the frame: floor slabs and fins, broken into fragments, with a cross wherever they meet
  for (let f = 0; f <= FLOORS; f++) fragH(F, -F.len / 2, F.len / 2, BASE + f * FH, 0.15, 2, gable ? 0.06 : 0.075, ORDER.slab, 0.9, gable ? 0.3 : 0.5);
  for (let c = 0; c <= bays; c++) fragV(F, -F.len / 2 + c * bw, BASE, TH, 0.2, 3, 0.06, ORDER.edge, 0.9, 0.42);
  if (!gable) for (let f = 0; f <= FLOORS; f++) for (let c = 0; c <= bays; c++) if (rnd() < 0.5) pt(...at(F, -F.len / 2 + c * bw, BASE + f * FH, 0.25), dim, 3, 0.11, ORDER.edge, MK.cross, [0, 0, 0], 0.6);
  // the corner: a strong vertical
  fragV(F, -F.len / 2, 0, TH + 1, 0.3, 3, 0.15, ORDER.edge, 0.9, 0.85);
  // concrete: the blank gables take the full sodium wash; the long faces only between window rows
  const skip = gable ? null : (u, y) => { const r = (y - BASE) % FH; return y > BASE && r > 0.7 && r < 2.35 && Math.abs(((u + F.len / 2) % bw) - bw / 2) < bw / 2 - 0.3; };
  wash(F, -F.len / 2, F.len / 2, BASE, TH, 0, gable ? (u, y) => 0.7 * Math.exp(-y / 20) + 0.05 : lampWash, skip);
});
// roof: broken parapet, lift motor room, TV aerials
slab.forEach(F => fragH(F, -F.len / 2, F.len / 2, TH + 1, 0, 6, 0.09, ORDER.roof, 0.9, 0.7));
box(-5, 0, 6, 5).forEach(F => { fragH(F, -F.len / 2, F.len / 2, TH + 3.6, 0, 6, 0.07, ORDER.roof, 0.8, 0.6); fragV(F, -F.len / 2, TH, TH + 3.6, 0, 6, 0.07, ORDER.roof, 0.8, 0.8); });
for (let i = 0; i < 7; i++) { const x = -12 + i * 4 + rnd() * 2, z = -4 + rnd() * 8, hh = 1.5 + rnd() * 2;
  fragV({ c: [x, 0, z], u: [1, 0, 0], n: [0, 0, 1] }, 0, TH, TH + hh, 0, 6, 0.08, ORDER.roof, 0.6, 1);
  pt(x, TH + hh, z, dim, 6, 0.1, ORDER.roof, MK.cross, [0, 0, 0], 0.9); }

/* ---------------- the service tower: stairs seen through a full-height slot, a plant room head ---------------- */
const svc = box(SX, 0, SW, SD);
svc.forEach(F => {
  fragV(F, -F.len / 2, 0, SH - 4, 0.2, 3, 0.14, ORDER.edge, 0.9, 0.8);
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
const BEACON_POS = new THREE.Vector3(SX, SH + 7.4, 0);
// bridges to the slab every third floor
for (let f = 1; f < FLOORS; f += 3) {
  const y = BASE + f * FH, Fb = { c: [(TW / 2 + SX - SW / 2) / 2, 0, 1.3], u: [1, 0, 0], n: [0, 0, 1] }, len = SX - SW / 2 - TW / 2;
  for (const yy of [y, y + 2.5]) fragH(Fb, -len / 2, len / 2, yy, 0, 2, 0.12, ORDER.slab, 0.8, 0.85);
  windowAt(Fb, 0, y + 0.8, len - 0.6, 1.0, 0.1, 0.55, { col: C('deep'), b0: 0.15, b1: 0.2 });
}

/* ---------------- survey grid: a sparse lattice of crosses, strongest while the block is forming ---------------- */
for (let x = -64; x <= 64; x += 8) for (let z = -64; z <= 64; z += 8) for (let y = 0; y <= 96; y += 8) if (rnd() < 0.22) pt(x, y, z, C('dim'), 10, 0.09, ORDER.survey, MK.cross, [0, 0, 0], 0.5);

/* ---------------- sodium lamps: crosses for heads, dithered pools on the ground ---------------- */
const lamps = [[-24, 21], [4, 25], [31, 19], [-48, 42], [-74, 60], [-100, 78], [42, -22], [57, 30], [82, 42]];
for (const [x, z] of lamps) {
  const L = { c: [x, 0, z], u: [1, 0, 0], n: [0, 0, 1] };
  fragV(L, 0, 0, 7.4, 0, 7, 0.06, ORDER.lamp, 0.8, 0.9);
  pt(x, 7.7, z, C('sodium'), 7, 1.0, ORDER.lamp, MK.cross, [0, 0, 0], 0.8);
  pt(x, 7.7, z, C('amber'), 7, 0.6, ORDER.lamp, MK.cell, [0, 0, 0], 0.25);
  for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) { const r2 = (i * i + j * j) * 0.2; if (rnd() < 0.3 * Math.exp(-r2 / 18)) pt(x + i * 0.45 + (rnd() - .5) * 0.4, 0.02, z + j * 0.45 + (rnd() - .5) * 0.4, C('sodium'), 7, 0.1 + rnd() * 0.1, ORDER.lamp, MK.dot, [0, 0, 0], 0.05); }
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
lowRise(-75, -34, 72, 4, true, 0.3);
lowRise(48, -64, 66, 5, false, 0.28);
lowRise(-130, 74, 90, 2, true, 0.26);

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
function dust(x, y, z, layer, b, m, size) { home.push(x, y, z); const c = rnd() < 0.88 ? C('sodium') : C('haze').multiplyScalar(2); colr.push(c.r, c.g, c.b); attr.push(layer, rnd() * 6.283, 9, b); winId.push(rnd()); mark.push(m, 0, 0, 0); extra.push(rnd(), size); }
// near: a loose ring that the camera passes through, crosses and dots close enough to slide past
for (let k = 0; k < 1500; k++) { const a = rnd() * 6.283, r = 100 + rnd() * 95; dust(Math.cos(a) * r, 1 + Math.pow(rnd(), 1.4) * 70, Math.sin(a) * r, 0, 0.06 + rnd() * 0.16, ...(rnd() < 0.4 ? [MK.cross, 0.3] : [MK.dot, 0.025])); }
// among the blocks: clouds and thin horizontal strata, with clear dark between them
const clouds = Array.from({ length: 16 }, () => ({ x: (rnd() - .5) * 230, y: 6 + rnd() * 72, z: (rnd() - .5) * 230, sx: 10 + rnd() * 24, sy: 3 + rnd() * 9, sz: 10 + rnd() * 24 }));
for (let k = 0; k < 9000; k++) {
  if (rnd() < 0.88) { const c = clouds[Math.floor(rnd() * clouds.length)]; dust(c.x + gauss() * c.sx, Math.max(0.3, c.y + gauss() * c.sy), c.z + gauss() * c.sz, 1, 0.03 + rnd() * rnd() * 0.22, MK.dot, 0.05); }
  else { const yy = [3, 17, 43][Math.floor(rnd() * 3)], a = rnd() * 6.283, r = Math.sqrt(rnd()) * 200; dust(Math.cos(a) * r, yy + gauss() * 1.4, Math.sin(a) * r, 1, 0.015 + rnd() * 0.05, MK.dot, 0.05); }
}
// far: a faint shell low on the horizon, almost still
for (let k = 0; k < 3500; k++) { const a = rnd() * 6.283, r = 220 + rnd() * 500; dust(Math.cos(a) * r, Math.pow(rnd(), 2.2) * 120, Math.sin(a) * r, 2, 0.04 + rnd() * rnd() * 0.2, MK.dot, 0.05); }

/* ---------------- the point material: formation, drift, darkness, audio, marks ---------------- */
const U = {
  uTime: { value: 0 }, uSignal: { value: 0 }, uDensity: { value: 1 }, uProj: { value: 1000 }, uPR: { value: 1 }, uAspect: { value: 1.7 },
  uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uReact: { value: 1 }, uNeg: { value: 0.5 },
  uSize: { value: 1 }, uKick: { value: 0 }, uSnare: { value: 0 }, uEq: { value: new Array(16).fill(0) }, uEqAmt: { value: 0.8 }, uAudio: { value: 0 },
};
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute(home, 3));
geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colr, 3));
geo.setAttribute('aAttr', new THREE.Float32BufferAttribute(attr, 4));
geo.setAttribute('aWin', new THREE.Float32BufferAttribute(winId, 1));
geo.setAttribute('aMark', new THREE.Float32BufferAttribute(mark, 4));
geo.setAttribute('aX', new THREE.Float32BufferAttribute(extra, 2));
geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
const pointsMat = new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    uniform float uTime, uSignal, uDensity, uProj, uPR, uAspect, uBass, uMid, uHigh, uReact, uNeg, uSize, uKick, uSnare, uEqAmt, uAudio; uniform float uEq[16];
    attribute vec3 aColor; attribute vec4 aAttr; attribute float aWin; attribute vec4 aMark; attribute vec2 aX;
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
    // unformed marks wait in clouds, not evenly through the dark
    vec3 cloud(float id){
      float c = floor(h(id*0.37)*14.0);
      vec3 ctr = (h3(c*7.13 + 1.0) - 0.5)*vec3(220.0, 0.0, 220.0); ctr.y = 8.0 + h(c*3.3)*70.0;
      vec3 g = h3(id) + h3(id + 3.1) + h3(id + 6.7) - 1.5;
      return ctr + g*vec3(30.0, 12.0, 30.0)*(0.6 + h(c*1.9));
    }
    vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z); }
    void main(){
      float thr = aAttr.x, ph = aAttr.y, kind = aAttr.z, bright = aAttr.w;
      float id = ph*1000.0 + thr*97.0 + aX.x*13.0;
      if (h(id*1.3) > uDensity) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
      vec3 homeP = position; vec3 p; float e = 0.0; float b = bright;
      bool isDust = kind > 8.5 && kind < 9.5;
      if (isDust) {
        // three depths, three speeds: the near layer slides past, the far layer barely moves
        float spd = thr < 0.5 ? 2.0 : thr < 1.5 ? 1.0 : 0.25;
        float amp = thr < 0.5 ? 5.0 : thr < 1.5 ? 8.0 : 3.0;
        float rot = thr < 0.5 ? -0.009 : thr < 1.5 ? 0.0035 : 0.0004;
        p = rotY(homeP, uTime*rot) + drift(homeP, ph, uTime*spd)*amp;
        b *= 0.55 + 0.45*sin(uTime*(0.3 + h(id)*0.8) + ph) + uHigh*uReact*1.2*step(0.93, h(id*7.0));
      } else {
        float s = uSignal + 0.035*sin(uTime*0.4 + ph) + 0.02*sin(uTime*1.3 + ph*2.0);
        float th = thr*0.7; e = smoothstep(th, th + 0.3, s); e = e*e*(3.0 - 2.0*e);
        vec3 lattice = floor(homeP/1.4 + 0.5)*1.4;                       // the coarse grid arrives before the detail
        vec3 target = mix(lattice, homeP, smoothstep(0.55, 1.0, e));
        target += (h3(id + floor(uTime*2.0)) - 0.5) * uMid * uReact * 0.12 * step(kind, 5.5);
        vec3 noiseP = kind > 11.5 ? homeP + (h3(id) - 0.5)*60.0 + drift(homeP, ph, uTime)*6.0
                                  : cloud(id) + drift(homeP, ph, uTime)*10.0;
        vec3 swirl = normalize(h3(id + 9.0) - 0.5) * 12.0 * sin(e*3.14159);
        p = mix(noiseP, target, e) + swirl*(1.0 - e*e);
        b *= mix(0.08, 1.0, e);
        // most of the block stays dark while it waits: a fifth drift as visible noise, the rest light up as they head home
        b *= h(id*5.1) < 0.2 ? 1.0 : smoothstep(0.12, 0.5, e);
        // darkness: large slow patches that take whole sections of the building away; lit flats hold on longer
        float n = vn(homeP*0.055 + vec3(0.0, uTime*0.004, uTime*0.006))*0.72 + vn(homeP*0.17 + 11.0)*0.28;
        float lim = (kind < 0.5 || (kind > 4.5 && kind < 5.5)) ? uNeg*0.62 : (kind > 6.5 && kind < 7.5) || kind > 11.5 ? uNeg*0.35 : uNeg;
        b *= mix(1.0, smoothstep(lim - 0.06, lim + 0.06, n), e);
        if (kind > 9.5 && kind < 10.5) b *= mix(1.0, 0.3, smoothstep(0.75, 1.0, uSignal));   // the survey grid steps back once the block is whole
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
        float band = clamp((position.y - ${BASE.toFixed(2)}) / ${(FLOORS * FH).toFixed(2)}, 0.0, 1.0) * 15.0 + (h(aWin*7.7) - 0.5) * 2.5;
        int bi = int(clamp(floor(band + 0.5), 0.0, 15.0));
        float follows = step(h(aWin*29.3), 0.35 + 0.5*uEqAmt);
        l *= mix(1.0, 0.45 + 1.4*uEq[bi], follows * uEqAmt * min(uReact, 1.5) * formed * uAudio);
        if (g < 0.26) l *= 1.0 + uKick*uReact*amt*1.4*formed;
        else if (g < 0.36) l *= 1.0 + uSnare*uReact*amt*1.1*formed;
        // ordered dither: the light level decides how many of the window's cells are on
        float vis = mix(1.0, step(aX.x, clamp(l*1.25, 0.0, 1.0)), smoothstep(0.5, 0.9, e));
        b = (0.45 + 0.6*min(l, 1.4)) * vis * mix(0.3, 1.0, e);
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float d = max(-mv.z, 0.1);
      b *= exp(-d*0.0028);
      if (isDust) b *= smoothstep(3.0, 14.0, d);                          // nothing pops right in front of the lens
      // the mark: noise is dots; a formed point takes its own shape
      float fm = isDust ? 1.0 : smoothstep(0.6, 0.95, e);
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
const points = new THREE.Points(geo, pointsMat); points.frustumCulled = false; scene.add(points);

/* ---------------- the beacon on the service tower: appears first, blinks slowly ---------------- */
const beaconMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uSignal: U.uSignal, uPR: U.uPR, uCol: { value: C('beacon') } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uTime, uSignal, uPR; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0);
    float on = smoothstep(0.06, 0.16, uSignal); float blink = step(0.62, fract(uTime*0.42)); vA = on * mix(0.12, 1.0, blink);
    gl_PointSize = 7.0*uPR; gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uCol; uniform float uPR; varying float vA; void main(){ vec2 q = abs(gl_PointCoord - 0.5);
    float core = step(max(q.x, q.y), 0.22); float arm = step(min(q.x, q.y), 0.08);
    gl_FragColor = vec4(uCol*vA*(core*1.6 + arm*0.5), 1.0); }`,
});
{ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([BEACON_POS.x, BEACON_POS.y, BEACON_POS.z], 3)); const b = new THREE.Points(g, beaconMat); b.frustumCulled = false; scene.add(b); }

/* ---------------- atmosphere: darkness with a low sodium haze, stronger as the signal arrives ---------------- */
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { uSignal: U.uSignal, uHaze: { value: C('haze') }, uSod: { value: C('sodium') }, uSlate: { value: C('slate') }, uTime: U.uTime },
  depthTest: false, depthWrite: false,
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`,
  fragmentShader: `uniform float uSignal, uTime; uniform vec3 uHaze, uSod, uSlate; varying vec2 vUv;
    void main(){ float y = vUv.y; float s = smoothstep(0.0, 1.0, uSignal);
      vec3 c = uSlate*0.07*(0.3 + 0.7*y);
      float low = exp(-pow((y - 0.24)/0.13, 2.0));
      c += (uHaze*0.02 + uSod*0.004) * low * (0.15 + 0.85*s);
      c += uSod * 0.005 * exp(-pow((y - 0.18)/0.07, 2.0)) * s * (0.85 + 0.15*sin(uTime*0.11));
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
let ac = null, musicG, staticG, analyser, fft;
async function renderLoop(sr) {
  const bpm = 168, st = 60 / bpm / 4, bars = 8, dur = bars * 16 * st;
  const c = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
  const mg = c.createGain(); mg.gain.value = .75; comp.connect(mg); mg.connect(c.destination);
  const nb = c.createBuffer(1, sr, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const env = (g, t, a, len) => { g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.001, t + len); };
  const noise = (t, len, type, f, q, a) => { const s = c.createBufferSource(); s.buffer = nb; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); env(g, t, a, len); s.connect(fl); fl.connect(g); g.connect(comp); s.start(t, Math.random() * .5); s.stop(t + len + .02); };
  const kick = t => { const os = c.createOscillator(), g = c.createGain(); os.frequency.setValueAtTime(160, t); os.frequency.exponentialRampToValueAtTime(42, t + .12); env(g, t, 1, .32); os.connect(g); g.connect(comp); os.start(t); os.stop(t + .35); };
  const snare = (t, a) => { noise(t, .18, 'bandpass', 1900, .7, .9 * a); };
  const hat = (t, a) => noise(t, .045, 'highpass', 7500, .5, .28 * a);
  const bass = [0, 0, -2, 3, 0, 0, 5, -2];
  for (let b = 0; b < bars; b++) {
    const t0 = b * 16 * st;
    for (let i = 0; i < 16; i++) { const t = t0 + i * st; if (i === 0 || i === 10 || (b % 2 && i === 2)) kick(t); if (i === 4 || i === 12) snare(t, 1); if (i === 7 || i === 9 || i === 15) snare(t, .3); if (i % 2 === 0) hat(t, i % 4 === 2 ? 1 : .6); }
    const os = c.createOscillator(), g = c.createGain(), bt = 16 * st; os.frequency.value = 55 * Math.pow(2, bass[b] / 12);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.55, t0 + .02); g.gain.setValueAtTime(.55, t0 + bt * .85); g.gain.linearRampToValueAtTime(0, t0 + bt - .01); os.connect(g); g.connect(comp); os.start(t0); os.stop(t0 + bt);
  }
  const pf = c.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 900; const pg = c.createGain(); pg.gain.value = .05; pf.connect(pg); pg.connect(comp);
  [12, 15, 19, 24].forEach(n => [-7, 7].forEach(d => { const os = c.createOscillator(); os.type = 'sawtooth'; os.frequency.value = 110 * Math.pow(2, (n - 12) / 12); os.detune.value = d; os.connect(pf); os.start(0); os.stop(dur); }));
  return await c.startRendering();
}
async function startAudio() {
  if (ac) { if (ac.state !== 'running') await ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  analyser = ac.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.6; fft = new Uint8Array(analyser.frequencyBinCount);
  const master = ac.createGain(); master.gain.value = 0.8; master.connect(ac.destination);
  musicG = ac.createGain(); musicG.gain.value = 0; musicG.connect(analyser); analyser.connect(master);
  staticG = ac.createGain(); staticG.gain.value = 0;
  const lp = ac.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 2600; lp.Q.value = .35; lp.connect(staticG); staticG.connect(master);
  const nb = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = nb.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = last * .6 + (Math.random() * 2 - 1) * .4; d[i] = last; }
  const ns = ac.createBufferSource(); ns.buffer = nb; ns.loop = true; ns.connect(lp); ns.start();
  const buf = await renderLoop(ac.sampleRate);
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(musicG); src.start(0, (Date.now() / 1000) % buf.duration);
}
const band = (lo, hi) => { const n = fft.length, f = ac.sampleRate / 2 / n; let s = 0, c = 0; for (let i = Math.floor(lo / f); i <= Math.min(n - 1, Math.ceil(hi / f)); i++) { s += fft[i]; c++; } return c ? s / c / 255 : 0; };
const env = { bass: 0, mid: 0, high: 0 }, slow = { k: 0, s: 0 }, beat = { k: 0, s: 0 };
const eq = new Float32Array(16), eqPk = new Float32Array(16).fill(0.3), eqFl = new Float32Array(16).fill(0.05);
function listen(dt) {
  if (!ac || !analyser) return;
  const s = U.uSignal.value, now = ac.currentTime;
  musicG.gain.setTargetAtTime(Math.pow(s, 1.4), now, 0.1);
  staticG.gain.setTargetAtTime(0.02 + 0.32 * Math.pow(1 - s, 1.2), now, 0.1);
  analyser.getByteFrequencyData(fft);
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

/* =====================================================================
   TIME: the signal cycle, the floating camera, the interface that recedes
   ===================================================================== */
// automatic cycle for review: dark, forming, present, dissolving, dark again
const CYCLE = [[0, 0], [10, 0.02], [62, 1], [104, 1], [130, 0.02], [138, 0]];
function cycle(t) { t %= 138; for (let i = 1; i < CYCLE.length; i++) if (t <= CYCLE[i][0]) { const [a, va] = CYCLE[i - 1], [b, vb] = CYCLE[i]; const u = (t - a) / (b - a); return va + (vb - va) * (u * u * (3 - 2 * u)); } return 0; }

const params = new URLSearchParams(location.hash.slice(1));
if (params.has('signal')) { ctl.auto = false; ctl.signal = +params.get('signal'); }
for (const k of ['density', 'size', 'eq', 'camera', 'neg', 'dither', 'cell', 'react']) if (params.has(k)) ctl[k] = +params.get(k);
const freeze = params.has('t') ? +params.get('t') : null;

const MID_X = (SX + SW / 2 - TW / 2) / 2;                              // the middle of slab plus service tower
let camT = 0, last = performance.now(), sigSmooth = 0;
const t0 = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const t = freeze ?? (now - t0) / 1000;
  const target = ctl.auto ? cycle(t) : ctl.signal;
  sigSmooth += (target - sigSmooth) * Math.min(1, dt * (freeze != null ? 60 : 0.35));
  U.uSignal.value = sigSmooth; U.uTime.value = t; U.uSize.value = ctl.size; U.uEqAmt.value = ctl.eq; U.uDensity.value = ctl.density; U.uReact.value = ctl.react; U.uNeg.value = ctl.neg;
  dith.uniforms.uAmt.value = ctl.dither; dith.uniforms.uCell.value = ctl.cell;
  if (ctl.auto && slider) slider.value = target, slider.nextElementSibling.textContent = target.toFixed(2);
  listen(dt);
  // a slow float around the block, held back so it has room in the frame. The lens stays level and shifts up,
  // like an architectural camera, so the verticals stay vertical.
  camT += dt * ctl.camera * (freeze != null ? 0 : 1);
  const ct = freeze != null ? freeze * ctl.camera : camT;
  const ang = 0.45 + ct * 0.012 + 0.15 * Math.sin(ct * 0.013);
  const rad = (150 + 14 * Math.sin(ct * 0.017 + 1.0) - 8 * sigSmooth) * (camera.aspect < 0.8 ? 1.2 : 1);
  const hgt = 7 + 4 * Math.sin(ct * 0.011 + 2.0) + 2 * Math.sin(ct * 0.029);
  camera.position.set(MID_X + Math.sin(ang) * rad, hgt, Math.cos(ang) * rad);
  camera.lookAt(MID_X, hgt, 0);
  camera.updateProjectionMatrix();
  const focusY = 38 + 3 * Math.sin(ct * 0.009);
  camera.projectionMatrix.elements[9] = camera.projectionMatrix.elements[5] * (focusY - hgt) / rad;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  // interface: frequency fades in as the station forms, recedes while you listen
  const idle = (now - lastMove) / 1000;
  ui.style.opacity = Math.min(1, sigSmooth * 1.6) * (idle > 6 ? Math.max(0.12, 1 - (idle - 6) / 4) : 1);
  composer.render();
  requestAnimationFrame(frame);
}

/* ---------------- interface and developer controls ---------------- */
const ui = document.getElementById('ui');
let lastMove = performance.now();
window.addEventListener('pointermove', () => { lastMove = performance.now(); });
const begin = document.getElementById('begin');
begin.addEventListener('click', async () => { begin.classList.add('gone'); lastMove = performance.now(); try { await startAudio(); } catch (e) {} });

const panel = document.getElementById('dev');
const defs = [['signal', 0, 1, 0.01], ['density', 0.1, 1, 0.01], ['size', 0.3, 2.5, 0.01], ['neg', 0, 0.85, 0.01], ['dither', 0, 1, 0.01], ['cell', 1, 4, 0.1], ['eq', 0, 1, 0.01], ['react', 0, 2.5, 0.01], ['camera', 0, 3, 0.01]];
const label = { signal: 'Signal', density: 'Particle density', size: 'Mark size', neg: 'Negative space', dither: 'Dither', cell: 'Dither size', eq: 'Meter response', react: 'Audio reactivity', camera: 'Camera movement' };
let slider = null;
panel.innerHTML = '<div class="row"><label><input type="checkbox" id="auto" checked> Auto cycle</label><span class="k">D hides</span></div>' +
  defs.map(([k, a, b, s]) => `<div class="row"><span>${label[k]}</span><input type="range" min="${a}" max="${b}" step="${s}" value="${ctl[k]}" data-k="${k}"><output>${(+ctl[k]).toFixed(2)}</output></div>`).join('');
panel.querySelectorAll('input[type=range]').forEach(el => {
  if (el.dataset.k === 'signal') slider = el;
  el.addEventListener('input', () => { const k = el.dataset.k; ctl[k] = +el.value; el.nextElementSibling.textContent = (+el.value).toFixed(2); if (k === 'signal') { ctl.auto = false; document.getElementById('auto').checked = false; } });
});
document.getElementById('auto').checked = ctl.auto;
document.getElementById('auto').addEventListener('change', e => { ctl.auto = e.target.checked; });
window.addEventListener('keydown', e => { if (e.key === 'd' || e.key === 'D') panel.classList.toggle('hidden'); });
if (params.has('clean')) panel.classList.add('hidden'), begin.classList.add('gone');

requestAnimationFrame(frame);
document.getElementById('veil').style.opacity = 0;
