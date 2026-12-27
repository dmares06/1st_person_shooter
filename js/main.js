import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { clamp, damp, rand } from './util.js';
import { buildTerrain, heightAt, PLAYER_POS, road } from './terrain.js';
import { Bullets, traceSegment, wind, holdFor } from './ballistics.js';
import { Effects } from './effects.js';
import { Technical } from './vehicles.js';
import { Infantry } from './people.js';
import { Shooter, ZOOMS } from './scope.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Hud } from './hud.js';

const params = new URLSearchParams(location.search), canvas = document.getElementById('c'), coarse = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const maxDpr = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2); let resScale = clamp(+params.get('res') || 1, 0.1, 1);
const resize = () => { renderer.setPixelRatio(maxDpr * resScale); renderer.setSize(innerWidth, innerHeight, false); };

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.15, 6000), HAZE = new THREE.Color(0xd9c4a2);
scene.fog = new THREE.FogExp2(HAZE, 0.0007);
const sunDir = new THREE.Vector3(-0.62, 0.5, 0.42).normalize();
const sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { s: { value: sunDir } }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec3 d; uniform vec3 s; void main(){ vec3 n=normalize(d); float h=clamp(n.y,0.,1.); vec3 c=mix(vec3(.90,.83,.71),vec3(.36,.57,.80),pow(h,.45)); c+=vec3(.5,.35,.15)*pow(max(dot(n,s),0.),24.); gl_FragColor=vec4(c,1.); }' }));
scene.add(sky);
scene.add(new THREE.HemisphereLight(0xbfd4ee, 0xa07a4c, 1.5));
const sun = new THREE.DirectionalLight(0xffe2b4, 3.4); sun.castShadow = true; sun.shadow.mapSize.setScalar(coarse ? 1024 : 2048); sun.shadow.bias = -0.00006; sun.shadow.normalBias = 0.25; scene.add(sun, sun.target);
buildTerrain(scene);

const fx = new Effects(scene, sunDir, HAZE), audio = new Audio(), hud = new Hud(), me = new Shooter(scene, camera), bullets = new Bullets();
fx.onPop = (x, y, z) => audio.explosion(camera.position.distanceTo(new THREE.Vector3(x, y, z)), 0.35);

// wind flags double as range markers
const flags = [[-60, 190], [70, 150], [-10, 85], [130, 90], [-190, 20], [70, -20], [-60, -110], [170, -80], [-10, -190]].map(([x, z]) => {
  const y = heightAt(x, z), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 6), new THREE.MeshLambertMaterial({ color: 0x55504a })); pole.position.set(x, y + 3, z); pole.castShadow = true;
  const g = new THREE.PlaneGeometry(2.6, 1.1, 8, 1); g.translate(1.3, 0, 0); const f = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xc8401f, side: THREE.DoubleSide })); f.position.set(x, y + 5.3, z); scene.add(pole, f); return f;
});
function updateFlags(t) {
  const a = -Math.atan2(wind.vec.z, wind.vec.x), k = clamp(wind.speed / 5, 0, 1);
  flags.forEach((f, n) => { f.rotation.set(0, a, -(1 - k) * 1.15, 'YXZ'); const p = f.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 3 - t * (4 + wind.speed * 1.6) + n) * 0.13 * p.getX(i)); p.needsUpdate = true; });
}

const PATHS = [
  [[62, -44], [40, -36], [14, -40], [4, -62], [22, -58], [40, -58]], [[70, -48], [72, -74], [50, -80], [34, -80], [30, -60]],
  [[-136, -46], [-118, -44], [-112, -58], [-120, -76], [-140, -74], [-146, -58]], [[-120, -50]],
  [[104, 46], [80, 48], [60, 52], [82, 40]], [[-84, 30], [-110, 36], [-60, 30]],
];
const G = { mode: 'start', health: 100, hurtT: 0, lastHit: -99, exposure: 0, alert: false, underFire: 0, flash: 0, time: 0, range: 0, wave: 0, clearT: 0, stats: null, trucks: [], men: [], incoming: [] };
const newStats = () => ({ score: 0, shots: 0, hits: 0, kills: 0, heads: 0, trucks: 0, longest: 0, time: 0 });
G.stats = newStats();

