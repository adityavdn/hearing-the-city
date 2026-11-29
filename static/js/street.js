/* One continuous scroll: page progress drives the camera down the street (world.js).
   Also the loader, the right-hand progress rail, and window.Plate, the API app.js talks to. */
(function () {
  const $ = (s) => document.querySelector(s);
  const world = () => window.__world;
  let pendingMode = null;

  window.Plate = {
    makePlate: () => ({
      setMode(name) { pendingMode = name; if (world()) world().setMode(name); },
      setLevel(v) { if (world()) world().setLevel(v); },
      dive() { return Promise.resolve(); },   // app.js scrolls to the listener itself
      surface() {},
    }),
  };
  window.__pendingMode = () => pendingMode;

  /* scroll progress, read every frame (Lenis moves window scroll, so scrollY is enough) */
  const fill = $("#rail-fill");
  let last = -1;
  (function tick() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    if (p !== last) {
      last = p;
      fill.style.transform = `scaleY(${p})`;
      if (world()) world().setProgress(p);
    }
    requestAnimationFrame(tick);
  })();
  window.__progress = () => Math.max(0, last);

  /* loader: count while the page loads, then wait for the click */
  const loader = $("#loader"), count = $("#loader-count"), enterBtn = $("#loader-enter");
  const open = () => loader && !loader.classList.contains("gone");
  if (loader) {
    document.documentElement.classList.add("locked");
    const t0 = performance.now();
    const iv = setInterval(() => {
      const t = performance.now() - t0, done = document.readyState === "complete";
      count.textContent = Math.round(Math.min(done ? 100 : 92, 100 * (1 - Math.exp(-t / 450))));
      if (done && t > 1200) { clearInterval(iv); count.textContent = 100; loader.classList.add("ready"); enterBtn.focus({ preventScroll: true }); }
    }, 30);
    const close = () => {
      loader.classList.add("gone");
      document.documentElement.classList.remove("locked");
      if (world()) world().wake();
      setTimeout(() => loader.remove(), 1200);
    };
    enterBtn.addEventListener("click", close);
    addEventListener("keydown", (e) => {   // Enter at the door opens it; it must not also reach app.js
      if (e.key === "Enter" && open()) {
        e.stopImmediatePropagation(); e.preventDefault();
        if (loader.classList.contains("ready")) close();
      }
    }, true);
  }
})();
