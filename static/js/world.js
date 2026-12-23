/* The night city. One canvas behind the whole page.
   Far: sky and moon. Middle: 5,504 towers that ARE the spectrogram (86 time steps x 64 pitch bands, the grid
   /api/classify returns). Close: a street with the ten sounds, one object each, lit from one direction.
   three.js r170 (MIT). */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 900px)").matches;
const { SOUNDS } = window.SOUNDLAB;           // street order, names and colours live in chapters.js
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
const ease = (dt, k) => 1 - Math.exp(-dt * k);

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("gl"), antialias: !small, powerPreference: "high-performance" });
const dpr = Math.min(small ? 1.25 : 1.5, devicePixelRatio || 1);
renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const SKY = new THREE.Color("#070a1f");
scene.background = SKY;
scene.fog = new THREE.Fog(SKY, 26, 70);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
renderer.toneMappingExposure = 0.95;
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);

// one key light, from the upper left; a coloured rim from behind picks up the current sound
const key = new THREE.DirectionalLight("#dfe6ff", 3.2); key.position.set(-6, 9, 6); scene.add(key);
const rim = new THREE.DirectionalLight("#c6ff3d", 2.2); rim.position.set(5, 3, -6); scene.add(rim);

const accent = new THREE.Color("#c6ff3d"), accentTo = accent.clone();
const streetTint = accent.clone(), heardTint = accent.clone();   // the street shows its stop; the lab shows the last answer

/* ---------- far: sky, moon ---------- */
const sky = new THREE.Mesh(new THREE.PlaneGeometry(880, 280), new THREE.ShaderMaterial({
  depthWrite: false, fog: false, uniforms: { uAccent: { value: accent }, uSky: { value: SKY } },
  vertexShader: "varying vec2 v; void main(){ v = (uv - .5) * 4. + .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
  fragmentShader: `varying vec2 v; uniform vec3 uAccent, uSky;
    void main(){
      float h = exp(-pow((v.y-.40)*7.,2.));
      vec3 c = mix(uSky, vec3(.016,.022,.11), h) + uAccent * h * .018;
      vec2 m = (v - vec2(.60,.66)) * vec2(3.14,1.);
      float d = length(m);
      c += vec3(.75,.82,1.) * (smoothstep(.052,.049,d) * .85 + exp(-d*14.)*.14);
      vec2 g = floor(v*vec2(520.,170.)); float s = fract(sin(dot(g,vec2(12.9,78.2)))*43758.5);
      c += step(.9985,s) * step(.45,v.y) * smoothstep(.5,.2,length(fract(v*vec2(520.,170.))-.5)) * .9;
      gl_FragColor = vec4(c,1.);
      #include <colorspace_fragment>
    }`,
}));
sky.position.set(0, 8, -58); scene.add(sky);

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
      vec3 base = mix(vec3(.006,.009,.034), vec3(.036,.052,.19), max(dot(vN, normalize(vec3(-.55,.75,.45))),0.));
      // windows: a grid on the walls, a few lit
      vec2 g = vec2((abs(vN.x)>.5 ? vW.z : vW.x) * 17., vW.y * 9.);
      vec2 f = fract(g); float cell = fract(sin(dot(floor(g), vec2(41.3,17.9)) + vS*71.) * 9137.7);
      float win = step(.28,f.x)*step(f.x,.72)*step(.3,f.y)*step(f.y,.74) * step(.84 - vL*.34, cell) * (1.-step(.5,vN.y));
      vec3 lit = mix(vec3(.3,.45,1.), uAccent, smoothstep(.12,.6,vL));
      vec3 c = base + lit * win * (.45 + vL*1.1);
      float roof = step(.5,vN.y);
      c += roof * (mix(vec3(.015,.03,.14), uAccent, smoothstep(.16,.7,vL)) * (.3 + vL*1.5));
      c += uAccent * smoothstep(.3,.8,vL) * pow(vY,3.) * .35;
      c = mix(c, mix(vec3(.03,.05,.19), uAccent*1.25, pow(vL,1.6)), uFlat);     // the flat picture of the sound
      c += uAccent * exp(-pow((vW.x - uScan)*2.6, 2.)) * (.35 + vY);             // the playhead
      c *= uDim;
      c = mix(c, uSky + uAccent*.015, smoothstep(17., 46., vDist));
      gl_FragColor = vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const city = new THREE.Mesh(geo, cityMat); city.frustumCulled = false; scene.add(city);

