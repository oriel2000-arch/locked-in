// LOCKED IN: an invented East London estate city at dusk.
// Art direction: CLAUDE_VISUAL_BRIEF.md + six mood frames (kept out of this repo).
// Buildings are dark masses; the windows carry the light. Every lit window is someone listening.
import * as THREE from 'three';
import { EffectComposer } from './vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/three/jsm/postprocessing/UnrealBloomPass.js';

const LI = window.LI;
const host = document.getElementById('city');

/* ---------- city dimensions (metres) ---------- */
const W = 8500, D = 5000, BLOCK = 120, STREET = 20;   // narrow streets: buildings crowd the pavement
const ROAD = 4.0;                                     // half-width of the carriageway
const LAMP_SPACING = 30, LAMP_ACROSS = 4.7, LAMP_H = 7.2;
const EYE = 2.2, FOG_DENSITY = 0.0024;

/* ---------- palette: palette.json is the single source of colour ---------- */
const PAL_DEFAULT = { sky: '#0F1626', horizon: '#4E3A33', concrete: '#1A1712', shadow: '#0B0C10', asphalt: '#151412', streetlamp: '#FF922B',
  amber: '#FFA847', orange: '#FF7A33', red: '#E0473D', pink: '#C44D68', television: '#BFD6FF', beacon: '#FF3026' };
let PAL = PAL_DEFAULT;
try { const r = await fetch('palette.json', { cache: 'no-cache' }); if (r.ok) PAL = { ...PAL_DEFAULT, ...(await r.json()) }; } catch (e) {}
const C = k => new THREE.Color(PAL[k]);

/* ---------- seeded randomness: the same city every visit ---------- */
let seed = 1995;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------- renderer and restrained bloom ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, 1, 0.3, 6000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.74));

/* ---------- shared uniforms and shader chunks ---------- */
const ST = LI.STATIONS.map(s => ({ x: s.x * 1000, z: s.y * 1000, r: s.r1 * 1000 }));
const U = {
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFogD: { value: FOG_DENSITY },
  uSky: { value: C('sky') }, uHorizon: { value: C('horizon') }, uConcrete: { value: C('concrete') }, uShadow: { value: C('shadow') },
  uAsphalt: { value: C('asphalt') }, uLamp: { value: C('streetlamp') }, uBeacon: { value: C('beacon') },
  uWin: { value: [C('amber'), C('orange'), C('red'), C('pink'), C('television')] },
  uSt: { value: ST.map(s => new THREE.Vector3(s.x, s.z, s.r)) }, uOut: { value: [0, 0, 0] }, uBeat: { value: [0, 0, 0] },
};
const CHUNK = `
  uniform vec3 uCam; uniform float uFogD; uniform vec3 uHorizon; uniform vec3 uLamp; uniform vec3 uSky; uniform vec3 uShadow; uniform float uTime;
  float fogAt(vec3 w){ float d = distance(w, uCam) * uFogD; return 1.0 - exp(-d*d); }
  float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  // sodium lamps: staggered sides of every street, every ${LAMP_SPACING} m, head at ${LAMP_H} m
  float lampOne(float across, float along, float y){
    float idx = floor(along/${LAMP_SPACING}.0 + 0.5);
    float side = mod(idx, 2.0) * 2.0 - 1.0;
    vec3 d = vec3(across - side*${LAMP_ACROSS}, along - idx*${LAMP_SPACING}.0, y - ${LAMP_H});
    return exp(-dot(d,d)/70.0) + 0.35*exp(-dot(d,d)/400.0);
  }
  float lampLight(vec3 w){
    float dx = w.x - floor(w.x/${BLOCK}.0+0.5)*${BLOCK}.0;
    float dz = w.z - floor(w.z/${BLOCK}.0+0.5)*${BLOCK}.0;
    float g = 0.0;
    if (abs(dx) < 30.0) g += lampOne(dx, w.z, w.y);
    if (abs(dz) < 30.0) g += lampOne(dz, w.x, w.y);
    return g;
  }`;

