/* The page around the city: the street of ten sounds, the ticker, and window.Plate, which app.js talks to
   (it forwards to the three.js world in world.js once that module has loaded). */
(function () {
  const $ = (s) => document.querySelector(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // street order, display colour and one plain fact per sound
  const STREET = [
    ["siren", "#e5383b"], ["drilling", "#e5383b"], ["dog_bark", "#e5383b"], ["street_music", "#e5383b"], ["car_horn", "#e5383b"],
    ["jackhammer", "#e5383b"], ["engine_idling", "#e5383b"], ["air_conditioner", "#e5383b"], ["children_playing", "#e5383b"], ["gun_shot", "#e5383b"],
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

  /* ---------- the ten sounds, met in four places ---------- */
  const SCENES = [
    { name: "Traffic", line: "Three sounds the road makes.", ids: ["siren", "car_horn", "engine_idling"] },
    { name: "Roadworks", line: "Two that are easy to mix up.", ids: ["drilling", "jackhammer"] },
    { name: "The block", line: "What you hear between the buildings.", ids: ["dog_bark", "street_music", "children_playing", "air_conditioner"] },
    { name: "One bang", line: "Over in a moment, and on its own.", ids: ["gun_shot"] },
  ];
  window.SOUNDLAB.SCENES = SCENES;
  const section = $("#sounds"), name = $("#stop-name"), fact = $("#stop-fact"), answer = $("#stop-answer"), rail = $("#rail"), picks = $("#picks");
  section.style.height = `${SCENES.length * 130}vh`;
  let cur = -1, asked = null, scores = null;
  const colour = (id) => SOUNDS.find((s) => s.id === id)?.colour;
  rail.append(...SCENES.map((s, i) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button"; b.textContent = s.name; b.style.setProperty("--c", colour(s.ids[0]));
    b.addEventListener("click", () => scrollTo({ top: section.offsetTop + ((i + 0.5) / SCENES.length) * (section.offsetHeight - innerHeight), behavior: reduced ? "auto" : "smooth" }));
    li.append(b); return li;
  }));
  function show(i) {
    const s = SCENES[i]; cur = i;
    name.textContent = s.name; fact.textContent = s.line; answer.textContent = "";
    section.style.setProperty("--c", colour(s.ids[0]));
    section.dataset.side = i % 2 ? "right" : "left";
    picks.replaceChildren(...s.ids.filter((id) => colour(id)).map((id) => {
      const b = document.createElement("button"), label = document.createElement("span"), score = document.createElement("small");
      b.type = "button"; b.className = "pick"; b.dataset.id = id; b.style.setProperty("--c", colour(id));
      label.textContent = nice(id); score.textContent = scores ? `F1 ${scores[id].toFixed(2)}` : "";
      b.append(label, score);
      b.addEventListener("pointerenter", () => window.__world?.focus(id));
      b.addEventListener("click", () => {
        asked = id; answer.textContent = "Listening…"; window.__world?.focus(id);
        document.querySelector(`.sample[data-sample="${id}"]`)?.click();   // the same path as the chips in the lab
      });
      return b;
    }));
    [...rail.children].forEach((li, k) => li.firstChild.setAttribute("aria-current", String(k === i)));
    window.__world?.focus(s.ids[0]);
  }
  const onScroll = () => {
    const p = Math.min(0.999, Math.max(0, -section.getBoundingClientRect().top / (section.offsetHeight - innerHeight)));
    const i = Math.floor(p * SCENES.length);
    if (i !== cur) show(i);
  };
  addEventListener("scroll", onScroll, { passive: true });
  show(0);
  fetch("/api/model").then((r) => r.json()).then((m) => { scores = m.per_class_f1; if (scores) show(cur); }).catch(() => {});
  window.SoundStreet = {
    heard(verdict, sure) { if (asked) answer.textContent = `The network says ${verdict}, ${sure} sure.`; asked = null; },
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

  /* ---------- how it works: scroll down, the four cards travel sideways ---------- */
  const how = $("#how"), strip = $("#steps"), steps = [...strip.children];
  const step = () => {
    const r = how.getBoundingClientRect(), p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))), i = Math.round(p * 3);
    steps.forEach((s, k) => s.classList.toggle("is-on", k === i));
    strip.style.transform = innerWidth > 900 ? `translateX(${-p * Math.max(0, strip.scrollWidth - strip.parentElement.clientWidth + 96)}px)` : "";
  };
  addEventListener("scroll", step, { passive: true }); addEventListener("resize", step); step();

  // no WebGL (or the module failed): the page still reads and the lab still works
  setTimeout(() => { if (!document.documentElement.classList.contains("lit")) document.documentElement.classList.add("no-webgl"); }, 5000);
})();
