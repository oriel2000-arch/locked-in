// LOCKED IN — signal study. One tower that forms out of noise as the signal rises and dissolves back as it falls.
// The tower exists only as points: lit windows, slab lines, edges, a stair-core spine and a beacon.
// Each point has a home in the tower and a drifting place in the noise; signal strength decides, point by point,
// which one it's nearer. The image is printed through a halftone screen in sodium amber on black.
import * as THREE from 'three';
import { EffectComposer } from './vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from './vendor/three/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from './vendor/three/jsm/postprocessing/UnrealBloomPass.js';

THREE.ColorManagement.enabled = true;

/* ---------------- palette (the brief's; amber on black throughout) ---------------- */
const P = { black: '#0B0C10', slate: '#0F1626', mass: '#1A1712', haze: '#4E3A33', sodium: '#FF922B', amber: '#FFA847', orange: '#FF7A33', red: '#E0473D', pink: '#C44D68', tv: '#BFD6FF', beacon: '#FF3026' };
const C = k => new THREE.Color(P[k]);

let seed = 2211995;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------------- controls (temporary, for development) ---------------- */
const ctl = { signal: 0, auto: true, density: 1, size: 0.61, eq: 1, camera: 1, abstraction: 0, cell: 2.5, bloom: 0, react: 2.5 };

/* ---------------- renderer ---------------- */
const host = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputEncoding = THREE.LinearEncoding;
renderer.setClearColor(0x000000, 1);
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.5, 2000);

/* =====================================================================
   THE TOWER, AS POINTS
   kind: 0 lit window, 1 unlit window, 2 slab line, 3 column/edge, 4 mass, 5 spine, 6 roof/mast, 7 lamp, 8 low-rise, 9 dust
   ===================================================================== */
const home = [], colr = [], attr = [], winId = [];   // attr: threshold, phase, kind, brightness; winId: shared by every point of one window
let curWin = 0;
const WIN = [C('amber'), C('orange'), C('red'), C('pink'), C('tv')];
function pt(x, y, z, c, kind, bright, thrLo, thrHi) {
  home.push(x, y, z); colr.push(c.r, c.g, c.b);
  attr.push(thrLo + rnd() * (thrHi - thrLo), rnd() * 6.283, kind, bright); winId.push(kind === 0 ? curWin : rnd());
}
// thresholds set the order of formation: distant warm points and the beacon first, the silhouette last.
// Dissolution runs in reverse, so edges go first and the last lit windows linger.
const ORDER = { beacon: [0.08, 0.12], lit: [0.18, 0.55], spine: [0.3, 0.6], lamp: [0.25, 0.6], unlit: [0.45, 0.78], slab: [0.55, 0.85], edge: [0.5, 0.82], mass: [0.7, 0.98], roof: [0.6, 0.9], low: [0.4, 0.85] };

