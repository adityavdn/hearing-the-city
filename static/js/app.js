/* Sound Lab page logic. All model numbers come from /api/model; nothing is hard-coded. */
(function () {
  const $ = (s) => document.querySelector(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nice = (c) => c.replace(/_/g, " ");
  const pct = (p) => `${Math.round(p * 100)}%`;
  const QUIET_DB = -50;          // below this the mic is treated as silence
  const EASE = "expo.out";

  const plate = window.Plate.makePlate($("#plate"));
  const hasGsap = !!window.gsap && !reduced;
  let lenis = null;

  /* ---------- smooth scroll + reveals ---------- */
  if (hasGsap) {
    gsap.registerPlugin(ScrollTrigger);
    if (window.Lenis) {
      lenis = new Lenis({ lerp: 0.11 });
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
      document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
        const el = document.querySelector(a.getAttribute("href"));
        history.replaceState(null, "", a.getAttribute("href"));
        if (el) { e.preventDefault(); lenis.scrollTo(el, { duration: 1.6 }); }
      }));
    }
    document.fonts.ready.then(() => ScrollTrigger.refresh());
  }

  /* ---------- Enter on the hero: fly into the plate, land on the listener ---------- */
  const hero = $(".hero"), listen = $("#listen");
  let diving = false;
  async function dive() {
    if (diving) return;
    diving = true;
    if (hasGsap) gsap.to(".hero-copy", { autoAlpha: 0, y: -24, duration: 0.5, ease: "power2.in" });
    await plate.dive();
    if (lenis) lenis.scrollTo(listen, { immediate: true }); else if (!window.CHAPTERS) listen.scrollIntoView();
    plate.surface();
    if (hasGsap) {
      gsap.set(".hero-copy", { autoAlpha: 1, y: 0 });
    }
    $("#tab-samples").focus({ preventScroll: true });
    diving = false;
  }
  addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag && tag !== "BODY") return;                       // Enter on a button or link keeps its own meaning
    if (hero.getBoundingClientRect().bottom < innerHeight * 0.5) return;  // only while the hero fills the screen
    e.preventDefault(); dive();
  });

  /* ---------- tabs (arrow keys move between them) ---------- */
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function selectTab(tab) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
      $("#" + t.getAttribute("aria-controls")).hidden = !on;
    });
    tab.focus();
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); selectTab(tabs[(i + d + tabs.length) % tabs.length]); }
    });
  });

  /* ---------- classify + render ---------- */
  const resultEl = $("#result");
  async function classify(blob, filename, source) {
    resultEl.setAttribute("aria-busy", "true");
    $("#error").hidden = true;
    try {
      const fd = new FormData(); fd.append("audio", blob, filename); fd.append("fast", "1");  // quick setting; the bench uses the full one
      const r = await fetch("/api/classify", { method: "POST", body: fd });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || `Server said ${r.status}`);
      render(data, source);
      return data;
    } catch (err) {
      $("#result-body").hidden = true;  // never leave the last answer on screen under an error
      $("#result-empty").hidden = true;
      $("#error").textContent = err.message || "Something went wrong.";
      $("#error").hidden = false;
    } finally {
      resultEl.setAttribute("aria-busy", "false");
    }
  }

  let lastLabel = "";
  const NOT_SURE = 0.5;  // same threshold as bench.py
  const LIVE_CHILDREN = 0.8;  // mic only: children_playing below this shows as not sure
  const SPEECH = 0.5;    // AudioSet Speech score above which mic input counts as people talking
  function render(d, source) {
    $("#result-empty").hidden = true; $("#result-body").hidden = false;
    $("#result-source").textContent = source;
    const top = d.top[0];
    const label = d.silent ? "quiet" : top.label;
    // below NOT_SURE the bench showed most answers are guesses; on the mic, room chatter drifts into children_playing,
    // so that class needs a stronger score there (the children_playing demo clip scores 0.93)
    const unsure = !d.silent && top.p < (source.startsWith("Microphone") && top.label === "children_playing" ? LIVE_CHILDREN : NOT_SURE);
    const ev = !d.silent && d.everyday;  // snap, clap, typing... heard by the AudioSet model, not one of the ten
    // UrbanSound8K has no speech class, so a room of people talking scores as children_playing.
    // On live mic input only, voice-dominant audio is shown as talking; uploads, samples and the bench are unchanged.
    const isMic = source.startsWith("Microphone");
    const talk = !d.silent && !ev && isMic && d.speech >= SPEECH;
    $("#verdict").textContent = d.silent ? "Too quiet to tell" : ev ? ev.label : talk ? `People talking · maybe ${nice(top.label)}` : unsure ? `Not sure · maybe ${nice(top.label)}` : nice(top.label);
    $("#conf").textContent = d.silent ? "n/a" : pct(ev ? ev.p : talk ? d.speech : top.p);
    $("#latency").textContent = d.precomputed ? "· instant (answer worked out when the app started)" : `· ${d.ms} ms on ${d.device === "mps" ? "the Apple GPU" : "CPU"}${d.windows > 1 ? ` · ${d.windows} windows` : ""}${ev ? " · everyday sound, outside the ten city classes" : talk ? " · voices, not one of the ten city classes" : ""}`;
    if (!d.silent && !ev) {  // the big plate only names a class the model is sure of
      const named = !talk && !unsure;
      plate.setMode(named ? top.label : "idle");
    }

    // the painting of what it heard, only when the network is sure enough to name it
    const art = $("#result-art"), named = !d.silent && !ev && !talk && !unsure;
    art.hidden = !named;
    if (named && art.dataset.id !== top.label) { art.dataset.id = top.label; art.src = `/static/art/${top.label}.webp`; }
    window.SoundStreet?.heard($("#verdict").textContent, $("#conf").textContent);

    const bars = $("#bars"); bars.replaceChildren();
    d.top.forEach((t) => {
      const li = document.createElement("li"); li.className = "bar";
      const name = document.createElement("span"); name.className = "bar-name"; name.textContent = nice(t.label);
      const track = document.createElement("span"); track.className = "bar-track";
      const fill = document.createElement("span"); fill.className = "bar-fill"; track.append(fill);
      const val = document.createElement("span"); val.className = "bar-val"; val.textContent = pct(t.p);
      li.append(name, track, val); bars.append(li);
      fill.dataset.p = t.p;
    });
    const fills = [...bars.querySelectorAll(".bar-fill")];
    if (hasGsap) {
      gsap.fromTo(fills, { scaleX: 0 }, { scaleX: (i, el) => +el.dataset.p, duration: 0.9, ease: EASE, stagger: 0.035 });
      if (label !== lastLabel) gsap.from("#verdict", { autoAlpha: 0, duration: 0.5, ease: EASE });
    } else fills.forEach((f) => { f.style.transform = `scaleX(${f.dataset.p})`; });
    lastLabel = label;

    paintSpec(d.mel, $("#spec"));
    const tl = $("#timeline"); tl.replaceChildren(); tl.hidden = !d.timeline.length;
    d.timeline.forEach((w) => { const li = document.createElement("li"); li.textContent = `${w.t}s ${nice(w.label)} ${pct(w.p)}`; tl.append(li); });
    window.ScrollTrigger?.refresh();   // the result changes the page height
  }

  // Spectrogram colours run from the page background through amber to sand (read from CSS tokens)
  const css = getComputedStyle(document.documentElement);
  const hex = (h) => { const n = parseInt(h.trim().slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const STOPS = [hex(css.getPropertyValue("--bg")), hex(css.getPropertyValue("--text-muted")), (css.getPropertyValue("--plate-sand").match(/\d+/g) || [236, 226, 208]).map(Number)];
  function colour(v) {
    const [a, b] = v < 0.6 ? [STOPS[0], STOPS[1]] : [STOPS[1], STOPS[2]];
    const t = v < 0.6 ? v / 0.6 : (v - 0.6) / 0.4;
    return a.map((x, i) => Math.round(x + (b[i] - x) * t));
  }
  function paintSpec(mel, cv) {
    const rows = mel.length, cols = mel[0].length;
    cv.width = cols; cv.height = rows;
    const ctx = cv.getContext("2d"), img = ctx.createImageData(cols, rows);
    mel.forEach((row, y) => row.forEach((v, x) => {
      const [r, g, b] = colour(v), o = (y * cols + x) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }));
    ctx.putImageData(img, 0, 0);
  }

  window.paintSpec = paintSpec;   // the worked example in chapters.js draws with the same colours

  /* ---------- samples ---------- */
  document.querySelectorAll(".sample").forEach((btn) => btn.addEventListener("click", async () => {
    const name = btn.dataset.sample, url = `/samples/${name}.wav`;
    btn.setAttribute("aria-busy", "true");
    try {
      const blob = await (await fetch(url)).blob();
      const play = window.SoundAudio.playWithLevel(url, (l) => plate.setLevel(l)).catch(() => {});
      await classify(blob, `${name}.wav`, `Sample clip: ${nice(name)} (held-out fold 9)`);
      await play;
    } finally { btn.removeAttribute("aria-busy"); }
  }));

  /* ---------- upload ---------- */
  const drop = $("#drop"), file = $("#file");
  file.addEventListener("change", () => file.files[0] && classify(file.files[0], file.files[0].name, `File: ${file.files[0].name}`));
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.dataset.over = ""; }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, () => delete drop.dataset.over));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) classify(f, f.name, `File: ${f.name}`);
  });

  /* ---------- microphone ---------- */
  let mic = null, inFlight = false;
  const micBtn = $("#mic-toggle"), meter = $("#mic-meter"), status = $("#mic-status");
  async function toggleMic() {
    if (mic) {
      mic.stop(); mic = null;
      micBtn.textContent = "Start listening"; micBtn.setAttribute("aria-pressed", "false");
      status.textContent = "Stopped."; meter.style.transform = "scaleX(0)";
      return;
    }
    try {
      micBtn.disabled = true; status.textContent = "Asking for the microphone…";
      mic = await window.SoundAudio.startMic({
        everyMs: 500,  // a new answer about twice a second; a request still in flight makes the next one wait
        onLevel: (l) => { plate.setLevel(l); meter.style.transform = `scaleX(${l})`; },
        onWindow: async (blob, db) => {
          if (inFlight) return;
          if (db < QUIET_DB) { status.textContent = "Listening… it is quiet right now."; return; }
          inFlight = true;
          try { await classify(blob, "mic.wav", "Microphone, last 4 seconds"); status.textContent = "Listening. The answer updates about twice a second."; }
          finally { inFlight = false; }
        },
      });
      micBtn.textContent = "Stop listening"; micBtn.setAttribute("aria-pressed", "true");
      status.textContent = "Listening. Make a sound, or hold the laptop near one.";
    } catch (err) {
      mic = null;
      status.textContent = err.name === "NotAllowedError"
        ? "Microphone blocked. Allow it in the browser's address bar, then try again."
        : `Microphone unavailable: ${err.message}`;
    } finally { micBtn.disabled = false; }
  }
  micBtn.addEventListener("click", toggleMic);
  $("#hero-mic").addEventListener("click", () => {
    selectTab($("#tab-mic"));
    document.getElementById("listen").scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    if (!mic) toggleMic();
  });

  /* ---------- model card ---------- */
  fetch("/api/model").then((r) => r.json()).then((m) => {
    $("#model-members").textContent = m.members.length > 1
      ? `An ensemble of ${m.members.length} networks, probabilities averaged: ${m.members.map((x) => x.name).join(", ")}. Loaded from ${m.file.split(/[\\/]/).pop()}.`
      : `One network: ${m.members[0].name}. Loaded from ${m.file.split(/[\\/]/).pop()}.`;
    const figs = [];
    if (m.test_acc != null) figs.push(["Test accuracy, fold 10", `${(m.test_acc * 100).toFixed(1)}%`]);
    if (m.test_f1 != null) figs.push(["Test macro F1", m.test_f1.toFixed(3)]);
    if (m.val && m.val.val_acc != null) figs.push(["Validation accuracy, fold 9", pct(m.val.val_acc)]);
    else if (m.val_acc != null) figs.push(["Validation accuracy, fold 9", pct(m.val_acc)]);
    figs.push(["Sound classes", String(m.classes.length)]);
    $("#figures").replaceChildren(...figs.map(([k, v]) => {
      const d = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = k; dd.textContent = v; d.append(dt, dd); return d;
    }));

    if (m.per_class_f1) {
      const rows = Object.entries(m.per_class_f1).sort((a, b) => b[1] - a[1]);
      $("#f1").replaceChildren(...rows.map(([c, v]) => {
        const li = document.createElement("li"); li.className = "bar";
        li.innerHTML = '<span class="bar-name"></span><span class="bar-track"><span class="bar-fill"></span></span><span class="bar-val"></span>';
        li.querySelector(".bar-name").textContent = nice(c);
        li.querySelector(".bar-val").textContent = v.toFixed(2);
        li.querySelector(".bar-fill").style.transform = `scaleX(${v})`;
        return li;
      }));
    } else $("#f1").textContent = "Per-class scores are saved with the model file.";

    const cm = m.test_cm, t = $("#cm");
    if (cm) {
      const max = Math.max(...cm.flat());
      const head = document.createElement("thead"), hr = document.createElement("tr");
      hr.append(document.createElement("th"), ...m.classes.map((c) => { const th = document.createElement("th"); th.scope = "col"; th.textContent = nice(c); return th; }));
      head.append(hr);
      const body = document.createElement("tbody");
      cm.forEach((row, i) => {
        const tr = document.createElement("tr"), th = document.createElement("th");
        th.scope = "row"; th.textContent = nice(m.classes[i]); tr.append(th);
        row.forEach((n, j) => {
          const td = document.createElement("td"); td.textContent = n || "";
          td.style.background = `color-mix(in srgb, var(--accent) ${Math.round((n / max) * 85)}%, transparent)`;
          if (n / max > 0.45) td.style.color = "var(--accent-ink)";
          if (i === j) td.className = "diag";
          tr.append(td);
        });
        body.append(tr);
      });
      t.replaceChildren(head, body);
    } else t.closest(".model-grid > div").querySelector(".small").textContent = "The confusion table is saved with the model file.";
  }).catch(() => { $("#model-members").textContent = "Could not load the model card."; });
})();
