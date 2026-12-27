// Plays the game through real mouse / keyboard / touch events and reports what happened.
//   node tools/playtest.mjs [shoot|react|phone|soak|perf ...] [--url=http://localhost:5173] [--out=shots]
import { createRequire } from 'node:module'; import fs from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? d;
const URL_ = arg('url', 'http://localhost:5173/'), OUT = arg('out', 'playtest-shots'), which = process.argv.slice(2).filter((a) => !a.startsWith('--'));
fs.mkdirSync(OUT, { recursive: true });
const T0 = Date.now(), log = (n, ...a) => console.log(`[${n} ${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (n, ok, what) => { if (!ok) failed++; log(n, ok ? 'PASS' : 'FAIL', what); };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
async function open(n, ctx, q = '?res=0.2') {
  const c = await browser.newContext(ctx), p = await c.newPage(), errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(e.stack));
  const t = Date.now(); await p.goto(URL_ + q); await p.waitForFunction('window.__game && __game.renderer.info.render.frame > 1'); log(n, `loaded in ${Date.now() - t} ms`); p.errs = errs; return p;
}
// Logic runs at low internal resolution so software rendering keeps up; pictures are taken at full resolution.
const shot = async (p, f) => { await p.evaluate(() => { __game.setRes(1); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }); await p.screenshot({ path: `${OUT}/${f}.png` }); await p.evaluate(() => __game.setRes(0.2)); };
const state = (p) => p.evaluate(() => { const { G, me } = __game; return { mode: G.mode, health: G.health, alert: G.alert, stats: { ...G.stats }, trucks: G.trucks.map((t) => t.state), alive: G.men.filter((m) => m.alive).length, mag: me.mag, scoped: me.scoped, parts: __game.fx.count }; });

// Firing solution for a named target: returns pixels of mouse/finger travel still needed, and the error in mils.
const solve = (p, what, perPx) => p.evaluate(([what, perPx, lag]) => {
  const { G, me, camera, wind, THREE } = __game, T = TUNING, V = THREE.Vector3; let pos, vel = new V(), t, ok = true;
  const [kind, i] = what.split(':');
  if (kind === 'fuel' || kind.startsWith('gunner')) { t = G.trucks[+i]; ok = !t.dead; const side = t.group.worldToLocal(camera.position.clone()).x > 0 ? 1 : -1; pos = kind === 'fuel' ? t.body.localToWorld(new V(side, 0.86, -0.35)) : t.gunner.torso.localToWorld(new V(0, 0.4, 0)); vel.set(Math.sin(t.yaw), 0, Math.cos(t.yaw)).multiplyScalar(t.v); }
  else { t = G.men[+i]; ok = t.alive; pos = (kind === 'head' ? t.head : t.torso).localToWorld(new V(0, kind === 'head' ? 0.13 : 0.35, 0)); vel.set(Math.sin(t.yaw), 0, Math.cos(t.yaw)).multiplyScalar(t.v); }
  const d = pos.distanceTo(camera.position), tt = d / T.bulletSpeed; if (kind === 'miss') pos.x += 7;
  pos.addScaledVector(vel, tt + lag); pos.y += 0.5 * T.gravity * tt * tt; pos.addScaledVector(wind.vec, -0.5 * T.windDrift * tt * tt);
  const w = pos.sub(camera.position).normalize(), yaw = Math.atan2(-w.x, -w.z), pitch = Math.asin(w.y) - me.zero(), f = camera.getWorldDirection(new V()), cy = Math.atan2(-f.x, -f.z), cp = Math.asin(f.y), k = perPx / (me.scoped ? me.zoom : 1);
  return { dx: -(yaw - me.yaw) / k, dy: -(pitch - me.pitch) / k, err: Math.hypot(yaw - cy, pitch - cp) * 1000, d, ok, ready: me.canFire(), breath: me.breath, st: me.st, playing: G.mode === 'play', time: G.time };
}, [what, perPx, p.lag ?? 0.05]);

async function engage(p, what, { zoom = 2, tol = 0.9, move, fire, hold, perPx = 0.0021, onFire, tries = 90, track = false } = {}) {
  let held = false, s, fx = 0, fy = 0; // fx, fy: learned tracking speed, so the aim swings with a moving target instead of trailing it
  for (let i = 0; i < tries; i++) {
    s = await solve(p, what, perPx); if (!s.ok || !s.playing) break;
    if (track && Math.hypot(s.dx, s.dy) < 40) { fx += s.dx * 0.4; fy += s.dy * 0.4; } else fx = fy = 0;
    await move(s.dx + fx, s.dy + fy); const near = Math.hypot(s.dx, s.dy) * perPx * 1000 / 8 < 4;
    if (!held && near && s.ready && s.breath > 0.5) { await hold(true); held = true; } if (held && s.breath < 0.05) { await hold(false); held = false; }
    if (s.ready && s.err < tol && held) { await fire(); const at = await p.evaluate(() => __game.G.firedAt); if (at > s.time - 0.01) p.lag = at - s.time; /* lead the next shot by the measured input lag */ await onFire?.(); await hold(false); return s; }
  }
  if (held) await hold(false); return null;
}
function desktop(p) {
  let x = 640, y = 360; const W = p.viewportSize().width, H = p.viewportSize().height;
  return { track: true, move: async (dx, dy) => { const c = (v) => Math.max(-600, Math.min(600, v)); x += c(dx); y += c(dy); await p.mouse.move(x, y); }, fire: () => p.mouse.down().then(() => p.mouse.up()), hold: (on) => (on ? p.keyboard.down('Shift') : p.keyboard.up('Shift')) };
}
const begin = async (p) => { await p.click('#go'); await p.waitForFunction('__game.G.mode==="play"'); };
const scope = async (p, clicks = 0) => { await Promise.all([p.mouse.down({ button: 'right' }), p.mouse.up({ button: 'right' })]); /* a tap */ for (let i = 0; i < clicks; i++) await p.mouse.wheel(0, -100); await p.waitForFunction('__game.me.st===1'); };

const tests = {
  async shoot(n) { // scope, hold breath, lead a moving technical, hit the tank
    const p = await open(n, { viewport: { width: 1280, height: 720 } }), d = desktop(p); await begin(p); await sleep(600); await shot(p, '1-overwatch');
    await scope(p, 2); const h0 = await engage(p, 'head:3', { ...d, tol: 0.2 }); await p.waitForFunction((t) => __game.G.time > t + 1.2, await p.evaluate(() => __game.G.firedAt)); /* game time: the round needs 0.65 s to arrive */ const hs = (await state(p)).stats; check(n, hs.heads === 1 && hs.shots === 1, `headshot on a standing guard at ${h0?.d.toFixed(0)} m, first round`); await shot(p, '6-infantry'); await p.mouse.wheel(0, 100);
    let s0, hit = false;
    for (let a = 0; a < 5 && !hit; a++) {
      s0 = await engage(p, 'fuel:1', { ...d, onFire: () => shot(p, '2-recoil') }); if (!s0) continue; log(n, `fired at ${s0.d.toFixed(0)} m, aim error ${s0.err.toFixed(2)} mil`);
      for (let i = 0; i < 25 && !hit; i++) { hit = (await state(p)).trucks[1] === 'wreck'; await sleep(60); }
    }
    check(n, hit, 'moving technical destroyed by a led fuel-tank shot'); await shot(p, '3-fireball'); await sleep(900); await shot(p, '4-fireball-late');
    await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' }); await sleep(2000); await shot(p, '5-aftermath'); log(n, JSON.stringify(await state(p)));
    return p;
  },
  async react(n) { // miss on purpose, get shot, die, restart
    const p = await open(n, { viewport: { width: 960, height: 540 } }), d = desktop(p); await begin(p); await scope(p, 1);
    const s = await engage(p, 'miss:4', { ...d, tol: 3 }); check(n, !!s, 'deliberate miss fired'); await p.waitForFunction('__game.G.alert', null, { timeout: 15000 }).catch(() => {});
    const a = await state(p); check(n, a.alert && a.stats.hits === 0, 'near miss alerts enemies'); await sleep(1500); await shot(p, '7-reaction');
    await p.evaluate(() => { TUNING.enemyRampTime = 1; TUNING.enemyMaxHit = 0.9; TUNING.enemyDamage = 15; }); // speeds up dying, same code path
    let low = 100; for (let i = 0; i < 14 && low > 60 && (await state(p)).mode === 'play'; i++) { await engage(p, `gunnermiss:0`, { ...d, tries: 1 }).catch(() => {}); await p.evaluate(() => __game.G.trucks.forEach((t) => t.alert())); await sleep(500); low = (await state(p)).health; }
    check(n, low < 100, `gunners hit back (health ${low | 0})`); await shot(p, '8-under-fire'); await p.waitForFunction('__game.G.mode==="dead"', null, { timeout: 30000 }).catch(() => {});
    check(n, (await state(p)).mode === 'dead', 'death'); await shot(p, '9-dead'); await p.click('#go'); await sleep(500); const r = await state(p); check(n, r.mode === 'play' && r.health === 100 && r.stats.shots === 0 && r.trucks.every((t) => t === 'intact'), 'restart is clean');
    return p;
  },
  async phone(n) { // two thumbs: BREATH drags to aim, FIRE shoots
    const p = await open(n, { ...devices['Pixel 7 landscape'] }), c = await p.context().newCDPSession(p); const at = async (b) => { const r = await p.locator(`[data-btn=${b}]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    await p.tap('#go'); await p.waitForFunction('__game.G.mode==="play"'); const fin = new Map(), send = (type) => c.send('Input.dispatchTouchEvent', { type, touchPoints: [...fin].map(([id, [x, y]]) => ({ x, y, id })) });
    const spot = {}; for (const b of ['scope', 'zoom', 'breath', 'fire']) spot[b] = await at(b);
    const tap = async (b) => { fin.set(9, spot[b]); await send('touchStart'); fin.delete(9); await send('touchEnd'); };
    await shot(p, '10-phone'); await tap('scope'); await tap('zoom'); await sleep(500); const cen = [430, 150]; fin.set(1, cen.slice()); await send('touchStart'); let breath = false;
    const drag = async (id, dx, dy) => { const f = fin.get(id), cl = (v) => Math.max(-150, Math.min(150, v)); f[0] += cl(dx); f[1] += cl(dy); await send('touchMove'); };
    const io = { perPx: 0.0042, move: (x, y) => drag(breath ? 2 : 1, x, y), hold: async (o) => { if (o) { fin.delete(1); await send('touchEnd'); fin.set(2, spot.breath.slice()); await send('touchStart'); } else { fin.delete(2); await send('touchEnd'); fin.set(1, cen.slice()); await send('touchStart'); } breath = o; }, fire: () => tap('fire') };
    let hit = false; for (let a = 0; a < 6 && !hit; a++) { const s = await engage(p, 'fuel:0', { ...io, tol: 0.7 }); if (!s) continue; log(n, `fired at ${s.d.toFixed(0)} m, input lag ${p.lag?.toFixed(2)} s`); for (let i = 0; i < 25 && !hit; i++) { hit = (await state(p)).trucks[0] === 'wreck'; await sleep(60); } }
    check(n, hit, 'technical destroyed using touch only'); await shot(p, '11-phone-fireball');
    fin.clear(); await send('touchEnd'); await p.setViewportSize({ width: 412, height: 839 }); await sleep(500); await shot(p, '12-phone-portrait'); return p;
  },
  async soak(n) { // fast-forward the simulation (no input) and look for stuck, clipped or broken actors
    const p = await open(n, { viewport: { width: 640, height: 360 } }); await begin(p);
    const r = await p.evaluate(() => {
      const g = __game, { G } = g, out = { nan: 0, minGap: 1e9, stuck: [], hidden: 0, samples: 0, clip: 0 }, prev = []; TUNING.enemyDamage = 0;
      const t0 = performance.now(), run = (sec) => { for (let k = 0; k < sec; k++) { g.step(30);
        G.trucks.forEach((t, i) => { if (![...t.group.position].every(Number.isFinite)) out.nan++; if (!t.dead) for (const w of t.wheels) { const q = w.getWorldPosition(new g.THREE.Vector3()), h = q.y - g.heightAt(q.x, q.z); if (h < 0.05 || h > 0.95) out.clip++; }
          for (const o of G.trucks) if (o !== t) out.minGap = Math.min(out.minGap, o.center.distanceTo(t.center)); });
        G.men.forEach((m) => { if (!Number.isFinite(m.x + m.z)) out.nan++; });
        const T = G.trucks[0]; if (!T.dead) { out.samples++; const a = g.camera.position.clone(), b = T.center, n = 80; for (let i = 1; i < n; i++) { const q = a.clone().lerp(b, i / n); if (g.heightAt(q.x, q.z) > q.y) { out.hidden++; break; } } } } };
      run(175); out.lapped = G.trucks.every((t) => t.s > g.road.length); // a full lap
      g.explodeTruck(G.trucks[0]); const s = [G.trucks[1].s, G.trucks[2].s], w = G.trucks[0].s; run(25); out.passed = [G.trucks[1].s - w, G.trucks[2].s - w].map((v) => v | 0); out.lat = G.trucks.map((t) => +t.lat.toFixed(1)); out.wreckTilt = G.trucks[0].fly.rest;
      out.menStates = G.men.map((m) => m.state); run(40); out.calm = G.men.map((m) => m.state); const pos = G.men.map((m) => [m.x, m.z]); run(25); out.moved = G.men.map((m, i) => Math.hypot(m.x - pos[i][0], m.z - pos[i][1]).toFixed(1)); out.wave = G.wave; out.ms = (performance.now() - t0) | 0; return out; });
    log(n, JSON.stringify(r)); check(n, !r.nan, 'no NaN positions'); check(n, r.lapped, 'convoy completes laps'); check(n, r.passed.every((d) => d > 0), 'following trucks get past the wreck'); check(n, r.minGap > 3.5, `trucks never overlap (closest ${r.minGap.toFixed(1)} m)`); check(n, r.clip === 0, `wheels on the ground (${r.clip} bad samples)`); check(n, r.hidden / r.samples < 0.12, `lead truck in line of sight ${(100 - 100 * r.hidden / r.samples).toFixed(0)}% of the lap`); check(n, r.calm.every((s) => s === 'patrol'), 'infantry calm down');
    // does a shot aimed with the on-screen hold land where the crosshair says?
    const errs = await p.evaluate(() => { const g = __game, V = g.THREE.Vector3, out = [], hz = 1 / 60; g.bullets.list.length = 0;
      for (const d of [150, 250, 350, 450, 550]) { const h = g.holdFor(d, g.wind.vec.x), eye = new V(0, 5000, 0), tgt = new V(0, 5000, -d); // high above the terrain
        const pitch = h.up / 1000 + g.me.zero(), yaw = -h.right / 1000, dir = new V(-Math.sin(yaw), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize(); const w = g.wind.vec.clone(); g.wind.vec.z = 0;
        const b = g.bullets.fire(eye, dir); let q = b.pos.clone(); while (b.pos.z > -d) { q.copy(b.pos); g.bullets.update(hz / 20, [], () => {}); } q.lerp(b.pos, (q.z + d) / (q.z - b.pos.z)); out.push(+q.distanceTo(tgt).toFixed(3)); g.wind.vec.copy(w); g.bullets.list.length = 0; } return out; });
    check(n, errs.every((e) => e < 0.05), `HOLD readout is truthful: miss in metres at 150..550 m = ${errs.join(', ')}`);
    // close-ups
    await p.evaluate(() => (document.getElementById('hint').style.visibility = 'hidden')); const look = async (js, f) => { await p.evaluate((js) => { const g = __game, me = g.me, V = g.THREE.Vector3, q = eval(js), c = g.camera.position; me.scoped = true; me.zoomI = 2; me.sway = 0; TUNING.swayMils = 0; const d = new V(...q).sub(c); me.yaw = Math.atan2(-d.x, -d.z); me.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); g.step(12); }, js); await shot(p, f); };
    await p.setViewportSize({ width: 1280, height: 720 }); await look('g.G.trucks[0].center.toArray()', '13-wreck'); await look('(g.G.men[0].alive?g.G.men[0]:g.G.men[4]).center.toArray()', '14-infantry'); await look('g.G.trucks[1].center.toArray()', '15-truck'); await p.evaluate(() => { __game.me.setScope(false); __game.me.binos = true; __game.step(20); }); await shot(p, '16-binos'); return p;
  },
  async perf(n) { // software rendering here: CPU cost and draw counts are the portable numbers
    for (const [name, w, h] of [['desktop', 1280, 720], ['phone-size', 640, 360]]) {
      const p = await open(n, { viewport: { width: w, height: h } }, '?res=1'); await begin(p); const m = async (l) => { await sleep(2500); log(n, name, l, await p.evaluate(() => { const g = __game, i = g.renderer.info; return `fps ${g.perf.fps.toFixed(1)}, js ${g.perf.cpu.toFixed(2)} ms/frame, ${i.render.calls} draws, ${(i.render.triangles / 1000) | 0}k tris, ${g.fx.count} particles, ${i.programs.length} programs`; })); };
      await m('overwatch'); await scope(p, 1); await m('scoped'); await p.evaluate(() => __game.G.trucks.forEach((t) => t.ignite(0.1))); await m('3 explosions'); if (p.errs.length) { failed++; log(n, p.errs); } await p.context().close();
    }
  },
};
const names = which.length ? which : ['shoot', 'react', 'phone', 'soak', 'perf'];
for (const n of names) { try { const p = await tests[n](n); if (p) { check(n, !p.errs.length, `console errors: ${p.errs.length}`); if (p.errs.length) console.log(p.errs.slice(0, 5)); } } catch (e) { failed++; log(n, 'CRASH', e.stack.split('\n')[0]); } }
await browser.close(); process.exit(failed ? 1 : 0);
