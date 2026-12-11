// LOCKED IN — visual fidelity prototype.
// One composed street-level shot: a council tower, a small estate, a sodium-lit street at dusk.
// Approach: physically lit 3D geometry (real relief, real lamp light and shadows), procedural PBR
// textures, interior-mapped emissive windows with baked light spill, a depth-based volumetric haze
// pass with lamp in-scattering, selective HDR bloom, and a filmic grade with grain.
import * as THREE from 'three';
import { EffectComposer } from './vendor/three/jsm/postprocessing/EffectComposer.js';
import { ShaderPass } from './vendor/three/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from './vendor/three/jsm/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from './vendor/three/jsm/postprocessing/Pass.js';

THREE.ColorManagement.enabled = true;          // hex colours are sRGB, lighting happens in linear

/* ---------------- palette ---------------- */
let PAL = { sky: '#0F1626', horizon: '#4E3A33', concrete: '#1A1712', shadow: '#0B0C10', asphalt: '#151412', streetlamp: '#FF922B',
  amber: '#FFA847', orange: '#FF7A33', red: '#E0473D', pink: '#C44D68', television: '#BFD6FF', beacon: '#FF3026' };
try { const r = await fetch('palette.json', { cache: 'no-cache' }); if (r.ok) PAL = { ...PAL, ...(await r.json()) }; } catch (e) {}
const col = k => new THREE.Color(PAL[k]);

let seed = 7121995;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------------- renderer ---------------- */
const host = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputEncoding = THREE.LinearEncoding;      // the grade pass does tone mapping and gamma
renderer.toneMapping = THREE.NoToneMapping;
renderer.useLegacyLights = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(57, 16 / 9, 0.1, 3000);

/* ---------------- procedural textures (albedo + normal), generated once ---------------- */
function vnoise() {
  const P = new Uint8Array(512); for (let i = 0; i < 256; i++) P[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const g = (x, y) => P[(P[x & 255] + y) & 511] / 255;
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v; };
}
const N1 = vnoise(), N2 = vnoise();
const fbm = (x, y, o = 4) => { let a = 0, s = 0.5, f = 1; for (let i = 0; i < o; i++) { a += s * N1(x * f, y * f); f *= 2.03; s *= 0.5; } return a; };

function makeTex(size, fn, repeat = 1) {
  const cA = document.createElement('canvas'); cA.width = cA.height = size;
  const cN = document.createElement('canvas'); cN.width = cN.height = size;
  const A = cA.getContext('2d').createImageData(size, size), Nn = cN.getContext('2d').createImageData(size, size);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = fn(x / size, y / size); const i = (y * size + x) * 4;
    A.data[i] = o[0] * 255; A.data[i + 1] = o[1] * 255; A.data[i + 2] = o[2] * 255; A.data[i + 3] = 255; H[y * size + x] = o[3];
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hx = H[y * size + ((x + 1) % size)] - H[y * size + ((x - 1 + size) % size)];
    const hy = H[((y + 1) % size) * size + x] - H[((y - 1 + size) % size) * size + x];
    const n = new THREE.Vector3(-hx * 6, hy * 6, 1).normalize(); const i = (y * size + x) * 4;
    Nn.data[i] = (n.x * .5 + .5) * 255; Nn.data[i + 1] = (n.y * .5 + .5) * 255; Nn.data[i + 2] = (n.z * .5 + .5) * 255; Nn.data[i + 3] = 255;
  }
  cA.getContext('2d').putImageData(A, 0, 0); cN.getContext('2d').putImageData(Nn, 0, 0);
  const map = new THREE.CanvasTexture(cA), normal = new THREE.CanvasTexture(cN);
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(repeat, repeat); }
  map.encoding = THREE.sRGBEncoding;
  return { map, normal };
}
// weathered precast concrete: mottled, rain-streaked, with pitting
const T_CONC = makeTex(1024, (u, v) => {
  const n = fbm(u * 18, v * 18, 5), streak = Math.pow(N2(u * 90, v * 2.2), 3) * 0.35, pit = N1(u * 300, v * 300) > 0.86 ? -0.12 : 0;
  const g = 0.46 + (n - 0.5) * 0.22 - streak * (0.6 + 0.4 * (1 - v)) + pit;
  return [g * 1.02, g * 0.97, g * 0.9, n * 0.6 + pit * 2];
});
// exposed-aggregate infill panels: darker, coarser
const T_AGG = makeTex(512, (u, v) => {
  const n = fbm(u * 60, v * 60, 3), s = N2(u * 400, v * 400);
  const g = 0.26 + (n - .5) * .12 + (s - .5) * .1;
  return [g, g * 0.95, g * 0.9, s];
});
// London stock brick, running bond, with mortar recess
const T_BRICK = makeTex(1024, (u, v) => {
  const rows = 13.3, cols = 4.65, ry = v * rows, row = Math.floor(ry), rx = u * cols + (row % 2) * 0.5, c = Math.floor(rx);
  const fy = ry - row, fx = rx - c, mort = fy < 0.13 || fx < 0.045;
  const k = N2(c * 3.1 + row * 17.7, row * 5.3), n = fbm(u * 40, v * 40, 3);
  if (mort) { const m = 0.42 + n * 0.1; return [m, m * 0.97, m * 0.9, 0]; }
  const base = k < 0.15 ? [0.32, 0.24, 0.18] : k > 0.85 ? [0.5, 0.36, 0.22] : [0.55, 0.44, 0.3];
  const f = 0.8 + n * 0.35; return [base[0] * f, base[1] * f, base[2] * f, 0.6 + n * 0.4];
}, 1);
// worn asphalt with aggregate speckle and patch repairs
const T_ASPH = makeTex(1024, (u, v) => {
  const n = fbm(u * 8, v * 8, 4), sp = N1(u * 700, v * 700), patch = N2(u * 3, v * 3) > 0.72 ? 0.025 : 0;
  const g = 0.16 + (n - 0.5) * 0.05 + (sp > 0.8 ? 0.06 : 0) - patch;
  return [g, g * 0.98, g * 0.96, sp * 0.4];
});
// concrete paving slabs, 600 mm
const T_PAVE = makeTex(1024, (u, v) => {
  const s = 1 / 0.6, fx = (u * s * 4) % 1, fy = (v * s * 4) % 1, joint = fx < 0.02 || fy < 0.02;
  const cell = N2(Math.floor(u * s * 4) * 7.1, Math.floor(v * s * 4) * 3.3), n = fbm(u * 30, v * 30, 3);
  const g = joint ? 0.2 : 0.42 + (cell - .5) * .07 + (n - .5) * .08;
  return [g, g * 0.98, g * 0.94, joint ? 0 : 0.5 + n * .3];
});
const T_GRASS = makeTex(512, (u, v) => { const n = fbm(u * 30, v * 30, 4), s = N1(u * 400, v * 400); const g = 0.12 + n * 0.08 + s * 0.04; return [g * 0.9, g * 1.05, g * 0.6, s]; });

