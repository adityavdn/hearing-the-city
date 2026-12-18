/* The room: a sphere of sound made of points, a ring-city of lit windows around it, dust and stars.
   The sphere takes the shape of each sound class (a standing-wave pattern per class) and swells with the
   live level. The cursor turns the room; each chapter moves the camera. three.js r170 (MIT). */
import * as THREE from "../vendor/three.module.min.js";

const canvas = document.getElementById("gl");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CREAM = new THREE.Color("#efe9d9");

const MODES = {
  idle: [2, 3, 1, 0.6], air_conditioner: [1, 4, 1, 1], car_horn: [2, 7, 1, 0.6], children_playing: [5, 8, 1, 1],
  dog_bark: [3, 4, 1.2, 0.4], drilling: [7, 9, 1, 1], engine_idling: [2, 3, 1, 1], gun_shot: [1, 6, 0.5, 1.2],
  jackhammer: [6, 7, 1, 0.8], siren: [4, 9, 1, 1], street_music: [4, 6, 1, 0.5],
};
// where the room sits for each chapter: [x, y, scale, camera z, city opacity]
const POSES = [
  [1.25, -0.55, 1.0, 13.5, 1],
  [3.2, -0.3, 0.86, 13.5, 0.5],
  [2.1, 0.05, 0.92, 13.5, 0.8],
  [4.2, -0.2, 0.74, 14.5, 0.22],
  [1.6, -0.45, 1.1, 12.5, 1],
];

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setClearColor("#0b0a08");
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
camera.position.set(0, 0.4, 10.5);
const room = new THREE.Group();
scene.add(room);

const dotFrag = `
  uniform vec3 uColor; varying float vA;
  void main() {
    vec2 c = gl_PointCoord - 0.5; float d = length(c);
    if (d > 0.5) discard;
    gl_FragColor = vec4(uColor, vA * smoothstep(0.5, 0.18, d));
  }`;

/* ---------- the sphere ---------- */
const N = 14000, sp = new Float32Array(N * 3), seed = new Float32Array(N);
for (let i = 0; i < N; i++) {             // Fibonacci sphere: even spacing, the "woven" look
  const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  sp.set([Math.cos(th) * r, y, Math.sin(th) * r], i * 3); seed[i] = Math.random();
}
const sGeo = new THREE.BufferGeometry();
sGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
sGeo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
const sMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uTime: { value: 0 }, uMode: { value: new THREE.Vector4(...MODES.idle) }, uAmp: { value: 0.05 },
    uPix: { value: 1 }, uColor: { value: CREAM }, uMouse: { value: new THREE.Vector3(9, 9, 9) } },
  vertexShader: `
    uniform float uTime, uAmp, uPix; uniform vec4 uMode; uniform vec3 uMouse;
    attribute float seed; varying float vA;
    void main() {
      vec3 p = position;
      float th = acos(clamp(p.y, -1.0, 1.0)), ph = atan(p.z, p.x);
      float f = uMode.z * sin(uMode.x * th) * cos(uMode.y * ph + uTime * 0.25)
              - uMode.w * sin(uMode.y * th) * cos(uMode.x * ph - uTime * 0.2);
      float breathe = 0.012 * sin(uTime * 1.3 + seed * 6.283);
      p *= 1.0 + uAmp * f + breathe;
      vec3 w = (modelMatrix * vec4(p, 1.0)).xyz;
      vec3 away = w - uMouse; float md = length(away);             // the cursor parts the points
      w += normalize(away) * 0.22 * smoothstep(0.7, 0.0, md);
      vec4 mv = viewMatrix * vec4(w, 1.0);
      gl_Position = projectionMatrix * mv;
      vec3 n = normalize(mat3(modelMatrix) * position);
      float facing = dot(n, normalize(cameraPosition - w));
      vA = mix(0.22, 1.0, smoothstep(-0.25, 0.55, facing));
      gl_PointSize = uPix * (2.6 + seed) * (12.0 / -mv.z);
    }`,
  fragmentShader: dotFrag,
});
const sphere = new THREE.Points(sGeo, sMat);
sphere.scale.setScalar(1.25);
room.add(sphere);

