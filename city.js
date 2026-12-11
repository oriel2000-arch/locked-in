// LOCKED IN: an invented East London estate city at dusk.
// Art direction: CLAUDE_VISUAL_BRIEF.md + six mood frames (kept out of this repo).
// Buildings are dark masses; the windows carry the light. Every lit window is someone listening.
import * as THREE from 'three';
import { EffectComposer } from './vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/three/jsm/postprocessing/UnrealBloomPass.js';

const LI = window.LI;                 // shared state from the radio script
const host = document.getElementById('city');
const W = 8500, D = 5000, BLOCK = 120, STREET = 28;   // wider streets: buildings set back behind pavements
   // metres

/* ---------- palette: palette.json is the single source of colour ---------- */
const PAL_DEFAULT = { sky: '#0F1626', horizon: '#4E3A33', concrete: '#1A1712', shadow: '#0B0C10', asphalt: '#151412', streetlamp: '#FF922B',
  amber: '#FFA847', orange: '#FF7A33', red: '#E0473D', pink: '#C44D68', television: '#BFD6FF', beacon: '#FF3026' };
let PAL = PAL_DEFAULT;
try { const r = await fetch('palette.json', { cache: 'no-cache' }); if (r.ok) PAL = { ...PAL_DEFAULT, ...(await r.json()) }; } catch (e) {}
const C = k => new THREE.Color(PAL[k]);

/* ---------- tuning: starting values from the brief, adjusted by eye ---------- */
const FOG_DENSITY = 0.0024;           // exponential-squared, per metre
const EYE = 2.2;                      // street camera height, metres
const LAMP_SPACING = 30;              // sodium lamps every 25–35 m

/* ---------- seeded randomness so the city is the same every visit ---------- */
let seed = 1995;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------- renderer, camera, restrained bloom ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, 1, 0.5, 6000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.72);
composer.addPass(bloom);

/* ---------- shared uniforms ---------- */
const ST = LI.STATIONS.map(s => ({ x: s.x * 1000, z: s.y * 1000, r: s.r1 * 1000 }));
const uniforms = {
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFogD: { value: FOG_DENSITY },
  uSky: { value: C('sky') }, uHorizon: { value: C('horizon') }, uConcrete: { value: C('concrete') }, uShadow: { value: C('shadow') },
  uAsphalt: { value: C('asphalt') }, uLamp: { value: C('streetlamp') }, uBeacon: { value: C('beacon') },
  uWin: { value: [C('amber'), C('orange'), C('red'), C('pink'), C('television')] },
  uSt: { value: ST.map(s => new THREE.Vector3(s.x, s.z, s.r)) }, uOut: { value: [0, 0, 0] }, uBeat: { value: [0, 0, 0] },
};
const FOG_GLSL = `
  uniform vec3 uCam; uniform float uFogD; uniform vec3 uHorizon;
  float fogAt(vec3 w){ float d = distance(w, uCam) * uFogD; return 1.0 - exp(-d*d); }`;

/* ---------- sky: slate above, brown-orange haze low down, a warm glow to the west, faint cloud ---------- */
const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), new THREE.ShaderMaterial({
  uniforms, side: THREE.BackSide, depthWrite: false,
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
      c += vec3(0.20,0.07,0.03) * band * west;          // the last of the light, low in the west
      float az = atan(vD.x, vD.z);
      float cl = n(vec2(az*5.0, y*22.0)) * 0.6 + n(vec2(az*13.0, y*55.0)) * 0.4;
      c = mix(c, c*0.78 + uHorizon*0.12, smoothstep(0.55, 0.85, cl) * smoothstep(0.03, 0.12, y) * (1.0 - smoothstep(0.3, 0.6, y)));
      if (y < 0.0) c = mix(uHorizon, uHorizon*0.45, smoothstep(0.0, -0.25, y));
      gl_FragColor = vec4(c, 1.0); }`,
}));
sky.frustumCulled = false; scene.add(sky);

/* ---------- distant city lights glittering at the horizon ---------- */
{
  const N = 900, pos = new Float32Array(N * 3), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) { const a = rnd() * Math.PI * 2, r = 2600 + rnd() * 1300; pos.set([W / 2 + Math.cos(a) * r, 2 + rnd() * rnd() * 45, D / 2 + Math.sin(a) * r], i * 3); ph[i] = rnd() * 6.28; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aPh; uniform float uTime; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vA = 0.28 + 0.12*sin(uTime*1.3 + aPh); gl_PointSize = 2.0; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uLamp; varying float vA; void main(){ gl_FragColor = vec4(uLamp*vA, vA); }` }));
  pts.frustumCulled = false; scene.add(pts);
}