/* ---------------- world-space UVs so textures keep a real scale on every surface ---------------- */
function boxGeo(x, y, z, w, h, d, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const a = nx > 0.5 ? p.getZ(i) : p.getX(i), b = ny > 0.5 ? p.getZ(i) : p.getY(i);
    uv.setXY(i, a / tile, b / tile);
  }
  return g;
}
function merge(list) {
  const out = new THREE.BufferGeometry(); const keys = ['position', 'normal', 'uv'];
  for (const k of keys) {
    const size = list[0].attributes[k].itemSize, total = list.reduce((s, g) => s + g.attributes[k].count, 0), arr = new Float32Array(total * size);
    let o = 0; for (const g of list) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
const groups = {};      // material name -> list of geometries
const add = (m, g) => (groups[m] ||= []).push(g);
const box = (m, x, y, z, w, h, d, tile) => add(m, boxGeo(x, y, z, w, h, d, tile));

/* ---------------- materials ---------------- */
const M = {
  conc: new THREE.MeshStandardMaterial({ map: T_CONC.map, normalMap: T_CONC.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.93, color: 0xd2c9bb }),
  agg: new THREE.MeshStandardMaterial({ map: T_AGG.map, normalMap: T_AGG.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.97, color: 0x6e675f }),
  brick: new THREE.MeshStandardMaterial({ map: T_BRICK.map, normalMap: T_BRICK.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.9 }),
  asph: new THREE.MeshStandardMaterial({ map: T_ASPH.map, normalMap: T_ASPH.normal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.96 }),
  pave: new THREE.MeshStandardMaterial({ map: T_PAVE.map, normalMap: T_PAVE.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.92 }),
  grass: new THREE.MeshStandardMaterial({ map: T_GRASS.map, normalMap: T_GRASS.normal, roughness: 1 }),
  kerb: new THREE.MeshStandardMaterial({ map: T_CONC.map, roughness: 0.9, color: 0x9a948c }),
  metal: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.55, metalness: 0.4 }),
  felt: new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.95 }),
  bark: new THREE.MeshStandardMaterial({ color: 0x1b1612, roughness: 0.95 }),
  paint: new THREE.MeshStandardMaterial({ color: 0x6b5a1e, roughness: 0.8 }),
  door: new THREE.MeshStandardMaterial({ color: 0x24201c, roughness: 0.7 }),
  glassDark: new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.08, metalness: 0.0, emissive: new THREE.Color(0x0a0f1a), emissiveIntensity: 0.25 }),
};

/* ---------------- lights: sodium lanterns (real spot lights with shadows), sky fill ---------------- */
const SODIUM = new THREE.Color('#FF8C2A');
scene.add(new THREE.HemisphereLight(new THREE.Color('#2a3a5c'), new THREE.Color('#2b1a0e'), 0.22));
const lamps = [];
function lampPost(x, z, side, shadow) {
  // 8 m column, swan-neck bracket, low-pressure sodium lantern
  const h = 8, arm = 1.4;
  add('metal', boxGeo(x, h / 2, z, 0.14, h, 0.14));
  add('metal', boxGeo(x - side * arm / 2, h + 0.05, z, arm, 0.09, 0.09));
  add('metal', boxGeo(x - side * arm, h - 0.06, z, 0.75, 0.16, 0.26));
  const lx = x - side * arm, ly = h - 0.2;
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.2), new THREE.MeshBasicMaterial({ color: SODIUM.clone().multiplyScalar(26) }));
  lens.position.set(lx, ly - 0.02, z); scene.add(lens);
  const sp = new THREE.SpotLight(SODIUM, 360, 60, 1.18, 0.85, 2);
  sp.position.set(lx, ly, z); sp.target.position.set(lx - side * 1.5, 0, z); scene.add(sp, sp.target);
  if (shadow) { sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024); sp.shadow.bias = -0.0004; sp.shadow.normalBias = 0.03; sp.shadow.camera.near = 0.5; sp.shadow.camera.far = 60; }
  lamps.push(new THREE.Vector3(lx, ly, z));
}

