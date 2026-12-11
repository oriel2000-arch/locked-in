// LOCKED IN: an invented East London estate city at dusk.
// Buildings are dark masses; the windows carry the light. Windows near a transmitter pulse on the
// beat of the station when you're locked in: every lit window is someone listening.
import * as THREE from 'three';
import { EffectComposer } from './vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/three/jsm/postprocessing/UnrealBloomPass.js';

const LI = window.LI;                 // shared state from the radio script
const host = document.getElementById('city');
const W = 8500, D = 5000, BLOCK = 120, STREET = 16;   // metres
const FOG = new THREE.Color('#4e3a33');

/* ---------- seeded randomness so the city is the same every visit ---------- */
let seed = 1995;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------- renderer, camera, bloom ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setClearColor(0x000000, 0);
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, 1, 1, 6000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.95, 0.75, 0.62);
composer.addPass(bloom);

/* ---------- stations, as the shader sees them ---------- */
const ST = LI.STATIONS.map(s => ({ x: s.x * 1000, z: s.y * 1000, r: s.r1 * 1000 }));
const uniforms = {
  uTime: { value: 0 },
  uCam: { value: new THREE.Vector3() },
  uFog: { value: FOG },
  uSt: { value: ST.map(s => new THREE.Vector3(s.x, s.z, s.r)) },
  uOut: { value: [0, 0, 0] },
  uBeat: { value: [0, 0, 0] },
};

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
  if (r < 0.06) continue;                                   // open ground, a park, a car park
  if (r < 0.06 + estateChance) {                            // estate: a slab and a tower or two
    const n = 1 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const tw = 22 + rnd() * 10, td = 18 + rnd() * 8;
      const tx = x0 + 8 + rnd() * (size - tw - 16) + tw / 2, tz = z0 + 8 + rnd() * (size - td - 16) + td / 2;
      addBox(tx, tz, tw, td, 36 + Math.floor(rnd() * 16) * 3);
    }
    if (rnd() < 0.7) { const long = rnd() < 0.5; addBox(x0 + size / 2, z0 + (long ? 10 : size - 10), long ? size - 10 : size - 20, 14, 15 + Math.floor(rnd() * 4) * 3); }
  } else {                                                  // terraces round the edge of the block
    const h = 9 + Math.floor(rnd() * 3) * 3, depth = 12;
    addBox(x0 + size / 2, z0 + depth / 2, size, depth, h);
    addBox(x0 + size / 2, z0 + size - depth / 2, size, depth, h + (rnd() < .3 ? 3 : 0));
    if (rnd() < .6) addBox(x0 + depth / 2 + 0.6, z0 + size / 2, depth - 1.2, size - 2 * depth - 1.2, h - 0.5);
    if (rnd() < .6) addBox(x0 + size - depth / 2 - 0.6, z0 + size / 2, depth - 1.2, size - 2 * depth - 1.2, h - 0.5);
  }
}
// the transmitter blocks: the tallest towers, at each station
ST.forEach(s => { addBox(s.x, s.z, 28, 24, 78); towerTops.at(-1)[3] = true; });

