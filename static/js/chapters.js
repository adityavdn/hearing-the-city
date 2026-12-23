/* The page around the city: the street of ten sounds, the ticker, and window.Plate, which app.js talks to
   (it forwards to the three.js world in world.js once that module has loaded). */
(function () {
  const $ = (s) => document.querySelector(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // street order, display colour and one plain fact per sound
  const STREET = [
    ["siren", "#ff3d71"], ["drilling", "#ffe14a"], ["dog_bark", "#57f2a0"], ["street_music", "#b46cff"], ["car_horn", "#4be1ff"],
    ["jackhammer", "#c6ff3d"], ["engine_idling", "#5b7bff"], ["air_conditioner", "#3df5e0"], ["children_playing", "#ff6ad5"], ["gun_shot", "#f4f6ff"],
  ];
  const nice = (s) => s.replace(/_/g, " ");
  const SOUNDS = STREET.filter(([id]) => window.SOUNDLAB.classes.includes(id)).map(([id, colour]) => ({ id, colour }));
  window.SOUNDLAB.SOUNDS = SOUNDS;

  /* ---------- the plate API app.js expects ---------- */
  const statusText = $("#status-text");
  let quiet = 0;
  window.Plate = {
    makePlate: () => ({
      setMode(name) { window.__world?.setMode(name); },
      setLevel(v) {
        window.__world?.setLevel(v);
        if (v > 0.05) {   // say "Listening" only while sound is actually coming in
          statusText.textContent = "Listening";
          clearTimeout(quiet); quiet = setTimeout(() => { statusText.textContent = ""; }, 900);
        }
      },
      dive() { document.getElementById("listen").scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); return Promise.resolve(); },
      surface() {},
    }),
  };

  /* ---------- the street of ten ---------- */
  const section = $("#sounds"), name = $("#stop-name"), fact = $("#stop-fact"), answer = $("#stop-answer"), rail = $("#rail"), play = $("#stop-play");
  section.style.height = `${SOUNDS.length * 65 + 100}vh`;
  let cur = -1, asked = null, scores = null;
  rail.append(...SOUNDS.map((s, i) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button"; b.textContent = nice(s.id); b.style.setProperty("--c", s.colour);
    b.addEventListener("click", () => scrollTo({ top: section.offsetTop + (i / (SOUNDS.length - 1)) * (section.offsetHeight - innerHeight), behavior: reduced ? "auto" : "smooth" }));
    li.append(b); return li;
  }));
  function show(i) {
    const s = SOUNDS[i]; cur = i;
    name.textContent = nice(s.id);
    section.style.setProperty("--c", s.colour);
    fact.textContent = scores ? `F1 ${scores[s.id].toFixed(2)} on the test fold the model never trained on.` : "";
    answer.textContent = "";
    play.hidden = !document.querySelector(`.sample[data-sample="${s.id}"]`);
    [...rail.children].forEach((li, k) => li.firstChild.setAttribute("aria-current", String(k === i)));
    window.__world?.focus(s.id);
  }
  const onScroll = () => {
    const p = Math.min(1, Math.max(0, -section.getBoundingClientRect().top / (section.offsetHeight - innerHeight)));
    const i = Math.round(p * (SOUNDS.length - 1));
    if (i !== cur) show(i);
  };
  addEventListener("scroll", onScroll, { passive: true });
  show(0);
  fetch("/api/model").then((r) => r.json()).then((m) => { scores = m.per_class_f1; if (scores) show(cur); }).catch(() => {});
  play.addEventListener("click", () => {
    asked = SOUNDS[cur].id;
    answer.textContent = "Listening…";
    document.querySelector(`.sample[data-sample="${asked}"]`).click();   // the same path as the chips in the lab
  });
  window.SoundStreet = {
    heard(verdict, sure) { if (asked === SOUNDS[cur].id) answer.textContent = `The network says ${verdict}, ${sure} sure.`; asked = null; },
  };

  /* ---------- ticker: two lines of sound names that slide as you scroll ---------- */
  const [a, b] = document.querySelectorAll(".ticker p");
  a.textContent = SOUNDS.map((s) => nice(s.id)).join("  /  ");
  b.textContent = [...SOUNDS].reverse().map((s) => nice(s.id)).join("  /  ");
  const slide = () => {
    const d = (innerHeight - a.parentElement.getBoundingClientRect().top) * 0.45;
    if (!reduced) { a.style.transform = `translateX(${-d}px)`; b.style.transform = `translateX(${d - b.scrollWidth * 0.6}px)`; }
  };
  addEventListener("scroll", slide, { passive: true }); slide();

  /* ---------- how it works: light the step the city is showing ---------- */
  const how = $("#how"), steps = [...document.querySelectorAll(".step")];
  const step = () => {
    const r = how.getBoundingClientRect(), i = Math.round(Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))) * 3);
    steps.forEach((s, k) => s.classList.toggle("is-on", k === i));
  };
  addEventListener("scroll", step, { passive: true }); step();

  // no WebGL (or the module failed): the page still reads and the lab still works
  setTimeout(() => { if (!document.documentElement.classList.contains("lit")) document.documentElement.classList.add("no-webgl"); }, 5000);
})();
