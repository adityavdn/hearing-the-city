/* The street. One subject (a sphere of sound on a plinth) standing in a night street, lit by a single
   cold light from the upper left. Far: a skyline in fog with red beacons. Middle: the buildings and the
   road, with the network's own spectrogram laid down the middle as a strip. Close: lamp posts and dust.
   Page scroll moves the camera along one path, so each section flows into the next. three.js r170 (MIT). */
import * as THREE from "../vendor/three.module.min.js";

const canvas = document.getElementById("gl");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const BG = new THREE.Color("#07080a"), WHITE = new THREE.Color("#eef1f3"), RED = new THREE.Color("#ff3b30");
const LIGHT_DIR = new THREE.Vector3(-30, 40, 22).normalize();

const MODES = {
  idle: [2, 3, 1, 0.6], air_conditioner: [1, 4, 1, 1], car_horn: [2, 7, 1, 0.6], children_playing: [5, 8, 1, 1],
  dog_bark: [3, 4, 1.2, 0.4], drilling: [7, 9, 1, 1], engine_idling: [2, 3, 1, 1], gun_shot: [1, 6, 0.5, 1.2],
  jackhammer: [6, 7, 1, 0.8], siren: [4, 9, 1, 1], street_music: [4, 6, 1, 0.5],
};

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = BG;
scene.fog = new THREE.Fog(BG, 26, 190);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);

/* ---------- one light ---------- */
const sun = new THREE.DirectionalLight("#dfe7ee", 3.6);
sun.position.copy(LIGHT_DIR).multiplyScalar(60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 160 });
sun.shadow.bias = -0.0006;
scene.add(sun, new THREE.HemisphereLight("#9aa6b2", "#050506", 0.28));

const rand = (a, b) => a + Math.random() * (b - a);
const concrete = (c, r = 0.92) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });

/* ---------- ground: road, kerbs, lane marks ---------- */
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 600), concrete("#121518", 0.97));
ground.rotation.x = -Math.PI / 2; ground.position.z = -200; ground.receiveShadow = true;
scene.add(ground);
for (const x of [-6.2, 6.2]) {
  const kerb = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 420), concrete("#15181b"));
  kerb.position.set(x, 0.11, -190); kerb.receiveShadow = true; scene.add(kerb);
}
const markMat = new THREE.MeshBasicMaterial({ color: "#5c636a" });
for (let z = 6; z > -220; z -= 7) for (const x of [-2.6, 2.6]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 2.6), markMat);
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); scene.add(m);
}