// a 1960s point block: 20 storeys of flats over a taller ground floor, 24 m by 15 m
const TW = 24, TD = 15, FLOORS = 20, FH = 2.8, BASE = 4.2, TH = BASE + FLOORS * FH;
const faces = [
  { o: [0, 0, TD / 2], u: [1, 0, 0], len: TW, cols: 12 },     // front, towards the camera's start
  { o: [TW / 2, 0, 0], u: [0, 0, -1], len: TD, cols: 7 },
  { o: [0, 0, -TD / 2], u: [-1, 0, 0], len: TW, cols: 12 },
  { o: [-TW / 2, 0, 0], u: [0, 0, 1], len: TD, cols: 7 },
];
const amberWhite = new THREE.Color('#FFD6A0'), dim = C('sodium');
faces.forEach((F, fi) => {
  const at = (u, y, out = 0) => [F.o[0] + F.u[0] * u + (fi === 1 ? out : fi === 3 ? -out : 0), y, F.o[2] + F.u[2] * u + (fi === 0 ? out : fi === 2 ? -out : 0)];
  const cw = F.len / F.cols;
  for (let f = 0; f < FLOORS; f++) for (let c = 0; c < F.cols; c++) {
    const spine = fi === 0 && c === 5;
    const u0 = -F.len / 2 + c * cw, y0 = BASE + f * FH;
    if (spine) {                                   // the stair core: a vertical run of pale light
      for (let k = 0; k < 26; k++) { const p = at(u0 + 0.3 + rnd() * (cw - 0.6), y0 + 0.4 + rnd() * 2.2); pt(...p, amberWhite, 5, 0.32 + rnd() * 0.12, ...ORDER.spine); }
      continue;
    }
    const lit = rnd() < 0.36;
    const wx = u0 + 0.25, ww = cw - 0.5, wy = y0 + 0.85, wh = 1.55;
    if (lit) {
      const r = rnd(), ci = r < 0.62 ? 0 : r < 0.80 ? 1 : r < 0.87 ? 2 : r < 0.92 ? 3 : 4;
      const b = 0.55 + rnd() * 0.75, drawn = rnd() < 0.35; curWin = rnd();
      for (let i = 0; i < 11; i++) for (let j = 0; j < 8; j++) {
        const fx = (i + 0.5 + (rnd() - .5) * 0.7) / 11, fy = (j + 0.5 + (rnd() - .5) * 0.7) / 8;
        // open curtains: brighter in the middle, darker folds at the sides; drawn curtains: even glow
        const shape = drawn ? 0.85 : 0.55 + 0.45 * Math.sin(fx * Math.PI);
        pt(...at(wx + fx * ww, wy + fy * wh), WIN[ci], 0, b * shape, ...ORDER.lit);
      }
    } else {
      for (let k = 0; k < 5; k++) pt(...at(wx + rnd() * ww, wy + rnd() * wh), dim, 1, 0.025 + rnd() * 0.02, ...ORDER.unlit);
    }
  }
  // slab edges at every floor, columns between bays, corners
  for (let f = 0; f <= FLOORS; f++) for (let u = -F.len / 2; u < F.len / 2; u += 0.32) pt(...at(u + rnd() * 0.1, BASE + f * FH, 0.25), dim, 2, 0.085 + rnd() * 0.04, ...ORDER.slab);
  for (let c = 0; c <= F.cols; c++) for (let y = BASE; y < TH; y += 0.38) pt(...at(-F.len / 2 + c * cw, y + rnd() * 0.1, 0.2), dim, 3, 0.055 + rnd() * 0.03, ...ORDER.edge);
  for (let y = 0; y < TH; y += 0.14) pt(...at(-F.len / 2, y, 0.3), dim, 3, 0.16, ...ORDER.edge);
  for (let k = 0; k < 2200; k++) pt(...at(-F.len / 2 + rnd() * F.len, rnd() * TH), C('haze'), 4, 0.02 + rnd() * 0.02, ...ORDER.mass);
  // the ground floor: a lit lobby on the front, dark elsewhere
  if (fi === 0) for (let k = 0; k < 160; k++) pt(...at(-4 + rnd() * 8, 0.4 + rnd() * 2.6), C('amber'), 0, 0.5 + rnd() * 0.3, ...ORDER.lit);
});
// roof: parapet outline, lift motor room, aerials, the mast
for (let u = 0; u < 1; u += 0.004) { const a = u * 4; const s = Math.floor(a), t = a - s; const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  const x = (cs[s][0] + (cs[s + 1][0] - cs[s][0]) * t) * TW / 2, z = (cs[s][1] + (cs[s + 1][1] - cs[s][1]) * t) * TD / 2; pt(x, TH + 0.9, z, dim, 6, 0.06, ...ORDER.roof); }
for (let k = 0; k < 500; k++) { const x = 2 + (rnd() - .5) * 7, z = -1 + (rnd() - .5) * 5, y = TH + rnd() * 3.4; pt(x, y, z, dim, 6, 0.035, ...ORDER.roof); }
for (let y = 0; y < 12; y += 0.12) for (const [dx, dz] of [[-.5, -.4], [.5, -.4], [0, .5]]) pt(4 + dx, TH + 3.4 + y, 2 + dz, dim, 6, 0.07, ...ORDER.roof);
for (let i = 0; i < 5; i++) { const x = -9 + i * 3.5, z = 4 - rnd() * 6; for (let y = 0; y < 3.5; y += 0.15) pt(x, TH + 0.9 + y, z, dim, 6, 0.05, ...ORDER.roof); }
const BEACON_POS = new THREE.Vector3(4, TH + 15.6, 2);
// sodium lamps around the base and along a road leading away
const lamps = [[-20, 22], [6, 26], [30, 20], [-46, 40], [-72, 58], [-98, 76], [24, -26], [52, 30], [78, 40]];
for (const [x, z] of lamps) {
  for (let y = 0; y < 7.6; y += 0.22) pt(x, y, z, dim, 7, 0.05, ...ORDER.lamp);
  for (let k = 0; k < 60; k++) pt(x + (rnd() - .5) * 0.6, 7.7 + (rnd() - .5) * 0.25, z + (rnd() - .5) * 0.3, C('sodium'), 7, 1.6, ...ORDER.lamp);
  for (let k = 0; k < 900; k++) { const r = Math.sqrt(rnd()) * 9, a = rnd() * 6.283; pt(x + Math.cos(a) * r, 0.02, z + Math.sin(a) * r, C('sodium'), 7, 0.22 * Math.exp(-r * r / 22), ...ORDER.lamp); }
}
// a low deck-access block and a terrace roofline, suggested only by their windows
function lowRise(x0, z0, len, floors, ax, pLit) {
  for (let f = 0; f < floors; f++) for (let c = 0; c < len / 3; c++) {
    const u = c * 3, y = 1.2 + f * 2.8;
    const lit = rnd() < pLit, r = rnd(), ci = r < 0.7 ? 0 : r < 0.9 ? 1 : 2;
    const n = lit ? 18 : 3, b = lit ? 0.5 + rnd() * 0.5 : 0.025;
    for (let k = 0; k < n; k++) { const px = ax ? x0 + u + rnd() * 1.8 : x0, pz = ax ? z0 : z0 + u + rnd() * 1.8; pt(px, y + rnd() * 1.3, pz, lit ? WIN[ci] : dim, 8, b, ...ORDER.low); }
    for (let k = 0; k < 6; k++) { const px = ax ? x0 + u + rnd() * 3 : x0, pz = ax ? z0 : z0 + u + rnd() * 3; pt(px, f * 2.8 + 2.8, pz, dim, 8, 0.04, ...ORDER.low); }
  }
}
lowRise(-70, -30, 72, 4, true, 0.34);
lowRise(46, -60, 66, 5, false, 0.3);
lowRise(-120, 70, 90, 2, true, 0.28);
const TOWER_COUNT = home.length / 3;

