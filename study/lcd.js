// LOCKED IN: segmented lettering, the way the stations were really found: an amber LCD on a dark dashboard.
// No radio is drawn, only its lettering. Every segment is its own element, so reception can act on each one:
// a display that searches, acquires, holds, drops a segment when the signal is weak, and goes dormant when it's lost.
//
//   const lcd = createLCD(hostElement);
//   lcd.setText('DEJA VU FM 92.3', { acquire: true });   // acquire: letters resolve over about a second
//   lcd.setMode('dormant' | 'searching' | 'locked' | 'lost');
//   lcd.setQuality(0..1);                                  // reception: 1 clean, lower = segments drop out now and then
//   lcd.tick(dt);                                          // call once a frame
//
// prefers-reduced-motion: no sparks, no dropouts, no bloom pulse; changes happen at once.

const NS = 'http://www.w3.org/2000/svg';
export const CELL = { W: 40, H: 50, PITCH: 57, SPACE: 42, DOT: 20, SLANT: -11 };
const { W, H } = CELL, T = 5.8, GAP = 1.2, hT = T / 2;

// joints of the character cell
const J = { TL: [hT, hT], TC: [W / 2, hT], TR: [W - hT, hT], ML: [hT, H / 2], MC: [W / 2, H / 2], MR: [W - hT, H / 2],
  BL: [hT, H - hT], BC: [W / 2, H - hT], BR: [W - hT, H - hT] };
const SEG = {
  a: ['TL', 'TR'], b: ['TR', 'MR'], c: ['MR', 'BR'], d: ['BL', 'BR'], e: ['ML', 'BL'], f: ['TL', 'ML'],
  g1: ['ML', 'MC'], g2: ['MC', 'MR'], i: ['TC', 'MC'], l: ['MC', 'BC'],
  h: ['TL', 'MC'], j: ['TR', 'MC'], k: ['BL', 'MC'], m: ['BR', 'MC'],
  uk: ['ML', 'TR'], lk: [[W / 2 - 3, H / 2 + 1], 'BR'], n: ['TL', 'BR'], vl: ['ML', 'BC'], vr: ['MR', 'BC'],
};
// the faint cell every character sits in, visible when the display is dormant
const GHOST = ['a', 'b', 'c', 'd', 'e', 'f', 'g1', 'g2', 'i', 'l', 'h', 'j', 'k', 'm'];
const GLYPH = {
  A: 'a b c e f g1 g2', B: 'a b c d i l g2', C: 'a f e d', D: 'a b c d i l', E: 'a f e d g1 g2', F: 'a f e g1 g2',
  G: 'a f e d c g2', H: 'f e b c g1 g2', I: 'a d i l', J: 'b c d e', K: 'f e uk lk', L: 'f e d', M: 'f e b c h j',
  N: 'f e b c n', O: 'a b c d e f', P: 'a b f e g1 g2', Q: 'a b c d e f m', R: 'a b f e g1 g2 m', S: 'a f g1 g2 c d',
  T: 'a i l', U: 'f e d c b', V: 'f vl vr b', W: 'f e c b k m', X: 'h j k m', Y: 'h j l', Z: 'a j k d',
  0: 'a b c d e f', 1: 'b c', 2: 'a b g1 g2 e d', 3: 'a b g1 g2 c d', 4: 'f g1 g2 b c', 5: 'a f g1 g2 c d',
  6: 'a f e d c g1 g2', 7: 'a b c', 8: 'a b c d e f g1 g2', 9: 'a b c d f g1 g2', '-': 'g1 g2',
};
const pt = v => (typeof v === 'string' ? J[v] : v);
function poly(key) {
  const [P, Q] = SEG[key].map(pt), dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const diag = Math.abs(ux) > 0.05 && Math.abs(uy) > 0.05, th = diag ? T * 0.86 : T;
  const g = diag ? GAP * 2.2 : GAP, a = Math.min(th / 2, (len - 2 * g) * 0.45);
  const P1 = [P[0] + ux * g, P[1] + uy * g], Q1 = [Q[0] - ux * g, Q[1] - uy * g], w = th / 2;
  const pts = [P1, [P1[0] + ux * a + nx * w, P1[1] + uy * a + ny * w], [Q1[0] - ux * a + nx * w, Q1[1] - uy * a + ny * w], Q1,
    [Q1[0] - ux * a - nx * w, Q1[1] - uy * a - ny * w], [P1[0] + ux * a - nx * w, P1[1] + uy * a - ny * w]];
  return pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ');
}
const POLY = Object.fromEntries(Object.keys(SEG).map(k => [k, poly(k)]));
// "DÉJÀ VU" becomes "DEJA VU": the display has no accents, like the real ones
export const toLCD = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