function spawnWave() {
  for (const t of G.trucks) t.dispose(); for (const m of G.men) scene.remove(m.group);
  G.trucks = [150, 122, 94].map((s, i) => new Technical(scene, s, i)); G.men = PATHS.map((p) => new Infantry(scene, p)); G.clearT = 0; G.wave++;
  refreshTargets();
}
let targets = [];
const refreshTargets = () => { targets = [...G.trucks, ...G.men]; };

function start() { // also restart
  fx.clear(); bullets.list.length = G.incoming.length = 0; Object.assign(G, { health: 100, hurtT: 0, exposure: 0, underFire: 0, flash: 0, wave: 0, stats: newStats() });
  wind.reset(); spawnWave(); const c = G.trucks[1].center, dx = c.x + 25, dz = c.z - PLAYER_POS.z;
  me.reset(Math.atan2(-dx, -dz), Math.atan2(c.y - PLAYER_POS.y - 0.5, Math.hypot(dx, dz)));
  resume(); hud.note(input.touch ? 'Tap SCOPE. Hold BREATH and drag to aim. Tap FIRE.' : 'Right-click to scope. Hold Shift to steady. Click to fire. Lead the trucks.', 7000);
}
function resume() { audio.unlock(); audio.pause(false); G.mode = 'play'; hud.hideCard(); if (!input.touch) input.lock(); last = performance.now(); }
function stop(mode, ...card) { G.mode = mode; me.wantHold = false; me.binos = false; input.unlock(); hud.showCard(...card); }
const statRows = () => { const s = G.stats; return [['Score', s.score], ['Shots', s.shots], ['Accuracy', s.shots ? Math.round(s.hits / s.shots * 100) + '%' : '–'], ['Kills', s.kills], ['Headshots', s.heads], ['Trucks', s.trucks], ['Longest kill', s.longest ? Math.round(s.longest) + ' m' : '–']]; };
const pause = () => { if (G.mode !== 'play') return; audio.pause(true); stop('pause', 'Paused', 'Sliders apply immediately.', 'Resume', statRows()); document.getElementById('again').hidden = false; };

// ---------- consequences
function score(label, pts, cls) { G.stats.score += pts; hud.pop(label, pts, cls); }
function longest(d) { if (d > G.stats.longest + 1) { G.stats.longest = d; if (d > 250) hud.pop(`LONGEST KILL ${Math.round(d)}m`, 0, 'long'); } }
const alertNear = (p, r) => { for (const m of G.men) if (m.alive && m.center.distanceTo(p) < r) m.alert(); for (const t of G.trucks) if (!t.dead && t.center.distanceTo(p) < r + 6) t.alert(); };

function killPerson(p, dir, blast, dist, label) {
  if (!p.alive) return; if (p.role === 'infantry') p.die(dir, blast); else p.alive = false;
  G.stats.kills++; if (label) score(...label); if (dist) longest(dist); if (p.role === 'driver') p.truck.loseDriver();
}
function explodeTruck(t) {
  const at = t.center.clone(), d = at.distanceTo(camera.position), crew = [t.gunner, t.driver].filter((p) => p.alive).length; at.y -= 0.4;
  fx.explode(at, 1); audio.explosion(d); setTimer(d / T.soundSpeed, () => (me.shake = Math.min(1.25, me.shake + 1))); G.flash = Math.max(G.flash, me.scoped ? 0.3 : 0.12);
  t.wreck(); refreshTargets(); G.stats.trucks++; let multi = crew; G.stats.kills += crew; score('TECHNICAL DESTROYED', 200, 'big'); longest(t.hitDist || 0);
  for (const m of G.men) if (m.alive) { const v = m.group.position.clone().sub(at), l = Math.hypot(v.x, v.z); if (l < T.explosionRadius) { killPerson(m, v, 5 + 7 * (1 - l / T.explosionRadius)); score('BLAST KILL', 100); multi++; } }
  if (multi > 2) score(`MULTI-KILL ×${multi}`, multi * 50, 'big');
  for (const o of G.trucks) if (o !== t && !o.dead && o.center.distanceTo(at) < T.explosionRadius) { o.hitDist = t.hitDist; o.ignite(rand(0.6, 1.3)); hud.pop('CHAIN REACTION', 0, 'big'); }
  alertNear(at, 260);
}
const timers = []; const setTimer = (t, f) => timers.push({ t, f });

