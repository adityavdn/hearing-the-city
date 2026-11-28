/* Chladni plate: sand-like particles that gather on the still lines of a vibrating square plate.
 * Plate shape is the classic standing-wave field
 *   f(x, y) = a·cos(nπx)·cos(mπy) − b·cos(mπx)·cos(nπy)
 * Particles where |f| is large get shaken hard; where f ≈ 0 they rest, so lines form.
 * Each sound class owns one (n, m, a, b) mode. Original code for Sound Lab. */
(function () {
  const MODES = {
    idle:             { n: 2, m: 5, a: 1, b: 0.7 },
    air_conditioner:  { n: 1, m: 4, a: 1, b: 1 },
    car_horn:         { n: 2, m: 7, a: 1, b: 0.6 },
    children_playing: { n: 5, m: 8, a: 1, b: 1 },
    dog_bark:         { n: 3, m: 4, a: 1.2, b: 0.4 },
    drilling:         { n: 7, m: 9, a: 1, b: 1 },
    engine_idling:    { n: 2, m: 3, a: 1, b: 1 },
    gun_shot:         { n: 1, m: 6, a: 0.5, b: 1.2 },
    jackhammer:       { n: 6, m: 7, a: 1, b: 0.8 },
    siren:            { n: 4, m: 9, a: 1, b: 1 },
    street_music:     { n: 4, m: 6, a: 1, b: 0.5 },
  };
  const PI = Math.PI;

  function makePlate(canvas, opts = {}) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: false });
    if (!gl) { canvas.dataset.fallback = "1"; return { setMode() {}, setLevel() {}, destroy() {} }; }

    const COUNT = opts.count || (innerWidth < 700 ? 14000 : innerWidth > 1700 ? 60000 : 30000);
    const pos = new Float32Array(COUNT * 2);
    const alpha = new Float32Array(COUNT);
    const vel = new Float32Array(COUNT * 2);
    for (let i = 0; i < COUNT; i++) {
      pos[2 * i] = Math.random() * 2 - 1;
      pos[2 * i + 1] = Math.random() * 2 - 1;
      alpha[i] = 0.25 + Math.random() * 0.75;
    }

    const vs = `attribute vec2 p;attribute float a;varying float va;uniform vec2 s;uniform float ps;uniform float z;uniform float o;
      void main(){gl_Position=vec4(p*s*z,0.,1.);gl_PointSize=ps*(1.+(z-1.)*.6);va=a*o;}`;
    const fs = `precision mediump float;varying float va;uniform vec3 c;
      void main(){vec2 q=2.*gl_PointCoord-1.;float d=dot(q,q);if(d>1.)discard;gl_FragColor=vec4(c,(1.-d)*va);}`;
    const sh = (src, t) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(vs, gl.VERTEX_SHADER)); gl.attachShader(prog, sh(fs, gl.FRAGMENT_SHADER));
    gl.linkProgram(prog); gl.useProgram(prog);
    const pBuf = gl.createBuffer(), aBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, aBuf); gl.bufferData(gl.ARRAY_BUFFER, alpha, gl.STATIC_DRAW);
    const aLoc = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc, 1, gl.FLOAT, false, 0, 0);
    const pLoc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(pLoc);
    const sLoc = gl.getUniformLocation(prog, "s"), psLoc = gl.getUniformLocation(prog, "ps"), cLoc = gl.getUniformLocation(prog, "c");
    const zLoc = gl.getUniformLocation(prog, "z"), oLoc = gl.getUniformLocation(prog, "o");
    gl.uniform1f(zLoc, 1); gl.uniform1f(oLoc, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    // colour comes from the CSS token so the plate follows the theme
    const rgb = getComputedStyle(document.documentElement).getPropertyValue("--plate-sand").trim().match(/\d+/g) || [236, 226, 208];
    gl.uniform3f(cLoc, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);

    let cur = { ...MODES.idle }, target = { ...MODES.idle };
    let level = 0.15, raf = 0, visible = true, t = 0, side = 1;
    // pointer in plate units (-1..1), its velocity, and how strongly it is stirring (decays when still)
    const mouse = { x: 0, y: 0, vx: 0, vy: 0, on: 0 };
    const R2 = 0.2 * 0.2;

    function resize() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      side = Math.min(w, h) * 0.92;                 // keep the plate square and centred
      gl.uniform2f(sLoc, side / w, side / h);
      gl.uniform1f(psLoc, (innerWidth < 700 ? 1.6 : innerWidth > 1700 ? 2.4 : 2.0) * dpr);
    }

    function step() {
      // ease the plate shape toward the target mode so patterns morph, not jump
      for (const k of ["n", "m", "a", "b"]) cur[k] += (target[k] - cur[k]) * 0.04;
      const { n, m, a, b } = cur;
      const shake = 0.004 + level * 0.04;
      const pull = 0.00012 * (1 + level * 2);        // slides sand downhill on f², toward the still lines
      const nP = n * PI, mP = m * PI;
      for (let i = 0; i < COUNT; i++) {
        const x = pos[2 * i], y = pos[2 * i + 1];
        const u = (x + 1) / 2, v = (y + 1) / 2;
        const cnu = Math.cos(nP * u), cmv = Math.cos(mP * v), cmu = Math.cos(mP * u), cnv = Math.cos(nP * v);
        const f = a * cnu * cmv - b * cmu * cnv;
        const fu = -a * nP * Math.sin(nP * u) * cmv + b * mP * Math.sin(mP * u) * cnv;
        const fv = -a * mP * cnu * Math.sin(mP * v) + b * nP * cmu * Math.sin(nP * v);
        let vx = (vel[2 * i] - pull * f * fu) * 0.86, vy = (vel[2 * i + 1] - pull * f * fv) * 0.86;
        if (mouse.on > 0.01) {                            // the cursor ploughs through the sand
          const dx = x - mouse.x, dy = y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            const k = (1 - d2 / R2) * mouse.on;
            vx += (dx * 0.03 + mouse.vx * 0.35 - dy * 0.01) * k;
            vy += (dy * 0.03 + mouse.vy * 0.35 + dx * 0.01) * k;
          }
        }
        vx = Math.max(-0.04, Math.min(0.04, vx)); vy = Math.max(-0.04, Math.min(0.04, vy));
        vel[2 * i] = vx; vel[2 * i + 1] = vy;
        const amp = 0.002 + Math.abs(f) * shake;
        let nx = x + vx + (Math.random() - 0.5) * amp, ny = y + vy + (Math.random() - 0.5) * amp;
        if (nx < -1 || nx > 1) nx = Math.random() * 2 - 1;
        if (ny < -1 || ny > 1) ny = Math.random() * 2 - 1;
        pos[2 * i] = nx; pos[2 * i + 1] = ny;
      }
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, pBuf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, COUNT);
    }

    function loop() {
      t++;
      level *= 0.96;                                   // mic pushes level up, it decays on its own
      mouse.on *= 0.93; mouse.vx *= 0.8; mouse.vy *= 0.8;
      if (visible) step();
      raf = requestAnimationFrame(loop);
    }

    function settle(frames) { for (let i = 0; i < frames; i++) step(); }

    new ResizeObserver(resize).observe(canvas); resize();
    if (!reduced) addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) return;
      const nx = (e.clientX - r.left - r.width / 2) / (side / 2), ny = -(e.clientY - r.top - r.height / 2) / (side / 2);
      mouse.vx = nx - mouse.x; mouse.vy = ny - mouse.y; mouse.x = nx; mouse.y = ny;
      mouse.on = 1; level = Math.max(level, 0.22);
    }, { passive: true });
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
    if (reduced) { cur = { ...target }; level = 0.3; settle(220); }   // one still, finished pattern
    else loop();

    return {
      setMode(name) {
        target = { ...(MODES[name] || MODES.idle) };
        level = Math.max(level, 0.5);                  // a new sound shakes the plate loose
        if (reduced) { cur = { ...target }; settle(220); }
      },
      setLevel(v) { level = Math.max(level, Math.min(1, v)); },
      destroy() { cancelAnimationFrame(raf); },
      // Fly into the plate: zoom past the sand and fade it. Resolves when the screen is clear.
      dive(ms = 900) {
        if (reduced) return Promise.resolve();
        level = 1;
        return new Promise((done) => {
          const t0 = performance.now();
          const tick = (now) => {
            const k = Math.min(1, (now - t0) / ms), e = k * k * k;   // ease-in: it accelerates into you
            gl.uniform1f(zLoc, 1 + e * 5); gl.uniform1f(oLoc, 1 - e);
            if (k < 1) requestAnimationFrame(tick); else done();
          };
          requestAnimationFrame(tick);
        });
      },
      surface() { gl.uniform1f(zLoc, 1); gl.uniform1f(oLoc, 1); },
    };
  }

  window.Plate = { makePlate, MODES };
})();