const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
const mat = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: `
    attribute float aSeed;
    varying vec3 vW; varying vec3 vN; varying float vSeed; varying vec3 vScale;
    void main(){
      vec4 w = modelMatrix * instanceMatrix * vec4(position,1.0);
      vW = w.xyz; vSeed = aSeed;
      vN = normalize(mat3(instanceMatrix) * normal);
      vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform float uTime; uniform vec3 uCam; uniform vec3 uFog;
    uniform vec3 uSt[3]; uniform float uOut[3]; uniform float uBeat[3];
    varying vec3 vW; varying vec3 vN; varying float vSeed; varying vec3 vScale;
    float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){
      vec3 n = normalize(vN);
      // facade: a dull mass, warmed from below by the street lights
      float up = clamp(vW.y/60.0,0.0,1.0);
      vec3 col = mix(vec3(0.085,0.055,0.04), vec3(0.03,0.033,0.042), up);
      if (abs(n.y) < 0.5) {
        float u = abs(n.x) > 0.5 ? vW.z : vW.x;
        float face = abs(n.x) > 0.5 ? (n.x>0.0?1.0:2.0) : (n.z>0.0?3.0:4.0);
        vec2 cell = vec2(floor(u/3.4), floor((vW.y-1.0)/3.0));
        float sd = floor(vSeed*997.0+0.5);                       // exact per building, so windows don't shimmer
        vec2 key = vec2(mod(cell.x,257.0), cell.y) + vec2(mod(sd,61.0)*3.0, floor(sd/61.0)*5.0) + face*17.0;
        vec2 f = vec2(fract(u/3.4), fract((vW.y-1.0)/3.0));
        float win = step(0.18,f.x)*step(f.x,0.82)*step(0.22,f.y)*step(f.y,0.78)*step(1.0,vW.y);
        float r = h21(key);
        float r2 = h21(key*1.37 + 11.0);
        float lit = step(0.64, r);
        vec3 wc = r2 < 0.55 ? vec3(1.0,0.66,0.28) : r2 < 0.78 ? vec3(1.0,0.48,0.20) : r2 < 0.965 ? vec3(0.95,0.30,0.26) : vec3(0.72,0.84,1.0);
        float glow = (0.5 + 0.35*r2) * (0.72 + 0.28*smoothstep(0.0,0.35,min(min(f.x-0.18,0.82-f.x),min(f.y-0.22,0.78-f.y))*2.0));
        float curtain = step(0.55, h21(key*0.61+3.0)); glow *= mix(1.0, 0.55 + 0.45*smoothstep(0.78,0.3,f.y), curtain);
        // listeners: some lit windows inside a station's range breathe with its beat
        float pulse = 0.0;
        for (int i=0;i<3;i++){
          float d = distance(vW.xz, uSt[i].xy);
          float inR = clamp(1.0 - d/uSt[i].z, 0.0, 1.0);
          pulse += step(0.45, h21(key*0.73 + float(i)*7.0)) * inR * uOut[i] * uBeat[i];
        }
        vec3 dark = vec3(0.018,0.02,0.026) + vec3(0.03,0.018,0.01)*(1.0-up);
        col = mix(col, mix(dark, wc*glow*(1.0+pulse*2.4), lit), win);
      } else {
        col = vec3(0.03,0.032,0.04);
      }
      float dist = distance(vW, uCam);
      float fogF = 1.0 - exp(-pow(dist*0.0011, 1.5));
      gl_FragColor = vec4(mix(col, uFog, fogF), 1.0);
    }`,
});
const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
const seeds = new Float32Array(boxes.length), m4 = new THREE.Matrix4();
boxes.forEach(([x, z, w, d, h, s], i) => { m4.makeScale(w, h, d); m4.setPosition(x, 0, z); mesh.setMatrixAt(i, m4); seeds[i] = s; });
geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
mesh.frustumCulled = false;
scene.add(mesh);