// dust: the noise the world forms from. Always drifting, at different depths and speeds.
for (let k = 0; k < 90000; k++) { winId.push(rnd()); home.push(0, 0, 0); colr.push(...(rnd() < 0.9 ? [C('sodium').r, C('sodium').g, C('sodium').b] : [C('haze').r * 2, C('haze').g * 2, C('haze').b * 2])); attr.push(2, rnd() * 6.283, 9, 0.03 + rnd() * rnd() * 0.25); }

/* ---------------- the point material: formation, drift, audio ---------------- */
const U = {
  uTime: { value: 0 }, uSignal: { value: 0 }, uDensity: { value: 1 }, uScale: { value: 1 },
  uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uReact: { value: 1 },
  uBeacon: { value: BEACON_POS }, uCam: { value: new THREE.Vector3() }, uGlow: { value: 0.35 }, uSize: { value: 0.5 }, uKick: { value: 0 }, uSnare: { value: 0 }, uEq: { value: new Array(16).fill(0) }, uEqAmt: { value: 0.8 }, uAudio: { value: 0 },
};
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute(home, 3));
geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colr, 3));
geo.setAttribute('aAttr', new THREE.Float32BufferAttribute(attr, 4));
geo.setAttribute('aWin', new THREE.Float32BufferAttribute(winId, 1));
geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
const pointsMat = new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    uniform float uTime, uSignal, uDensity, uScale, uBass, uMid, uHigh, uReact, uGlow, uSize, uKick, uSnare, uEqAmt, uAudio; uniform float uEq[16]; uniform vec3 uCam;
    attribute vec3 aColor; attribute vec4 aAttr; attribute float aWin;
    varying vec3 vC; varying float vA; varying float vG;
    float h(float n){ return fract(sin(n)*43758.5453); }
    vec3 h3(float n){ return vec3(h(n), h(n+17.31), h(n+43.7)); }
    // slow, layered drift: each point wanders through the dark at its own pace
    vec3 drift(vec3 p, float ph, float t){
      float s = 0.5 + h(ph*3.1);
      return vec3(sin(t*0.031*s + ph + p.z*0.02) + 0.5*sin(t*0.077*s + ph*2.3),
                  0.6*sin(t*0.023*s + ph*1.7 + p.x*0.015) + 0.25*sin(t*0.061 + ph),
                  cos(t*0.027*s + ph*0.7 + p.x*0.02) + 0.5*cos(t*0.069*s + ph*3.1)) * (7.0 + 9.0*s);
    }
    void main(){
      float thr = aAttr.x, ph = aAttr.y, kind = aAttr.z, bright = aAttr.w;
      float id = ph*1000.0 + thr*97.0;
      if (h(id*1.3) > uDensity) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
      // where this point lives in the noise: a wide volume around the tower, drifting
      vec3 base = (h3(id) - 0.5) * vec3(260.0, 0.0, 260.0); base.y = pow(h(id+5.0), 1.6) * 110.0;
      vec3 noiseP = base + drift(base, ph, uTime);
      float e = 0.0;
      if (kind < 8.5) {
        // signal breathes a little at each point, so the edge of formation shimmers instead of marching
        float s = uSignal + 0.035*sin(uTime*0.4 + ph) + 0.02*sin(uTime*1.3 + ph*2.0);
        float th = thr*0.7; e = smoothstep(th, th + 0.3, s);             // a wide band: windows arrive gradually, all home by full signal
        e = e*e*(3.0 - 2.0*e);
      }
      vec3 homeP = position;
      // half-formed points sit on a coarse lattice first: the grid arrives before the detail
      vec3 lattice = floor(homeP/1.4 + 0.5)*1.4;
      vec3 target = mix(lattice, homeP, smoothstep(0.55, 1.0, e));
      // midrange keeps the formed tower faintly alive; nothing is perfectly still
      target += (h3(id + floor(uTime*2.0)) - 0.5) * uMid * uReact * 0.22 * step(kind, 5.5) + (h3(id) - 0.5) * 0.06;
      // the journey from noise to home bends, so points swirl into place rather than sliding
      vec3 swirl = normalize(h3(id+9.0) - 0.5) * 12.0 * sin(e*3.14159);
      vec3 p = mix(noiseP, target, e) + swirl * (1.0 - e*e);
      float b = bright;
      if (kind > 8.5) { b *= 0.6 + 0.4*sin(uTime*(0.3 + h(id)*0.8) + ph) + uHigh*uReact*1.4*step(0.92, h(id*7.0)); }
      else b *= mix(0.12, 1.0, e);                                    // unformed points are just dim warm dust
      if (kind < 0.5 && aColor.b > aColor.r) {
        float ft = uTime*(6.0 + 5.0*h(aWin*3.7)) + aWin*40.0;
        b *= 0.7 + 0.2*sin(ft) + 0.15*sin(ft*2.3 + 1.0) + 0.25*step(0.86, h(floor(uTime*3.0) + aWin*17.0));
      }
      if (kind < 0.5) {
        b *= 1.0 + uBass*uReact*0.15;                                 // every lit window breathes with the bass
        float formed = smoothstep(0.85, 1.0, e);
        float g = h(aWin*91.7), amt = 0.25 + 0.35*h(aWin*13.1);
        // the tower as the station's meter: floors map to frequencies, bass at the bottom, highs at the top
        float band = clamp((position.y - ${BASE.toFixed(1)}) / ${(FLOORS * FH).toFixed(1)}, 0.0, 1.0) * 15.0 + (h(aWin*7.7) - 0.5) * 2.5;
        int bi = int(clamp(floor(band + 0.5), 0.0, 15.0));
        float lvl = uEq[bi];
        float follows = step(h(aWin*29.3), 0.35 + 0.5*uEqAmt);        // how many windows join the meter
        b *= mix(1.0, 0.5 + 1.35*lvl, follows * uEqAmt * min(uReact, 1.5) * formed * uAudio);   // only once the broadcast is playing
        if (g < 0.26) b *= 1.0 + uKick*uReact*amt*1.4*formed;          // and some flats still jump with the kick
        else if (g < 0.36) b *= 1.0 + uSnare*uReact*amt*1.1*formed;
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float d = -mv.z;
      b *= exp(-d*0.0042);                                           // distance dissolves into the dark
      vC = aColor; vA = b;
      float sz = kind < 0.5 ? 1.9 : kind < 1.5 ? 1.2 : kind == 7.0 && bright > 1.0 ? 2.6 : kind > 8.5 ? 1.1 : 1.15;
      // selective glow: only lit windows and lamp heads carry a soft halo, built into the point itself
      vG = (kind < 0.5 || (kind == 7.0 && bright > 1.0)) ? uGlow * e : 0.0;
      gl_PointSize = clamp(sz * uScale * uSize * 220.0 / d, 0.8, 7.0) * (1.0 + 1.6*vG);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying vec3 vC; varying float vA; varying float vG;
    void main(){ float r = length(gl_PointCoord - 0.5)*2.0; float k = 1.0/(1.0 + 1.6*vG);
      float a = smoothstep(k, k*0.15, r) + vG*0.22*exp(-r*r*5.0)*(1.0 - smoothstep(0.8,1.0,r));
      gl_FragColor = vec4(vC*vA*a, 1.0); }`,
});
const points = new THREE.Points(geo, pointsMat); points.frustumCulled = false; scene.add(points);

/* ---------------- the beacon: appears first, blinks slowly ---------------- */
const beaconMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uSignal: U.uSignal, uCol: { value: C('beacon') } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uTime, uSignal; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0);
    float on = smoothstep(0.06, 0.16, uSignal); float blink = step(0.62, fract(uTime*0.42)) ; vA = on * mix(0.15, 1.0, blink);
    gl_PointSize = clamp(1400.0/(-mv.z), 3.0, 22.0); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ float r = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,r); a*=a; gl_FragColor = vec4(uCol*3.0*a*vA, 1.0); }`,
});
{ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([BEACON_POS.x, BEACON_POS.y, BEACON_POS.z], 3)); const b = new THREE.Points(g, beaconMat); b.frustumCulled = false; scene.add(b); }

