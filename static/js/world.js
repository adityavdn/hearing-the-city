/* The night street. One canvas behind the whole page.
   Far: a photograph of a night street. Middle: 5,504 towers that ARE the spectrogram (86 time steps x 64 pitch bands, the grid
   /api/classify returns). Close: a street with the ten sounds, one object each, lit from one direction.
   three.js r170 (MIT). */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 900px)").matches;
const { SOUNDS, SCENES } = window.SOUNDLAB;           // street order, names and colours live in chapters.js
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
const ease = (dt, k) => 1 - Math.exp(-dt * k);

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("gl"), antialias: !small, powerPreference: "high-performance" });
const dpr = Math.min(small ? 1.25 : 1.5, devicePixelRatio || 1);
renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const SKY = new THREE.Color("#0a0c10");
const ASSETS = new URL("../real/", import.meta.url).href;   // 3D models, sky and road from polyhaven.com (CC0)
scene.background = SKY;
scene.fog = new THREE.Fog(SKY, 30, 90);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.6;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !small; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
/* the far layer is a photograph of a real street at night; it also lights every object */
let night = null;
const dusk = (() => { const c = document.createElement("canvas"); c.width = 2; c.height = 256; const g = c.getContext("2d"), f = g.createLinearGradient(0, 0, 0, 256);
  f.addColorStop(0, "#07090d"); f.addColorStop(0.55, "#1c2634"); f.addColorStop(1, "#0a0c10"); g.fillStyle = f; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
new RGBELoader().load(ASSETS + "night.hdr", (tex) => { tex.mapping = THREE.EquirectangularReflectionMapping; night = tex; scene.environment = tex; });
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);

// one key light, from the upper left; a coloured rim from behind picks up the current sound
const key = new THREE.DirectionalLight("#bcd4ff", 2.6); key.position.set(-6, 9, 6); scene.add(key, key.target);
key.castShadow = !small; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
Object.assign(key.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
const rim = new THREE.DirectionalLight("#e5383b", 0.8); rim.position.set(5, 3, -6); scene.add(rim);

const accent = new THREE.Color("#e5383b"), accentTo = accent.clone();
const streetTint = accent.clone(), heardTint = accent.clone();   // the street shows its stop; the lab shows the last answer

/* ---------- middle: the spectrogram city ---------- */
const COLS = 86, ROWS = 64, N = COLS * ROWS, SP = 0.36, DEPTH0 = -5.5;
const box = new THREE.BoxGeometry(0.25, 1, 0.25); box.translate(0, 0.5, 0);
const hAttr = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
const lAttr = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
const geo = new THREE.InstancedBufferGeometry().copy(box);
const pos = new Float32Array(N * 3), seed = new Float32Array(N);
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const i = r * COLS + c;
  pos.set([(c - (COLS - 1) / 2) * SP, 0, DEPTH0 - (ROWS - 1 - r) * SP * 0.95], i * 3);   // low pitch nearest the street
  seed[i] = Math.random();
}
geo.setAttribute("offset", new THREE.InstancedBufferAttribute(pos, 3));
geo.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 1));
geo.setAttribute("h", hAttr); geo.setAttribute("lum", lAttr); geo.instanceCount = N;
const cityMat = new THREE.ShaderMaterial({
  fog: false,
  uniforms: { uAccent: { value: accent }, uSky: { value: SKY }, uTime: { value: 0 }, uScan: { value: -99 }, uFlat: { value: 0 }, uDim: { value: 1 } },
  vertexShader: `attribute vec3 offset; attribute float h, lum, seed;
    varying vec3 vN, vW; varying float vH, vL, vS, vY, vDist;
    void main(){
      vec3 p = position; p.y *= h; p += offset;
      vec4 w = modelMatrix * vec4(p,1.); vW = w.xyz; vN = normal; vH = h; vL = lum; vS = seed; vY = position.y;
      vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `uniform vec3 uAccent, uSky; uniform float uTime, uScan, uFlat, uDim;
    varying vec3 vN, vW; varying float vH, vL, vS, vY, vDist;
    void main(){
      vec3 base = mix(vec3(.016,.018,.024), vec3(.13,.14,.17), max(dot(vN, normalize(vec3(-.55,.75,.45))),0.));
      // windows: a grid on the walls, a few lit
      vec2 g = vec2((abs(vN.x)>.5 ? vW.z : vW.x) * 17., vW.y * 9.);
      vec2 f = fract(g); float cell = fract(sin(dot(floor(g), vec2(41.3,17.9)) + vS*71.) * 9137.7);
      float win = step(.28,f.x)*step(f.x,.72)*step(.3,f.y)*step(f.y,.74) * step(.84 - vL*.34, cell) * (1.-step(.5,vN.y));
      vec3 lit = mix(vec3(.75,.82,.95), uAccent, smoothstep(.12,.6,vL));
      vec3 c = base + lit * win * (.45 + vL*1.1);
      float roof = step(.5,vN.y);
      c += roof * (mix(vec3(.045,.055,.07), uAccent, smoothstep(.16,.7,vL)) * (.3 + vL*1.5));
      c += uAccent * smoothstep(.3,.8,vL) * pow(vY,3.) * .35;
      c = mix(c, mix(vec3(.05,.065,.085), uAccent*1.25, pow(vL,1.6)), uFlat);     // the flat picture of the sound
      c += uAccent * exp(-pow((vW.x - uScan)*2.6, 2.)) * (.35 + vY);             // the playhead
      c *= uDim;
      c = mix(c, uSky + uAccent*.015, smoothstep(17., 46., vDist));
      gl_FragColor = vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const city = new THREE.Mesh(geo, cityMat); city.frustumCulled = false; scene.add(city);

/* ---------- close: the street, built from 3D models ---------- */
const GAP = 22, GROUND = -0.6;
const H = Math.PI / 2;
const loader = new GLTFLoader(), cache = {};
const load = (id) => (cache[id] ??= loader.loadAsync(`${ASSETS}${id}/${id}.gltf`).then((g) => g.scene));
/* an object scaled to `size` (its longest side), standing on y = 0 of the group returned */
function real(id, size, ry = 0) {
  const g = new THREE.Group(); g.rotation.y = ry;
  load(id).then((src) => {
    const o = src.clone(true); o.children.filter((c) => /aged|rusted/.test(c.name)).forEach((c) => o.remove(c));   // some scans hold a clean and a worn copy
    const box = new THREE.Box3().setFromObject(o), dim = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = size / Math.max(dim.x, dim.y, dim.z);
    o.scale.multiplyScalar(k); o.position.set(-mid.x * k, -box.min.y * k, -mid.z * k);
    o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });
    g.add(o);
  }).catch((e) => console.error(id, e));
  return g;
}
const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const metal = new THREE.MeshStandardMaterial({ color: "#3a4048", metalness: 0.9, roughness: 0.45 });
const post = (h) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 16), metal); m.position.y = h / 2; m.castShadow = true; return m; };
const lit = (colour, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(k) });