/* ---------------- the street ---------------- */
// carriageway along -z, 7.3 m wide; 2 m pavements; grass verges and the estate beyond
const L = 520, Z0 = 30;
box('asph', 0, -0.05, Z0 - L / 2, 7.3, 0.1, L, 6);
box('pave', -4.65, 0.06, Z0 - L / 2, 2.0, 0.12, L, 0.6 * 4 / 1);
box('pave', 4.65, 0.06, Z0 - L / 2, 2.0, 0.12, L, 0.6 * 4 / 1);
box('kerb', -3.72, 0.07, Z0 - L / 2, 0.15, 0.14, L, 1);
box('kerb', 3.72, 0.07, Z0 - L / 2, 0.15, 0.14, L, 1);
box('grass', -30, -0.02, Z0 - L / 2, 40, 0.04, L, 4);
box('grass', 70, -0.02, Z0 - L / 2, 128, 0.04, L, 4);
// double yellow lines along the left kerb, faded
for (const off of [-3.42, -3.25]) box('paint', off, 0.003, Z0 - L / 2, 0.1, 0.006, L, 1);
// sodium lamps, staggered
for (let i = 0; i < 8; i++) { const z = 8 - i * 30; lampPost(5.4, z, 1, i < 3); lampPost(-5.4, z - 15, -1, i < 2); }