/* ---------- the detail only this product has: its own spectrogram, laid down the road ---------- */
const stripCanvas = document.createElement("canvas");
stripCanvas.width = 128; stripCanvas.height = 512;
const sctx = stripCanvas.getContext("2d");
(function seedStrip() {          // before any sound: a faint, slowly varying band pattern
  for (let y = 0; y < 512; y++) for (let x = 0; x < 128; x++) {
    const v = Math.max(0, Math.sin(y * 0.05 + x * 0.02) * 0.5 + Math.sin(x * 0.21) * 0.3 - 0.2) * (1 - x / 140);
    sctx.fillStyle = `rgba(238,241,243,${(0.06 + v * 0.7).toFixed(3)})`; sctx.fillRect(x, y, 1, 1);
  }
})();
const stripTex = new THREE.CanvasTexture(stripCanvas);
stripTex.colorSpace = THREE.SRGBColorSpace;
const strip = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 120),
  new THREE.MeshBasicMaterial({ map: stripTex, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.02, -58);
scene.add(strip);
function setSpec(spec) {          // spec canvas: x = time, y = pitch (top = high); the strip: across = pitch, along = time
  sctx.clearRect(0, 0, 128, 512);
  sctx.save(); sctx.translate(128, 512); sctx.rotate(Math.PI / 2);   // time runs away from the viewer
  sctx.scale(-1, 1);
  sctx.drawImage(spec, 0, 0, 512, 128);
  sctx.restore();
  stripTex.needsUpdate = true;
}

/* ---------- the subject: a sphere of sound standing on a plinth ---------- */
const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.7, 0.7, 64), concrete("#24282c", 0.8));
plinth.position.set(0, 0.35, 0); plinth.castShadow = plinth.receiveShadow = true;
scene.add(plinth);
const N = 16000, sp = new Float32Array(N * 3), seed = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  sp.set([Math.cos(th) * r, y, Math.sin(th) * r], i * 3); seed[i] = Math.random();
}
const sGeo = new THREE.BufferGeometry();
sGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
sGeo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
const sMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uTime: { value: 0 }, uMode: { value: new THREE.Vector4(...MODES.idle) }, uAmp: { value: 0.05 },
    uPix: { value: 1 }, uLight: { value: LIGHT_DIR }, uColor: { value: WHITE }, uFog: { value: BG } },
  vertexShader: `
    uniform float uTime, uAmp, uPix; uniform vec4 uMode; uniform vec3 uLight;
    attribute float seed; varying float vB;
    void main() {
      vec3 p = position;
      float th = acos(clamp(p.y, -1.0, 1.0)), ph = atan(p.z, p.x);
      float f = uMode.z * sin(uMode.x * th) * cos(uMode.y * ph + uTime * 0.25)
              - uMode.w * sin(uMode.y * th) * cos(uMode.x * ph - uTime * 0.2);
      p *= 1.0 + uAmp * f + 0.01 * sin(uTime * 1.3 + seed * 6.283);
      vec4 w = modelMatrix * vec4(p, 1.0);
      vec4 mv = viewMatrix * w;
      gl_Position = projectionMatrix * mv;
      vec3 n = normalize(mat3(modelMatrix) * normalize(position));
      float lit = max(dot(n, normalize(uLight)), 0.0);          // one light, upper left
      vB = 0.07 + 0.93 * pow(lit, 1.4);
      gl_PointSize = uPix * (2.2 + seed) * (14.0 / -mv.z);
    }`,
  fragmentShader: `
    uniform vec3 uColor; varying float vB;
    void main() { vec2 c = gl_PointCoord - 0.5; if (length(c) > 0.5) discard;
      gl_FragColor = vec4(uColor * vB, smoothstep(0.5, 0.15, length(c))); }`,
});
const sphere = new THREE.Points(sGeo, sMat);
sphere.scale.setScalar(1.45);
sphere.position.set(0, 2.25, 0);
scene.add(sphere);

/* ---------- middle: two walls of buildings with lit windows ---------- */
const winPos = [], winCol = [];
function block(x, z, w, h, d) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concrete(Math.random() < 0.5 ? "#1d2125" : "#252a2f"));
  b.position.set(x, h / 2, z); b.castShadow = b.receiveShadow = true; scene.add(b);
  const face = x < 0 ? x + w / 2 + 0.03 : x - w / 2 - 0.03;     // windows on the side facing the street
  for (let wy = 1.6; wy < h - 0.8; wy += 1.4) for (let wz = z - d / 2 + 0.8; wz < z + d / 2 - 0.4; wz += 1.1) {
    if (Math.random() < 0.72) continue;
    winPos.push(face, wy, wz);
    const c = Math.random() < 0.04 ? RED : WHITE, k = rand(0.35, 1);
    winCol.push(c.r * k, c.g * k, c.b * k);
  }
}
for (const side of [-1, 1]) for (let z = 4; z > -230; z -= rand(8, 13)) {
  const w = rand(5, 9), d = rand(6.5, 11), h = rand(7, 30);
  block(side * (8 + w / 2 + rand(0, 1.5)), z - d / 2, w, h, d);
}
const winGeo = new THREE.BufferGeometry();
winGeo.setAttribute("position", new THREE.Float32BufferAttribute(winPos, 3));
winGeo.setAttribute("color", new THREE.Float32BufferAttribute(winCol, 3));
scene.add(new THREE.Points(winGeo, new THREE.PointsMaterial({ size: 0.32, vertexColors: true, transparent: true, opacity: 0.85, sizeAttenuation: true })));

/* ---------- far: a skyline in the fog, red beacons on the tallest roofs ---------- */
const beaconPos = [];
for (let i = 0; i < 70; i++) {
  const w = rand(8, 22), h = rand(25, 95), x = rand(-170, 170), z = rand(-260, -330);
  const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, rand(8, 20)), concrete("#101215"));
  t.position.set(x, h / 2, z); scene.add(t);
  if (h > 70) beaconPos.push(x, h + 0.8, z);
}
const beaconGeo = new THREE.BufferGeometry();
beaconGeo.setAttribute("position", new THREE.Float32BufferAttribute(beaconPos, 3));
const beaconMat = new THREE.PointsMaterial({ color: RED, size: 2.2, transparent: true, opacity: 1, fog: false });
scene.add(new THREE.Points(beaconGeo, beaconMat));