/* ---------- buildings: one instanced box, windows drawn in the shader ---------- */
const boxes = [];   // [x, z, w, d, h, seed]
const towerTops = [];
function addBox(x, z, w, d, h) { w += rnd() * 0.5; d += rnd() * 0.5; boxes.push([x, z, w, d, h, rnd()]); if (h > 46) towerTops.push([x, h, z, false]); }
const nearStation = (x, z) => ST.reduce((m, s) => Math.min(m, Math.hypot(x - s.x, z - s.z)), 1e9);

for (let bx = 0; bx < W; bx += BLOCK) for (let bz = 0; bz < D; bz += BLOCK) {
  const x0 = bx + STREET / 2, z0 = bz + STREET / 2, size = BLOCK - STREET;
  const ns = nearStation(bx + BLOCK / 2, bz + BLOCK / 2);
  const estateChance = ns < 900 ? 0.55 : ns < 1800 ? 0.25 : 0.1;
  const r = rnd();
  if (r < 0.06) continue;
  if (r < 0.06 + estateChance) {
    const n = 1 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const tw = 22 + rnd() * 10, td = 18 + rnd() * 8;
      const tx = x0 + 8 + rnd() * (size - tw - 16) + tw / 2, tz = z0 + 8 + rnd() * (size - td - 16) + td / 2;
      addBox(tx, tz, tw, td, 36 + Math.floor(rnd() * 16) * 3);
    }
    if (rnd() < 0.7) { const long = rnd() < 0.5; addBox(x0 + size / 2, z0 + (long ? 10 : size - 10), long ? size - 10 : size - 20, 14, 15 + Math.floor(rnd() * 4) * 3); }
  } else {
    const h = 9 + Math.floor(rnd() * 3) * 3, depth = 12;
    addBox(x0 + size / 2, z0 + depth / 2, size, depth, h);
    addBox(x0 + size / 2, z0 + size - depth / 2, size, depth, h + (rnd() < .3 ? 3 : 0));
    if (rnd() < .6) addBox(x0 + depth / 2 + 0.6, z0 + size / 2, depth - 1.2, size - 2 * depth - 1.2, h - 0.5);
    if (rnd() < .6) addBox(x0 + size - depth / 2 - 0.6, z0 + size / 2, depth - 1.2, size - 2 * depth - 1.2, h - 0.5);
  }
}
ST.forEach(s => { addBox(s.x, s.z, 28, 24, 78); towerTops.at(-1)[3] = true; });