/* ---------------- windows: interior-mapped rooms, curtains, blinds, TVs ---------------- */
const litWin = [], darkWin = [], spill = [], frames = [];
const WINCOL = [col('amber'), col('orange'), col('red'), col('pink'), col('television')];
function pickColour() { const r = rnd(); return r < 0.65 ? 0 : r < 0.85 ? 1 : r < 0.93 ? 2 : r < 0.98 ? 3 : 4; }
// a window opening on a facade: centre, size, outward normal (axis-aligned), lit probability
function windowAt(cx, cy, cz, w, h, nx, nz, pLit = 0.34, mullions = 2) {
  const lit = rnd() < pLit, ci = pickColour();
  const rec = { cx, cy, cz, w, h, nx, nz, ci, bright: 0.6 + rnd() * 0.7, curtain: rnd(), seed: rnd() };
  (lit ? litWin : darkWin).push(rec);
  if (lit && ci !== 4) spill.push(rec);
  // frame and mullions as real thin geometry
  const t = 0.06, dep = 0.08, ax = nz !== 0;          // ax: window spans x
  const fx = (dx, dy, ww, hh) => ax ? boxGeo(cx + dx, cy + dy, cz + nz * 0.04, ww, hh, dep) : boxGeo(cx + nx * 0.04, cy + dy, cz + dx, dep, hh, ww);
  frames.push(fx(0, h / 2, w + t, t), fx(0, -h / 2, w + t, t), fx(-w / 2, 0, t, h), fx(w / 2, 0, t, h), fx(0, h * 0.18, w, t * 0.7));
  for (let k = 1; k <= mullions; k++) frames.push(fx(-w / 2 + w * (k / (mullions + 1)), 0, t * 0.8, h));
}
function windowMeshes() {
  const plane = new THREE.PlaneGeometry(1, 1);
  const placeM = (r, m) => { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(r.nx, 0, r.nz)); m.compose(new THREE.Vector3(r.cx + r.nx * 0.005, r.cy, r.cz + r.nz * 0.005), q, new THREE.Vector3(r.w, r.h, 1)); };
  // unlit glass reflects the lamps
  const dm = new THREE.InstancedMesh(plane, M.glassDark, darkWin.length), m4 = new THREE.Matrix4();
  darkWin.forEach((r, i) => { placeM(r, m4); dm.setMatrixAt(i, m4); }); scene.add(dm);
  // lit rooms
  const g = new THREE.InstancedBufferGeometry().copy(plane);
  const aC = new Float32Array(litWin.length * 3), aP = new Float32Array(litWin.length * 4), mats = [];
  litWin.forEach((r, i) => { const c = WINCOL[r.ci]; aC.set([c.r, c.g, c.b], i * 3); aP.set([r.bright, r.curtain, r.seed, r.ci === 4 ? 1 : 0], i * 4); });
  const lm = new THREE.InstancedMesh(plane, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSignal: SIG },
    vertexShader: `attribute vec3 aCol; attribute vec4 aP; varying vec3 vC; varying vec4 vP; varying vec2 vUv; varying vec3 vW; varying vec3 vT; varying vec3 vN; varying vec2 vSize;
      void main(){ vC = aCol; vP = aP; vUv = uv; vec4 w = modelMatrix*instanceMatrix*vec4(position,1.0); vW = w.xyz;
        vT = normalize(mat3(instanceMatrix)[0]); vN = normalize(mat3(instanceMatrix)[2]); vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform float uSignal; varying vec3 vC; varying vec4 vP; varying vec2 vUv; varying vec3 vW; varying vec3 vT; varying vec3 vN; varying vec2 vSize;
      float h(float x){ return fract(sin(x*91.7)*43758.5); }
      void main(){
        vec3 V = normalize(vW - cameraPosition);
        bool tv = vP.w > 0.5; float key = vP.z*100.0;
        // room behind the glass
        vec2 rs = vSize*vec2(1.6,1.35); vec3 p = vec3(vUv*vSize + (rs-vSize)*0.5, 0.0);
        vec3 d = vec3(dot(V,vT), V.y, max(dot(V,-vN),0.05));
        float depth = 3.6 + 1.6*h(key);
        float tB = depth/d.z, tU = d.x>0.0?(rs.x-p.x)/d.x:(d.x<0.0?-p.x/d.x:1e5), tV = d.y>0.0?(rs.y-p.y)/d.y:(d.y<0.0?-p.y/d.y:1e5);
        float t = min(tB, min(tU, tV)); vec3 q = p + d*t;
        vec2 lp = vec2(0.2 + 0.6*h(key+1.0), 0.45 + 0.25*h(key+2.0));
        vec3 c;
        if (t == tB) { vec2 b = q.xy/rs; float l = exp(-dot(b-lp,b-lp)*14.0); c = vC*(0.35 + 1.4*l);
          // a shelf, a picture, a lampshade: simple dark shapes on the back wall
          float shelf = step(abs(b.y-0.32),0.012)*step(abs(b.x-0.7),0.18); float pic = step(abs(b.x-0.3),0.08)*step(abs(b.y-0.62),0.06)*step(0.5,h(key+5.0));
          c *= 1.0 - 0.6*max(shelf, pic);
          if (tv) { float on = step(abs(b.x-0.55),0.13)*step(abs(b.y-0.38),0.09); float fl = 0.8 + 0.2*sin(uTime*11.0+key) * sin(uTime*3.1);
            c = vec3(0.01,0.012,0.02) + on*vec3(0.55,0.68,1.0)*2.4*fl; }
        } else if (t == tU) c = vC*(tv?0.02:0.18 + 0.3*(q.z/depth));
        else if (d.y > 0.0) c = vC*(tv?0.03:0.5);
        else c = vC*(tv?0.02:0.12);
        if (tv) c += vec3(0.08,0.11,0.2)*0.25*(0.8+0.2*sin(uTime*11.0+key));
        // curtains: open at the sides, half drawn, or fully drawn and glowing
        float cs = vP.y;
        if (!tv && cs > 0.3) {
          float drawn = step(0.72, cs);
          float cl = mix(0.1 + 0.3*h(key+3.0), 0.5, drawn), cr = mix(0.1 + 0.3*h(key+4.0), 0.5, drawn);
          float on = drawn > 0.5 ? 1.0 : max(step(vUv.x, cl), step(1.0-cr, vUv.x));
          float folds = 0.72 + 0.28*sin(vUv.x*vSize.x*26.0 + key) ;
          vec3 cc = vC*(drawn>0.5?0.85:0.6)*folds*(0.7 + 0.3*smoothstep(1.0, 0.1, vUv.y));
          c = mix(c, cc, on);
        } else if (!tv && cs < 0.08) c *= 0.5 + 0.5*step(0.4, fract(vUv.y*vSize.y*8.0));
        c *= vP.x * 2.2;
        gl_FragColor = vec4(c, 1.0);
      }`,
  }), litWin.length);
  litWin.forEach((r, i) => { placeM(r, m4); lm.setMatrixAt(i, m4); });
  lm.geometry = lm.geometry.clone(); lm.geometry.setAttribute('aCol', new THREE.InstancedBufferAttribute(aC, 3)); lm.geometry.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4));
  scene.add(lm); WIN_MATS.push(lm.material);
  // baked light spill: soft glow on the concrete around each lit window
  const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d');
  const grd = sg.createRadialGradient(64, 70, 4, 64, 70, 64); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  sg.fillStyle = grd; sg.fillRect(0, 0, 128, 128);
  const spillMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: false });
  const sm = new THREE.InstancedMesh(plane, spillMat, spill.length);
  spill.forEach((r, i) => { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(r.nx, 0, r.nz));
    m4.compose(new THREE.Vector3(r.cx + r.nx * 0.36, r.cy - 0.1, r.cz + r.nz * 0.36), q, new THREE.Vector3(r.w * 2.1, r.h * 2.2, 1)); sm.setMatrixAt(i, m4);
    sm.setColorAt(i, WINCOL[r.ci].clone().multiplyScalar(0.16 * r.bright)); });
  scene.add(sm);
  add('metal', merge(frames));
}
const SIG = { value: 1 };
const WIN_MATS = [];