/* ---------- sky ---------- */
const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), new THREE.ShaderMaterial({
  uniforms: U, side: THREE.BackSide, depthWrite: false,
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }`,
  fragmentShader: `uniform vec3 uSky; uniform vec3 uHorizon; varying vec3 vD;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    void main(){
      float y = vD.y;
      float west = 0.5 + 0.5*max(0.0, dot(normalize(vD.xz+1e-4), vec2(-0.85,-0.53)));
      vec3 mid = mix(uSky, uHorizon, 0.32);
      vec3 c = mix(uHorizon, mid, smoothstep(0.0, 0.12, y));
      c = mix(c, uSky, smoothstep(0.12, 0.55, y));
      float band = smoothstep(0.0, 0.03, y) * (1.0 - smoothstep(0.03, 0.14, y));
      c += vec3(0.20,0.07,0.03) * band * west;
      float az = atan(vD.x, vD.z);
      float cl = n(vec2(az*5.0, y*22.0)) * 0.6 + n(vec2(az*13.0, y*55.0)) * 0.4;
      c = mix(c, c*0.78 + uHorizon*0.12, smoothstep(0.55, 0.85, cl) * smoothstep(0.03, 0.12, y) * (1.0 - smoothstep(0.3, 0.6, y)));
      if (y < 0.0) c = mix(uHorizon, uHorizon*0.45, smoothstep(0.0, -0.25, y));
      gl_FragColor = vec4(c, 1.0); }`,
}));
sky.frustumCulled = false; scene.add(sky);

/* ---------- distant city lights at the horizon ---------- */
{
  const N = 900, pos = new Float32Array(N * 3), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) { const a = rnd() * Math.PI * 2, r = 2600 + rnd() * 1300; pos.set([W / 2 + Math.cos(a) * r, 2 + rnd() * rnd() * 45, D / 2 + Math.sin(a) * r], i * 3); ph[i] = rnd() * 6.28; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aPh; uniform float uTime; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vA = 0.28 + 0.12*sin(uTime*1.3 + aPh); gl_PointSize = 2.0; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uLamp; varying float vA; void main(){ gl_FragColor = vec4(uLamp*vA, vA); }` }));
  pts.frustumCulled = false; scene.add(pts);
}

/* =====================================================================
   LAYOUT: estates near the transmitters, terraced streets elsewhere
   ===================================================================== */
const buildings = [];   // [x, z, w, d, h, seed, type]  type 0 concrete, 1 brick terrace
const props = [];       // solid boxes: [x, y, z, w, h, d, r, g, b, rotY]
const roofs = [];       // pitched roofs: [x, y, z, w, h, d, rotY]
const lampHeads = [];   // [x, y, z]
const deckLights = [];  // [x, y, z]
const beacons = [];     // [x, y, z, isTransmitter]
const trees = [];       // [x, z, scale, variant]
const railings = [];    // [x, z, length, rotY]

const BRICK = [0.16, 0.085, 0.06], BRICK2 = [0.13, 0.075, 0.055], CONC = [0.11, 0.1, 0.085], DARK = [0.045, 0.045, 0.05], SLATE = [0.05, 0.055, 0.065];
const prop = (x, y, z, w, h, d, c, rot = 0) => props.push([x, y, z, w, h, d, c[0], c[1], c[2], rot]);
const nearStation = (x, z) => ST.reduce((m, s) => Math.min(m, Math.hypot(x - s.x, z - s.z)), 1e9);
const blockOf = v => Math.floor(v / BLOCK) * BLOCK;
const TX = ST.map(s => ({ bx: blockOf(s.x), bz: blockOf(s.z) }));

function pointTower(x, z, w, d, floors, transmitter) {
  const h = floors * 3 + 1;
  buildings.push([x, z, w, d, h, rnd(), 0]);
  prop(x + (rnd() - .5) * w * .3, h + 1.6, z + (rnd() - .5) * d * .3, w * .35, 3.2, d * .3, CONC);   // plant room
  prop(x - w * .3, h + 0.6, z + d * .3, 2.4, 1.2, 2.4, DARK);                                         // water tank
  for (let i = 0; i < 2 + (rnd() * 3 | 0); i++) prop(x + (rnd() - .5) * w * .8, h + 1.5, z + (rnd() - .5) * d * .8, 0.08, 3 + rnd() * 2, 0.08, DARK);
  prop(x, h + 0.5, z, w + 0.4, 1.0, d + 0.4, CONC);                                                   // parapet
  if (transmitter) {
    const mh = 18, mw = 1.6, top = h + 3.2;                                                           // simple lattice mast
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) prop(x + sx * mw / 2, top + mh / 2, z + sz * mw / 2, 0.12, mh, 0.12, DARK);
    for (let k = 0; k < 6; k++) { const yy = top + 1.5 + k * 3; prop(x, yy, z - mw / 2, mw, 0.08, 0.08, DARK); prop(x, yy, z + mw / 2, mw, 0.08, 0.08, DARK); prop(x - mw / 2, yy, z, 0.08, 0.08, mw, DARK); prop(x + mw / 2, yy, z, 0.08, 0.08, mw, DARK); }
    prop(x + 1.1, top + 8, z, 0.5, 1.6, 0.25, DARK); prop(x - 1.1, top + 11, z, 0.25, 1.6, 0.5, DARK);
    beacons.push([x, top + mh + 0.6, z, 1]);
  } else if (h > 40) beacons.push([x, h + 3.6, z, 0]);
}