const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
const mat = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: `
    attribute float aSeed;
    varying vec3 vW; varying vec3 vN; varying float vSeed;
    void main(){
      vec4 w = modelMatrix * instanceMatrix * vec4(position,1.0);
      vW = w.xyz; vSeed = aSeed; vN = normalize(mat3(instanceMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform float uTime; uniform vec3 uConcrete; uniform vec3 uShadow; uniform vec3 uLamp; uniform vec3 uWin[5];
    uniform vec3 uSt[3]; uniform float uOut[3]; uniform float uBeat[3];
    ${FOG_GLSL}
    varying vec3 vW; varying vec3 vN; varying float vSeed;
    float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){
      vec3 n = normalize(vN);
      float fog = fogAt(vW);
      // concrete mass: shadow up high, faintly warmed by the street lamps near the ground
      float up = clamp(vW.y/45.0, 0.0, 1.0);
      vec3 col = mix(uConcrete + uLamp*0.035, uShadow, up);
      if (abs(n.y) < 0.5) {
        float u = abs(n.x) > 0.5 ? vW.z : vW.x;
        float face = abs(n.x) > 0.5 ? (n.x>0.0?1.0:2.0) : (n.z>0.0?3.0:4.0);
        vec2 cell = vec2(floor(u/3.4), floor((vW.y-1.0)/3.0));
        vec2 f = vec2(fract(u/3.4), fract((vW.y-1.0)/3.0));
        float sd = floor(vSeed*997.0+0.5);
        vec2 key = vec2(mod(cell.x,257.0), cell.y) + vec2(mod(sd,61.0)*3.0, floor(sd/61.0)*5.0) + face*17.0;
        float win = step(0.16,f.x)*step(f.x,0.84)*step(0.22,f.y)*step(f.y,0.80)*step(1.0,vW.y);
        float r = h21(key), r2 = h21(key*1.37 + 11.0);
        // windows are the people: 33% lit; of those 65 amber, 20 orange, 8 red, 5 pink, 2 TV
        float lit = 1.0 - step(0.33, r);
        vec3 wc = r2 < 0.65 ? uWin[0] : r2 < 0.85 ? uWin[1] : r2 < 0.93 ? uWin[2] : r2 < 0.98 ? uWin[3] : uWin[4];
        float edge = smoothstep(0.0, 0.3, min(min(f.x-0.16,0.84-f.x), min(f.y-0.22,0.80-f.y))*2.0);
        float glow = (0.55 + 0.3*h21(key*0.91+5.0)) * (0.72 + 0.28*edge);
        float curtain = step(0.55, h21(key*0.61+3.0)); glow *= mix(1.0, 0.6 + 0.4*smoothstep(0.80,0.3,f.y), curtain);
        // listening: some lit windows in range swell gently with the station (refined in stage 6)
        float pulse = 0.0;
        for (int i=0;i<3;i++){ float d = distance(vW.xz, uSt[i].xy); float inR = clamp(1.0 - d/uSt[i].z, 0.0, 1.0);
          pulse += step(0.45, h21(key*0.73 + float(i)*7.0)) * inR * uOut[i] * uBeat[i]; }
        glow *= 1.0 + min(pulse, 1.0)*0.35;
        // unlit glass catches a little of the sky; distance flattens window contrast
        vec3 dark = uShadow*0.7 + vec3(0.012,0.014,0.02);
        vec3 wcol = mix(dark, wc*glow, lit);
        wcol = mix(wcol, col, smoothstep(0.35, 0.9, fog)*0.5);
        col = mix(col, wcol, win);
      } else {
        col = uShadow * 0.8;
      }
      gl_FragColor = vec4(mix(col, uHorizon, fog), 1.0);
    }`,
});
const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
const seeds = new Float32Array(boxes.length), m4 = new THREE.Matrix4();
boxes.forEach(([x, z, w, d, h, s], i) => { m4.makeScale(w, h, d); m4.setPosition(x, 0, z); mesh.setMatrixAt(i, m4); seeds[i] = s; });
geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
mesh.frustumCulled = false;
scene.add(mesh);