/* each sound: [object, animate(time, energy)]. There is no free model of a dog or a gun, so the dog is met at
   a hydrant and the shot is only its flash. */
const smoke = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  for (let i = 0; i < 40; i++) { const x = 64 + Math.sin(i * 12.9) * 28, y = 64 + Math.cos(i * 7.3) * 28, r = 14 + (i % 5) * 4, f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, "rgba(255,255,255,.16)"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(0, 0, 128, 128); }
  return new THREE.CanvasTexture(c); })();
const BUILD = {
  siren() {
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 16, 0, Math.PI * 2, 0, H), new THREE.MeshPhysicalMaterial({ color: "#d9262b", emissive: "#d9262b", emissiveIntensity: 1, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.85 }));
    const glow = new THREE.PointLight("#ff2a2a", 0, 9, 1.6); glow.position.y = 3.3;
    const o = group(post(3), at(real("fire_alarm", 0.85), 0, 1.9, 0.12), at(beacon, 0, 3, 0), glow, at(real("Megaphone_01", 0.9, -0.6), 0.55, 0, 0.5));
    return [o, (t, e) => { const f = 0.5 + 0.5 * Math.sin(t * (5 + e * 7)); beacon.material.emissiveIntensity = 0.3 + f * 3; glow.intensity = f * (6 + e * 26); }];
  },
  car_horn() { const car = real("covered_car", 5.6, 0.7); return [car, (t, e) => { car.position.y = Math.abs(Math.sin(t * 16)) * 0.03 * e; }]; },
  engine_idling() { const o = real("portable_generator", 2.1, 0.4); return [o, (t, e) => { o.position.x = Math.sin(t * 48) * 0.012 * (0.3 + e); }]; },
  drilling() {
    const drill = real("Drill_01", 1.25, H * 0.8);
    return [group(real("concrete_road_barrier", 2.6, 0.15), at(drill, 0, 1.37, 0)), (t, e) => { drill.position.x = Math.sin(t * 70) * 0.02 * e; }];
  },
  jackhammer() { const o = real("old_military_compressor", 2.8, -0.5); return [o, (t, e) => { o.position.y = Math.abs(Math.sin(t * 34)) * 0.05 * e; }]; },
  air_conditioner() { const o = real("exterior_aircon_unit", 2.3, 0.1); return [group(at(o, 0, -0.75, 0)), (t, e) => { o.position.x = Math.sin(t * 55) * 0.006 * e; }]; },
  street_music() {
    const box = real("boombox", 1.7, 0);
    return [group(at(real("painted_wooden_bench", 2.8, 0), 0, 0, -0.7), at(box, 0.1, 0, 0.7)), (t, e) => { box.scale.setScalar(1 + Math.abs(Math.sin(t * 7)) * 0.05 * e); }];
  },
  children_playing() { const ball = real("dirty_football", 0.75); return [group(ball), (t, e) => { ball.position.y = Math.abs(Math.sin(t * 3.4)) * e * 1.3; ball.rotation.y = t * e; }]; },
  dog_bark() { const o = real("fire_hydrant", 1.55, 0.5); return [o, () => {}]; },
  gun_shot() {
    const flash = new THREE.PointLight("#fff1dc", 0, 16, 1.4); flash.position.y = 2.2;
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 8), lit("#fff1dc", 3)); spark.position.y = 2.2;
    const puffs = Array.from({ length: 14 }, (_, i) => new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke, color: "#9aa0aa", transparent: true, depthWrite: false, rotation: i * 2.4 })));
    return [group(at(real("water_manhole_cover", 1.3), 0, -0.11, 0), flash, spark, ...puffs), (t, e) => { const k = Math.pow(Math.max(0, Math.sin(t * 2.6)), 30) * e; flash.intensity = k * 55;
      puffs.forEach((p, i) => { const q = (t * 0.16 + i / puffs.length) % 1; p.position.set(Math.sin(i * 7) * q * 1.6, 0.3 + q * 3.6, Math.cos(i * 5) * q); p.scale.setScalar(0.7 + q * 2.4); p.material.opacity = Math.sin(q * Math.PI) * 0.3 + k * 0.3; }); spark.visible = k > 0.15; spark.scale.setScalar(0.5 + k); }];
  },
};