function deckSlab(x, z, len, along, floors, faceSign) {
  const depth = 11, h = floors * 3 + 0.5;
  const w = along === 'x' ? len : depth, d = along === 'x' ? depth : len;
  buildings.push([x, z, w, d, h, rnd(), 0]);
  prop(x, h + 0.4, z, w + 0.3, 0.8, d + 0.3, CONC);
  const out = depth / 2 + 0.8;
  for (let f = 1; f < floors; f++) {
    const y = f * 3;
    if (along === 'x') {
      prop(x, y, z + faceSign * out, len, 0.25, 1.6, CONC);
      prop(x, y + 0.55, z + faceSign * (out + 0.75), len, 0.9, 0.12, CONC);
      for (let k = -len / 2 + 3; k < len / 2; k += 6) deckLights.push([x + k, y + 2.75, z + faceSign * (out - 0.2)]);
    } else {
      prop(x + faceSign * out, y, z, 1.6, 0.25, len, CONC);
      prop(x + faceSign * (out + 0.75), y + 0.55, z, 0.12, 0.9, len, CONC);
      for (let k = -len / 2 + 3; k < len / 2; k += 6) deckLights.push([x + faceSign * (out - 0.2), y + 2.75, z + k]);
    }
  }
  if (along === 'x') prop(x + len / 2 + 2.5, h / 2 + 1, z, 5, h + 2, 6, CONC); else prop(x, h / 2 + 1, z + len / 2 + 2.5, 6, h + 2, 5, CONC);
}

function terraceRow(x, z, len, along, floors, faceSign) {
  const depth = 9.5, h = floors * 3.2 + 0.4;
  const w = along === 'x' ? len : depth, d = along === 'x' ? depth : len;
  buildings.push([x, z, w, d, h, rnd(), 1]);
  roofs.push([x, h, z, depth + 0.6, 3.2, len, along === 'x' ? Math.PI / 2 : 0]);
  for (let k = -len / 2 + 5.2; k < len / 2 - 1; k += 10.4) {
    if (along === 'x') prop(x + k, h + 3.0, z, 1.0, 2.2, 0.7, BRICK2); else prop(x, h + 3.0, z + k, 0.7, 2.2, 1.0, BRICK2);
  }
  const fw = depth / 2 + 2.2;
  if (along === 'x') prop(x, 0.45, z + faceSign * fw, len, 0.9, 0.3, BRICK); else prop(x + faceSign * fw, 0.45, z, 0.3, 0.9, len, BRICK);
}

for (let bx = 0; bx < W; bx += BLOCK) for (let bz = 0; bz < D; bz += BLOCK) {
  const x0 = bx + STREET / 2, z0 = bz + STREET / 2, size = BLOCK - STREET, cx = bx + BLOCK / 2, cz = bz + BLOCK / 2;
  const txHere = TX.findIndex(t => t.bx === bx && t.bz === bz);
  const ns = nearStation(cx, cz);
  const estate = txHere >= 0 || rnd() < (ns < 900 ? 0.6 : ns < 1800 ? 0.3 : 0.12);
  if (txHere < 0 && rnd() < 0.05) {
    for (let i = 0; i < 6; i++) trees.push([x0 + 8 + rnd() * (size - 16), z0 + 8 + rnd() * (size - 16), 0.9 + rnd() * 0.6, rnd() * 4 | 0]);
    railings.push([cx, z0 + 0.5, size, 0], [cx, z0 + size - 0.5, size, 0]);
    continue;
  }
  if (estate) {
    if (txHere >= 0) pointTower(cx, cz, 22, 22, 26, true);
    else {
      const n = rnd() < 0.45 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const tw = 18 + rnd() * 6, td = 18 + rnd() * 6;
        const tx = n === 1 ? cx + (rnd() - .5) * 20 : x0 + 22 + i * (size - 44), tz = n === 1 ? cz + (rnd() - .5) * 20 : z0 + 30 + rnd() * (size - 60);
        pointTower(tx, tz, tw, td, 13 + (rnd() * 12 | 0), false);
      }
    }
    const order = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }   // seeded shuffle
    const sides = order.slice(0, rnd() < 0.5 ? 2 : 1);
    for (const sd of sides) {
      const fl = 4 + (rnd() * 4 | 0), len = size - 18;
      if (sd === 0) deckSlab(cx, z0 + 6.5, len, 'x', fl, -1);
      if (sd === 1) deckSlab(cx, z0 + size - 6.5, len, 'x', fl, 1);
      if (sd === 2) deckSlab(x0 + 6.5, cz, len, 'z', fl, -1);
      if (sd === 3) deckSlab(x0 + size - 6.5, cz, len, 'z', fl, 1);
    }
    for (const sd of [0, 1, 2, 3].filter(s => !sides.includes(s))) {
      if (sd < 2) { const z = sd === 0 ? z0 + 0.4 : z0 + size - 0.4; prop(cx, 0.55, z, size, 1.1, 0.35, BRICK); railings.push([cx, z, size, 0]); }
      else { const x = sd === 2 ? x0 + 0.4 : x0 + size - 0.4; prop(x, 0.55, cz, 0.35, 1.1, size, BRICK); railings.push([x, cz, size, Math.PI / 2]); }
    }
    for (let i = 0; i < 4; i++) trees.push([x0 + 14 + rnd() * (size - 28), z0 + 14 + rnd() * (size - 28), 0.9 + rnd() * 0.5, rnd() * 4 | 0]);
    for (let k = 0; k < 4; k++) prop(x0 + size / 2 - 3 + k * 2, 0.45, z0 - 0.6, 0.18, 0.9, 0.18, DARK);
  } else {
    const fl = rnd() < 0.7 ? 2 : 3, len = size - 4;
    terraceRow(cx, z0 + 7.0, len, 'x', fl, -1);
    terraceRow(cx, z0 + size - 7.0, len, 'x', fl, 1);
    if (rnd() < 0.8) terraceRow(x0 + 7.0, cz, size - 34, 'z', fl, -1);
    if (rnd() < 0.8) terraceRow(x0 + size - 7.0, cz, size - 34, 'z', fl, 1);
  }
}