/* ---------------- the tower: 21 storeys, precast concrete frame, glazed stair core ---------------- */
const TX = 31, TZ = -122, TW = 22, TD = 20, FLOORS = 21, FH = 2.8, BASE = 4.2;
const TH = BASE + FLOORS * FH;
{
  // core (infill panels) set back behind the frame
  box('agg', TX, TH / 2, TZ, TW - 0.5, TH, TD - 0.5, 1.2);
  // ground floor: recessed, with a lit entrance lobby on the street side
  box('conc', TX, BASE - 0.3, TZ, TW + 0.6, 0.6, TD + 0.6, 3);                       // first-floor slab edge
  const lobbyMat = new THREE.MeshBasicMaterial({ color: col('amber').multiplyScalar(2.2) });
  const lobby = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.6), lobbyMat); lobby.position.set(TX - 2, 1.45, TZ + TD / 2 - 0.2); scene.add(lobby);
  const lobbyLight = new THREE.PointLight(col('amber'), 60, 18, 2); lobbyLight.position.set(TX - 2, 2.6, TZ + TD / 2 + 1.5); scene.add(lobbyLight);
  box('conc', TX - 2, 3.0, TZ + TD / 2 + 1.2, 8, 0.25, 2.4, 2);                      // entrance canopy
  // floor slab edges and piers: real relief so the lamp light rakes across them
  const faces = [{ nx: -1, nz: 0, len: TD, at: TX - TW / 2 }, { nx: 0, nz: 1, len: TW, at: TZ + TD / 2 }, { nx: 1, nz: 0, len: TD, at: TX + TW / 2 }, { nx: 0, nz: -1, len: TW, at: TZ - TD / 2 }];
  for (let f = 0; f <= FLOORS; f++) { const y = BASE + f * FH; box('conc', TX, y, TZ, TW + 1.1, 0.34, TD + 1.1, 3); }
  for (const F of faces) {
    const bays = 6, bw = F.len / bays;
    for (let b = 0; b <= bays; b++) {
      const u = -F.len / 2 + b * bw;
      const isCore = F.nx === -1 && b === 3;            // stair core stripe on the street face
      if (F.nz !== 0) box('conc', TX + u, BASE + FLOORS * FH / 2, F.at + F.nz * 0.3, 0.5, FLOORS * FH, 1.0, 3);
      else box('conc', F.at + F.nx * 0.3, BASE + FLOORS * FH / 2, TZ + u, 1.0, FLOORS * FH, 0.5, 3);
    }
    for (let f = 0; f < FLOORS; f++) for (let b = 0; b < bays; b++) {
      const u = -F.len / 2 + (b + 0.5) * bw, y = BASE + f * FH + 0.95 + 0.8;
      const core = F.nz === 1 && b === 2;
      if (core) continue;
      const balcony = (b === 0 || b === bays - 1) && F.nz === 0 ? false : (b === 1 && F.nz !== 0);
      const px = F.nz !== 0 ? TX + u : F.at - F.nx * 0.24, pz = F.nz !== 0 ? F.at - F.nz * 0.24 : TZ + u;
      windowAt(px + F.nx * 0.01, y, pz + F.nz * 0.01, bw - 0.85, 1.55, F.nx, F.nz, 0.34, b % 2 ? 2 : 1);
      if (balcony) { // a recessed balcony with a solid concrete front
        if (F.nz !== 0) box('conc', TX + u, BASE + f * FH + 0.55, F.at + F.nz * 0.35, bw - 0.4, 1.0, 0.12, 2);
      }
    }
  }
  // stair core: a vertical strip of fluorescent-lit glazing, the tower's spine
  {
    const bw = TW / 6, u = -TW / 2 + 2.5 * bw;
    const coreMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){ float fl = ${FLOORS}.0; float y = fract(vUv.y*fl); float floorN = floor(vUv.y*fl);
        float band = smoothstep(0.0,0.06,y)*smoothstep(1.0,0.82,y); float flick = floorN == 13.0 ? 0.55 + 0.45*step(0.5, fract(sin(floor(uTime*7.0))*43758.5)) : 1.0;
        float off = step(0.88, fract(sin(floorN*12.9)*4375.5));
        vec3 c = vec3(0.55,0.66,0.52) * (0.05 + 0.32*band) * flick * (1.0 - off*0.85);
        float rail = step(abs(y-0.42),0.02); c *= 1.0 - rail*0.6;
        gl_FragColor = vec4(c, 1.0); }`,
    });
    const core = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.6, FLOORS * FH), coreMat);
    core.position.set(TX + u, BASE + FLOORS * FH / 2, TZ + TD / 2 - 0.2); scene.add(core); WIN_MATS.push(coreMat);
  }
  // roof: parapet, lift motor room, water tank, aerials, the transmitter mast and its red light
  box('conc', TX, TH + 0.5, TZ, TW + 0.7, 1.0, TD + 0.7, 3);
  box('conc', TX + 2, TH + 2.2, TZ - 1, 7, 3.4, 6, 3);
  box('metal', TX - 6, TH + 1.2, TZ + 5, 3, 1.6, 3);
  for (let i = 0; i < 4; i++) add('metal', boxGeo(TX - 8 + i * 4.5 + rnd(), TH + 3, TZ - 7 + rnd() * 3, 0.05, 4 + rnd() * 2, 0.05));
  const mx = TX + 3, mz = TZ + 3, mb = TH + 1, mh = 13;
  for (const [sx, sz] of [[-1, -1], [1, -1], [0, 1]]) add('metal', boxGeo(mx + sx * 0.6, mb + mh / 2, mz + sz * 0.6, 0.08, mh, 0.08));
  for (let k = 0; k < 7; k++) add('metal', boxGeo(mx, mb + 1 + k * 1.8, mz - 0.6, 1.2, 0.05, 0.05));
  add('metal', boxGeo(mx + 0.7, mb + 8, mz, 0.12, 1.4, 0.5));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: col('beacon') }));
  beacon.position.set(mx, mb + mh + 0.25, mz); scene.add(beacon);
  var BEACON = beacon;
  const bl = new THREE.PointLight(col('beacon'), 6, 12, 2); bl.position.copy(beacon.position); scene.add(bl); var BEACON_L = bl;
}

{
  for (const [x, z, tx, tz] of [[17.5, -110, 21, -114], [36, -98, 34, -110], [24, -99, 26, -111]]) {
    add('metal', boxGeo(x, 3, z, 0.1, 6, 0.1));
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), new THREE.MeshBasicMaterial({ color: SODIUM.clone().multiplyScalar(22) })); lens.position.set(x, 6.1, z); scene.add(lens);
    const sp = new THREE.SpotLight(SODIUM, 900, 70, 1.25, 0.9, 2); sp.position.set(x, 6.1, z); sp.target.position.set(tx, 9, tz); scene.add(sp, sp.target);
    lamps.push(new THREE.Vector3(x, 6.1, z));
  }
}
/* ---------------- deck-access slab block on the left, hard up against the pavement ---------------- */
{
  const x0 = -17, depth = 9, len = 78, zc = -32, floors = 4, fh = 2.8, h = floors * fh;
  box('brick', x0, h / 2, zc, depth, h, len, 1);
  box('conc', x0, h + 0.35, zc, depth + 0.4, 0.7, len + 0.4, 3);
  const face = x0 + depth / 2;     // street side, decks project towards +x
  for (let f = 1; f <= floors; f++) {
    const y = f * fh;
    if (f < floors) {
      box('conc', face + 0.8, y - 0.12, zc, 1.6, 0.24, len, 2);                        // deck slab
      box('conc', face + 1.55, y + 0.45, zc, 0.12, 1.0, len, 2);                       // solid parapet
    }
  }
  for (let f = 0; f < floors; f++) for (let k = 0; k < 13; k++) {
    const z = zc - len / 2 + 3 + k * 6, y = f * fh + 1.55;
    if (k % 2 === 0) { add('door', boxGeo(face + 0.03, f * fh + 1.05, z - 1.3, 0.06, 2.0, 0.9)); }
    windowAt(face + 0.02, y, z + 0.9, 2.2, 1.25, 1, 0, 0.38, 1);
    // a small bulkhead light on each deck soffit
    if (f >= 1 && k % 2 === 1) {
      const bulk = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.32), new THREE.MeshBasicMaterial({ color: col('amber').multiplyScalar(5) }));
      bulk.position.set(face + 0.4, f * fh - 0.28, z); scene.add(bulk);
    }
  }
  for (const z of [-20, -44]) { const pl = new THREE.PointLight(col('amber'), 14, 9, 2); pl.position.set(face + 0.6, fh * 2 - 0.4, z); scene.add(pl); }
  box('conc', x0 + 1, (h + 1.5) / 2, zc + len / 2 + 2.5, 5, h + 1.5, 5, 3);             // stair tower
  // low brick wall and railings along the back of the pavement
  box('brick', -6.0, 0.55, zc + 6, 0.35, 1.1, len + 20, 1);
}

/* ---------------- right side: railings, a block of garages, grass, trees ---------------- */
{
  const rx = 6.4, zA = 10, zB = -170;
  add('metal', boxGeo(rx, 1.15, (zA + zB) / 2, 0.05, 0.05, zA - zB));
  add('metal', boxGeo(rx, 0.2, (zA + zB) / 2, 0.05, 0.05, zA - zB));
  for (let z = zB; z < zA; z += 0.14) add('metal', boxGeo(rx, 0.62, z, 0.025, 1.1, 0.025));
  // garages: single-storey brick with up-and-over doors
  box('brick', 15, 1.3, -52, 7, 2.6, 26, 1);
  box('felt', 15, 2.65, -52, 7.4, 0.1, 26.4);
  for (let i = 0; i < 8; i++) add('door', boxGeo(11.45, 1.05, -63 + i * 3.1, 0.05, 2.0, 2.5));
}

{
  const x0 = 78, zc = -70, len = 60, floors = 4, fh = 2.8, h = floors * fh;
  box('brick', x0, h / 2, zc, 10, h, len, 1); box('conc', x0, h + 0.35, zc, 10.4, 0.7, len + 0.4, 3);
  for (let f = 1; f < floors; f++) box('conc', x0 - 5.1, f * fh, zc, 0.5, 0.25, len, 2);
  for (let f = 0; f < floors; f++) for (let k = 0; k < 10; k++) windowAt(x0 - 5.02, f * fh + 1.6, zc - len / 2 + 3 + k * 6, 2.2, 1.25, -1, 0, 0.36, 1);
}
/* ---------------- distant towers emerging from the haze ---------------- */
function ghostTower(x, z, w, d, floors) {
  const h = 4 + floors * 2.8;
  box('agg', x, h / 2, z, w, h, d, 1.2);
  for (let f = 0; f <= floors; f++) box('conc', x, 4 + f * 2.8, z, w + 0.5, 0.3, d + 0.5, 3);
  box('conc', x, h + 1.5, z, w * 0.3, 3, d * 0.3, 3);
  for (let f = 0; f < floors; f++) for (let b = 0; b < 6; b++) {
    windowAt(x - w / 2 - 0.02, 4 + f * 2.8 + 1.7, z - d / 2 + (b + 0.5) * (d / 6), d / 6 - 0.9, 1.5, -1, 0, 0.3, 1);
    windowAt(x - w / 2 + (b + 0.5) * (w / 6), 4 + f * 2.8 + 1.7, z + d / 2 + 0.02, w / 6 - 0.9, 1.5, 0, 1, 0.3, 1);
  }
}
ghostTower(-48, -265, 20, 20, 17);
ghostTower(118, -215, 20, 22, 16);
ghostTower(90, -420, 20, 20, 23);
ghostTower(58, -330, 22, 18, 19);
ghostTower(-15, -440, 20, 20, 22);

/* ---------------- bare winter trees: real branching geometry ---------------- */
function tree(x, z, scale, seedT) {
  const parts = []; seed = seedT;
  const up = new THREE.Vector3(0, 1, 0);
  const grow = (p, dir, len, r, depth) => {
    const g = new THREE.CylinderGeometry(r * 0.72, r, len, depth > 3 ? 6 : 4, 1, true).toNonIndexed();
    g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir)); g.translate(p.x, p.y, p.z);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0, 0);
    parts.push(g);
    const end = p.clone().addScaledVector(dir, len);
    if (depth === 0 || r < 0.006) return;
    const n = depth > 4 ? 2 + (rnd() < 0.4 ? 1 : 0) : 2 + (rnd() < 0.6 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const nd = dir.clone().add(new THREE.Vector3((rnd() - .5) * 1.3, (rnd() - .2) * 0.8, (rnd() - .5) * 1.3)).normalize();
      if (nd.y < 0.05) nd.y = 0.05; nd.normalize();
      grow(end, nd, len * (0.62 + rnd() * 0.18), r * 0.62, depth - 1);
    }
  };
  grow(new THREE.Vector3(x, 0, z), new THREE.Vector3((rnd() - .5) * .1, 1, (rnd() - .5) * .1).normalize(), 3.4 * scale, 0.22 * scale, 8);
  add('bark', merge(parts));
}
tree(8.2, -14, 1.25, 11); tree(9.5, -78, 1.1, 23); tree(-8.6, 4, 1.15, 37); tree(17, -95, 1.0, 41); tree(24, -60, 0.9, 53);
seed = 99;

windowMeshes();

/* ---------------- build merged meshes ---------------- */
for (const [m, list] of Object.entries(groups)) {
  const mesh = new THREE.Mesh(merge(list), M[m]); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
}

/* ---------------- sky dome: deep slate overhead, warm haze at the horizon, faint high cloud ---------------- */
const SKY = new THREE.Mesh(new THREE.SphereGeometry(2500, 64, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uSky: { value: col('sky') }, uHor: { value: col('horizon') } },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }`,
  fragmentShader: `uniform vec3 uSky; uniform vec3 uHor; varying vec3 vD;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=0.0, s=0.5; for(int i=0;i<5;i++){ a+=s*n(p); p*=2.07; s*=0.5; } return a; }
    void main(){ float y = max(vD.y, 0.0);
      vec3 top = vec3(0.008,0.014,0.034), mid = vec3(0.020,0.031,0.060), low = uHor*1.45 + vec3(0.045,0.014,0.0);
      vec3 c = mix(low, mid, smoothstep(0.0, 0.10, y)); c = mix(c, top, smoothstep(0.10, 0.45, y));
      vec2 sp = vD.xz/(vD.y+0.25)*1.4; float cl = fbm(sp*0.9 + vec2(3.0,1.0));
      c = mix(c, c*0.82 + uHor*0.15, smoothstep(0.5, 0.8, cl)*smoothstep(0.02,0.2,y)*0.8);
      gl_FragColor = vec4(c*1.0, 1.0); }`,
}));
SKY.frustumCulled = false; scene.add(SKY);