function onHit(h) {
  const { zone, point, dir, dist } = h, S = G.stats;
  if (zone === 'ground' || zone === 'wall') { fx.dust(point, zone === 'wall' ? 0.8 : 1); audio.impact(dist); alertNear(point, T.alertRadius); return; }
  S.hits++; const p = h.part.person, t = h.part.truck || p?.truck;
  if (p) {
    fx.hitPuff(point, dir);
    if (!p.alive) return; const who = p.role === 'gunner' ? 'GUNNER' : p.role === 'driver' ? 'DRIVER' : 'KILL', bonus = p.role === 'infantry' ? 0 : 50;
    if (zone === 'head') { S.heads++; killPerson(p, dir, 0, dist, ['HEADSHOT', 150 + bonus, 'big']); audio.confirm(true); }
    else if (zone === 'torso' || p.limp || p.role !== 'infantry') { killPerson(p, dir, 0, dist, [who, 100 + bonus]); audio.confirm(false); }
    else { p.wound(); score('WOUNDED', 25); audio.confirm(false); }
    alertNear(point, T.alertRadius * 0.8); return;
  }
  fx.sparks(point, 10); fx.dust(point, 0.5, 4); audio.impact(dist, true); t.hitDist = dist;
  if (!t.dead) {
    if (zone === 'tire') { const i = t.wheels.indexOf(h.part.mesh); if (!t.wheels[i].flat) { t.blowTire(i); fx.dust(point, 0.9, 8); score('TIRE', 50); } }
    else { if (t.state !== 'burning') { if (zone === 'fuel') score('FUEL TANK', 300, 'big'); else if (zone === 'engine') score('ENGINE', 200, 'big'); else hud.pop('BODY HIT'); } t.damage(zone); }
  }
  alertNear(point, T.alertRadius);
}

function enemyFire(truck, muzzle) {
  const d = muzzle.distanceTo(camera.position), up = me.scoped || me.st > 0.3, ramp = clamp(G.exposure / T.enemyRampTime, 0, 1), hit = up && Math.random() < T.enemyMaxHit * ramp;
  const to = new THREE.Vector3(PLAYER_POS.x, PLAYER_POS.y + 0.5, PLAYER_POS.z); if (!hit) { const s = 5.5 - 3.5 * ramp; to.x += rand(-1, 1) * s; to.y += rand(-0.9, 0.45) * s * 0.6; to.z -= rand(0.4, 5); }
  G.incoming.push({ from: muzzle, to, t: 0, T: d / 520, hit }); fx.glint(muzzle, 1.1, 2.5); fx.add({ x: muzzle.x, y: muzzle.y, z: muzzle.z, life: 0.07, s0: 0.7, s1: 1, heat: 2.4, cool: 2, fadeIn: 0, erode: 0 }); audio.enemyGun(d);
}
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
function updateIncoming(dt) {
  G.underFire = Math.max(0, G.underFire - dt);
  for (let i = G.incoming.length - 1; i >= 0; i--) {
    const b = G.incoming[i]; b.t += dt; const u = b.t / b.T; tmp.lerpVectors(b.from, b.to, Math.min(1, u)); tmp.y += Math.sin(Math.min(1, u) * Math.PI) * 1.5;
    for (let k = 0; k < 3; k++) { const p = tmp.clone().lerp(b.from, k * 0.008); fx.glint(p, Math.max(0.07, p.distanceTo(camera.position) * 0.0016) * (1 - k * 0.25), 1.6, 0.9 - k * 0.25); }
    if (u < 1) continue; G.incoming.splice(i, 1); G.underFire = 2.5; const exposed = me.scoped || me.st > 0.3;
    if (b.hit && exposed) { G.health -= T.enemyDamage; G.lastHit = G.time; G.hurtT = 0.45; me.shake = Math.min(1, me.shake + 0.55); audio.hurt(); if (G.health <= 0) return die(); }
    else { const y = heightAt(b.to.x, b.to.z); fx.dust({ x: b.to.x, y, z: b.to.z }, 0.32, 5); audio.snap(); me.shake = Math.min(0.7, me.shake + 0.16); }
  }
}
function die() { G.health = 0; G.stats.time = G.time; me.setScope(false); stop('dead', 'You were hit', 'Gunners zero in while you stay scoped. Shoot, drop the scope, move on.', 'Restart', statRows(), false); document.getElementById('again').hidden = true; }