/* ---------- street furniture along every street ---------- */
for (let gx = 0; gx <= W; gx += BLOCK) for (let along = 0; along <= D; along += LAMP_SPACING) {
  const k = Math.round(along / LAMP_SPACING), side = (k % 2) * 2 - 1, off = along % BLOCK;
  if (off < 12 || off > BLOCK - 12) continue;
  const x = gx + side * LAMP_ACROSS, z = along;
  prop(x, LAMP_H / 2, z, 0.16, LAMP_H, 0.16, DARK); prop(x - side * 0.7, LAMP_H, z, 1.4, 0.1, 0.1, DARK); lampHeads.push([x - side * 1.3, LAMP_H - 0.12, z]);
  if (rnd() < 0.45) trees.push([gx - side * 6.2, z + 12 + rnd() * 6, 0.8 + rnd() * 0.5, rnd() * 4 | 0]);
}
for (let gz = 0; gz <= D; gz += BLOCK) for (let along = 0; along <= W; along += LAMP_SPACING) {
  const k = Math.round(along / LAMP_SPACING), side = (k % 2) * 2 - 1, off = along % BLOCK;
  if (off < 12 || off > BLOCK - 12) continue;
  const z = gz + side * LAMP_ACROSS, x = along;
  prop(x, LAMP_H / 2, z, 0.16, LAMP_H, 0.16, DARK); prop(x, LAMP_H, z - side * 0.7, 0.1, 0.1, 1.4, DARK); lampHeads.push([x, LAMP_H - 0.12, z - side * 1.3]);
  if (rnd() < 0.45) trees.push([x + 12 + rnd() * 6, gz - side * 6.2, 0.8 + rnd() * 0.5, rnd() * 4 | 0]);
}