/* ---------- ground: matte asphalt and pavements, sodium pools with darkness between ---------- */
const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + 6000, D + 6000), new THREE.ShaderMaterial({
  uniforms,
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `
    uniform vec3 uAsphalt; uniform vec3 uConcrete; uniform vec3 uLamp; varying vec3 vW;
    ${FOG_GLSL}
    float lamp(float across, float along){ float dz = abs(along - floor(along/${LAMP_SPACING}.0+0.5)*${LAMP_SPACING}.0); float d = length(vec2(abs(across)-6.0, dz)); return exp(-d*d/55.0); }
    void main(){
      float dx = vW.x - floor(vW.x/${BLOCK}.0+0.5)*${BLOCK}.0;
      float dz = vW.z - floor(vW.z/${BLOCK}.0+0.5)*${BLOCK}.0;
      float road = max(step(abs(dx),5.0), step(abs(dz),5.0));
      float pave = max(step(abs(dx),9.0), step(abs(dz),9.0)) * (1.0-road);
      vec3 col = mix(uConcrete*0.55, uAsphalt, road);
      col = mix(col, uConcrete*0.85, pave);
      float g = 0.0;
      if (abs(dx) < 14.0) g += lamp(dx, vW.z);
      if (abs(dz) < 14.0) g += lamp(dz, vW.x);
      col += uLamp * g * 0.42;
      gl_FragColor = vec4(mix(col, uHorizon, fogAt(vW)), 1.0);
    }`,
}));
ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, 0, D / 2);
scene.add(ground);

/* ---------- aircraft warning lights; the transmitter blocks blink brighter ---------- */
const lp = new Float32Array(towerTops.length * 3), lt = new Float32Array(towerTops.length);
towerTops.forEach(([x, h, z, tx], i) => { lp.set([x, h + 1.5, z], i * 3); lt[i] = tx ? 1 : 0; });
const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aTx', new THREE.BufferAttribute(lt, 1));
const lights = new THREE.Points(lg, new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute float aTx; uniform float uTime; varying float vA; varying float vTx;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vTx=aTx;
      float ph = fract(uTime*(aTx>0.5?0.75:0.45) + position.x*0.013);
      vA = aTx>0.5 ? (ph<0.35?1.0:0.12) : (ph<0.5?0.8:0.08);
      gl_PointSize = clamp((aTx>0.5?2200.0:1200.0)/(-mv.z), 2.0, 40.0); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uBeacon; varying float vA; varying float vTx; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d)*vA; gl_FragColor=vec4(uBeacon*(vTx>0.5?1.8:1.2)*a, a); }`,
}));
lights.frustumCulled = false;
scene.add(lights);

/* ---------- camera: eye height in the street, tower-top height in flight; drives on the left ---------- */
const cam = { x: 0, y: EYE, z: 0, h: 0, pitch: 0.07, init: false };
function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(host); resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const S = LI.S, alt = S.alt || 0, th = S.head || 0;
  const lane = 3 * (1 - Math.min(1, alt / 20));                 // keep left in the street, centre in the air
  const tx = S.car.x * 1000 - Math.cos(th) * lane, tz = S.car.y * 1000 - Math.sin(th) * lane;
  const ty = EYE + alt, tp = alt > 3 ? 0.07 - 0.25 * Math.min(1, alt / 90) : 0.07;
  if (!cam.init) Object.assign(cam, { x: tx, y: ty, z: tz, h: th, pitch: tp, init: true });
  const k = Math.min(1, dt * 3);
  cam.x += (tx - cam.x) * k; cam.z += (tz - cam.z) * k; cam.y += (ty - cam.y) * Math.min(1, dt * 2);
  const dh = ((th - cam.h) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; cam.h += dh * Math.min(1, dt * 1.4);
  cam.pitch += (tp - cam.pitch) * Math.min(1, dt * 1.5);
  camera.position.set(cam.x, cam.y, cam.z); sky.position.copy(camera.position);
  camera.lookAt(cam.x + Math.sin(cam.h) * 100, cam.y + Math.tan(cam.pitch) * 100, cam.z - Math.cos(cam.h) * 100);
  uniforms.uTime.value = now / 1000; uniforms.uCam.value.copy(camera.position);
  uniforms.uFogD.value = FOG_DENSITY * (1 - 0.55 * Math.min(1, (cam.y - EYE) / 90));   // see further from the rooftops
  LI.STATIONS.forEach((s, i) => { const o = S.on ? (s.out || 0) : 0; uniforms.uOut.value[i] += (o - uniforms.uOut.value[i]) * Math.min(1, dt * 3); uniforms.uBeat.value[i] = LI.beatEnv(s); });
  composer.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.CITY_READY = true;