/* ---------------- atmosphere: darkness with a low sodium haze, stronger as the signal arrives ---------------- */
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { uSignal: U.uSignal, uHaze: { value: C('haze') }, uSod: { value: C('sodium') }, uSlate: { value: C('slate') }, uTime: U.uTime },
  depthTest: false, depthWrite: false,
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`,
  fragmentShader: `uniform float uSignal, uTime; uniform vec3 uHaze, uSod, uSlate; varying vec2 vUv;
    void main(){ float y = vUv.y; float s = smoothstep(0.0, 1.0, uSignal);
      vec3 c = uSlate*0.25*(0.4 + 0.6*y);
      float low = exp(-pow((y - 0.28)/0.22, 2.0));                    // haze band sitting low in the frame
      c += (uHaze*0.18 + uSod*0.035) * low * (0.25 + 0.75*s);
      c += uSod * 0.025 * exp(-pow((y-0.25)/0.08,2.0)) * s * (0.85 + 0.15*sin(uTime*0.11));
      gl_FragColor = vec4(c, 1.0); }`,
}));
sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

/* =====================================================================
   PRINT: bloom in HDR, then everything through a halftone screen in sodium amber
   ===================================================================== */
const Halftone = {
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uCell: { value: 4.5 }, uAbs: { value: 0.88 }, uTime: { value: 0 },
    uA: { value: C('haze') }, uB: { value: C('sodium') }, uC: { value: C('amber') }, uSignal: U.uSignal },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uCell, uAbs, uTime, uSignal; uniform vec3 uA, uB, uC; varying vec2 vUv;
    float bayer4(vec2 p){ int x = int(mod(p.x,4.0)), y = int(mod(p.y,4.0)); int i = x + y*4;
      float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
      for (int k=0;k<16;k++) if (k==i) return (m[k]+0.5)/16.0; return 0.5; }
    // sodium ramp: black, brown haze, sodium, amber, warm white at the very top
    vec3 ramp(float l){ vec3 c = mix(vec3(0.0), uA*0.6, smoothstep(0.0, 0.18, l)); c = mix(c, uB, smoothstep(0.12, 0.55, l)); c = mix(c, uC, smoothstep(0.45, 0.85, l)); c = mix(c, vec3(1.0,0.9,0.75), smoothstep(0.85, 1.0, l)); return c; }
    vec3 tone(vec3 c){ return 1.0 - exp(-c*1.6); }
    void main(){
      vec2 px = vUv * uRes;
      vec3 src = tone(texture2D(tDiffuse, vUv).rgb);
      float lum = max(max(src.r, src.g), src.b);
      // keep a little of the source hue so red curtains and the odd TV still read, inside the amber
      float sat = (max(src.r, max(src.g, src.b)) - min(src.r, min(src.g, src.b))) / max(lum, 1e-3);
      vec3 hue = src / max(lum, 1e-3);
      vec3 sm = ramp(lum);
      sm = mix(sm, hue*lum*1.1, clamp((hue.b - hue.g*0.7) * 1.5, 0.0, 0.8) + clamp((hue.r - hue.g - 0.35)*1.2, 0.0, 0.45));
      // halftone: a rotated grid of dots whose size follows brightness
      float ang = 0.5236; mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
      vec2 q = R * px; vec2 cell = floor(q / uCell); vec2 cq = (cell + 0.5) * uCell;
      vec2 cuv = (transpose(R) * cq) / uRes;
      vec3 cs = tone(texture2D(tDiffuse, cuv).rgb); float cl = max(max(cs.r, cs.g), cs.b);
      float rad = uCell * 0.62 * sqrt(clamp(cl, 0.0, 1.0));
      float dd = smoothstep(rad + 0.6, rad - 0.6, length(q - cq));
      vec3 ccol = ramp(cl); vec3 chue = cs / max(cl, 1e-3);
      ccol = mix(ccol, chue*cl*1.1, clamp((chue.b - chue.g*0.7) * 1.5, 0.0, 0.8) + clamp((chue.r - chue.g - 0.35)*1.2, 0.0, 0.45));
      vec3 ht = ccol * dd * 1.08;
      // the faintest light becomes ordered dither: a fine scatter of single pixels, like grain in the dark
      float dith = step(bayer4(px + floor(uTime*0.5)), lum*7.0) * step(lum, 0.12);
      ht = max(ht, ramp(0.16) * dith * 0.55);
      vec3 c = mix(sm, ht, uAbs);
      gl_FragColor = vec4(pow(c, vec3(1.0/2.2)), 1.0);
    }`,
};
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const half = new ShaderPass(Halftone);
composer.addPass(half);