/* ---------- close: the street ---------- */
const GAP = 7.5;
const mat = (color, extra) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.2, ...extra });
const chrome = (color) => mat(color, { metalness: 1, roughness: 0.18 });
const glow = (color, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
const mesh = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
const rbox = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 4, r);
const cyl = (a, b, h, s = 40) => new THREE.CylinderGeometry(a, b, h, s);
const tor = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 20, 64, arc);
const ball = (r) => new THREE.SphereGeometry(r, 40, 32);
const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };
const H = Math.PI / 2;

// each builder returns [object, animate(time, energy)]; objects stand about 2.4 high, feet at y = 0
const BUILD = {
  siren(col) {
    const red = glow(col, 1.6), blue = glow("#3b6bff", 2);
    const shaft = (c) => { const m = mesh(new THREE.ConeGeometry(0.55, 2.6, 32, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.geometry.translate(0, -1.3, 0); return m; };
    const a = shaft(col), b = shaft("#3b6bff"); a.rotation.z = H; b.rotation.z = -H;
    [a, b].forEach((m) => { m.material.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvY = position.y;"); sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a *= smoothstep(-2.6, 0.0, vY) * 2.0;"); }; });
    const dish = mesh(new THREE.SphereGeometry(0.34, 32, 16, 0, Math.PI, 0, Math.PI), chrome("#e8edff")); dish.material.side = THREE.DoubleSide; dish.rotation.y = H;
    const beam = group(dish, mesh(ball(0.13), red), mesh(cyl(0.05, 0.05, 0.3), blue, 0, -0.18), mesh(cyl(0.34, 0.34, 0.12), chrome("#e8edff"), 0, -0.36), a, b);
    beam.position.y = 1.2;
    const dome = mat("#ffffff", { transmission: 1, thickness: 0.4, roughness: 0.05, metalness: 0, ior: 1.4 });
    const o = group(mesh(cyl(1.05, 1.2, 0.35), chrome("#8d97c9"), 0, 0.18), mesh(cyl(0.82, 0.92, 0.3), mat("#111739"), 0, 0.5),
      beam, mesh(cyl(0.72, 0.72, 0.95), dome, 0, 1.1), mesh(new THREE.SphereGeometry(0.72, 40, 20, 0, Math.PI * 2, 0, H), dome, 0, 1.57));
    return [o, (t, e) => { beam.rotation.y = t * (3 + e * 9); }];
  },
  drilling(col) {
    const body = mat(col), dark = mat("#141a40", { roughness: 0.5 });
    const bit = group(mesh(cyl(0.1, 0.1, 0.9, 6), chrome("#c9d2ff")), mesh(new THREE.ConeGeometry(0.1, 0.25, 6), chrome("#c9d2ff"), 0, 0.57));
    bit.rotation.z = -H; bit.position.set(1.55, 1.72, 0);
    const o = group(mesh(rbox(1.55, 0.72, 0.62, 0.25), body, -0.1, 1.72), mesh(cyl(0.27, 0.34, 0.4), dark, 0.86, 1.72, 0, 0, 0, -H),
      mesh(cyl(0.16, 0.24, 0.25), chrome("#c9d2ff"), 1.15, 1.72, 0, 0, 0, -H), bit,
      mesh(rbox(0.46, 1.05, 0.42, 0.16), dark, -0.35, 0.98, 0, 0, 0, -0.22), mesh(rbox(0.9, 0.42, 0.66, 0.1), body, -0.55, 0.28),
      mesh(rbox(0.12, 0.34, 0.14), glow("#ffffff", 1), -0.02, 1.28), mesh(rbox(0.5, 0.08, 0.66), glow(col, 1.4), -0.55, 0.52));
    return [o, (t, e) => { bit.rotation.x = t * (2 + e * 40); o.position.x = Math.sin(t * 70) * 0.025 * e; }];
  },
  dog_bark(col) {
    const fur = mat(col, { roughness: 0.55, metalness: 0.1 }), dark = mat("#0c1030"), white = glow("#ffffff", 1);
    const jaw = group(mesh(rbox(0.66, 0.2, 0.55, 0.09), fur, 0, -0.08, 0.28), mesh(rbox(0.3, 0.07, 0.4, 0.03), mat("#ff5a9d"), 0, 0.05, 0.3));
    jaw.position.set(0, 1.12, 0.48);
    const tail = group(mesh(new THREE.CapsuleGeometry(0.11, 0.6, 6, 16), fur, 0, 0.35)); tail.position.set(0, 0.55, -0.55);
    const head = group(mesh(rbox(1.12, 0.98, 0.92, 0.3), fur, 0, 1.55, 0.2), mesh(rbox(0.7, 0.42, 0.6, 0.18), fur, 0, 1.33, 0.82),
      mesh(ball(0.13), dark, 0, 1.45, 1.14), mesh(ball(0.1), dark, -0.27, 1.73, 0.66), mesh(ball(0.1), dark, 0.27, 1.73, 0.66),
      mesh(ball(0.032), white, -0.24, 1.76, 0.75), mesh(ball(0.032), white, 0.3, 1.76, 0.75),
      mesh(rbox(0.3, 0.75, 0.2, 0.12), dark, -0.66, 1.7, 0.1, 0, 0, -0.35), mesh(rbox(0.3, 0.75, 0.2, 0.12), dark, 0.66, 1.7, 0.1, 0, 0, 0.35), jaw);
    const o = group(head, tail, mesh(rbox(0.95, 0.9, 1.05, 0.34), fur, 0, 0.62, -0.1), mesh(tor(0.46, 0.08), glow("#c6ff3d", 1.2), 0, 1.08, 0.2, H),
      mesh(rbox(0.26, 0.6, 0.3, 0.12), fur, -0.3, 0.3, 0.42), mesh(rbox(0.26, 0.6, 0.3, 0.12), fur, 0.3, 0.3, 0.42));
    return [o, (t, e) => { const bark = Math.max(0, Math.sin(t * 9)) * e; jaw.rotation.x = bark * 0.6; head.rotation.x = -bark * 0.12; tail.rotation.z = Math.sin(t * (4 + e * 10)) * 0.5; }];
  },
  street_music(col) {
    const wood = mat(col, { roughness: 0.2 }), dark = mat("#10163a");
    const s = new THREE.Shape(); s.moveTo(0, 0);
    s.bezierCurveTo(0.95, 0, 0.95, 0.7, 0.55, 0.95); s.bezierCurveTo(0.4, 1.1, 0.72, 1.62, 0, 1.62);
    s.bezierCurveTo(-0.72, 1.62, -0.4, 1.1, -0.55, 0.95); s.bezierCurveTo(-0.95, 0.7, -0.95, 0, 0, 0);
    const body = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 40 });
    const strings = [-0.09, -0.03, 0.03, 0.09].map((x) => mesh(cyl(0.006, 0.006, 2.1, 6), glow("#ffffff", 1.2), x, 1.55, 0.45));
    const g = group(mesh(body, wood, 0, 0.1, 0), mesh(ball(0.24).scale(1, 1, 0.25), dark, 0, 1.0, 0.36), mesh(rbox(0.6, 0.11, 0.08), dark, 0, 0.55, 0.4),
      mesh(rbox(0.24, 1.3, 0.14), dark, 0, 2.2, 0.26), mesh(rbox(0.36, 0.42, 0.14), wood, 0, 3.02, 0.26), ...strings);
    g.rotation.z = -0.2; g.scale.setScalar(0.86); g.position.x = -0.25;
    return [group(g), (t, e) => strings.forEach((m, i) => (m.position.x = [-0.09, -0.03, 0.03, 0.09][i] + Math.sin(t * 60 + i * 2) * 0.014 * e))];
  },
  car_horn(col) {
    const pts = [[0.11, 0], [0.13, 0.7], [0.19, 1.05], [0.34, 1.4], [0.62, 1.68], [0.98, 1.82]].map(([x, y]) => new THREE.Vector2(x, y));
    const bell = mesh(new THREE.LatheGeometry(pts, 56), chrome(col), -0.9, 1.45, 0, 0, 0, -H); bell.material.side = THREE.DoubleSide;
    const bulb = mesh(ball(0.48), mat("#141a40", { roughness: 0.6 }), -1.15, 1.45);
    const waves = [0, 1, 2].map(() => mesh(tor(0.55, 0.035), glow(col, 1.8), 0, 1.45, 0, 0, H));
    const o = group(bell, bulb, mesh(tor(0.98, 0.07), chrome("#e8edff"), 0.92, 1.45, 0, 0, H), mesh(tor(0.4, 0.09), chrome(col), -0.45, 1.08, 0),
      mesh(cyl(0.09, 0.09, 0.65), chrome("#8d97c9"), -0.45, 0.35), mesh(cyl(0.6, 0.7, 0.16), mat("#111739"), -0.45, 0.08), ...waves);
    return [o, (t, e) => { bulb.scale.setScalar(1 - 0.18 * e * Math.abs(Math.sin(t * 8))); waves.forEach((w, i) => { const k = (t * 0.7 + i / 3) % 1; w.position.x = 1.1 + k * 1.1; w.scale.setScalar(0.4 + k * 1.5); w.visible = e > 0.12; }); }];
  },
  jackhammer(col) {
    const paint = mat(col), steel = chrome("#c9d2ff"), grip = mat("#141a40", { roughness: 0.7 });
    const tool = group(mesh(rbox(0.66, 1.15, 0.66, 0.22), paint, 0, 1.45), mesh(cyl(0.22, 0.22, 0.35), steel, 0, 2.18), mesh(cyl(0.07, 0.07, 1.6), steel, 0, 2.38, 0, 0, 0, H),
      mesh(cyl(0.11, 0.11, 0.45), grip, -0.85, 2.38, 0, 0, 0, H), mesh(cyl(0.11, 0.11, 0.45), grip, 0.85, 2.38, 0, 0, 0, H), mesh(tor(0.36, 0.05), glow(col, 1.4), 0, 1.0, 0, H),
      mesh(cyl(0.2, 0.2, 0.4), steel, 0, 0.72), mesh(cyl(0.09, 0.09, 0.5, 8), steel, 0, 0.36), mesh(new THREE.ConeGeometry(0.09, 0.22, 8), steel, 0, 0.11, 0, Math.PI));
    const chips = Array.from({ length: 10 }, (_, i) => mesh(new THREE.TetrahedronGeometry(0.11), mat("#6f7ac0"), Math.cos(i) * (0.4 + (i % 3) * 0.2), 0.06, Math.sin(i) * 0.6, i, i * 2));
    const o = group(tool, ...chips);
    return [o, (t, e) => { tool.position.y = Math.abs(Math.sin(t * 34)) * 0.2 * e; chips.forEach((c, i) => (c.position.y = 0.06 + Math.abs(Math.sin(t * 11 + i)) * 0.5 * e)); }];
  },
  engine_idling(col) {
    const block = mat(col, { metalness: 0.8, roughness: 0.3 }), steel = chrome("#c9d2ff");
    const pistons = [-0.6, -0.2, 0.2, 0.6].map((x) => mesh(cyl(0.15, 0.15, 0.4), steel, x, 1.75));
    const fan = group(...[0, 1, 2].map((i) => mesh(rbox(0.12, 0.66, 0.04, 0.02), steel, 0, 0, 0, 0, 0, (i * Math.PI) / 3)));
    fan.position.set(0, 0.95, 0.66);
    const o = group(mesh(rbox(1.75, 0.95, 1.0, 0.12), block, 0, 0.95), mesh(rbox(1.6, 0.35, 0.8, 0.1), mat("#141a40"), 0, 0.3), ...pistons, fan,
      mesh(tor(0.38, 0.05), glow(col, 1.6), 0, 0.95, 0.62),
      ...[-0.6, -0.2, 0.2, 0.6].map((x) => mesh(cyl(0.2, 0.2, 0.16), mat("#141a40"), x, 1.48)),
      mesh(tor(0.45, 0.09, H), chrome("#8d97c9"), 0.95, 0.75, 0, 0, 0, -H));
    return [o, (t, e) => { pistons.forEach((p, i) => (p.position.y = 1.72 + Math.sin(t * (6 + e * 16) + (i % 2) * Math.PI) * (0.05 + 0.14 * e))); fan.rotation.z = t * (3 + e * 12); o.position.y = Math.sin(t * 45) * 0.012 * (0.3 + e); }];
  },
  air_conditioner(col) {
    const shell = mat("#dfe6ff", { metalness: 0.5, roughness: 0.35 }), dark = mat("#0c1030");
    const fan = group(...[0, 1, 2, 3, 4].map((i) => { const b = group(mesh(rbox(0.22, 0.5, 0.05, 0.02), mat(col), 0.08, 0.3, 0, 0, 0.45)); b.rotation.z = (i * Math.PI * 2) / 5; return b; }), mesh(ball(0.13), chrome("#c9d2ff")));
    fan.position.set(-0.32, 1.1, 0.5);
    const streams = [0, 1, 2].map((i) => mesh(tor(0.5, 0.018, 1.6), glow(col, 1.5), 0, 0.6 + i * 0.5, 0.9, 0, 0, -0.8));
    const o = group(mesh(rbox(2.15, 1.55, 0.8, 0.14), shell, 0, 1.1), mesh(cyl(0.64, 0.64, 0.1), dark, -0.32, 1.1, 0.4, H), fan,
      mesh(tor(0.66, 0.035), chrome("#8d97c9"), -0.32, 1.1, 0.6), mesh(tor(0.4, 0.015), chrome("#8d97c9"), -0.32, 1.1, 0.62),
      ...[0, 1, 2, 3, 4, 5].map((i) => mesh(rbox(0.55, 0.05, 0.05, 0.02), dark, 0.68, 0.65 + i * 0.18, 0.41)),
      mesh(ball(0.05), glow(col, 2.5), 0.9, 1.72, 0.42), mesh(rbox(0.25, 0.35, 0.7), dark, -0.75, 0.17), mesh(rbox(0.25, 0.35, 0.7), dark, 0.75, 0.17), ...streams);
    return [o, (t, e) => { fan.rotation.z = -t * (1.5 + e * 14); streams.forEach((s, i) => { const k = (t * 0.5 + i / 3) % 1; s.position.z = 0.7 + k * 0.9; s.scale.setScalar(0.5 + k); s.visible = e > 0.08; }); }];
  },
  children_playing(col) {
    const b = mesh(ball(0.55), mat(col), 0.75, 0.55, 0.4);
    b.add(mesh(tor(0.555, 0.05), glow("#ffffff", 0.9)), mesh(tor(0.555, 0.05), glow("#c6ff3d", 1), 0, 0, 0, 0, H));
    const colours = [col, "#c6ff3d", "#4be1ff", "#b46cff"];
    const wheel = group(...colours.map((c, i) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.8, 0); s.lineTo(0, 0.55); s.closePath();
      const m = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }), mat(c, { side: THREE.DoubleSide })); m.rotation.z = i * H; return m; }),
      mesh(ball(0.12), chrome("#e8edff"), 0, 0, 0.1));
    wheel.position.set(-0.55, 1.95, 0);
    const o = group(b, wheel, mesh(cyl(0.05, 0.05, 1.95), chrome("#8d97c9"), -0.55, 0.97, -0.05),
      mesh(rbox(0.42, 0.42, 0.42, 0.07), mat("#4be1ff"), 0.05, 0.21, -0.2, 0, 0.5), mesh(rbox(0.42, 0.42, 0.42, 0.07), mat("#c6ff3d"), 0.1, 0.63, -0.2, 0, 0.1));
    return [o, (t, e) => { wheel.rotation.z = -t * (0.8 + e * 8); b.position.y = 0.55 + Math.abs(Math.sin(t * 3.4)) * (0.15 + e * 1.0); b.rotation.x = t; }];
  },
  gun_shot(col) {   // the bang itself, not a weapon: a burst and its pressure wave
    const core = mesh(new THREE.IcosahedronGeometry(0.42, 1), glow(col, 1.5), 0, 1.4);
    const dirs = new THREE.IcosahedronGeometry(1, 1).getAttribute("position"), seen = new Set(), spikes = [];
    for (let i = 0; i < dirs.count; i++) {
      const d = new THREE.Vector3().fromBufferAttribute(dirs, i).normalize(), k = d.toArray().map((v) => v.toFixed(2)).join();
      if (seen.has(k)) continue; seen.add(k);
      const len = 0.35 + (spikes.length % 3) * 0.22, s = mesh(new THREE.ConeGeometry(0.075, len, 8), chrome("#c9d2ff"));
      s.position.copy(d).multiplyScalar(0.55 + len / 2).add(core.position); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); s.userData = { d, len }; spikes.push(s);
    }
    const waves = [0, 1].map(() => mesh(tor(1, 0.02), glow("#4be1ff", 2), 0, 1.4));
    const o = group(core, ...spikes, ...waves);
    return [o, (t, e) => { const kick = Math.pow(Math.max(0, Math.sin(t * 5)), 8) * e;
      core.scale.setScalar(1 + kick * 0.7); spikes.forEach((s) => s.position.copy(s.userData.d).multiplyScalar(0.55 + s.userData.len / 2 + kick * 0.45).add(core.position));
      waves.forEach((w, i) => { const k = (t * 0.55 + i / 2) % 1; w.scale.setScalar(0.6 + k * 1.3); w.visible = e > 0.1 && k < 0.8; }); }];
  },
};