/* wet asphalt: a scanned road surface, thinner where water lies so the mirror below shows through */
const maps = new THREE.TextureLoader();
const road = (name, srgb) => { const t = maps.load(`${ASSETS}road/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(150, 20); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const puddles = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512); g.filter = "blur(14px)";
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { g.fillStyle = `rgb(${90 + rnd() * 70},${90 + rnd() * 70},${90 + rnd() * 70})`; g.beginPath(); g.ellipse(rnd() * 512, rnd() * 512, 12 + rnd() * 52, 6 + rnd() * 20, rnd() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 4); return t;
})();
const asphalt = new THREE.MeshStandardMaterial({ map: road("Diffuse", true), normalMap: road("nor_gl"), roughnessMap: road("Rough"), roughness: 0.75, color: "#8d93a0", transparent: true, alphaMap: small ? null : puddles });
asphalt.onBeforeCompile = (sh) => {   // fade the far edge into the photograph
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoad;").replace("#include <project_vertex>", "#include <project_vertex>\nvRoad = (modelMatrix * vec4(transformed, 1.)).xyz;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoad;").replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.a *= 1. - smoothstep(15., 33., distance(vRoad.xz, cameraPosition.xz));");
};
const floor = new THREE.Group(); scene.add(floor);
const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(600, 80), asphalt); tarmac.rotation.x = -H; tarmac.receiveShadow = true; tarmac.position.set(0, GROUND, -6); tarmac.renderOrder = 1; floor.add(tarmac);
if (!small) { const base = Reflector.ReflectorShader;
  const mirror = new Reflector(new THREE.PlaneGeometry(600, 44), { textureWidth: Math.round(innerWidth / 2), textureHeight: Math.round(innerHeight / 2), color: "#5d6470", multisample: 0, shader: { ...base, name: "FadingMirror",
    vertexShader: base.vertexShader.replace("void main() {", "varying vec3 vRoad;\nvoid main() {\n vRoad = (modelMatrix * vec4(position, 1.)).xyz;"),
    fragmentShader: base.fragmentShader.replace("void main() {", "varying vec3 vRoad;\nvoid main() {").replace(", 1.0 );", ", 1. - smoothstep(14., 30., distance(vRoad.xz, cameraPosition.xz)) );") } });
  mirror.material.transparent = true; mirror.rotation.x = -H; mirror.position.set(0, GROUND - 0.01, 2); floor.add(mirror); }

const street = new THREE.Group(); scene.add(street);
const SPOT = {   // x, z, scale
  siren: [-0.9, 0.9, 1.2], car_horn: [-4.4, -1.6, 1.1], engine_idling: [1.3, 2.6, 1.2],
  drilling: [-2.0, 0.8, 1.15], jackhammer: [2.3, -0.2, 1.15],
  dog_bark: [-3.0, 1.8, 1.05], street_music: [-0.4, -0.4, 1.1], children_playing: [1.9, 2.2, 1], air_conditioner: [3.7, -0.8, 1],
  gun_shot: [0, 0.4, 1.4],
};
const places = SCENES.map((scene_, n) => {
  const g = new THREE.Group(); g.position.x = n * GAP; street.add(g);
  const members = scene_.ids.map((id) => {
    if (!SOUNDS.some((q) => q.id === id)) return null;
    const [obj, animate] = BUILD[id](), [x, z, k] = SPOT[id];
    const holder = group(obj); holder.scale.setScalar(k);
    g.add(at(group(holder), x, GROUND, z));
    return { id, holder, animate, energy: 0 };
  }).filter(Boolean);
  return { g, members };
});
places[1].g.add(at(real("concrete_road_barrier", 2.6, 1.2), -5.2, GROUND, -0.6), at(real("concrete_road_barrier", 2.6, -0.3), 4.9, GROUND, -2.2));
places[0].g.add(at(real("concrete_road_barrier", 2.6, -0.2), 4.6, GROUND, -2.6));
places[3].g.add(at(real("concrete_road_barrier", 2.6, 0.5), -3.8, GROUND, -1.8));

/* ---------- the opening shot: all ten on one stretch of road ---------- */
const hero = new THREE.Group(); scene.add(hero);
//              x     z    scale   (same order as SOUNDS)
const PLACE = [[3.6, -0.6, 1], [0.9, 3.4, 0.9], [6.3, 2.9, 0.85], [6.9, -0.4, 0.95], [1.9, -4.6, 1],
  [8.2, -2.2, 0.95], [2.9, 3.9, 0.85], [5.9, 0.6, 0.85], [4.9, 2.1, 1], [2.0, 1.2, 0.6]];
const cast = SOUNDS.map((s, i) => {
  const [obj, animate] = BUILD[s.id](), [x, z, k] = PLACE[i];
  const holder = group(obj); holder.scale.setScalar(k);
  hero.add(at(group(holder), x, GROUND, z));
  return { holder, animate };
});

/* street lamps with their warm-white pools of light */
const props = new THREE.Group(); scene.add(props);
const halo = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  f.addColorStop(0, "rgba(255,246,230,1)"); f.addColorStop(0.12, "rgba(255,240,215,.75)"); f.addColorStop(0.4, "rgba(255,232,200,.14)"); f.addColorStop(1, "rgba(255,232,200,0)"); g.fillStyle = f; g.fillRect(0, 0, 128, 128);
  return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); })();
for (let i = -3; i < 12; i++) {
  const bulb = new THREE.Sprite(halo); bulb.scale.setScalar(1.9);
  props.add(at(real("street_lamp_01", 7.5, H), i * 8.5 + 1.5, GROUND, -5.6), at(bulb, i * 8.5 + 1.5, GROUND + 6.3, -5.15));
}
const lamps = [0, 1, 2].map(() => { const l = new THREE.PointLight("#f4f1ea", 26, 16, 1.7); scene.add(l); return l; });

/* ---------- what the city shows ---------- */
let live = 0, played = null, scores = null, heardAt = -99, chosen = null, hovered = null;
const height = new Float32Array(N), lum = new Float32Array(N);
function idle(c, r, t) {   // a believable rolling spectrogram: low-frequency rumble, two tones, passing bursts
  const x = c / COLS, y = 1 - r / ROWS;   // y = pitch, 0 low
  const rumble = Math.exp(-y * 2.6) * (0.5 + 0.5 * Math.sin(x * 23 - t * 1.7) * Math.sin(y * 31 + x * 7));
  const tone = Math.exp(-((y - 0.45 - 0.12 * Math.sin(x * 9 - t * 0.8)) ** 2) * 500) * 0.8;
  const burst = Math.pow(Math.max(0, Math.sin(x * 15 - t * 2.3)), 12) * (0.35 + 0.5 * Math.sin(y * 19) ** 2);
  return clamp(rumble * 0.7 + tone * 0.85 + burst * 0.6, 0, 1);
}
function target(c, r, t, mode) {
  const i = r * COLS + c, x = c / COLS;
  if (mode === 1) {          // 1 record: the waveform, one row of samples
    const d = Math.abs(r - 44), a = Math.abs(Math.sin(c * 0.53 + t * 2) * Math.sin(c * 0.11) + 0.25 * Math.sin(c * 1.9 - t * 3));
    return d < 2 ? a : 0.012;
  }
  if (mode === 4) {          // 4 name it: ten towers, one per score
    const k = Math.floor((c - 8) / 7), inside = c >= 8 && k < 10 && (c - 8) % 7 < 5 && r >= 40 && r < 50;
    const p = scores ? scores[k] : [0.9, 0.34, 0.2, 0.15, 0.12, 0.1, 0.08, 0.06, 0.04, 0.03][(k * 7) % 10];
    return inside ? 0.06 + Math.sqrt(p || 0) : 0.012;
  }
  if (played) return played[r][c] ** 1.7;
  return idle(c, r, t);
}

/* ---------- camera: one journey, keyed to the page sections ---------- */
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const view = { pos: v(-2, 2.6, 11), look: v(-2, 1.4, 0), city: 1, mode: 0, flat: 0, dim: 1, street: 1 };
const HOW = [[v(0, 4.2, 9.5), v(0, 0.6, -13), 1, 0], [v(0, 27, -12), v(0, 0, -17.5), 0, 1], [v(-13, 9, 2), v(2, 0, -16), 0, 0], [v(0, 6, 7), v(0, 2, -14), 4, 0]];
let journey = { p: 0 };
const el = (id) => document.getElementById(id);
function aim() {
  const vh = innerHeight, rect = (id) => el(id).getBoundingClientRect(), narrow = camera.aspect < 0.9;
  const hero = rect("top"), sounds = rect("sounds"), listen = rect("listen"), how = rect("how"), model = rect("model");
  const w = { pos: v(), look: v(), mode: 0, flat: 0, dim: 1, street: 1, open: 0, scene: -1 };
  if (model.top < vh * 0.6) {                     // numbers: high and quiet above the city
    w.pos.set(0, 14, 10); w.look.set(0, 0, -16); w.dim = 0.38; w.street = 0;
  } else if (how.top < vh * 0.5) {
    const i = Math.round(clamp(-how.top / Math.max(1, how.height - vh), 0, 1) * 3), [p, l, mode, flat] = HOW[i];
    w.pos.copy(p); w.look.copy(l); w.mode = mode; w.flat = flat; w.street = 0;
    if (narrow) w.pos.multiplyScalar(1.45);
  } else if (listen.top < vh * 0.6) {             // the lab: over the rooftops, the clip is the skyline
    w.pos.set(narrow ? 0 : -6, narrow ? 17 : 10.5, narrow ? 17 : 8); w.look.set(narrow ? 0 : -6.5, 0, -15); w.street = 0;
  } else if (sounds.top < vh * 0.7) {             // four places, four camera moves
    const p = clamp(-sounds.top / Math.max(1, sounds.height - vh), 0, 0.999) * SCENES.length, n = Math.floor(p), u = p - n;
    const cx = n * GAP, side = narrow ? 0 : n % 2 ? -1 : 1;     // text on one side, objects on the other
    const shift = side * 3.4, far = narrow ? 2.15 : 1;
    w.scene = n;
    if (n === 0) { const a = lerp(-0.55, 0.35, u); w.pos.set(cx - shift + Math.sin(a) * 14, 3.4, Math.cos(a) * 14 * far); }      // orbit
    else if (n === 1) w.pos.set(cx - shift + lerp(1.5, -1.5, u), lerp(10, 2.6, smooth(u, 0, 0.8)), 13.5 * far);                  // crane down
    else if (n === 2) w.pos.set(cx - shift + lerp(-5, 4, u), 2.4, lerp(15.5, 12, u) * far);                                      // track across
    else w.pos.set(cx - shift, lerp(4.4, 1.6, u), lerp(18, 9.5, smooth(u, 0, 0.7)) * far);                                       // push in
    w.look.set(cx - shift, narrow ? 4.2 : 1.7, 0);
  } else {                                        // the door: first stop, to the right of the headline
    const out = clamp(-hero.top / vh, 0, 1);
    w.open = 1;
    w.pos.set(narrow ? 4.4 : -0.6 + out * 4, (narrow ? 6 : 3.3) + out * 2.5, narrow ? 31 : 16 - out * 3); w.look.set(narrow ? 4.4 : 0.4 + out * 3, narrow ? 6.9 : 2.6, 0);
  }
  return w;
}

/* ---------- composer ---------- */
let composer = null;
if (!small) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.28, 0.45, 0.95));
  composer.addPass(new OutputPass());
}
let W = 0, Hh = 0;
function resize() {
  W = innerWidth; Hh = innerHeight;
  renderer.setSize(W, Hh, false); camera.aspect = W / Hh; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(Math.min(dpr, 1.25)); composer.setSize(W, Hh); }
}
addEventListener("resize", resize); resize();

const mouse = new THREE.Vector2(), mouseT = new THREE.Vector2();
addEventListener("pointermove", (e) => mouseT.set(e.clientX / W * 2 - 1, e.clientY / Hh * 2 - 1), { passive: true });
const look = view.look.clone();
const clock = new THREE.Clock();
let first = true;
function frame() {
  const dt = Math.min(0.05, clock.getDelta()), t = reduced ? 2 : clock.elapsedTime;
  const w = aim(), k = first ? 1 : ease(dt, reduced ? 12 : 3.2);
  mouse.lerp(mouseT, ease(dt, 3));
  view.pos.lerp(w.pos, k); look.lerp(w.look, k);
  view.flat += (w.flat - view.flat) * k; view.dim += (w.dim - view.dim) * k; view.street += (w.street - view.street) * k; view.mode = w.mode; view.open = w.open; view.scene = w.scene;
  camera.position.copy(view.pos).add(v(reduced ? 0 : mouse.x * 0.45, reduced ? 0 : -mouse.y * 0.25, 0)); camera.lookAt(look);
  floor.position.x = view.pos.x;
  key.position.set(view.pos.x - 7, 11, 8); key.target.position.set(view.pos.x + 1, 0, -1);
  lamps.forEach((l, i) => l.position.set((Math.round(view.pos.x / 8.5) + i - 1) * 8.5 + 1.5, 5.6, -4.4));
  // the photograph shows behind the street; over the rooftops the sky is plain so the sound picture reads
  city.visible = view.street < 0.6; floor.visible = view.street > 0.3;
  if (night) { const open_ = view.street > 0.5; scene.background = open_ ? night : dusk; scene.backgroundIntensity = (open_ ? 0.6 : 1) * view.dim; scene.backgroundBlurriness = open_ ? 0.025 : 0; scene.backgroundRotation.y = scene.environmentRotation.y = Math.PI * 1.5; /* the tree-lined side of the street */ }
  // the city travels with you down the street
  city.position.x = view.pos.x;

  accentTo.copy(view.street > 0.5 ? streetTint : heardTint); accent.lerp(accentTo, ease(dt, 2.5)); rim.color.copy(accent);
  live *= Math.exp(-dt * 3);
  const age = clock.elapsedTime - heardAt;
  cityMat.uniforms.uScan.value = age < 4 && view.mode === 0 ? city.position.x + (age / 4 - 0.5) * COLS * SP : -99;
  const rise = ease(dt, view.mode === 0 ? 7 : 4.5), tall = view.mode === 4 ? 9 : view.mode === 1 ? 5 : lerp(3.6, 0.12, view.flat);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, a = target(c, r, t, view.mode);
    const shaped = view.mode === 0 && !view.flat ? a * (0.55 + 0.75 * seed[i]) * (1 + live * 0.9) : a;
    height[i] += (0.06 + shaped * tall + (view.mode === 0 ? seed[i] * 0.14 * (1 - view.flat) : 0) - height[i]) * rise;
    lum[i] += (a - lum[i]) * rise;
  }
  hAttr.array.set(height); hAttr.needsUpdate = true; lAttr.array.set(lum); lAttr.needsUpdate = true;
  cityMat.uniforms.uTime.value = t; cityMat.uniforms.uFlat.value = view.flat; cityMat.uniforms.uDim.value = view.dim;

  street.visible = view.street > 0.3;
  street.position.y = 0;
  if (street.visible) places.forEach((p, n) => {
    p.g.visible = Math.abs(p.g.position.x - view.pos.x) < GAP * 1.2;
    if (!p.g.visible) return;
    p.members.forEach((m, i) => {
      const goal = n !== view.scene ? 0.2 : chosen === m.id || hovered === m.id ? 1 : 0.4;
      m.energy += (Math.max(goal, live) - m.energy) * ease(dt, 5);
      m.animate(t + i, reduced ? 0 : m.energy);
    });
  });
  hero.visible = !!view.open; if (view.open) street.visible = false;
  if (hero.visible) cast.forEach((c, i) => c.animate(t + i, reduced ? 0 : 0.4 + live));
  props.visible = view.street > 0.3;
  composer ? composer.render() : renderer.render(scene, camera);
  if (first) { first = false; document.documentElement.classList.add("lit"); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

streetTint.set(SOUNDS[0].colour); accent.set("#e5383b");
window.__world = {
  setLevel(x) { live = Math.max(live, Math.min(1, x)); },
  setMode(name) { const s = SOUNDS.find((q) => q.id === name); chosen = s ? s.id : null; if (s) heardTint.set(s.colour); },
  hear(d) {   // a real answer: the city takes the shape of the clip the network read
    played = d.silent ? null : d.mel;
    scores = SOUNDS.map((s) => (d.top.find((q) => q.label === s.id) || { p: 0 }).p);
    heardAt = clock.elapsedTime;
  },
  focus(name) { const s = SOUNDS.find((q) => q.id === name); if (s) { hovered = name; streetTint.set(s.colour); } },
};