/* ---------- close: lamp posts along the kerb, dust in the air ---------- */
const postMat = concrete("#1d2125", 0.6), lampMat = new THREE.MeshBasicMaterial({ color: "#f3f5f7" });
for (let z = 14; z > -200; z -= 22) for (const x of [-5.2, 5.2]) {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 7.5, 10), postMat);
  post.position.set(x, 3.75, z); post.castShadow = true; scene.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), postMat);
  arm.position.set(x - Math.sign(x) * 0.6, 7.45, z); scene.add(arm);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.22), lampMat);
  lamp.position.set(x - Math.sign(x) * 1.15, 7.38, z); scene.add(lamp);
}
const DUST = 900, dp = new Float32Array(DUST * 3);
for (let i = 0; i < DUST; i++) dp.set([rand(-14, 14), rand(0.2, 14), rand(-60, 40)], i * 3);
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute("position", new THREE.BufferAttribute(dp, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: WHITE, size: 0.05, transparent: true, opacity: 0.55 }));
scene.add(dust);

/* ---------- one camera path for the whole page: far -> down the street -> close -> over the roofs ---------- */
const eye = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-1.5, 5.4, 25), new THREE.Vector3(-3.5, 1.7, 21), new THREE.Vector3(-4.6, 2.6, 8.4), new THREE.Vector3(5, 17, 14),
]);
const look = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-6.8, 3.4, -4), new THREE.Vector3(0.4, 1.2, -6), new THREE.Vector3(-1.9, 2.1, 0), new THREE.Vector3(0, 7, -60),
]);

const mouse = new THREE.Vector2(), mouseT = new THREE.Vector2();
addEventListener("pointermove", (e) => mouseT.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });

let progress = 0, shown = 0, amp = 0.05, ampT = 0.05, level = 0, awake = 0;
let mode = MODES.idle.slice(), modeT = MODES.idle.slice();

function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 52 : 38;           // phones: wider lens so the subject still fits
  camera.updateProjectionMatrix();
  sMat.uniforms.uPix.value = dpr * Math.min(1.3, h / 900);
}
addEventListener("resize", resize); resize();

const clock = new THREE.Clock(), e = new THREE.Vector3(), l = new THREE.Vector3();
function frame() {
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
  shown += (progress - shown) * (1 - Math.exp(-dt * 4));
  mouse.lerp(mouseT, 1 - Math.exp(-dt * 2.5));
  for (let i = 0; i < 4; i++) mode[i] += (modeT[i] - mode[i]) * (1 - Math.exp(-dt * 1.6));
  ampT = Math.max(0.05, ampT * Math.exp(-dt * 0.35));
  amp += (Math.max(ampT, 0.05 + level * 0.4) - amp) * (1 - Math.exp(-dt * 6));
  level *= Math.exp(-dt * 3);
  awake += (1 - awake) * (1 - Math.exp(-dt * 0.8));

  eye.getPoint(shown, e); look.getPoint(shown, l);
  e.x += mouse.x * 0.8; e.y -= mouse.y * 0.4;              // the cursor leans the camera
  camera.position.copy(e); camera.lookAt(l);
  renderer.toneMappingExposure = 0.25 + 0.95 * awake;

  sphere.rotation.y = reduced ? 0 : t * 0.07;
  sMat.uniforms.uTime.value = t; sMat.uniforms.uAmp.value = amp; sMat.uniforms.uMode.value.set(...mode);
  if (!reduced) {
    dust.position.y = Math.sin(t * 0.1) * 0.4; dust.position.x = Math.sin(t * 0.07) * 0.6;
    beaconMat.opacity = 0.35 + 0.65 * (Math.sin(t * 2.1) > 0.6 ? 1 : 0.2);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__world = {
  setProgress(p) { progress = p; },
  setMode(name) { modeT = (MODES[name] || MODES.idle).slice(); ampT = 0.32; },
  setLevel(v) { level = Math.max(level, Math.min(1, v)); },
  setSpec,
  wake() { awake = Math.min(awake, 0.15); },
};
if (window.__progress) progress = shown = window.__progress();
const pending = window.__pendingMode && window.__pendingMode();
if (pending) window.__world.setMode(pending);