const street = new THREE.Group(); scene.add(street);
const floor = mesh(new THREE.PlaneGeometry(600, 36), new THREE.ShaderMaterial({ fog: false, transparent: true, depthWrite: false, uniforms: { uAccent: { value: accent } },
  vertexShader: "varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }",
  fragmentShader: `varying vec3 w; uniform vec3 uAccent;
    void main(){ vec2 g = abs(fract(w.xz*.5)-.5); float line = smoothstep(.485,.5,max(g.x,g.y));
      vec3 c = vec3(.0035,.005,.02) + line*vec3(.012,.018,.07) + uAccent*.006*smoothstep(3.,-4.,w.z);
      gl_FragColor = vec4(c, 1. - smoothstep(16., 36., distance(w.xz, cameraPosition.xz)));
      #include <colorspace_fragment>
    }` }), 30, -0.62, 14, -H);
floor.position.set(0, -0.62, -6); floor.scale.y = 2.2; scene.add(floor);
const stops = SOUNDS.map((s, i) => {
  const [obj, animate] = BUILD[s.id](s.colour);
  const holder = group(obj);
  const plinth = group(mesh(cyl(1.75, 1.9, 0.55, 64), mat("#10163d", { metalness: 0.7, roughness: 0.3 }), 0, -0.34), mesh(tor(1.77, 0.025), glow(s.colour, 1.8), 0, -0.06, 0, H));
  const g = group(plinth, holder); g.position.x = i * GAP; street.add(g);
  return { g, holder, animate, energy: 0 };
});

