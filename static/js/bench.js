/* Test bench: streams one JSON line per clip from /api/bench/<set> and keeps the tallies live. */
(() => {
  const $ = (s) => document.querySelector(s);
  const nice = (s) => (s || "").replaceAll("_", " ");
  const pct = (p) => `${Math.round(p * 100)}%`;
  let ctrl = null;

  function row(name, k, n) {
    const li = document.createElement("li"); li.className = "bar";
    const a = document.createElement("span"); a.className = "bar-name"; a.textContent = nice(name);
    const t = document.createElement("span"); t.className = "bar-track";
    const f = document.createElement("span"); f.className = "bar-fill"; f.style.transform = `scaleX(${n ? k / n : 0})`; t.append(f);
    const v = document.createElement("span"); v.className = "bar-val"; v.textContent = `${k}/${n}`;
    li.append(a, t, v); return li;
  }

  function item(r, room) {
    const li = document.createElement("li"); li.className = "miss";
    const head = document.createElement("p");
    head.innerHTML = "<span></span> <span class='muted'></span>";
    head.children[0].textContent = r.label ? `${nice(r.label)} → ${nice(r.pred)}` : nice(r.pred);
    head.children[1].textContent = r.top.map((t) => `${nice(t.label)} ${pct(t.p)}`).join(", ");
    const file = document.createElement("p"); file.className = "muted small mono";
    file.textContent = r.file.split("/").pop() + (r.start != null ? ` @ ${r.start}s` : "");
    const audio = document.createElement("audio"); audio.controls = true; audio.preload = "none";
    audio.src = `/bench/clip/${r.file.split("/").map(encodeURIComponent).join("/")}?${r.start != null ? `start=${r.start}&` : ""}room=${room ? 1 : 0}`;
    li.append(head, file, audio); return li;
  }

  $("#bench-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (ctrl) { ctrl.abort(); return; }
    const set = new FormData(e.target).get("set"), room = $("#room").checked;
    const unknown = set === "unknown";
    const res = [], btn = $("#run");
    $("#per-class").replaceChildren(); $("#misses").replaceChildren();
    $("#score-name").textContent = unknown ? "Said “not sure”" : "Accuracy";
    $("#list-title").textContent = unknown ? "What it guessed" : "Mistakes";
    ctrl = new AbortController(); btn.textContent = "Stop";
    try {
      const resp = await fetch(`/api/bench/${set}?room=${room ? 1 : 0}`, { signal: ctrl.signal });
      const reader = resp.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n"); buf = lines.pop();
        for (const l of lines) if (l) add(JSON.parse(l), res, room, unknown);
      }
    } catch (err) { if (err.name !== "AbortError") $("#list-note").textContent = `Stopped: ${err.message}`; }
    ctrl = null; btn.textContent = "Run test";
  });

  function add(r, res, room, unknown) {
    res.push(r);
    const n = res.length, sure = res.filter((x) => x.sure).length;
    $("#done").textContent = n;
    $("#sure").textContent = pct(sure / n);
    $("#ms").textContent = `${Math.round(res.reduce((s, x) => s + x.ms, 0) / n)} ms`;
    $("#score").textContent = unknown ? pct((n - sure) / n) : pct(res.filter((x) => x.ok).length / n);
    const by = {};
    for (const x of res) {
      const k = unknown ? x.file.split("/")[2] : x.label;
      by[k] = by[k] || [0, 0]; by[k][1]++; if (unknown ? !x.sure : x.ok) by[k][0]++;
    }
    $("#per-class").replaceChildren(...Object.keys(by).sort().map((k) => row(k, ...by[k])));
    if (unknown || !r.ok) $("#misses").prepend(item(r, room));
  }
})();
