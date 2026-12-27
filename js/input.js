import { TUNING as T } from './tuning.js';

// Turns mouse/keyboard/touch into calls on `on`: look, scope, fire, hold, zoom, reload, binos, pause, mute.
export class Input {
  constructor(canvas, on, active) {
    this.canvas = canvas; this.locked = false; this.touch = false; let downAt = 0, wasScoped = false;
    const lock = () => { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* frame refuses lock: plain mouse movement still aims */ } };
    this.lock = lock; this.unlock = () => { if (document.pointerLockElement) { this.quiet = true; document.exitPointerLock(); } };
    document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (!l && this.locked && !this.quiet && active()) on.pause(); this.quiet = false; this.locked = l; });
    addEventListener('mousemove', (e) => { if (active() && !this.touch) on.look(e.movementX * 0.0021 * T.mouseSens, e.movementY * 0.0021 * T.mouseSens); });
    canvas.addEventListener('mousedown', (e) => {
      if (!active() || this.touch) return; e.preventDefault(); if (!this.locked) lock();
      if (e.button === 0) on.fire(); if (e.button === 2) { downAt = performance.now(); wasScoped = on.isScoped(); on.scope(true); } // tap toggles, hold holds
    });
    addEventListener('mouseup', (e) => { if (e.button === 2 && active() && !this.touch && (wasScoped || performance.now() - downAt > 300)) on.scope(false); });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (active()) { e.preventDefault(); on.zoom(e.deltaY < 0 ? 1 : -1); } }, { passive: false });
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' && e.code !== 'Escape') return; if (e.code === 'KeyM' && !e.repeat) on.mute(); if (e.code === 'KeyH' && !e.repeat) on.holds();
      if (!active()) { if (e.code === 'Enter' && e.target.tagName !== 'BUTTON') on.enter(); return; }
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return;
      if (e.code.startsWith('Shift')) on.hold(true); else if (e.code === 'KeyR') on.reload(); else if (e.code === 'Space' || e.code === 'Tab') on.binos(true); else if (e.code === 'Escape') on.pause(); else if (e.code === 'KeyF') on.scope(!on.isScoped());
    });
    addEventListener('keyup', (e) => { if (e.code.startsWith('Shift')) on.hold(false); if (e.code === 'Space' || e.code === 'Tab') on.binos(false); });
    addEventListener('blur', () => { on.hold(false); on.binos(false); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && active()) on.pause(); });

    // touch: drag anywhere to aim. Dragging that starts on BREATH also aims, so one thumb steadies and aims while the other fires.
    const pts = new Map(); let pinch = 0;
    const move = (e) => {
      const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (!active()) return;
      const free = [...pts.values()].filter((q) => !q.btn);
      if (free.length === 2 && !p.btn) { const d = Math.hypot(free[0].x - free[1].x, free[0].y - free[1].y); if (pinch && Math.abs(d - pinch) > 45) { on.zoom(d > pinch ? 1 : -1); pinch = d; } if (!pinch) pinch = d; return; }
      if (p.btn === 'fire') return; on.look(dx * 0.0042 * T.touchSens, dy * 0.0042 * T.touchSens);
    };
    const up = (e) => { const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); if (p.btn === 'breath') on.hold(false); if (p.btn === 'binos') on.binos(false); if (pts.size < 2) pinch = 0; };
    const down = (btn) => (e) => {
      if (e.pointerType === 'mouse') return; if (!this.touch) { this.touch = true; document.body.classList.add('touch'); } if (!active()) return; e.preventDefault();
      try { e.target.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ } pts.set(e.pointerId, { x: e.clientX, y: e.clientY, btn });
      if (btn === 'fire') on.fire(); if (btn === 'scope') on.scope(!on.isScoped()); if (btn === 'breath') on.hold(true); if (btn === 'zoom') on.zoomCycle(); if (btn === 'reload') on.reload(); if (btn === 'binos') on.binos(true); if (btn === 'pause') on.pause();
    };
    canvas.addEventListener('pointerdown', down(null)); document.querySelectorAll('[data-btn]').forEach((b) => b.addEventListener('pointerdown', down(b.dataset.btn)));
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    if (matchMedia('(pointer: coarse)').matches) { this.touch = true; document.body.classList.add('touch'); }
  }
}