/* ---------- what the city shows ---------- */
let live = 0, played = null, scores = null, heardAt = -99, chosen = null;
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
  const w = { pos: v(), look: v(), mode: 0, flat: 0, dim: 1, street: 1 };
  if (model.top < vh * 0.6) {                     // numbers: high and quiet above the city
    w.pos.set(0, 14, 10); w.look.set(0, 0, -16); w.dim = 0.38; w.street = 0;
  } else if (how.top < vh * 0.5) {
    const i = Math.round(clamp(-how.top / Math.max(1, how.height - vh), 0, 1) * 3), [p, l, mode, flat] = HOW[i];
    w.pos.copy(p); w.look.copy(l); w.mode = mode; w.flat = flat; w.street = 0;
    if (narrow) w.pos.multiplyScalar(1.45);
  } else if (listen.top < vh * 0.6) {             // the lab: over the rooftops, the clip is the skyline
    w.pos.set(narrow ? 0 : -6, narrow ? 17 : 10.5, narrow ? 17 : 8); w.look.set(narrow ? 0 : -6.5, 0, -15); w.street = 0;
  } else if (sounds.top < vh * 0.7) {             // the street, one stop per sound
    const k = clamp(-sounds.top / Math.max(1, sounds.height - vh), 0, 1) * (SOUNDS.length - 1);
    const f = Math.floor(k), x = (f + smooth(k - f, 0.18, 0.82)) * GAP;
    w.pos.set(x + (narrow ? 0 : -1.9), narrow ? 5 : 2.5, narrow ? 15 : 9); w.look.set(x + (narrow ? 0 : -1.9), narrow ? 3.6 : 0.95, 0);
  } else {                                        // the door: first stop, to the right of the headline
    const out = clamp(-hero.top / vh, 0, 1);
    w.pos.set(narrow ? 0 : -3.3, narrow ? 4.4 : 4.3, (narrow ? 15 : 11.5) + out * 2); w.look.set(narrow ? 0 : -3.1, narrow ? 3.4 : 1.7, 0);
  }
  return w;
}