/* =====================================================================
   BUILDINGS: windows, rooms behind the glass, concrete frames, brick
   ===================================================================== */
{
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `
      attribute float aSeed; attribute float aType;
      varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vType;
      void main(){
        vec4 w = modelMatrix * instanceMatrix * vec4(position,1.0);
        vW = w.xyz; vSeed = aSeed; vType = aType; vN = normalize(mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uConcrete; uniform vec3 uWin[5]; uniform vec3 uSt[3]; uniform float uOut[3]; uniform float uBeat[3];
      ${CHUNK}
      varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vType;

      // a lit room seen through the glass: back wall, side walls, ceiling and floor at the right depth
      vec3 room(vec2 wp, vec2 osz, vec3 V, vec3 T, vec3 n, vec3 wc, float key, bool tv){
        vec2 rs = osz * vec2(1.5, 1.25);
        vec3 p = vec3(wp*osz + (rs-osz)*0.5, 0.0);
        vec3 d = vec3(dot(V,T), V.y, max(dot(V,-n), 0.05));
        float depth = 3.8 + 1.5*h21(vec2(key, 3.1));
        float tB = depth / d.z;
        float tU = d.x > 0.0 ? (rs.x - p.x)/d.x : (d.x < 0.0 ? -p.x/d.x : 1e5);
        float tV = d.y > 0.0 ? (rs.y - p.y)/d.y : (d.y < 0.0 ? -p.y/d.y : 1e5);
        float t = min(tB, min(tU, tV));
        vec3 q = p + d*t;
        vec2 lampPos = vec2(0.25 + 0.5*h21(vec2(key, 8.0)), 0.35 + 0.3*h21(vec2(key, 9.0)));
        vec3 c;
        if (t == tB) {
          vec2 b = q.xy / rs;
          float l = exp(-dot(b-lampPos, b-lampPos)*18.0);
          c = wc * (0.42 + 1.1*l);
          if (tv) { float on = step(abs(b.x-0.5),0.12)*step(abs(b.y-0.4),0.09); c = wc*0.08 + on*vec3(0.75,0.84,1.0)*(0.85+0.15*sin(uTime*13.0+key)); }
        } else if (t == tU) c = wc * (tv ? 0.05 : 0.22 + 0.25*(q.z/depth));
        else if (d.y > 0.0) c = wc * (tv ? 0.05 : 0.55);
        else c = wc * (tv ? 0.03 : 0.16);
        return c;
      }

      void main(){
        vec3 n = normalize(vN);
        vec3 V = normalize(vW - uCam);
        float dist = distance(vW, uCam);
        float fog = fogAt(vW);
        float lamp = lampLight(vW);
        bool brick = vType > 0.5;
        float up = clamp(vW.y/45.0, 0.0, 1.0);
        vec3 base = brick ? vec3(0.085,0.048,0.034) : uConcrete*1.15;
        vec3 col = mix(base, uShadow, brick ? 0.2 : up*0.7);
        if (abs(n.y) > 0.5) { gl_FragColor = vec4(mix(uShadow*0.8 + uLamp*lamp*0.05, uHorizon, fog), 1.0); return; }

        float u = abs(n.x) > 0.5 ? vW.z : vW.x;
        vec3 T = abs(n.x) > 0.5 ? vec3(0.0,0.0,1.0) : vec3(1.0,0.0,0.0);
        float face = abs(n.x) > 0.5 ? (n.x>0.0?1.0:2.0) : (n.z>0.0?3.0:4.0);
        float sd = floor(vSeed*997.0+0.5);
        float detail = 1.0 - smoothstep(60.0, 220.0, dist);

        float bay = brick ? 2.6 : 3.6, fl = brick ? 3.2 : 3.0;
        vec2 cell = vec2(floor(u/bay), floor(vW.y/fl));
        vec2 f = vec2(fract(u/bay), fract(vW.y/fl));
        vec2 lo = brick ? vec2(0.22, 0.24) : vec2(0.08, 0.30);
        vec2 hi = brick ? vec2(0.78, 0.86) : vec2(0.92, 0.94);
        float isDoor = (brick && cell.y < 0.5 && mod(cell.x, 2.0) > 0.5) ? 1.0 : 0.0;
        if (isDoor > 0.5) { lo = vec2(0.3, 0.0); hi = vec2(0.7, 0.78); }
        float win = step(lo.x,f.x)*step(f.x,hi.x)*step(lo.y,f.y)*step(f.y,hi.y);

        if (brick) {
          float row = floor(vW.y/0.075);
          float bu = u/0.225 + mod(row,2.0)*0.5;
          float mortar = max(step(0.88, fract(vW.y/0.075)), step(0.94, fract(bu)));
          col *= mix(1.0, mix(0.8, 1.25, mortar) * (0.9 + 0.2*h21(vec2(floor(bu), row))), detail);
          float lintel = step(hi.y, f.y)*step(f.y, hi.y+0.05)*step(lo.x-0.03,f.x)*step(f.x,hi.x+0.03);
          col = mix(col, vec3(0.16,0.15,0.13), lintel*0.8);
        } else {
          float pier = 1.0 - step(0.035, f.x)*step(f.x, 0.965);
          float sill = step(lo.y-0.04, f.y)*step(f.y, lo.y);
          col *= 1.0 + pier*0.35 - sill*0.25;
          col *= 0.88 + 0.24*h21(vec2(floor(u*1.3), floor(vW.y*0.15))) * detail;
        }
        col += uLamp * lamp * (brick ? 0.32 : 0.26) * (0.6 + 0.4*base.r/0.085);

        if (win > 0.5) {
          vec2 key2 = vec2(mod(cell.x,257.0), cell.y) + vec2(mod(sd,61.0)*3.0, floor(sd/61.0)*5.0) + face*17.0;
          float key = h21(key2*0.37 + 1.0)*100.0;
          float r = h21(key2), r2 = h21(key2*1.37 + 11.0);
          // windows are the people: 33% lit; of those 65 amber, 20 orange, 8 red, 5 pink, 2 TV
          float lit = isDoor > 0.5 ? 0.0 : 1.0 - step(0.33, r);
          vec3 wc = r2 < 0.65 ? uWin[0] : r2 < 0.85 ? uWin[1] : r2 < 0.93 ? uWin[2] : r2 < 0.98 ? uWin[3] : uWin[4];
          bool tv = r2 >= 0.98;
          vec2 wp = (f - lo) / (hi - lo);
          vec2 osz = (hi - lo) * vec2(bay, fl);

          float pulse = 0.0;
          for (int i=0;i<3;i++){ float dd = distance(vW.xz, uSt[i].xy); float inR = clamp(1.0 - dd/uSt[i].z, 0.0, 1.0);
            pulse += step(0.45, h21(key2*0.73 + float(i)*7.0)) * inR * uOut[i] * uBeat[i]; }
          float bright = (0.62 + 0.3*h21(key2*0.91+5.0)) * (1.0 + min(pulse,1.0)*0.3);

          vec3 glass;
          if (isDoor > 0.5) {
            glass = vec3(0.05,0.03,0.025) + uLamp*lamp*0.2;
            if (wp.y > 0.82 && h21(key2+4.0) > 0.4) glass = uWin[0]*0.5;
          } else if (lit > 0.5) {
            vec3 inside = room(wp, osz, V, T, n, wc, key, tv);
            inside = mix(wc*0.55, inside, detail);
            float cs = h21(key2*0.61+3.0);
            if (!tv && cs > 0.35) {
              float drawn = step(0.75, cs);
              float cl = mix(0.12 + 0.25*h21(key2+7.0), 0.5, drawn), cr = mix(0.12 + 0.25*h21(key2+9.0), 0.5, drawn);
              float on = drawn > 0.5 ? 1.0 : max(step(wp.x, cl), step(1.0-cr, wp.x));
              float folds = 0.78 + 0.22*sin(wp.x*osz.x*22.0 + key) * detail;
              vec3 cc = wc * (drawn > 0.5 ? 0.7 : 0.55) * folds * (0.75 + 0.25*smoothstep(1.0, 0.2, wp.y));
              inside = mix(inside, cc, on);
            } else if (!tv && cs < 0.1) {
              inside *= mix(1.0, 0.55 + 0.45*step(0.45, fract(wp.y*osz.y*7.0)), detail);
            }
            glass = inside * bright;
          } else {
            glass = uShadow*0.5 + uSky*(0.06 + 0.12*wp.y) + uHorizon*0.04 + uLamp*lamp*0.12;
            if (h21(key2+2.0) > 0.6) glass = mix(glass, glass*1.3 + vec3(0.015,0.009,0.006), 0.6);
          }
          float fr = 0.035;
          float frame = 1.0 - step(fr, wp.x)*step(wp.x, 1.0-fr)*step(fr, wp.y)*step(wp.y, 1.0-fr);
          if (!brick && isDoor < 0.5) frame = max(frame, max(1.0-step(0.012, abs(wp.x-0.27)), 1.0-step(0.012, abs(wp.x-0.73))));
          if (isDoor < 0.5) frame = max(frame, 1.0-step(0.015, abs(wp.y - (brick ? 0.5 : 0.72))));
          glass = mix(glass, vec3(0.03,0.03,0.033) + glass*0.15, frame * mix(0.4, 1.0, detail));
          glass = mix(glass, col*0.6 + glass*0.4, smoothstep(0.35, 0.9, fog)*0.5);
          col = glass;
        }
        gl_FragColor = vec4(mix(col, uHorizon, fog), 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, buildings.length);
  const sd = new Float32Array(buildings.length), ty = new Float32Array(buildings.length), m4 = new THREE.Matrix4();
  buildings.forEach(([x, z, w, d, h, s, t], i) => { m4.makeScale(w, h, d); m4.setPosition(x, 0, z); mesh.setMatrixAt(i, m4); sd[i] = s; ty[i] = t; });
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 1));
  geo.setAttribute('aType', new THREE.InstancedBufferAttribute(ty, 1));
  mesh.frustumCulled = false; scene.add(mesh);
}

/* ---------- solid props (walls, decks, parapets, chimneys, lamp posts, masts) and pitched roofs ---------- */
const solidMat = new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: `attribute vec3 aCol; varying vec3 vW; varying vec3 vN; varying vec3 vC;
    void main(){ vec4 w = modelMatrix*instanceMatrix*vec4(position,1.0); vW=w.xyz; vC=aCol; vN=normalize(mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `${CHUNK} varying vec3 vW; varying vec3 vN; varying vec3 vC;
    void main(){ vec3 n = normalize(vN);
      float shade = n.y > 0.5 ? 0.75 : n.y < -0.5 ? 0.35 : 0.6 + 0.15*abs(n.x);
      vec3 c = vC*shade*0.7 + uLamp*lampLight(vW)*vC*1.1;
      if (n.y > 0.5) c += uSky*0.12;
      gl_FragColor = vec4(mix(c, uHorizon, fogAt(vW)), 1.0); }`,
});
function instanced(geo, list, toMatrix, colOf) {
  const mesh = new THREE.InstancedMesh(geo, solidMat, list.length);
  const col = new Float32Array(list.length * 3), m4 = new THREE.Matrix4();
  list.forEach((p, i) => { toMatrix(p, m4); mesh.setMatrixAt(i, m4); col.set(colOf(p), i * 3); });
  geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
  mesh.frustumCulled = false; scene.add(mesh);
}
{
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), Sc = new THREE.Vector3();
  instanced(new THREE.BoxGeometry(1, 1, 1), props,
    ([x, y, z, w, h, d, , , , rot], m) => { q.setFromAxisAngle(up, rot); m.compose(P.set(x, y, z), q, Sc.set(w, h, d)); },
    p => [p[6], p[7], p[8]]);
  const pr = [-.5, 0, -.5, .5, 0, -.5, 0, 1, -.5, -.5, 0, .5, .5, 0, .5, 0, 1, .5];      // unit prism, ridge along z
  const idx = [0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3];
  const prism = new THREE.BufferGeometry(); prism.setAttribute('position', new THREE.Float32BufferAttribute(pr, 3)); prism.setIndex(idx); prism.computeVertexNormals();
  instanced(prism, roofs,
    ([x, y, z, w, h, d, rot], m) => { q.setFromAxisAngle(up, rot); m.compose(P.set(x, y, z), q, Sc.set(w, h, d)); },
    () => SLATE);
}