/* ---------- the ring-city: lit windows on a drum around the sphere ---------- */
const city = new THREE.Group();
room.add(city);
const lineMat = new THREE.LineBasicMaterial({ color: CREAM, transparent: true, opacity: 0.16, depthWrite: false });
const ringMat = new THREE.LineBasicMaterial({ color: CREAM, transparent: true, opacity: 0.12, depthWrite: false });
const R = 2.6, seg = [], boxes = [];   // boxes: [centre y, angle round the drum], one per 24 vertices
function box(cx, cy, cz, w, h, d, rot) {     // 12 edges of a box, turned to face the centre
  const c = Math.cos(rot), s = Math.sin(rot);
  const pt = (x, y, z) => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
  const v = [];
  for (const x of [-w, w]) for (const y of [-h, h]) for (const z of [-d, d]) v.push(pt(x, y, z));
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (const [a, b] of E) seg.push(...v[a], ...v[b]);
}
const cols = 44, rows = [-0.9, 0.0, 0.9];
for (let i = 0; i < cols; i++) {
  const a = (i / cols) * Math.PI * 2;
  for (const ry of rows) {
    if (Math.random() < 0.35) continue;
    const hh = 0.12 + Math.random() * 0.16;
    const cy = ry + (Math.random() - 0.5) * 0.12;
    boxes.push([cy, a]);
    box(Math.cos(a) * R, cy, Math.sin(a) * R, 0.045 + Math.random() * 0.04, hh, 0.035, -a + Math.PI / 2);
  }
}
const cGeo = new THREE.BufferGeometry();
cGeo.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
city.add(new THREE.LineSegments(cGeo, lineMat));
const cPos = cGeo.attributes.position, rest = cPos.array.slice();
let roll = 0, wave = 0, drive = 0;
function machine(dt) {                        // the windows rise and fall with the sound, and the drum turns faster
  const want = Math.min(1, Math.max(level, (amp - 0.05) * 2.5));
  drive += (want - drive) * (1 - Math.exp(-dt * (want > drive ? 8 : 2.5)));
  if (!reduced) { roll += dt * (0.04 + 0.5 * drive); wave += dt * (0.8 + 3 * drive); }
  city.rotation.y = roll;
  const n = Math.floor(mode[1]), f = mode[1] - n, lift = reduced ? 0.15 : 0.4;   // each sound has its own skyline
  boxes.forEach(([cy, a], i) => {
    const ph = cy * 2 - wave;   // blend two whole patterns: no steps while the sound changes, no seam
    const s = 1 + drive * lift * ((1 - f) * Math.sin(a * n + ph) + f * Math.sin(a * (n + 1) + ph));
    for (let v = i * 72 + 1; v < i * 72 + 72; v += 3) cPos.array[v] = cy + (rest[v] - cy) * s;
  });
  cPos.needsUpdate = true;
  lineMat.opacity *= 1 + 1.6 * drive;       // on top of the chapter fade set in frame()
}
for (const [y, r] of [[-1.55, 1.0], [-1.45, 1.05], [1.5, 1.0], [1.75, 0.82], [1.95, 0.6]]) {
  const pts = [];
  for (let k = 0; k <= 160; k++) { const a = (k / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * R * r, y, Math.sin(a) * R * r)); }
  city.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
}
// a faint glow in some windows
const glowN = 260, gp = new Float32Array(glowN * 3), gs = new Float32Array(glowN);
for (let i = 0; i < glowN; i++) {
  const a = Math.random() * Math.PI * 2, ry = rows[(Math.random() * 3) | 0];
  gp.set([Math.cos(a) * R, ry + (Math.random() - 0.5) * 0.3, Math.sin(a) * R], i * 3); gs[i] = Math.random();
}
const gGeo = new THREE.BufferGeometry();
gGeo.setAttribute("position", new THREE.BufferAttribute(gp, 3));
gGeo.setAttribute("seed", new THREE.BufferAttribute(gs, 1));
const glowMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uPix: { value: 1 }, uColor: { value: CREAM }, uTime: { value: 0 }, uOp: { value: 1 } },
  vertexShader: `uniform float uPix, uTime, uOp; attribute float seed; varying float vA;
    void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
      vA = uOp * 0.11 * (0.6 + 0.4 * sin(uTime * 0.7 + seed * 40.0)); gl_PointSize = uPix * 26.0 * (10.0 / -mv.z); }`,
  fragmentShader: dotFrag,
});
city.add(new THREE.Points(gGeo, glowMat));

