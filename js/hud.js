import { TUNING as T, SLIDERS, saveTuning, resetTuning } from './tuning.js';
import { wind, holdFor } from './ballistics.js';
import { clamp } from './util.js';
const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    for (const id of ['mask', 'ret', 'lens', 'left', 'right', 'range', 'holds', 'hu', 'hw', 'windA', 'windT', 'ammo', 'zoom', 'breath', 'breathF', 'state', 'health', 'healthF', 'feed', 'card', 'title', 'sub', 'stats', 'go', 'tune', 'hurt', 'flash', 'hint', 'score', 'alertT', 'keys', 'binoT']) this[id] = $(id);
    this.g = this.ret.getContext('2d'); this.showHolds = true; this.key = '';
  }
  reticle(ppm, zoom) { // first focal plane: one tick is one true mil at any zoom
    const d = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight, key = [W, H, d, ppm.toFixed(2)].join(); if (key === this.key) return; this.key = key;
    this.ret.width = W * d; this.ret.height = H * d; const g = this.g; g.setTransform(d, 0, 0, d, W / 2 * d, H / 2 * d); g.clearRect(-W / 2, -H / 2, W, H);
    const R = Math.min(W, H) * 0.47; g.strokeStyle = g.fillStyle = 'rgba(8,8,8,.92)';
    const line = (x0, y0, x1, y1, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const gap = 5, thick = Math.min(R * 0.72, ppm * 31); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { line(x * gap, y * gap, x * R, y * R, 1); line(x * thick, y * thick, x * R, y * R, 4); }
    g.beginPath(); g.arc(0, 0, 1.3, 0, 7); g.fillStyle = '#d3301c'; g.fill(); g.fillStyle = 'rgba(8,8,8,.92)';
    g.font = '600 10px ui-monospace,Menlo,monospace'; const step = ppm > 7 ? 1 : ppm > 3.2 ? 2 : 5, lab = ppm > 7 ? 5 : 10;
    for (let m = step; m * ppm < thick; m += step) { const big = m % lab === 0, l = big ? 7 : 3.5, p = m * ppm;
      line(-l, p, l, p, 1); line(p, -l, p, l, 1); line(-p, -l, -p, l, 1); if (m <= 10) line(-l * 0.7, -p, l * 0.7, -p, 1);
      if (big) { g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(m, 11, p); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(m, p, -9); g.fillText(m, -p, -9); } }
  }
  update(s, G) {
    const lens = s.lens, on = lens || (s.binos && s.zoom > 3); this.lens.style.opacity = on ? 1 : 0; this.lens.classList.toggle('bino', s.binos); this.ret.style.display = lens ? '' : 'none';
    document.body.classList.toggle('scoped', lens);
    if (lens) this.reticle(s.pxPerMil(), s.zoom);
    const k = Math.min(innerWidth, innerHeight) / 900; this.mask.style.transform = `translate(${s.maskX * k}px,${s.maskY * k}px)`;
    const r = G.range, yaw = s.yaw, cross = wind.vec.x * Math.cos(yaw) - wind.vec.z * Math.sin(yaw), along = -wind.vec.x * Math.sin(yaw) - wind.vec.z * Math.cos(yaw);
    this.range.textContent = r ? Math.round(r) : '----'; this.windT.textContent = wind.speed.toFixed(1); this.windA.style.transform = `rotate(${Math.atan2(cross, along)}rad)`;
    this.holds.style.display = this.showHolds && on ? '' : 'none';
    if (r) { const h = holdFor(r, cross); this.hu.textContent = `${h.up >= 0 ? 'UP' : 'DN'} ${Math.abs(h.up).toFixed(1)}`; this.hw.textContent = `${h.right >= 0 ? 'R' : 'L'} ${Math.abs(h.right).toFixed(1)}`; } else this.hu.textContent = this.hw.textContent = '--';
    const am = `${s.mag}|${s.reserve}|${s.reload > 0}`; if (am !== this.am) { this.am = am; this.ammo.innerHTML = Array.from({ length: T.magSize }, (_, i) => `<i class="${i < s.mag ? 'on' : ''}"></i>`).join('') + `<b>${s.reload > 0 ? 'RELOADING' : s.reserve}</b>`; }
    this.zoom.textContent = `${Math.round(s.zoom)}×`;
    this.breath.style.opacity = lens ? 1 : 0; this.breathF.style.transform = `scaleX(${clamp(s.breath, 0, 1)})`; this.breath.className = s.winded > 0.05 ? 'bad' : s.holding ? 'hold' : '';
    this.healthF.style.transform = `scaleX(${clamp(G.health / 100, 0, 1)})`; this.health.style.opacity = G.health < 100 ? 1 : 0.35; this.hurt.style.opacity = clamp((100 - G.health) / 100 * 0.8 + G.hurtT, 0, 1);
    this.state.textContent = G.alert ? (G.underFire ? 'TAKING FIRE' : 'ALERTED') : 'UNAWARE'; this.state.className = G.alert ? 'hot' : ''; this.alertT.textContent = G.alert && G.underFire && s.scoped ? 'Drop the scope to take cover' : '';
    this.score.textContent = G.stats.score; this.flash.style.opacity = G.flash;
    this.binoT.style.display = s.binos ? '' : 'none';
  }
  pop(text, pts, cls = '') { const e = document.createElement('div'); e.className = cls; e.textContent = pts ? `${text}  +${pts}` : text; this.feed.prepend(e); while (this.feed.children.length > 5) this.feed.lastChild.remove(); setTimeout(() => e.remove(), 2600); }
  note(t, ms = 4000) { this.hint.textContent = t; this.hint.style.opacity = 1; clearTimeout(this.nt); this.nt = setTimeout(() => (this.hint.style.opacity = 0), ms); }
  showCard(title, sub, go, stats, keys = true) {
    this.title.textContent = title; this.sub.textContent = sub; this.go.textContent = go; this.keys.style.display = keys ? '' : 'none'; this.stats.replaceChildren();
    if (stats) for (const [k, v] of stats) { const d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = v; s.textContent = k; d.append(b, s); this.stats.append(d); }
    this.card.hidden = false; this.go.focus({ preventScroll: true });
  }
  hideCard() { this.card.hidden = true; }
  buildTuning() {
    const box = $('sliders'), draw = () => { box.replaceChildren(); for (const [k, label, a, b, st] of SLIDERS) {
      const l = document.createElement('label'), n = document.createElement('span'), v = document.createElement('output'), i = document.createElement('input'); n.textContent = label; v.textContent = T[k]; i.id = 't-' + k; Object.assign(i, { type: 'range', min: a, max: b, step: st }); i.value = T[k];
      i.oninput = () => { T[k] = +i.value; v.textContent = T[k]; saveTuning(); }; l.append(n, v, i); box.append(l); } };
    draw(); $('tReset').onclick = () => { resetTuning(); draw(); };
    $('tCopy').onclick = (e) => { const t = JSON.stringify(saveTuning(), null, 1); const b = e.currentTarget; Promise.resolve(navigator.clipboard?.writeText(t)).then(() => (b.textContent = 'Copied')).catch(() => (b.textContent = t)); setTimeout(() => (b.textContent = 'Copy changes'), 4000); };
  }
}
