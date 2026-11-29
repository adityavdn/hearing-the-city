/* Real night streets behind one subject. Four 4K photographs (far and middle), a sphere of sound that takes
   the shape of what it hears (the subject), and dust close to the lens. One light, upper left. Scroll drives a
   single value, "stage" 0..3: the current photo is pushed past while the next one's lights come up through it.
   The network's own spectrogram is laid on the road in the two street photos. three.js r170 (MIT). */
import * as THREE from "../vendor/three.module.min.js";

const canvas = document.getElementById("gl");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const WHITE = new THREE.Color("#eef1f3");
const LIGHT_DIR = new THREE.Vector3(-0.65, 0.65, 0.4).normalize();

const MODES = {
  idle: [2, 3, 1, 0.6], air_conditioner: [1, 4, 1, 1], car_horn: [2, 7, 1, 0.6], children_playing: [5, 8, 1, 1],
  dog_bark: [3, 4, 1.2, 0.4], drilling: [7, 9, 1, 1], engine_idling: [2, 3, 1, 1], gun_shot: [1, 6, 0.5, 1.2],
  jackhammer: [6, 7, 1, 0.8], siren: [4, 9, 1, 1], street_music: [4, 6, 1, 0.5],
};
/* per scene: photo focus (uv, for narrow screens), road vanishing point (uv from bottom-left; y<0 = no road),
   how dark, and where the sphere sits (screen -1..1) with its radius as a share of screen height */
const SCENES = [
  { id: "hero",   focus: [0.55, 0.5], road: [0, -1],      dim: 0.80, ball: [0.70, -0.14, 0.15] },
  { id: "how",    focus: [0.50, 0.5], road: [0, -1],      dim: 0.72, ball: [0.52, 0.30, 0.13] },
  { id: "listen", focus: [0.64, 0.5], road: [0.66, 0.335], dim: 0.70, ball: [0.46, -0.16, 0.23] },
  { id: "made",   focus: [0.56, 0.5], road: [0.555, 0.49], dim: 0.85, ball: [0.12, -0.38, 0.15] },
];

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.autoClear = false;
const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);
const base = document.querySelector('meta[name="photo-base"]').content;
const photos = SCENES.map((s) => {
  const t = loader.load(base + s.id + "_4k.jpg", (tx) => { s.aspect = tx.image.width / tx.image.height; });
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  s.aspect = 1.5;
  return t;
});

/* ---------- the spectrogram strip ---------- */
const stripCanvas = document.createElement("canvas");
stripCanvas.width = 128; stripCanvas.height = 512;
const sctx = stripCanvas.getContext("2d");
sctx.fillStyle = "#000"; sctx.fillRect(0, 0, 128, 512);
for (let y = 0; y < 512; y += 2) for (let x = 0; x < 128; x += 2) {        // faint bands before any sound
  const v = Math.max(0, Math.sin(y * 0.05 + x * 0.02) * 0.5 + Math.sin(x * 0.21) * 0.3 - 0.25) * (1 - x / 140);
  sctx.fillStyle = `rgba(255,255,255,${(v * 0.5).toFixed(3)})`; sctx.fillRect(x, y, 2, 2);
}
const stripTex = new THREE.CanvasTexture(stripCanvas);
function setSpec(spec) {                       // spec: x = time, y = pitch; strip: across = pitch, along = time
  sctx.fillStyle = "#000"; sctx.fillRect(0, 0, 128, 512);
  sctx.save(); sctx.translate(128, 0); sctx.rotate(Math.PI / 2); sctx.drawImage(spec, 0, 0, 512, 128); sctx.restore();
  stripTex.needsUpdate = true;
}

