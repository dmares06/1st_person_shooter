import { TUNING as T } from './tuning.js';
import { rand, clamp } from './util.js';

// All sound is synthesised here. Nothing plays until unlock() is called from a user gesture.
export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.beatT = 0; this.pulse = 0; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), sr = c.sampleRate;
    this.noise = c.createBuffer(1, sr * 2, sr); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; this.master.connect(comp).connect(c.destination);
    // valley echo: a few discrete slaps off the far wall over a diffuse tail
    const ir = c.createBuffer(2, sr * 3.4, sr);
    for (let ch = 0; ch < 2; ch++) { const b = ir.getChannelData(ch); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.exp(-i / sr * 1.9) * 0.16;
      for (const [t, a] of [[0.31, 0.9], [0.58, 0.55], [0.94, 0.45], [1.5, 0.28], [2.1, 0.14]]) { const o = (t + ch * 0.017) * sr | 0; for (let i = 0; i < sr * 0.12 && o + i < b.length; i++) b[o + i] += (Math.random() * 2 - 1) * a * Math.exp(-i / sr * 32); } }
    this.echo = c.createConvolver(); this.echo.buffer = ir; const eg = c.createGain(), lp = c.createBiquadFilter(); eg.gain.value = 0.5; lp.frequency.value = 1500; this.echo.connect(lp).connect(eg).connect(this.master);
    // wind bed
    const w = c.createBufferSource(); w.buffer = this.noise; w.loop = true; w.playbackRate.value = 0.5; this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.Q.value = 0.8; this.windF.frequency.value = 350; this.windG = c.createGain(); this.windG.gain.value = 0.03; w.connect(this.windF).connect(this.windG).connect(this.master); w.start();
    // convoy engines: one low drone, level set each frame
    this.engG = c.createGain(); this.engG.gain.value = 0; const ef = c.createBiquadFilter(); ef.frequency.value = 190; ef.connect(this.engG).connect(this.master); this.genG = c.createGain(); this.genG.gain.value = 0; const gf = c.createBiquadFilter(); gf.frequency.value = 260; gf.connect(this.genG).connect(this.master); for (const f of [50, 100.6, 149]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(gf); o.start(); }
    this.engO = [47, 71.5].map((f) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(ef); o.start(); return o; });
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.value = m ? 0 : 0.8; }
  pause(p) { if (this.ctx) p ? this.ctx.suspend() : this.ctx.resume(); }

  burst({ at = 0, dur = 0.3, gain = 1, type = 'lowpass', f0 = 4000, f1 = 300, q = 0.7, echo = 0, attack = 0.001 }) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.master); if (echo) { const e = c.createGain(); e.gain.value = echo; g.connect(e).connect(this.echo); } s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone({ at = 0, dur = 0.2, gain = 0.5, f0 = 200, f1 = 60, type = 'sine', echo = 0 }) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.master); if (echo) { const e = c.createGain(); e.gain.value = echo; g.connect(e).connect(this.echo); } o.start(t); o.stop(t + dur + 0.05);
  }
  shot() {
    this.burst({ dur: 0.05, gain: 1.3, type: 'highpass', f0: 2500, f1: 900, echo: 0.6 }); this.burst({ dur: 0.34, gain: 1.2, f0: 5200, f1: 160, echo: 1.3 }); this.tone({ dur: 0.24, gain: 1.1, f0: 170, f1: 38 });
  }
  // the report coming back off the far mountains, seconds later
  rollback() { for (const [at, g, f] of [[1.7, 0.2, 900], [2.6, 0.13, 640], [3.9, 0.1, 480], [5.4, 0.055, 330]]) this.burst({ at, dur: 1.5 + at * 0.3, gain: g, f0: f, f1: 90, attack: 0.18, echo: 0.5 }); }
  dog(dist) { const n = 1 + (Math.random() * 3 | 0), g = clamp(0.09 - dist / 9000, 0.015, 0.09); for (let i = 0; i < n; i++) { const at = i * rand(0.34, 0.46); this.tone({ at, dur: 0.13, gain: g, f0: 620, f1: 330, type: 'sawtooth', echo: 0.7 }); this.burst({ at, dur: 0.1, gain: g * 0.8, type: 'bandpass', f0: 1100, f1: 600, q: 2, echo: 0.7 }); } }
  gust() { this.burst({ dur: rand(2.5, 5), gain: 0.07, type: 'bandpass', f0: rand(260, 420), f1: rand(180, 700), q: 1.1, attack: 1.2 }); this.burst({ at: 0.4, dur: 2.4, gain: 0.018, type: 'highpass', f0: 3800, f1: 5200, attack: 0.9 }); } // gust, then sand hissing past
  calmBreath(inn) { this.burst({ dur: inn ? 1.1 : 1.5, gain: 0.016, type: 'bandpass', f0: inn ? 700 : 950, f1: inn ? 1150 : 420, q: 1.2, attack: 0.45 }); }
  bolt(i) { for (const [a, f] of i ? [[0, 2100], [0.07, 3300]] : [[0, 2800], [0.09, 1700]]) this.burst({ at: a, dur: 0.045, gain: 0.32, type: 'bandpass', f0: f, f1: f * 0.7, q: 5 }); }
  dry() { this.burst({ dur: 0.03, gain: 0.25, type: 'bandpass', f0: 3000, f1: 2500, q: 6 }); }
  breath(inn) { this.burst({ dur: inn ? 0.5 : 0.8, gain: 0.07, type: 'bandpass', f0: inn ? 900 : 1300, f1: inn ? 1700 : 500, q: 1.4, attack: 0.15 }); }
  beat(dt, period, vol) { // heartbeat; also returns the pulse used to nudge the reticle
    this.pulse *= Math.exp(-14 * dt); if ((this.beatT -= dt) <= 0) { this.beatT = period; this.pulse = 1; this.tone({ dur: 0.13, gain: 0.75 * vol, f0: 72, f1: 40 }); this.tone({ at: 0.17, dur: 0.12, gain: 0.5 * vol, f0: 62, f1: 36 }); } return this.pulse;
  }
  impact(dist, metal) { const at = dist / T.soundSpeed, g = clamp(1 - dist / 900, 0.15, 1); if (metal) { this.tone({ at, dur: 0.3, gain: 0.16 * g, f0: 1900, f1: 1250, type: 'triangle' }); this.burst({ at, dur: 0.06, gain: 0.35 * g, type: 'bandpass', f0: 2600, f1: 1800, q: 2 }); } else this.burst({ at, dur: 0.11, gain: 0.3 * g, f0: 1300, f1: 250 }); }
  confirm(head) { this.tone({ dur: 0.07, gain: 0.13, f0: head ? 1500 : 1050, f1: head ? 1480 : 1000, type: 'triangle' }); if (head) this.tone({ at: 0.08, dur: 0.1, gain: 0.13, f0: 2000, f1: 1980, type: 'triangle' }); }
  explosion(dist, k = 1) {
    const at = dist / T.soundSpeed; this.tone({ at, dur: 1.5 * k, gain: 1.5 * k, f0: 95, f1: 22, echo: 0.5 }); this.burst({ at, dur: 1.9 * k, gain: 1.3 * k, f0: 1700, f1: 60, echo: 0.9, attack: 0.006 }); this.burst({ at, dur: 0.12, gain: 0.7 * k, f0: 6000, f1: 700 });
    for (let i = 0; i < 9 * k; i++) this.burst({ at: at + rand(0.25, 1.8), dur: rand(0.03, 0.09), gain: rand(0.05, 0.2) * k, type: 'bandpass', f0: rand(700, 2600), f1: 500, q: 1.5 });
  }
  enemyGun(dist) { this.burst({ at: dist / T.soundSpeed, dur: 0.13, gain: 0.26, f0: 1500, f1: 140, echo: 0.35 }); }
  snap() { this.burst({ dur: 0.05, gain: 0.45, type: 'highpass', f0: 4200, f1: 1800 }); this.burst({ at: 0.02, dur: 0.16, gain: 0.35, f0: 1100, f1: 180 }); }
  hurt() { this.tone({ dur: 0.22, gain: 0.8, f0: 130, f1: 45 }); this.burst({ dur: 0.16, gain: 0.5, f0: 700, f1: 120 }); }
  ambient(windSpeed, engine, gen = 0) { if (!this.ctx) return; const t = this.ctx.currentTime; this.windG.gain.setTargetAtTime(0.018 + windSpeed * 0.009, t, 0.6); this.windF.frequency.setTargetAtTime(240 + windSpeed * 55, t, 0.6); this.engG.gain.setTargetAtTime(engine, t, 0.2); this.genG.gain.setTargetAtTime(gen, t, 0.3); }
}