/* ---------- sky ---------- */
const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), new THREE.ShaderMaterial({
  uniforms, side: THREE.BackSide, depthWrite: false,
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }`,
  fragmentShader: `uniform vec3 uFog; varying vec3 vD; void main(){
    float y = vD.y;
    vec3 top = vec3(0.045,0.065,0.11), mid = vec3(0.14,0.15,0.21);
    vec3 c = y > 0.12 ? mix(mid, top, smoothstep(0.12,0.6,y)) : mix(uFog, mid, smoothstep(0.0,0.12,y));
    if (y < 0.0) c = mix(uFog, vec3(0.06,0.045,0.04), smoothstep(0.0,-0.2,y));
    gl_FragColor = vec4(c,1.0); }`,
}));
sky.frustumCulled = false; scene.add(sky);

/* ---------- ground: asphalt, pavements and pools of sodium light ---------- */
const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + 4000, D + 4000), new THREE.ShaderMaterial({
  uniforms,
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `
    uniform vec3 uCam; uniform vec3 uFog; varying vec3 vW;
    float lamp(float across, float along){ float dz = abs(along - floor(along/32.0+0.5)*32.0); float d = length(vec2(abs(across)-6.5, dz)); return exp(-d*d/90.0); }
    void main(){
      float dx = vW.x - floor(vW.x/${BLOCK}.0+0.5)*${BLOCK}.0;
      float dz = vW.z - floor(vW.z/${BLOCK}.0+0.5)*${BLOCK}.0;
      float road = max(step(abs(dx),6.0), step(abs(dz),6.0));
      vec3 col = mix(vec3(0.035,0.032,0.03), vec3(0.018,0.018,0.022), road);
      float g = 0.0;
      if (abs(dx) < 14.0) g += lamp(dx, vW.z);
      if (abs(dz) < 14.0) g += lamp(dz, vW.x);
      col += vec3(1.0,0.55,0.18)*g*0.55;
      float dist = distance(vW, uCam);
      float fogF = 1.0 - exp(-pow(dist*0.00085, 1.6));
      gl_FragColor = vec4(mix(col, uFog, fogF), 1.0);
    }`,
}));
ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, 0, D / 2);
scene.add(ground);

/* ---------- aircraft warning lights on the tall roofs; the transmitter blocks blink brighter ---------- */
const lp = new Float32Array(towerTops.length * 3), lt = new Float32Array(towerTops.length);
towerTops.forEach(([x, h, z, tx], i) => { lp.set([x, h + 1.5, z], i * 3); lt[i] = tx ? 1 : 0; });
const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aTx', new THREE.BufferAttribute(lt, 1));
const lights = new THREE.Points(lg, new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute float aTx; uniform float uTime; varying float vA; varying float vTx;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vTx=aTx;
      float ph = fract(uTime*(aTx>0.5?0.9:0.5) + position.x*0.013);
      vA = aTx>0.5 ? (ph<0.35?1.0:0.15) : (ph<0.5?0.9:0.1);
      gl_PointSize = (aTx>0.5?2600.0:1400.0)/(-mv.z); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying float vA; varying float vTx; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d)*vA; gl_FragColor=vec4(vec3(1.0,0.12,0.06)*(vTx>0.5?2.2:1.4)*a, a); }`,
}));
lights.frustumCulled = false;
scene.add(lights);

/* ---------- camera follows the car; lifts over the roofs when travelling ---------- */
const cam = { x: 0, y: 10, z: 0, h: 0, pitch: 0.05, init: false };
function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(host); resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const S = LI.S;
  const tx = S.car.x * 1000, tz = S.car.y * 1000, alt = S.alt || 0;
  const ty = 7 + alt, th = S.head || 0, tp = alt > 5 ? -0.32 * Math.min(1, alt / 120) + 0.02 : 0.06;
  if (!cam.init) { Object.assign(cam, { x: tx, y: ty, z: tz, h: th, pitch: tp, init: true }); }
  const k = Math.min(1, dt * 3);
  cam.x += (tx - cam.x) * k; cam.z += (tz - cam.z) * k; cam.y += (ty - cam.y) * Math.min(1, dt * 2);
  let dh = ((th - cam.h) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; cam.h += dh * Math.min(1, dt * 1.6);
  cam.pitch += (tp - cam.pitch) * Math.min(1, dt * 1.5);
  camera.position.set(cam.x, cam.y, cam.z); sky.position.copy(camera.position);
  camera.lookAt(cam.x + Math.sin(cam.h) * 100, cam.y + Math.tan(cam.pitch) * 100, cam.z - Math.cos(cam.h) * 100);
  uniforms.uTime.value = now / 1000; uniforms.uCam.value.copy(camera.position);
  LI.STATIONS.forEach((s, i) => { const o = S.on ? (s.out || 0) : 0; uniforms.uOut.value[i] += (o - uniforms.uOut.value[i]) * Math.min(1, dt * 3); uniforms.uBeat.value[i] = LI.beatEnv(s); });
  composer.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.CITY_READY = true;