// ---------- input
const on = {
  look: (x, y) => me.look(x, y), isScoped: () => me.scoped, scope: (v) => me.setScope(v), hold: (v) => (me.wantHold = v), zoom: (d) => me.zoomBy(d), zoomCycle: () => (me.zoomI = (me.zoomI + 1) % ZOOMS.length),
  binos: (v) => { if (!me.scoped) me.binos = v; }, reload: () => { if (me.startReload()) audio.bolt(0); }, mute: () => { audio.setMuted(!audio.muted); hud.note(audio.muted ? 'Sound off' : 'Sound on', 1200); }, holds: () => { hud.showHolds = !hud.showHolds; hud.note(`Hold readout ${hud.showHolds ? 'on' : 'off'}`, 1200); },
  pause, enter: () => hud.go.click(),
  fire() {
    if (!me.scoped) { if (!input.touch) me.setScope(true); else hud.note('Scope in first', 1200); return; }
    if (!me.canFire()) { if (me.mag <= 0 && me.bolt <= 0 && me.reload <= 0) { audio.dry(); if (!me.startReload()) hud.note('Out of ammo. A new convoy resupplies you.'); } return; }
    const dir = me.fire(); bullets.fire(camera.position, dir); G.stats.shots++; G.firedAt = G.time; audio.shot(); me.shake = Math.max(me.shake, 0.35);
    fx.muzzle(tmp.copy(camera.position).addScaledVector(dir, 3).add(tmp2.set(0, -0.12, 0)), dir);
  },
};
const input = new Input(canvas, on, () => G.mode === 'play');
hud.buildTuning(); hud.go.onclick = () => (G.mode === 'pause' ? resume() : start()); document.getElementById('again').onclick = start;