/* ---------- background pass: two photos, the change between them, the road strip, the contact shadow ---------- */
const bgScene = new THREE.Scene(), bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const bgMat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false,
  uniforms: {
    uA: { value: photos[0] }, uB: { value: photos[1] }, uStrip: { value: stripTex }, uMix: { value: 0 },
    uAsp: { value: new THREE.Vector2(1.5, 1.5) }, uScreen: { value: 1.6 }, uMouse: { value: new THREE.Vector2() },
    uFocusA: { value: new THREE.Vector2() }, uFocusB: { value: new THREE.Vector2() },
    uRoadA: { value: new THREE.Vector2() }, uRoadB: { value: new THREE.Vector2() }, uDim: { value: new THREE.Vector2(1, 1) },
    uShadow: { value: new THREE.Vector3(0, 0, 0.1) }, uAwake: { value: 0 }, uLevel: { value: 0 },
  },
  vertexShader: `varying vec2 vS; void main() { vS = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `
    uniform sampler2D uA, uB, uStrip; uniform float uMix, uScreen, uAwake, uLevel;
    uniform vec2 uAsp, uMouse, uFocusA, uFocusB, uRoadA, uRoadB, uDim; uniform vec3 uShadow; varying vec2 vS;

    vec2 cover(float pa, vec2 focus, float zoom) {
      vec2 sc = uScreen > pa ? vec2(1.0, pa / uScreen) : vec2(uScreen / pa, 1.0);
      sc /= zoom;
      vec2 centre = clamp(focus, sc * 0.5, 1.0 - sc * 0.5);
      return centre + (vS - 0.5) * sc + uMouse * vec2(0.006, -0.004);
    }
    vec3 scene(sampler2D tex, vec2 uv, float pa, vec2 road, float dim) {
      vec3 c = texture2D(tex, uv).rgb;
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      float red = smoothstep(0.10, 0.35, c.r - max(c.g, c.b));          // keep the reds: tail lights, signs
      vec3 col = mix(vec3(g) * vec3(0.95, 0.99, 1.05), c, 0.10 + 0.8 * red);
      col = (col - 0.5) * 1.12 + 0.48;
      col = max(col, 0.0) * dim;
      if (road.y > 0.0 && uv.y < road.y - 0.012) {                      // perspective: depth grows towards the horizon
        float d = 0.16 / (road.y - uv.y);
        float lat = (uv.x - road.x) * pa * d;
        float u = lat / 0.46 + 0.5, v = (d - 0.30) / 3.2;
        if (u > 0.0 && u < 1.0 && v > 0.0 && v < 1.0) {
          float s = texture2D(uStrip, vec2(u, 1.0 - v)).r;
          float fade = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.88, u) * smoothstep(1.0, 0.55, v);
          col += vec3(0.88, 0.93, 1.0) * pow(s, 0.8) * fade * (1.15 + 0.5 * uLevel);
        }
      }
      return col;
    }
    void main() {
      float m = uMix;
      vec3 a = scene(uA, cover(uAsp.x, uFocusA, 1.02 + 0.20 * m), uAsp.x, uRoadA, uDim.x);
      vec3 b = scene(uB, cover(uAsp.y, uFocusB, 1.22 - 0.20 * m), uAsp.y, uRoadB, uDim.y);
      float lights = dot(b, vec3(0.333));
      float k = smoothstep(0.0, 1.0, clamp(m * 2.0 - 0.5 + (lights - 0.35) * 0.9 * (1.0 - abs(m * 2.0 - 1.0)), 0.0, 1.0));
      vec3 col = mix(a, b, m <= 0.0 ? 0.0 : (m >= 1.0 ? 1.0 : k));
      vec2 q = (vS - uShadow.xy) * vec2(uScreen, 1.0) / uShadow.z;       // soft shadow thrown down and right
      q -= vec2(0.35, -1.25);
      col *= 1.0 - 0.62 * exp(-dot(q * vec2(0.75, 3.2), q * vec2(0.75, 3.2)));
      col *= mix(0.30, 1.0, smoothstep(0.0, 0.72, vS.x));                // the type side stays dark
      col *= mix(0.55, 1.0, smoothstep(0.0, 0.30, vS.y)) * mix(0.75, 1.0, smoothstep(1.0, 0.82, vS.y));
      gl_FragColor = vec4(col * uAwake, 1.0);
    }`,
});
bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat));

/* ---------- the subject and the close layer ---------- */
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
camera.position.z = 10;
const N = 18000, sp = new Float32Array(N * 3), seed = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  sp.set([Math.cos(th) * r, y, Math.sin(th) * r], i * 3); seed[i] = Math.random();
}
const sGeo = new THREE.BufferGeometry();
sGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
sGeo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
const sMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: { uTime: { value: 0 }, uMode: { value: new THREE.Vector4(...MODES.idle) }, uAmp: { value: 0.05 },
    uPix: { value: 1 }, uLight: { value: LIGHT_DIR }, uColor: { value: WHITE } },
  vertexShader: `
    uniform float uTime, uAmp, uPix; uniform vec4 uMode; uniform vec3 uLight;
    attribute float seed; varying float vB;
    void main() {
      vec3 p = position;
      float th = acos(clamp(p.y, -1.0, 1.0)), ph = atan(p.z, p.x);
      float f = uMode.z * sin(uMode.x * th) * cos(uMode.y * ph + uTime * 0.25)
              - uMode.w * sin(uMode.y * th) * cos(uMode.x * ph - uTime * 0.2);
      p *= 1.0 + uAmp * f + 0.01 * sin(uTime * 1.3 + seed * 6.283);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vec3 n = normalize(mat3(modelMatrix) * normalize(position));
      float lit = max(dot(n, uLight), 0.0), front = smoothstep(-0.1, 0.35, n.z);
      float rim = pow(1.0 - abs(n.z), 3.0) * smoothstep(-0.2, 0.6, dot(n.xy, normalize(uLight.xy)));
      vB = (0.16 + 1.25 * pow(lit, 1.1) + 0.55 * rim) * mix(0.10, 1.0, front);
      gl_PointSize = uPix * (2.3 + seed * 1.4);
    }`,
  fragmentShader: `
    uniform vec3 uColor; varying float vB;
    void main() { vec2 c = gl_PointCoord - 0.5; if (length(c) > 0.5) discard;
      gl_FragColor = vec4(uColor * vB, smoothstep(0.5, 0.2, length(c))); }`,
});
// a dark core so the city does not show through the subject
const core = new THREE.Mesh(new THREE.SphereGeometry(0.9, 64, 48), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uLight: { value: LIGHT_DIR } },
  vertexShader: `varying vec3 vN; void main() { vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 uLight; varying vec3 vN; void main() { vec3 n = normalize(vN); float l = max(dot(n, uLight), 0.0);
    gl_FragColor = vec4(vec3(0.02 + 0.10 * l * l), 0.92 * smoothstep(0.0, 0.45, n.z)); }`,
}));
const sphere = new THREE.Points(sGeo, sMat);
const subject = new THREE.Group();
subject.add(core, sphere);
sphere.renderOrder = 1;
scene.add(subject);

const DUST = 320, dp = new Float32Array(DUST * 3);
for (let i = 0; i < DUST; i++) dp.set([(Math.random() - 0.5) * 12, (Math.random() - 0.5) * 8, 1 + Math.random() * 6], i * 3);
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute("position", new THREE.BufferAttribute(dp, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: WHITE, size: 0.018, transparent: true, opacity: 0.45, depthWrite: false }));
scene.add(dust);

/* ---------- motion ---------- */
const mouse = new THREE.Vector2(), mouseT = new THREE.Vector2();
addEventListener("pointermove", (e) => mouseT.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });
const secs = [".hero", "#how", "#listen", "#made"].map((q) => document.querySelector(q));
function stageNow() {                       // 0..3: each section's arrival is one whole step
  let s = 0;
  for (let i = 1; i < secs.length; i++) s += Math.min(1, Math.max(0, (innerHeight - secs[i].getBoundingClientRect().top) / innerHeight));
  return s;
}
let shown = stageNow(), amp = 0.05, ampT = 0.05, level = 0, awake = 0, ready = false;
let mode = MODES.idle.slice(), modeT = MODES.idle.slice();
manager.onLoad = () => { ready = true; };

function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  bgMat.uniforms.uScreen.value = w / h;
  sMat.uniforms.uPix.value = dpr * Math.max(0.7, Math.min(1.4, h / 900));
}
addEventListener("resize", resize); resize();

const clock = new THREE.Clock();
const lerp = (a, b, t) => a + (b - a) * t;
function frame() {
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
  shown += (stageNow() - shown) * (reduced ? 1 : 1 - Math.exp(-dt * 5));
  mouse.lerp(mouseT, 1 - Math.exp(-dt * 2.5));
  for (let i = 0; i < 4; i++) mode[i] += (modeT[i] - mode[i]) * (1 - Math.exp(-dt * 1.6));
  ampT = Math.max(0.05, ampT * Math.exp(-dt * 0.35));
  amp += (Math.max(ampT, 0.05 + level * 0.4) - amp) * (1 - Math.exp(-dt * 6));
  level *= Math.exp(-dt * 3);
  if (ready) awake += (1 - awake) * (1 - Math.exp(-dt * 1.4));

  const i = Math.min(SCENES.length - 2, Math.floor(shown)), m = Math.min(1, Math.max(0, shown - i));
  const A = SCENES[i], B = SCENES[i + 1], u = bgMat.uniforms;
  u.uA.value = photos[i]; u.uB.value = photos[i + 1]; u.uMix.value = m;
  u.uAsp.value.set(A.aspect, B.aspect); u.uDim.value.set(A.dim, B.dim);
  u.uFocusA.value.set(...A.focus); u.uFocusB.value.set(...B.focus);
  u.uRoadA.value.set(...A.road); u.uRoadB.value.set(...B.road);
  u.uMouse.value.copy(mouse); u.uAwake.value = awake; u.uLevel.value = level;

  const e = m * m * (3 - 2 * m), narrow = innerWidth < 760;
  const nx = narrow ? 0.35 : lerp(A.ball[0], B.ball[0], e), ny = narrow ? 0.55 : lerp(A.ball[1], B.ball[1], e);
  const rr = lerp(A.ball[2], B.ball[2], e) * (narrow ? 0.7 : 1);
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  const bob = reduced ? 0 : Math.sin(t * 0.8) * 0.04;
  subject.position.set(nx * halfH * camera.aspect, ny * halfH + bob, 0);
  subject.scale.setScalar(rr * 2 * halfH);
  u.uShadow.value.set(nx * 0.5 + 0.5, ny * 0.5 + 0.5, rr);
  sphere.rotation.y = reduced ? 0 : t * 0.07;
  camera.position.x = mouse.x * 0.12; camera.position.y = -mouse.y * 0.08; camera.lookAt(0, 0, 0);
  if (!reduced) dust.position.set(Math.sin(t * 0.07) * 0.4, ((t * 0.04) % 1) * 0.2 - shown * 0.5, 0);
  sMat.uniforms.uTime.value = t; sMat.uniforms.uAmp.value = amp; sMat.uniforms.uMode.value.set(...mode);

  renderer.clear();
  renderer.render(bgScene, bgCam);
  subject.visible = dust.visible = awake > 0.2;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__world = {
  setProgress() {},
  setMode(name) { modeT = (MODES[name] || MODES.idle).slice(); ampT = 0.32; },
  setLevel(v) { level = Math.max(level, Math.min(1, v)); },
  setSpec,
  wake() { awake = Math.min(awake, 0.15); },
};
const pending = window.__pendingMode && window.__pendingMode();
if (pending) window.__world.setMode(pending);