/* =====================================================================
   POST: volumetric haze with lamp in-scattering -> selective bloom -> filmic grade + grain
   ===================================================================== */
class HazePass extends Pass {
  constructor() {
    super();
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.rt.depthTexture = new THREE.DepthTexture(1, 1); this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.rt.samples = 4;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
        uCam: { value: new THREE.Vector3() }, uLamps: { value: lamps.slice(0, 12) }, uLampCol: { value: SODIUM },
        uAmber: { value: new THREE.Color('#6B4429') }, uSlate: { value: new THREE.Color('#1E2638') }, uDensity: { value: 1 }, uSignal: SIG, uTime: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform vec3 uCam;
        uniform vec3 uLamps[12]; uniform vec3 uLampCol; uniform vec3 uAmber; uniform vec3 uSlate; uniform float uDensity; uniform float uSignal; uniform float uTime;
        varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tColor, vUv).rgb;
          float z = texture2D(tDepth, vUv).x;
          vec4 v = uInvProj * vec4(vUv*2.0-1.0, z*2.0-1.0, 1.0); v /= v.w;
          vec3 wp = (uCamWorld * v).xyz;
          bool sky = z > 0.99999;
          vec3 rd = normalize(wp - uCam);
          float dist = sky ? 1800.0 : length(wp - uCam);
          float weak = 1.0 - uSignal;
          // height fog: thick and amber near the ground, thinning and cooling with height
          float k = 0.0042 * uDensity * (1.0 + 2.2*weak), H = 34.0;
          float y0 = uCam.y, dy = rd.y;
          float od = abs(dy) < 1e-3 ? k*exp(-y0/H)*dist : k*H*(exp(-y0/H) - exp(-(y0+dy*dist)/H))/dy;
          od = max(od, 0.0);
          float fog = 1.0 - exp(-od);
          float yAvg = y0 + dy*min(dist, 300.0)*0.5;
          vec3 fogCol = mix(uAmber, uSlate, smoothstep(4.0, 70.0, yAvg));
          if (sky) fog *= 0.6*smoothstep(0.16, 0.0, rd.y);
          // light scattered towards us from each sodium lamp along the view ray
          vec3 ins = vec3(0.0);
          for (int i = 0; i < 12; i++) {
            vec3 L = uLamps[i] - uCam; float pr = dot(L, rd); float hh = max(length(L - rd*pr), 0.25);
            float s1 = min(dist, 400.0);
            float a = (atan((s1 - pr)/hh) - atan(-pr/hh)) / hh;
            ins += uLampCol * a * exp(-max(pr,0.0)*0.012) * exp(-hh*0.16);
          }
          ins *= 0.11 * (1.0 + 1.2*weak);
          vec3 outc = c*(1.0 - fog) + fogCol*fog + ins*mix(0.6, 1.0, fog);
          gl_FragColor = vec4(outc, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.fsq = new FullScreenQuad(this.mat);
  }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, camera);
    const u = this.mat.uniforms; u.tColor.value = this.rt.texture; u.tDepth.value = this.rt.depthTexture;
    u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uCamWorld.value.copy(camera.matrixWorld); u.uCam.value.copy(camera.position);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.fsq.render(renderer);
  }
}

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSignal: SIG, uExposure: { value: 1.35 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uSignal; uniform float uExposure; uniform vec2 uRes; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      float weak = 1.0 - uSignal;
      vec2 dc = vUv - 0.5; float r2 = dot(dc, dc);
      // lens: a touch of chromatic fringing and softness towards the edges; more softness when the signal fades
      float soft = (0.6 + 2.6*weak) / uRes.y * (0.4 + 2.0*r2);
      vec3 c = vec3(0.0); float wsum = 0.0;
      for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
        vec2 o = vec2(float(i), float(j)) * soft * 1.4; float w = exp(-float(i*i+j*j)*0.35);
        vec2 ca = dc * 0.0016 * r2 * 4.0;
        c.r += texture2D(tDiffuse, vUv + o - ca).r * w; c.g += texture2D(tDiffuse, vUv + o).g * w; c.b += texture2D(tDiffuse, vUv + o + ca).b * w; wsum += w;
      }
      c /= wsum;
      c *= uExposure * mix(1.0, 0.82, weak);
      c = aces(c);
      // grade: cool slate shadows, warm sodium highlights, lifted blacks like film
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, c*vec3(0.82, 0.94, 1.18), (1.0 - smoothstep(0.0, 0.3, l))*0.6);
      c = mix(c, c*vec3(1.04, 1.0, 0.92), smoothstep(0.35, 0.9, l)*0.4);
      c = c*0.95 + vec3(0.010, 0.015, 0.026);
      c = mix(c, vec3(l)*vec3(1.02,0.98,0.94), weak*0.35);                    // weak signal drains colour
      c = mix(c, vec3(0.16, 0.12, 0.1), weak*0.18);                             // and dissolves into haze
      c *= mix(1.0, 0.72, smoothstep(0.08, 0.55, r2*1.5));                      // vignette
      c = pow(c, vec3(1.0/2.2));
      // photographic grain: fine and luminance-only when strong, coarser and softer when weak
      float gs = mix(1.0, 2.5, weak);
      vec2 gp = floor(vUv * uRes / gs);
      float g = hash(gp + fract(uTime*7.13)*vec2(91.7, 37.3)) + hash(gp*1.37 + fract(uTime*3.7)*vec2(17.1,63.2)) - 1.0;
      c += g * (0.028 + 0.11*weak) * (1.0 - l*0.5);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