/* ---------- sodium lamp heads, deck lights, aircraft beacons ---------- */
function glowPoints(list, size, colorExpr, extra = '') {
  const pos = new Float32Array(list.length * 3), a = new Float32Array(list.length);
  list.forEach((p, i) => { pos.set([p[0], p[1], p[2]], i * 3); a[i] = p[3] || 0; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aK', new THREE.BufferAttribute(a, 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aK; uniform float uTime; uniform vec3 uCam; uniform float uFogD; varying float vA; varying float vK;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vK = aK; float d = distance(position, uCam)*uFogD; vA = exp(-d*d*0.6); ${extra}
        gl_PointSize = clamp(${size}/(-mv.z), 1.5, 48.0); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uLamp; uniform vec3 uBeacon; uniform vec3 uWin[5]; varying float vA; varying float vK;
      void main(){ float d = length(gl_PointCoord-0.5); float core = smoothstep(0.5, 0.0, d); core *= core; gl_FragColor = vec4(${colorExpr}*core*vA, core*vA); }` }));
  pts.frustumCulled = false; scene.add(pts);
}
glowPoints(lampHeads, '260.0', 'uLamp*1.6');
glowPoints(deckLights, '70.0', 'uWin[0]*1.1');
glowPoints(beacons, '(aK>0.5?2400.0:1300.0)', 'uBeacon*(vK>0.5?1.9:1.3)',
  'float ph = fract(uTime*(aK>0.5?0.75:0.45) + position.x*0.013); vA *= aK>0.5 ? (ph<0.35?1.0:0.12) : (ph<0.5?0.8:0.08);');

/* ---------- bare winter trees and estate railings: crossed cards cut from drawn textures ---------- */
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; }
const treeTex = canvasTex(512, 512, (g, w, h) => {
  g.strokeStyle = '#0a0807'; g.lineCap = 'round';
  for (let v = 0; v < 4; v++) {
    const ox = v * 128 + 64;
    const br = (x, y, a, len, wd, depth) => {
      const x2 = x + Math.sin(a) * len, y2 = y - Math.cos(a) * len;
      g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
      if (depth <= 0 || len < 3) return;
      const nb = depth > 3 ? 2 : 2 + (rnd() < .5 ? 1 : 0);
      for (let i = 0; i < nb; i++) br(x2, y2, a + (rnd() - .5) * 1.1 + (i - (nb - 1) / 2) * 0.45, len * (0.68 + rnd() * 0.12), wd * 0.66, depth - 1);
    };
    br(ox, h, 0, 150, 7, 7);
  }
});
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  const pa = a.attributes.position.array, pb = b.attributes.position.array, ua = a.attributes.uv.array, ub = b.attributes.uv.array;
  g.setAttribute('position', new THREE.Float32BufferAttribute([...pa, ...pb], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...ua, ...ub], 2));
  const ia = [...a.index.array], off = pa.length / 3; g.setIndex([...ia, ...[...b.index.array].map(v => v + off)]);
  return g;
}
{
  const treeMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uTex: { value: treeTex } }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aT; varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = vec2((uv.x + aT.w)/4.0, uv.y); vec3 p = position*aT.z; float c = cos(aT.w*1.7), s = sin(aT.w*1.7);
        p.xz = mat2(c,-s,s,c)*p.xz; vec4 w = modelMatrix*vec4(p + vec3(aT.x, 0.0, aT.y), 1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D uTex; ${CHUNK} varying vec2 vUv; varying vec3 vW;
      void main(){ vec4 t = texture2D(uTex, vUv); if (t.a < 0.5) discard; vec3 c = vec3(0.03,0.025,0.022) + uLamp*lampLight(vW)*0.12;
        gl_FragColor = vec4(mix(c, uHorizon, fogAt(vW)), 1.0); }`,
  });
  const card = new THREE.PlaneGeometry(9, 9); card.translate(0, 4.5, 0);
  const cross = card.clone(); cross.rotateY(Math.PI / 2);
  const g = new THREE.InstancedBufferGeometry().copy(mergeTwo(card, cross)); g.instanceCount = trees.length;
  const at = new Float32Array(trees.length * 4); trees.forEach(([x, z, s, v], i) => at.set([x, z, s, v], i * 4));
  g.setAttribute('aT', new THREE.InstancedBufferAttribute(at, 4));
  const m = new THREE.Mesh(g, treeMat); m.frustumCulled = false; scene.add(m);
}
{
  const railTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#080808'; g.fillRect(0, 4, w, 3); g.fillRect(0, h - 10, w, 3); for (let x = 2; x < w; x += 8) g.fillRect(x, 0, 2, h); });
  railTex.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uTex: { value: railTex } }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aR; varying vec2 vUv; varying vec3 vW;
      void main(){ vec3 p = position; p.x *= aR.z; vUv = vec2(uv.x*aR.z/0.5, uv.y); float c = cos(aR.w), s = sin(aR.w);
        p.xz = mat2(c,-s,s,c)*p.xz; vec4 w = modelMatrix*vec4(p + vec3(aR.x, 1.1, aR.y), 1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D uTex; ${CHUNK} varying vec2 vUv; varying vec3 vW;
      void main(){ vec4 t = texture2D(uTex, vUv); if (t.a < 0.5) discard; vec3 c = vec3(0.02) + uLamp*lampLight(vW)*0.15; gl_FragColor = vec4(mix(c, uHorizon, fogAt(vW)), 1.0); }`,
  });
  const plane = new THREE.PlaneGeometry(1, 1.0); plane.translate(0, 0.5, 0);
  const g = new THREE.InstancedBufferGeometry().copy(plane); g.instanceCount = railings.length;
  const ar = new Float32Array(railings.length * 4); railings.forEach(([x, z, l, r], i) => ar.set([x, z, l, r], i * 4));
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(ar, 4));
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m);
}

/* ---------- ground: matte asphalt, kerbs, double yellow lines, paving slabs, lamp pools ---------- */
{
  const R = ROAD.toFixed(1), P = (STREET / 2).toFixed(1);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + 6000, D + 6000), new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uAsphalt; uniform vec3 uConcrete; ${CHUNK} varying vec3 vW;
      void main(){
        float dx = vW.x - floor(vW.x/${BLOCK}.0+0.5)*${BLOCK}.0;
        float dz = vW.z - floor(vW.z/${BLOCK}.0+0.5)*${BLOCK}.0;
        float ax = abs(dx), az = abs(dz);
        float onX = step(ax, ${R}), onZ = step(az, ${R});
        float road = max(onX, onZ);
        float pave = max(step(ax, ${P}), step(az, ${P})) * (1.0 - road);
        vec3 col = mix(uConcrete*0.5, uAsphalt, road);
        float slab = step(0.06, fract(vW.x/0.9))*step(0.06, fract(vW.z/0.9));
        col = mix(col, uConcrete*mix(0.55, 0.7, slab), pave);
        float kerb = max(step(abs(ax-${R}), 0.12)*(1.0-onZ), step(abs(az-${R}), 0.12)*(1.0-onX));
        col = mix(col, uConcrete*1.4, kerb);
        float yl = (step(abs(ax-3.55),0.05)+step(abs(ax-3.75),0.05))*(1.0-onZ) + (step(abs(az-3.55),0.05)+step(abs(az-3.75),0.05))*(1.0-onX);
        float ylFade = 1.0 - smoothstep(30.0, 90.0, distance(vW, uCam));
        col = mix(col, vec3(0.35,0.26,0.05), clamp(yl,0.0,1.0)*0.6*ylFade);
        col += uLamp * lampLight(vec3(vW.x, 0.0, vW.z)) * 0.3 * (road > 0.5 ? 0.8 : 0.9);
        gl_FragColor = vec4(mix(col, uHorizon, fogAt(vW)), 1.0);
      }`,
  }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, 0, D / 2);
  scene.add(ground);
}

