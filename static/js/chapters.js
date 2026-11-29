/* Chapters I–V: one fixed room, the wheel / keys / swipes move between chapters.
   Also: the loader, the cursor ring, and window.Plate, which app.js talks to
   (it forwards to the three.js world in world.js once that module has loaded). */
(function () {
  const $ = (s) => document.querySelector(s);
  const chs = [...document.querySelectorAll(".ch")];
  const world = () => window.__world;
  let cur = -1, lock = 0, pendingMode = null;

  function go(i) {
    i = Math.max(0, Math.min(chs.length - 1, i));
    if (i === cur) return;
    cur = i;
    chs.forEach((c, k) => {
      c.classList.toggle("is-on", k === i);
      c.toggleAttribute("inert", k !== i);
    });
    document.querySelectorAll(".index a").forEach((a) => a.setAttribute("aria-current", String(+a.dataset.go === i)));
    document.body.dataset.ch = i;
    if (world()) world().chapter(i);
    lock = performance.now() + 1000;
    history.replaceState(null, "", i ? "#" + chs[i].id : location.pathname);
  }
  window.CHAPTERS = { go, get current() { return cur; } };

  document.querySelectorAll("[data-go]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); go(+a.dataset.go); }));

  const loaderOpen = () => { const l = $("#loader"); return l && !l.classList.contains("gone"); };

  // wheel: a scrollable panel scrolls first; at its edge the wheel turns the chapter
  addEventListener("wheel", (e) => {
    if (loaderOpen()) return;
    const panel = e.target.closest && e.target.closest(".panel");
    if (panel && panel.scrollHeight > panel.clientHeight + 2) {
      const atTop = panel.scrollTop <= 0, atEnd = panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2;
      if ((e.deltaY > 0 && !atEnd) || (e.deltaY < 0 && !atTop)) return;
    }
    if (performance.now() < lock || Math.abs(e.deltaY) < 6) return;
    go(cur + (e.deltaY > 0 ? 1 : -1));
  }, { passive: true });

  addEventListener("keydown", (e) => {
    if (loaderOpen()) return;
    const t = e.target, typing = t && (t.closest("input, textarea, select, [role=tab], .panel") !== null);
    if (typing && !["PageDown", "PageUp"].includes(e.key)) return;
    if (["ArrowDown", "PageDown"].includes(e.key)) { e.preventDefault(); go(cur + 1); }
    if (["ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); go(cur - 1); }
  });

  let y0 = null;
  addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  addEventListener("touchend", (e) => {
    if (y0 === null || loaderOpen()) return;
    const dy = y0 - e.changedTouches[0].clientY, panel = e.target.closest && e.target.closest(".panel");
    y0 = null;
    if (panel && panel.scrollHeight > panel.clientHeight + 2) {
      const atTop = panel.scrollTop <= 0, atEnd = panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2;
      if ((dy > 0 && !atEnd) || (dy < 0 && !atTop)) return;
    }
    if (Math.abs(dy) > 60) go(cur + (dy > 0 ? 1 : -1));
  }, { passive: true });

  const start = Math.max(0, chs.findIndex((c) => "#" + c.id === location.hash));
  go(start);

  /* ---------- the plate API app.js expects, now driving the sphere ---------- */
  const statusDot = $("#status-dot"), statusText = $("#status-text");
  let quietTimer = 0;
  window.Plate = {
    makePlate: () => ({
      setMode(name) { pendingMode = name; if (world()) world().setMode(name); },
      setLevel(v) {
        if (world()) world().setLevel(v);
        if (v > 0.05) {
          statusDot.classList.add("live"); statusText.textContent = "Sound · listening";
          clearTimeout(quietTimer); quietTimer = setTimeout(() => { statusDot.classList.remove("live"); statusText.textContent = "Sound · ready"; }, 900);
        }
      },
      dive() { go(1); return new Promise((r) => setTimeout(r, 650)); },
      surface() {},
    }),
  };
  window.__pendingMode = () => pendingMode;

  /* ---------- loader ---------- */
  const loader = $("#loader"), count = $("#loader-count"), enterBtn = $("#loader-enter");
  if (loader) {
    const t0 = performance.now();
    const iv = setInterval(() => {
      const t = performance.now() - t0, done = document.readyState === "complete";
      count.textContent = Math.round(Math.min(done ? 100 : 92, 100 * (1 - Math.exp(-t / 450))));
      if (done && t > 1400) { clearInterval(iv); count.textContent = 100; loader.classList.add("ready"); enterBtn.focus({ preventScroll: true }); }
    }, 30);
    const close = () => {
      loader.classList.add("gone");
      if (world()) world().wake();
      setTimeout(() => loader.remove(), 1500);
    };
    enterBtn.addEventListener("click", close);
    addEventListener("keydown", (e) => {   // Enter at the door opens it; it must not also reach app.js
      if (e.key === "Enter" && loaderOpen()) {
        e.stopImmediatePropagation(); e.preventDefault();
        if (loader.classList.contains("ready")) close();
      }
    }, true);
  }

  /* ---------- cursor ring ---------- */
  const ring = $(".cursor");
  if (ring && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y;
    addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; ring.classList.add("on"); }, { passive: true });
    addEventListener("pointerdown", () => ring.classList.add("down"));
    addEventListener("pointerup", () => ring.classList.remove("down"));
    document.addEventListener("pointerover", (e) => ring.classList.toggle("hot", !!e.target.closest("a, button, label, [role=tab]")));
    const loop = () => { x += (tx - x) * 0.2; y += (ty - y) * 0.2; ring.style.transform = `translate3d(${x}px, ${y}px, 0)`; requestAnimationFrame(loop); };
    loop();
  }
})();