const rtMain = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rtMain);
const haze = new HazePass();
composer.addPass(haze);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.42, 0.75, 1.15);
composer.addPass(bloom);
const grade = new ShaderPass(GradeShader);
composer.addPass(grade);

function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio(); grade.uniforms.uRes.value.set(w * pr, h * pr);
}
new ResizeObserver(resize).observe(host); resize();

/* ---------------- camera: a slow, composed drift down the street; tower on the right third ---------------- */
const params = new URLSearchParams(location.hash.slice(1));
let target = params.has('signal') ? Math.max(0, Math.min(1, +params.get('signal'))) : 1;
SIG.value = target;
const still = params.has('still');
const levels = [1, 0.5, 0.15]; let li = 0;
window.addEventListener('keydown', e => { if (e.key === 's' || e.key === 'S') { li = (li + 1) % levels.length; target = levels[li]; flash('signal ' + Math.round(target * 100) + '%'); } });
const cap = document.getElementById('cap'); let capT = 0;
function flash(t) { cap.textContent = t; cap.style.opacity = 1; capT = performance.now() + 1800; }

const t0 = performance.now();
function frame(now) {
  const t = still ? 18 : (now - t0) / 1000;
  const ph = 0.5 - 0.5 * Math.cos(t / 46 * Math.PI);                  // 46 s each way, eased
  camera.position.set(-1.7 + ph * 0.4, 1.62 + Math.sin(t * 0.7) * 0.012, 16 - ph * 10);
  const look = new THREE.Vector3(camera.position.x + 8.0, 10.5, camera.position.z - 100);
  camera.lookAt(look);
  SIG.value += (target - SIG.value) * 0.03;
  SKY.position.copy(camera.position);
  for (const m of WIN_MATS) if (m.uniforms.uTime) m.uniforms.uTime.value = now / 1000;
  haze.mat.uniforms.uTime.value = now / 1000;
  grade.uniforms.uTime.value = now / 1000;
  const b = 0.5 + 0.5 * Math.sin(now / 1000 * 2.2); BEACON.material.color.copy(col('beacon')).multiplyScalar(b > 0.6 ? 14 : 1.5); BEACON_L.intensity = b > 0.6 ? 6 : 0.4;
  if (capT && now > capT) { cap.style.opacity = 0; capT = 0; }
  composer.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.getElementById('veil').style.opacity = 0;