// ---------- frame
const rangeOrigin = new THREE.Vector3(); let rangeI = 0;
function rangefind() { // march the sight line until it meets terrain or a target
  camera.getWorldDirection(tmp); rangeOrigin.copy(camera.position).addScaledVector(tmp, 6); const a = rangeOrigin.clone(), b = a.clone();
  for (let d = 0; d < 1000; d += 25) { let s = 25; a.copy(rangeOrigin).addScaledVector(tmp, d); for (let k = 0; k < 5; k++) { b.copy(a).addScaledVector(tmp, s / 5); const h = traceSegment(a, b, targets, 0.15); if (h) return h.point.distanceTo(camera.position); a.copy(b); } }
  return 0;
}
function updateShadow() { // spend the whole shadow map on what you are looking at
  camera.getWorldDirection(tmp); let r = 330; tmp2.set(0, 6, -50);
  if (me.zoom > 2) { const d = G.range || 420; r = clamp(d * 1.5 / me.zoom, 45, 200); tmp2.copy(camera.position).addScaledVector(tmp, d); }
  r = Math.ceil(r / 15) * 15; const c = sun.shadow.camera; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 1300; c.updateProjectionMatrix(); sun.shadow.normalBias = r / 1100; }
  const step = 2 * r / sun.shadow.mapSize.x * 8; tmp2.set(Math.round(tmp2.x / step) * step, Math.round(tmp2.y / step) * step, Math.round(tmp2.z / step) * step);
  sun.target.position.copy(tmp2); sun.position.copy(tmp2).addScaledVector(sunDir, 600);
}
function update(dt) {
  G.time += dt; G.stats.time += dt; wind.update(dt); updateFlags(G.time);
  for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].f();
  for (const t of G.trucks) if (t.update(dt, G.trucks, fx, enemyFire) === 'explode') explodeTruck(t);
  for (const m of G.men) m.update(dt);
  G.alert = G.trucks.some((t) => !t.dead && t.alertT > 0) || G.men.some((m) => m.alive && m.state !== 'patrol');
  G.exposure = clamp(G.exposure + (me.scoped && G.underFire > 0 ? dt : -dt * 1.6), 0, T.enemyRampTime);
  scene.updateMatrixWorld();
  bullets.update(dt, targets, onHit);
  for (const b of bullets.list) { const d = b.pos.distanceTo(camera.position); if (d < 12) continue; fx.glint(b.pos, d * 0.0011, 2.2); fx.add({ x: b.pos.x, y: b.pos.y, z: b.pos.z, life: 0.45, s0: d * 0.0005, s1: d * 0.0012, a: 0.22, c: [1, 0.97, 0.9], drag: 3, wind: 1, erode: 0.2 }); }
  updateIncoming(dt); if (G.mode !== 'play') return;
  if (G.time - G.lastHit > T.regenDelay) G.health = Math.min(100, G.health + T.regenRate * dt);
  G.hurtT = Math.max(0, G.hurtT - dt * 1.4); G.flash = damp(G.flash, 0, 9, dt);
  me.update(dt, audio); if (rangeI++ % 5 === 0) G.range = rangefind();
  let e = 0; for (const t of G.trucks) if (!t.dead && t.v > 0.5) e += 0.02 * clamp(1 - t.center.distanceTo(camera.position) / 750, 0, 1) * (me.scoped ? 1.3 : 1); audio.ambient(wind.speed, e);
  if (G.trucks.every((t) => t.neutralised)) { if (!G.clearT) hud.note('Convoy stopped. New convoy and full ammo in 8 seconds.', 7500); if ((G.clearT += dt) > 8) { spawnWave(); me.reserve = T.reserveAmmo; } }
}

let last = performance.now(), acc = 0, frames = 0, slow = 0;
const perf = { fps: 0, cpu: 0 }; const fpsEl = document.getElementById('fps'); let cpuAcc = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = Math.min(0.05, Math.max(0, raw)), t0 = performance.now();
  if (G.mode === 'play') update(dt); else if (G.mode === 'start' || G.mode === 'dead') idle(dt);
  if (G.mode !== 'pause') { fx.update(dt, camera); updateShadow(); sky.position.copy(camera.position); }
  hud.update(me, G); renderer.render(scene, camera);
  cpuAcc += performance.now() - t0; acc += raw; frames++;
  if (acc >= 0.5) { perf.fps = frames / acc; perf.cpu = cpuAcc / frames; if (fpsEl) fpsEl.textContent = `${Math.round(perf.fps)} fps`;
    // lower internal resolution if the GPU cannot keep up (?res=1 pins it, ?res=0.5 pins half)
    if (!params.has('res')) { slow = perf.fps < 42 && acc < 2 ? slow + 1 : 0; if (slow >= 3 && resScale > 0.55) { resScale *= 0.85; slow = 0; resize(); } }
    acc = frames = cpuAcc = 0; }
}
function idle(dt) { // the valley keeps moving behind the start and death cards
  G.time += dt; wind.update(dt); updateFlags(G.time); for (const t of G.trucks) t.update(dt, G.trucks, fx, () => {}); for (const m of G.men) m.update(dt); G.incoming.length = 0; me.scoped = false; me.update(dt, audio);
}
if (!params.has('fps')) fpsEl.hidden = true;
addEventListener('resize', () => { resize(); hud.key = ''; }); resize(); wind.reset(); spawnWave(); me.reset(0.1, -0.15);
hud.showCard('Greybox range', 'Three technicals, six infantry, one rifle. Stop the convoy.', 'Start', null);
window.__game = { step: (n, dt = 1 / 30) => { for (let i = 0; i < n && G.mode === 'play'; i++) { update(dt); fx.update(dt, camera); } }, explodeTruck, holdFor, setRes: (v) => { resScale = v; resize(); }, G, me, bullets, fx, wind, camera, renderer, perf, road, heightAt, hud, start, get targets() { return targets; }, THREE };
requestAnimationFrame(frame);