function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio(); half.uniforms.uRes.value.set(w * pr, h * pr); U.uScale.value = h * pr / 900;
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
// automatic cycle for review: dark, forming, present, dissolving, dark again (about 110 s)
const CYCLE = [[0, 0], [10, 0.02], [62, 1], [104, 1], [130, 0.02], [138, 0]];
function cycle(t) { t %= 138; for (let i = 1; i < CYCLE.length; i++) if (t <= CYCLE[i][0]) { const [a, va] = CYCLE[i - 1], [b, vb] = CYCLE[i]; const u = (t - a) / (b - a); return va + (vb - va) * (u * u * (3 - 2 * u)); } return 0; }

const params = new URLSearchParams(location.hash.slice(1));
if (params.has('signal')) { ctl.auto = false; ctl.signal = +params.get('signal'); }
for (const k of ['density', 'size', 'eq', 'camera', 'abstraction', 'cell', 'bloom', 'react']) if (params.has(k)) ctl[k] = +params.get(k);
const freeze = params.has('t') ? +params.get('t') : null;

let camT = 0, last = performance.now(), sigSmooth = 0;
const t0 = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const t = freeze ?? (now - t0) / 1000;
  const target = ctl.auto ? cycle(t) : ctl.signal;
  sigSmooth += (target - sigSmooth) * Math.min(1, dt * (freeze != null ? 60 : 0.35));
  U.uSignal.value = sigSmooth; U.uTime.value = t; U.uSize.value = ctl.size; U.uEqAmt.value = ctl.eq; U.uDensity.value = ctl.density; U.uReact.value = ctl.react;
  half.uniforms.uTime.value = t; half.uniforms.uAbs.value = ctl.abstraction; half.uniforms.uCell.value = ctl.cell * renderer.getPixelRatio() / 1.5 * 1.5;
  U.uGlow.value = ctl.bloom;
  if (ctl.auto && slider) slider.value = target, slider.nextElementSibling.textContent = target.toFixed(2);
  listen(dt);
  // a slow float around the tower: incommensurate periods so it never repeats exactly
  camT += dt * ctl.camera * (freeze != null ? 0 : 1);
  const ct = freeze != null ? freeze * ctl.camera : camT;
  const ang = 0.35 + ct * 0.021 + 0.18 * Math.sin(ct * 0.013);
  const rad = 96 + 18 * Math.sin(ct * 0.017 + 1.0) - 14 * sigSmooth;
  const hgt = 9 + 7 * Math.sin(ct * 0.011 + 2.0) + 4 * Math.sin(ct * 0.029);
  camera.position.set(Math.sin(ang) * rad, hgt, Math.cos(ang) * rad);
  camera.lookAt(0, 26 + 6 * Math.sin(ct * 0.009) + 4 * sigSmooth, 0);
  U.uCam.value.copy(camera.position);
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
const defs = [['signal', 0, 1, 0.01], ['density', 0.1, 1, 0.01], ['size', 0.2, 1.5, 0.01], ['eq', 0, 1, 0.01], ['camera', 0, 3, 0.01], ['abstraction', 0, 1, 0.01], ['cell', 2.5, 10, 0.1], ['bloom', 0, 1.5, 0.01], ['react', 0, 2.5, 0.01]];
const label = { signal: 'Signal', density: 'Particle density', size: 'Particle size', eq: 'Meter response', camera: 'Camera movement', abstraction: 'Abstraction', cell: 'Halftone size', bloom: 'Bloom', react: 'Audio reactivity' };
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