export const GHOST_LEVEL = 0.022, DORMANT = 0.13;
// width of a line in display units (letters are CELL.H tall), so a page can size every line to one letter height
export function measure(str) {
  let x = 0; for (const ch of toLCD(str)) x += ch === ' ' ? CELL.SPACE : ch === '.' ? CELL.DOT : CELL.PITCH;
  return Math.max(1, x - (CELL.PITCH - W)) + Math.tan(-CELL.SLANT * Math.PI / 180) * H + 12;
}
export function createLCD(host, opts = {}) {
  const reduced = opts.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('role', 'img'); svg.classList.add('lcd');
  const g0 = document.createElementNS(NS, 'g'); svg.appendChild(g0);
  host.appendChild(svg);
  let segs = [], litCount = 0, build = null, text = '', mode = 'dormant', k = 0, vbW = 1, pres = 1, ghost = 1, stagger = opts.stagger ?? 0.9, q = 1, acq = -1, lostT = -1, bloom = 1, peak = 0, rng = 1234567;
  const rnd = () => ((rng = (rng * 16807) % 2147483647) / 2147483647);

  function layout(str) {
    g0.replaceChildren(); segs = [];
    let x = 0, ci = 0;
    for (const ch of str) {
      if (ch === ' ') { x += CELL.SPACE; continue; }
      if (ch === '.') {                                            // the decimal point: one small square segment
        const el = document.createElementNS(NS, 'rect');
        el.setAttribute('x', x + 2); el.setAttribute('y', H - T); el.setAttribute('width', T); el.setAttribute('height', T);
        g0.appendChild(el); segs.push({ el, on: true, cell: ci++, v: GHOST_LEVEL, spark: 0, drop: 0, rev: 0 }); x += CELL.DOT; continue;
      }
      const on = new Set((GLYPH[ch] || '').split(' ').filter(Boolean));
      const keys = [...new Set([...GHOST, ...on])];
      for (const k of keys) {
        const el = document.createElementNS(NS, 'polygon');
        el.setAttribute('points', POLY[k]); el.setAttribute('transform', `translate(${x} 0)`);
        g0.appendChild(el); segs.push({ el, on: on.has(k), cell: ci, v: GHOST_LEVEL, spark: 0, drop: 0, rev: 0 });
      }
      ci++; x += CELL.PITCH;
    }
    const width = Math.max(1, x - (CELL.PITCH - W)), skew = Math.tan(-CELL.SLANT * Math.PI / 180) * H;
    g0.setAttribute('transform', `translate(${skew + 6} 6) skewX(${CELL.SLANT})`);
    vbW = width + skew + 12;
    svg.setAttribute('viewBox', `0 0 ${vbW} ${H + 12}`);
    svg.style.setProperty('--cells', vbW);
    for (const s of segs) { s.th = 0.05 + rnd() * 0.9; s.vis = pres > s.th; s.want = s.vis; s.t = 0; s.fl = 0; }   // each segment's own threshold
    // the build order, for a word lit by hand: rounds across the letters, so every letter gets a piece early and the
    // whole word emerges at once rather than left to right; random within each round
    const byCell = new Map();
    for (const s of segs) if (s.on) { if (!byCell.has(s.cell)) byCell.set(s.cell, []); byCell.get(s.cell).push(s); }
    for (const l of byCell.values()) l.sort(() => rnd() - 0.5);
    let ord = 0;
    for (let round = 0; ; round++) {
      const pick = [...byCell.values()].filter(l => l.length > round).map(l => l[round]);
      if (!pick.length) break;
      pick.sort(() => rnd() - 0.5); for (const s of pick) s.ord = ord++;
    }
    litCount = ord;
    size();
  }
  function size() { if (k) { svg.style.width = (vbW * k).toFixed(1) + 'px'; svg.style.height = ((H + 12) * k).toFixed(1) + 'px'; } }
  const api = {
    // fixed letter size: k pixels per display unit, whatever the line length
    setScale(x) { k = x; size(); },
    // presence 0..1: how much of the display is there at all; segments give way one by one, flickering at the edge
    setPresence(x) { pres = Math.min(1, Math.max(0, x)); },
    // how visible the unlit cells are, 0..1
    setGhost(x) { ghost = Math.min(1, Math.max(0, x)); },
    // lit by hand: the first n segments of the build order are on (null hands back to presence)
    setBuild(n) { build = n; },
    get litCount() { return litCount; },
    pulse() { peak = 1; },
    get text() { return text; }, get mode() { return mode; },
    setText(str, o = {}) {
      str = toLCD(str);
      if (str === text) { if (o.acquire) api.acquire(); return; }
      const sameShape = str.length === text.length && [...str].every((c, i) => (c === ' ') === (text[i] === ' ') && (c === '.') === (text[i] === '.'));
      if (sameShape && !o.acquire) {                              // a digit changes in place: segments switch, as on a real display
        let i = 0;
        for (const ch of str) {
          if (ch === ' ') continue;
          if (ch === '.') { i++; continue; }
          const on = new Set((GLYPH[ch] || '').split(' ').filter(Boolean));
          const keys = [...new Set([...GHOST, ...on])];
          for (const k of keys) { const s = segs[i++]; if (!s) break; s.on = on.has(k); }
        }
        // a cell whose segment list changed needs a fresh layout
        if (i !== segs.length) layout(str);
      } else layout(str);
      text = str; svg.setAttribute('aria-label', str);
      if (o.acquire) api.acquire();
    },
    // letters resolve: each lit segment comes in at its own moment over about a second, a few blink out on the way
    acquire() { mode = 'acquire'; acq = 0; lostT = -1; for (const s of segs) s.rev = 0.08 + rnd() * 0.72; if (reduced) { mode = 'locked'; } },
    setMode(m) {
      if (m === mode) return;
      if (m === 'lost') { lostT = 0; for (const s of segs) s.rev = rnd() * 0.3; }
      if (m === 'acquire') return api.acquire();
      mode = m;
    },
    setQuality(x) { q += (Math.min(1, Math.max(0, x)) - q) * 0.15; },   // smoothed, so reception never makes it jitter
    tick(dt) {
      dt = Math.min(dt, 0.1);
      const searchRate = mode === 'searching' ? 3.2 : mode === 'acquire' ? 2.2 * Math.max(0, 1 - acq) : 0;
      const dropRate = mode === 'locked' ? Math.pow(1 - q, 2) * 1.6 : 0;
      if (mode === 'acquire') { acq += dt / 1.2; if (acq >= 1) { mode = 'locked'; peak = 1; } }
      if (lostT >= 0) { lostT += dt; if (lostT > 0.45) { lostT = -1; mode = 'dormant'; } }
      let dropOne = !reduced && rnd() < dropRate * dt;               // at most one segment drops at a time
      for (const s of segs) {
        if (!reduced) {
          if (s.spark > 0) s.spark -= dt; else if (rnd() < searchRate * dt * 0.35) s.spark = 0.06 + rnd() * 0.16;
          if (s.drop > 0) s.drop -= dt; else if (dropOne && s.on && rnd() < 0.08) { s.drop = 0.07 + rnd() * 0.1; dropOne = false; }
          if (mode === 'acquire' && s.on && acq > s.rev && acq < s.rev + 0.25 && rnd() < dt * 1.2) s.drop = 0.06;
        }
        let target = mode === 'dormant' && s.on ? DORMANT : GHOST_LEVEL;   // unpowered: the word is there, barely
        if (mode === 'locked') target = s.on ? 1 : GHOST_LEVEL;
        else if (mode === 'acquire') target = s.on && acq > s.rev ? 1 : GHOST_LEVEL;
        else if (lostT >= 0) target = s.on && lostT < s.rev ? 1 : GHOST_LEVEL;
        if (!reduced && s.spark > 0 && mode !== 'dormant') target = Math.max(target, 0.85);
        if (s.drop > 0) target = GHOST_LEVEL * 2;
        // presence: each segment crosses its own threshold, then waits its own moment before it changes, so a word
        // assembles or comes apart piece by piece even if presence jumps at once. A segment about to go flickers first.
        const want = build != null ? (s.on && s.ord < build) : pres > s.th;
        if (want !== s.want) { s.want = want; s.t = reduced || build != null ? 0 : rnd() * stagger; s.fl = want ? 0 : (reduced ? 0 : 0.12 + rnd() * 0.12); }
        if (s.want !== s.vis) { s.t -= dt; if (s.t <= 0) { if (s.fl > 0) { s.fl -= dt; if (rnd() < dt * 30) s.drop = 0.03 + rnd() * 0.04; } else { s.vis = s.want; if (s.vis && !reduced) s.drop = rnd() < 0.5 ? 0.04 + rnd() * 0.06 : 0; } } }
        if (!s.vis) target = GHOST_LEVEL;
        if (target <= GHOST_LEVEL * 2) target *= ghost;
        // segments switch fast, as LCD segments do, with a short tail when they go out
        s.v += (target - s.v) * Math.min(1, dt * (target > s.v ? 40 : 18));
        const o = s.v.toFixed(3);
        if (s._o !== o) { s.el.setAttribute('opacity', o); s._o = o; }
      }
      // the bloom: peaks briefly when a lock completes, settles, sits a little lower in a weak signal
      peak = Math.max(0, peak - dt * 2.2);
      const b = reduced ? 1 : (mode === 'locked' ? 0.85 + 0.15 * q : 0.8) + 0.6 * peak;
      if (Math.abs(b - bloom) > 0.01) { bloom = b; svg.style.setProperty('--bloom', b.toFixed(2)); }
    },
    el: svg,
  };
  return api;
}