/* ---------- camera: eye height on the left of the road; tower-top height in flight ---------- */
const cam = { x: 0, y: EYE, z: 0, h: 0, pitch: 0.07, init: false };
function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(host); resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const S = LI.S, alt = S.alt || 0, th = S.head || 0;
  const lane = 1.9 * (1 - Math.min(1, alt / 20));
  const tx = S.car.x * 1000 - Math.cos(th) * lane, tz = S.car.y * 1000 - Math.sin(th) * lane;
  const ty = EYE + alt, tp = alt > 3 ? 0.07 - 0.25 * Math.min(1, alt / 90) : 0.07;
  if (!cam.init) Object.assign(cam, { x: tx, y: ty, z: tz, h: th, pitch: tp, init: true });
  const k = Math.min(1, dt * 3);
  cam.x += (tx - cam.x) * k; cam.z += (tz - cam.z) * k; cam.y += (ty - cam.y) * Math.min(1, dt * 2);
  const dh = ((th - cam.h) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; cam.h += dh * Math.min(1, dt * 1.4);
  cam.pitch += (tp - cam.pitch) * Math.min(1, dt * 1.5);
  camera.position.set(cam.x, cam.y, cam.z); sky.position.copy(camera.position);
  camera.lookAt(cam.x + Math.sin(cam.h) * 100, cam.y + Math.tan(cam.pitch) * 100, cam.z - Math.cos(cam.h) * 100);
  U.uTime.value = now / 1000; U.uCam.value.copy(camera.position);
  U.uFogD.value = FOG_DENSITY * (1 - 0.55 * Math.min(1, (cam.y - EYE) / 90));
  LI.STATIONS.forEach((s, i) => { const o = S.on ? (s.out || 0) : 0; U.uOut.value[i] += (o - U.uOut.value[i]) * Math.min(1, dt * 3); U.uBeat.value[i] = LI.beatEnv(s); });
  composer.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.CITY_READY = true;
console.log('city', { buildings: buildings.length, props: props.length, roofs: roofs.length, lamps: lampHeads.length, trees: trees.length, deckLights: deckLights.length, railings: railings.length });
