/* Audio helpers: microphone capture into a rolling 4 s buffer, WAV encoding, loudness. */
(function () {
  const WINDOW_S = 4;

  /** Encode mono Float32 samples as a 16-bit PCM WAV Blob. */
  function encodeWav(samples, sampleRate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, "data"); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  function rmsDb(samples) {
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    return 10 * Math.log10(sum / Math.max(1, samples.length) + 1e-12);
  }

  // A tiny AudioWorklet that forwards raw samples to the page.
  const WORKLET = `class Tap extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('tap',Tap)`;

  /**
   * Start the microphone. onLevel(0..1) fires every frame batch; onWindow(blob, db) fires every `everyMs`
   * with the latest 4 s as WAV. Returns { stop() }.
   */
  async function startMic({ onLevel, onWindow, everyMs = 1000 }) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = new AudioContext();
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" })));
    const src = ctx.createMediaStreamSource(stream);
    const tap = new AudioWorkletNode(ctx, "tap");
    const ring = new Float32Array(Math.round(ctx.sampleRate * WINDOW_S));
    let write = 0, filled = 0;

    tap.port.onmessage = ({ data }) => {
      for (let i = 0; i < data.length; i++) { ring[write] = data[i]; write = (write + 1) % ring.length; }
      filled = Math.min(ring.length, filled + data.length);
      const db = rmsDb(data);
      onLevel && onLevel(Math.max(0, Math.min(1, (db + 60) / 50)));
    };
    src.connect(tap);  // the tap does not output to speakers, so there is no feedback

    const timer = setInterval(() => {
      if (filled < ring.length / 4) return;                     // first answer after 1 s of sound
      const out = new Float32Array(ring.length);
      out.set(ring.subarray(write)); out.set(ring.subarray(0, write), ring.length - write);  // oldest first
      onWindow && onWindow(encodeWav(out, ctx.sampleRate), rmsDb(out));
    }, everyMs);

    return {
      stop() {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
      },
    };
  }

  /** Play a URL through an analyser so the plate can react. Returns a promise that resolves when playback ends. */
  function playWithLevel(url, onLevel) {
    const audio = new Audio(url);
    const ctx = new AudioContext();
    const an = ctx.createAnalyser(); an.fftSize = 1024;
    ctx.createMediaElementSource(audio).connect(an); an.connect(ctx.destination);
    const buf = new Float32Array(an.fftSize);
    let raf = 0;
    const tick = () => { an.getFloatTimeDomainData(buf); onLevel(Math.max(0, Math.min(1, (rmsDb(buf) + 60) / 50))); raf = requestAnimationFrame(tick); };
    return new Promise((resolve, reject) => {
      audio.onended = () => { cancelAnimationFrame(raf); ctx.close(); resolve(); };
      audio.onerror = () => { cancelAnimationFrame(raf); ctx.close(); reject(new Error("Could not play that clip.")); };
      audio.play().then(tick, reject);
    });
  }

  window.SoundAudio = { startMic, playWithLevel, encodeWav };
})();