/* ---------- composer ---------- */
let composer = null;
if (!small) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.5, 0.82));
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
  view.flat += (w.flat - view.flat) * k; view.dim += (w.dim - view.dim) * k; view.street += (w.street - view.street) * k; view.mode = w.mode;
  camera.position.copy(view.pos).add(v(reduced ? 0 : mouse.x * 0.45, reduced ? 0 : -mouse.y * 0.25, 0)); camera.lookAt(look);
  sky.position.x = view.pos.x; floor.position.x = view.pos.x;
  // the city travels with you down the street
  city.position.x = view.pos.x + (camera.aspect < 0.9 ? 0 : 1.9) * view.street;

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

  street.visible = view.street > 0.03;
  street.position.y = (view.street - 1) * 7;
  if (street.visible) stops.forEach((s, i) => {
    const d = Math.abs(s.g.position.x - (view.pos.x + (camera.aspect < 0.9 ? 0 : 1.9)));
    s.g.visible = d < GAP * 3;
    if (!s.g.visible) return;
    const near = clamp(1 - d / GAP, 0, 1);
    s.energy += (Math.max(chosen === SOUNDS[i].id ? 1 : 0.34, live) * near - s.energy) * ease(dt, 5);
    s.holder.rotation.y = -0.35 + (reduced ? 0 : Math.sin(t * 0.45 + i) * 0.45 + mouse.x * 0.25);
    s.animate(t, reduced ? 0 : s.energy);
  });
  composer ? composer.render() : renderer.render(scene, camera);
  if (first) { first = false; document.documentElement.classList.add("lit"); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

streetTint.set(SOUNDS[0].colour); accent.set(SOUNDS[0].colour);
window.__world = {
  setLevel(x) { live = Math.max(live, Math.min(1, x)); },
  setMode(name) { const s = SOUNDS.find((q) => q.id === name); chosen = s ? s.id : null; if (s) heardTint.set(s.colour); },
  hear(d) {   // a real answer: the city takes the shape of the clip the network read
    played = d.silent ? null : d.mel;
    scores = SOUNDS.map((s) => (d.top.find((q) => q.label === s.id) || { p: 0 }).p);
    heardAt = clock.elapsedTime;
  },
  focus(name) { const s = SOUNDS.find((q) => q.id === name); if (s) streetTint.set(s.colour); },
};