/* ---------- stars and slow dust ---------- */
function field(n, rMin, rMax, size, alpha) {
  const p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = rMin + Math.random() * (rMax - rMin), q = Math.sqrt(1 - u * u);
    p.set([Math.cos(a) * q * r, u * r, Math.sin(a) * q * r], i * 3); s[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("seed", new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPix: { value: 1 }, uColor: { value: CREAM }, uTime: { value: 0 } },
    vertexShader: `uniform float uPix, uTime; attribute float seed; varying float vA;
      void main() { vec3 q = position; q.y += sin(uTime * 0.05 + seed * 30.0) * 0.4;
        vec4 mv = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * mv;
        vA = ${alpha.toFixed(2)} * (0.55 + 0.45 * sin(uTime * (0.4 + seed) + seed * 50.0));
        gl_PointSize = uPix * (${size.toFixed(1)} * (0.4 + seed)) * (10.0 / -mv.z); }`,
    fragmentShader: dotFrag,
  });
  const pts = new THREE.Points(g, m);
  scene.add(pts);
  return m;
}
const starMats = [field(2200, 14, 60, 3.4, 0.85), field(90, 4, 18, 18, 0.16)];

/* ---------- motion ---------- */
const mouse = new THREE.Vector2(0, 0), mouseT = new THREE.Vector2(0, 0), ndc = new THREE.Vector2(9, 9);
addEventListener("pointermove", (e) => {
  mouseT.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  ndc.set(mouseT.x, -mouseT.y);
}, { passive: true });
const ray = new THREE.Raycaster(), hit = new THREE.Vector3(), plane = new THREE.Plane();

let pose = POSES[0].slice(), target = POSES[0].slice();
let amp = 0.05, ampT = 0.05, level = 0, mode = MODES.idle.slice(), modeT = MODES.idle.slice(), dive = 0, awake = 0;

function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const pix = dpr * Math.min(1.25, h / 900);
  sMat.uniforms.uPix.value = pix; glowMat.uniforms.uPix.value = pix; starMats.forEach((m) => (m.uniforms.uPix.value = pix));
}
addEventListener("resize", resize); resize();

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
  const k = 1 - Math.exp(-dt * 2.2);
  mouse.lerp(mouseT, 1 - Math.exp(-dt * 3));
  for (let i = 0; i < 5; i++) pose[i] += (target[i] - pose[i]) * k;
  for (let i = 0; i < 4; i++) mode[i] += (modeT[i] - mode[i]) * (1 - Math.exp(-dt * 1.6));
  ampT = Math.max(0.05, ampT * Math.exp(-dt * 0.35));
  amp += (Math.max(ampT, 0.05 + level * 0.4) - amp) * (1 - Math.exp(-dt * 6));
  level *= Math.exp(-dt * 3);
  awake += (1 - awake) * (1 - Math.exp(-dt * 0.9));
  dive *= Math.exp(-dt * 1.8);

  room.position.set(pose[0], pose[1], 0);
  room.scale.setScalar(pose[2] * (0.92 + 0.08 * awake));
  camera.position.z = pose[3] - dive * 5;
  room.rotation.y = (reduced ? 0 : t * 0.05) + mouse.x * 0.45;
  room.rotation.x = 0.12 + mouse.y * 0.12;
  sphere.rotation.y = reduced ? 0 : t * 0.08;
  lineMat.opacity = 0.16 * pose[4] * awake; ringMat.opacity = 0.12 * pose[4] * awake; glowMat.uniforms.uOp.value = pose[4] * awake;
  camera.position.x = mouse.x * 0.25; camera.position.y = 0.4 - mouse.y * 0.18;
  camera.lookAt(0, 0, 0);

  // where the cursor meets the sphere's depth, so the points can part around it
  ray.setFromCamera(ndc, camera);
  sphere.getWorldPosition(hit);
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), hit);
  if (!ray.ray.intersectPlane(plane, sMat.uniforms.uMouse.value)) sMat.uniforms.uMouse.value.set(99, 99, 99);

  machine(dt);
  sMat.uniforms.uTime.value = t; glowMat.uniforms.uTime.value = t; starMats.forEach((m) => (m.uniforms.uTime.value = t));
  sMat.uniforms.uAmp.value = amp; sMat.uniforms.uMode.value.set(...mode);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__world = {
  chapter(i) { target = POSES[i].slice(); },
  setMode(name) { modeT = (MODES[name] || MODES.idle).slice(); ampT = 0.32; },
  setLevel(v) { level = Math.max(level, Math.min(1, v)); },
  wake() { awake = Math.min(awake, 0.2); dive = 0.6; },
};
window.__world.chapter(window.CHAPTERS ? Math.max(0, window.CHAPTERS.current) : 0);
const pending = window.__pendingMode && window.__pendingMode();
if (pending) window.__world.setMode(pending);
