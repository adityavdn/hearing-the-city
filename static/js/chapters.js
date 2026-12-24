/* The page around the listener: the hero, the gallery of ten sounds, the worked example,
   and window.Plate / window.SoundStreet, which app.js talks to. All motion is transform and opacity,
   driven by GSAP's one ticker (app.js runs Lenis on the same one). */
(function () {
  const $ = (s) => document.querySelector(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const motion = !!window.gsap && !reduced;
  const nice = (s) => s.replace(/_/g, " ");
  if (motion) gsap.registerPlugin(ScrollTrigger);

  /* ---------- the API app.js expects ---------- */
  const statusText = $("#status-text");
  let quiet = 0;
  window.Plate = {
    makePlate: () => ({
      setMode() {},
      setLevel(v) {
        if (v > 0.05) {   // say "Listening" only while sound is actually coming in
          statusText.textContent = "Listening";
          clearTimeout(quiet); quiet = setTimeout(() => { statusText.textContent = ""; }, 900);
        }
      },
      dive() { $("#listen").scrollIntoView({ behavior: reduced ? "auto" : "smooth" }); return Promise.resolve(); },
      surface() {},
    }),
  };

  /* ---------- ten plates ---------- */
  const ORDER = ["dog_bark", "siren", "car_horn", "engine_idling", "drilling", "jackhammer", "street_music", "children_playing", "air_conditioner", "gun_shot"];
  const list = $("#picks"), answer = $("#stop-answer");
  let asked = null;
  list.append(...ORDER.filter((id) => window.SOUNDLAB.classes.includes(id)).map((id) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button"; b.className = "pick"; b.dataset.id = id;
    const img = new Image(); img.src = `/static/art/${id}.webp`; img.alt = ""; img.decoding = "async";
    const name = document.createElement("span"); name.className = "name"; name.textContent = nice(id);
    const meta = document.createElement("span"); meta.className = "meta";
    meta.innerHTML = "<span>Press to hear it</span><span class='f1-score'></span>";
    b.append(img, name, meta);
    b.addEventListener("click", () => {
      asked = id; answer.textContent = "Listening…";
      $(`.sample[data-sample="${id}"]`)?.click();   // the same path as the chips in the lab
    });
    li.append(b); return li;
  }));
  fetch("/api/model").then((r) => r.json()).then((m) => {
    if (m.per_class_f1) list.querySelectorAll(".pick").forEach((b) => { b.querySelector(".f1-score").textContent = `F1 ${m.per_class_f1[b.dataset.id].toFixed(2)}`; });
  }).catch(() => {});
  window.SoundStreet = {
    heard(verdict, sure) { if (asked) answer.textContent = `The network says ${verdict}, ${sure} sure.`; asked = null; },
  };

  /* ---------- the worked example: one real answer for the dog clip ---------- */
  new IntersectionObserver(async ([entry], io) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    try {
      const fd = new FormData();
      fd.append("audio", await (await fetch("/samples/dog_bark.wav")).blob(), "dog_bark.wav");
      const d = await (await fetch("/api/classify", { method: "POST", body: fd })).json();
      $("#how-bars").replaceChildren(...d.top.slice(0, 5).map((t) => {
        const li = document.createElement("li"); li.className = "bar";
        li.innerHTML = '<span class="bar-name"></span><span class="bar-track"><span class="bar-fill"></span></span><span class="bar-val"></span>';
        li.querySelector(".bar-name").textContent = nice(t.label);
        li.querySelector(".bar-fill").style.transform = `scaleX(${t.p})`;
        li.querySelector(".bar-val").textContent = `${Math.round(t.p * 100)}%`;
        return li;
      }));
      $("#how-word").textContent = nice(d.top[0].label);
      window.paintSpec?.(d.mel, $("#how-spec"));
      if (motion) playStory();
    } catch { /* the four captions still explain the steps */ }
  }, { rootMargin: "300px" }).observe($("#how"));

  if (!motion) return;

  /* the worked example, played once: dog, then spectrogram, then scores, then the word */
  function playStory() {
    gsap.timeline({ defaults: { ease: "expo.out", duration: 0.9 }, scrollTrigger: { trigger: "#steps", start: "top 72%", once: true } })
      .from("#steps .fig img", { opacity: 0, scale: 0.75, y: 30 })
      .from("#how-spec", { scaleX: 0, transformOrigin: "left", duration: 1.1, ease: "power2.inOut" }, 0.5)
      .from("#how-bars .bar-fill", { scaleX: 0, stagger: 0.1 }, 1.4)
      .from("#how-word", { opacity: 0, scale: 1.8, duration: 1.1 }, 2.1);
  }
  document.querySelectorAll(".h2").forEach((h) => gsap.from(h, { y: 40, opacity: 0, duration: 1, ease: "expo.out", scrollTrigger: { trigger: h, start: "top 88%", once: true } }));

  /* ---------- hero: one entrance, then one scroll story ---------- */
  gsap.timeline({ defaults: { ease: "expo.out", duration: 1.6 } })
    .from(".hero h1 span", { yPercent: 40, opacity: 0, stagger: 0.12 })
    .from(".city", { opacity: 0, duration: 2 }, 0.1)
    .from(".hand", { xPercent: 45, opacity: 0 }, 0.35)
    .from(".hero-copy", { opacity: 0, duration: 1 }, 0.8);
  gsap.timeline({ scrollTrigger: { trigger: ".hero", start: "top top", end: "+=90%", pin: true, scrub: true, invalidateOnRefresh: true } })
    .to(".hand", { x: () => -innerWidth * 0.09, y: () => -innerHeight * 0.1, rotation: 3, ease: "none" }, 0)
    .to(".hero h1", { y: () => -innerHeight * 0.08, ease: "none" }, 0)
    .to(".city", { scale: 1.12, transformOrigin: "70% 60%", ease: "none" }, 0);

  /* ---------- the gallery travels sideways on wide screens; a plain grid elsewhere ---------- */
  gsap.matchMedia().add("(min-width: 901px) and (min-height: 600px)", () => {
    const section = $("#sounds");
    section.classList.add("is-pinned");
    const travel = () => Math.max(0, list.scrollWidth - list.parentElement.clientWidth + list.offsetLeft * 2);
    const across = gsap.to(list, { x: () => -travel(), ease: "none", scrollTrigger: { trigger: section, start: "top top", end: () => `+=${travel()}`, pin: true, scrub: true, invalidateOnRefresh: true } });
    // keyboard users: bring the focused plate into view
    const onFocus = (e) => {
      const st = across.scrollTrigger, li = e.target.closest("li");
      if (li && e.target.matches(":focus-visible")) scrollTo(0, st.start + Math.min(travel(), Math.max(0, li.offsetLeft - (innerWidth - li.offsetWidth) / 2)));
    };
    list.addEventListener("focusin", onFocus);
    return () => { section.classList.remove("is-pinned"); list.removeEventListener("focusin", onFocus); };
  });
})();
