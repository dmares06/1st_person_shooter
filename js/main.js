import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { clamp, damp, rand, smooth } from './util.js';
import { buildTerrain, heightAt, PLAYER_POS, road } from './terrain.js';
import { Bullets, traceSegment, wind, holdFor } from './ballistics.js';
import { Effects } from './effects.js';
import { Technical, burnt } from './vehicles.js';
import { Infantry } from './people.js';
import { Shooter, ZOOMS } from './scope.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { U, mats } from './materials.js';
import { buildSky } from './sky.js';
import { Post } from './post.js';
import { buildVillage, buildPerch, Tracks } from './props.js';
import { buildSoldier } from './soldier.js';

document.body.classList.add('loading', 'menu'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); // let the loading card paint first
const params = new URLSearchParams(location.search), canvas = document.getElementById('c'), coarse = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false; const low = coarse || params.has('low'), post = new Post(renderer, low);
const maxDpr = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2); let resScale = clamp(+params.get('res') || 1, 0.1, 1);
const resize = () => { renderer.setPixelRatio(maxDpr * resScale); renderer.setSize(innerWidth, innerHeight, false); post.size(canvas.width, canvas.height); };

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.05, 7000), HAZE = new THREE.Color(0xd9c4a2);
scene.fog = new THREE.FogExp2(HAZE, 0.0007);
const sunDir = new THREE.Vector3(-0.62, 0.5, 0.42).normalize();
const sky = buildSky(scene, sunDir);
{ const es = new THREE.Scene(); es.add(sky); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.02, 1, 7000).texture; scene.environmentIntensity = 0.4; scene.add(sky); }
scene.add(new THREE.HemisphereLight(0x9fb9dc, 0xb98a52, 1.15));
const sun = new THREE.DirectionalLight(0xffd59c, 4.6); sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); sun.shadow.bias = -0.00006; sun.shadow.normalBias = 0.25; scene.add(sun, sun.target);
buildTerrain(scene, low); const village = buildVillage(scene), perch = buildPerch(scene), tracks = new Tracks(scene);
Infantry.onStep = (x, z, dx, dz, v) => { tracks.put(tracks.foot, x, z, dx, dz, 0.16, 0.36); if (v > 3) fx.add({ x, y: heightAt(x, z) + 0.1, z, vy: 0.5, life: 0.9, s0: 0.12, s1: 0.6, a: 0.3, wind: 0.8 }); }; Technical.onTrack = (x, z, dx, dz, w, l) => tracks.put(tracks.tyre, x, z, dx, dz, w, l);

const fx = new Effects(scene, sunDir, HAZE), audio = new Audio(), hud = new Hud(), NAME = (() => { try { return localStorage.getItem('ridgeline.name') || 'HALE'; } catch { return 'HALE'; } })(), fine = low ? 0.66 : 0.9, me = new Shooter(scene, camera, NAME, fine * 0.8), bullets = new Bullets();
fx.onPop = (x, y, z) => audio.explosion(camera.position.distanceTo(new THREE.Vector3(x, y, z)), 0.35);

// the soldier standing on the ridge, for the start screen and Inspect
const hero = buildSoldier('stand', NAME, fine); hero.position.copy(PLAYER_POS); hero.position.z += 0.35; hero.rotation.y = Math.PI + 0.25; scene.add(hero);
// first-person layer: a gloved hand that works the bolt beside the scope
const vm = new THREE.Scene(), vcam = new THREE.PerspectiveCamera(50, 1, 0.01, 5), hand = me.model.arm.clone(), vbolt = me.model.rifle.clone(); vm.add(hand, vbolt, new THREE.HemisphereLight(0x8fa8c8, 0xa87c48, 0.55)); { const l = new THREE.DirectionalLight(0xffd59c, 1.7); l.position.set(-1.2, 1.5, 0.8); vm.add(l); } vm.traverse((o) => (o.castShadow = o.receiveShadow = false));
const ui = (id) => document.getElementById(id), nameIn = ui('name'); nameIn.value = NAME; nameIn.oninput = () => { const v = (nameIn.value.toUpperCase().replace(/[^\p{L}\p{N} .'-]/gu, '').trim() || 'HALE').slice(0, 12); hero.setName(v); me.model.setName(v); try { localStorage.setItem('ridgeline.name', v); } catch { /* ignore */ } };
const orbit = { a: 0.12, e: 0.06, d: 1.75, y: 1.36 }, pinch = new Map(); let pd = 0;
canvas.addEventListener('pointerdown', (e) => { if (G.mode === 'inspect') pinch.set(e.pointerId, [e.clientX, e.clientY]); }); addEventListener('pointerup', (e) => { pinch.delete(e.pointerId); pd = 0; }); addEventListener('pointercancel', (e) => { pinch.delete(e.pointerId); pd = 0; });
addEventListener('pointermove', (e) => { const p = pinch.get(e.pointerId); if (!p || G.mode !== 'inspect') return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (pinch.size === 2) { const [a, b] = [...pinch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) orbit.d = clamp(orbit.d * pd / d, 0.42, 3.4); pd = d; return; } orbit.a -= dx * 0.006; orbit.y = clamp(orbit.y + dy * 0.0022 * orbit.d, 0.15, 1.75); });
canvas.addEventListener('wheel', (e) => { if (G.mode === 'inspect') { e.preventDefault(); orbit.d = clamp(orbit.d * (e.deltaY > 0 ? 1.12 : 0.89), 0.42, 3.4); } }, { passive: false });
ui('inspect').onclick = () => { G.mode = 'inspect'; hud.hideCard(); ui('done').hidden = false; hud.note('', 1); }; ui('done').onclick = () => { ui('done').hidden = true; G.mode = 'start'; ui('card').hidden = false; }; addEventListener('keydown', (e) => { if (G.mode === 'inspect' && ['Escape', 'Enter'].includes(e.code)) ui('done').click(); });
function heroCamera(dt) {
  const ins = G.mode === 'inspect', w = innerWidth / innerHeight, t = G.time, a = ins ? orbit.a : 0.12 + Math.sin(t * 0.16) * 0.2, d = ins ? orbit.d : w > 1 ? 1.75 : 2.6, y = ins ? orbit.y : w > 1 ? 1.4 : 1.12, shift = ins || w < 1 ? 0 : -0.44; camera.aspect = w; camera.fov = 38; camera.near = 0.05; camera.updateProjectionMatrix();
  tmp.set(hero.position.x, hero.position.y + y, hero.position.z); const c = Math.cos(a), s2 = Math.sin(a); camera.position.set(tmp.x + s2 * d + c * shift, tmp.y + 0.1 * d, tmp.z + c * d - s2 * shift); camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.12); tmp2.set(tmp.x + c * shift, tmp.y, tmp.z - s2 * shift); camera.lookAt(tmp2); camera.updateMatrixWorld(); hero.animate(t, -1);
}

// wind flags double as range markers
const flags = [[-60, 190], [70, 150], [-10, 85], [130, 90], [-190, 20], [70, -20], [-60, -110], [170, -80], [-10, -190]].map(([x, z]) => {
  const y = heightAt(x, z), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 6), new THREE.MeshLambertMaterial({ color: 0x55504a })); pole.position.set(x, y + 3, z); pole.castShadow = true;
  const g = new THREE.PlaneGeometry(2.6, 1.1, 8, 1); g.translate(1.3, 0, 0); const f = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xa8351c, side: THREE.DoubleSide })); f.position.set(x, y + 5.3, z); scene.add(pole, f); return f;
});
function updateFlags(t) {
  const a = -Math.atan2(wind.vec.z, wind.vec.x), k = clamp(wind.speed / 5, 0, 1);
  flags.forEach((f, n) => { f.rotation.set(0, a, -(1 - k) * 1.15, 'YXZ'); const p = f.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 3 - t * (4 + wind.speed * 1.6) + n) * 0.13 * p.getX(i)); p.needsUpdate = true; f.geometry.computeVertexNormals(); });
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
function resume() { audio.unlock(); audio.pause(false); G.mode = 'play'; document.body.classList.remove('menu'); ui('card').classList.remove('hero'); hud.hideCard(); if (!input.touch) input.lock(); last = performance.now(); }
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
    else if (zone === 'torso' || (p.limp && !p.down) || p.down || p.role !== 'infantry') { killPerson(p, dir, 0, dist, [who, 100 + bonus]); audio.confirm(false); }
    else { p.wound(h.part.leg, G.men); score('WOUNDED', 25); audio.confirm(false); }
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
    const dir = me.fire(); bullets.fire(camera.position, dir); G.stats.shots++; G.firedAt = G.time; audio.shot(); audio.rollback(); me.shake = Math.max(me.shake, 0.35);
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
  camera.getWorldDirection(tmp); let r = 9; const menu = G.mode === 'start' || G.mode === 'inspect'; if (menu) r = 2.6; tmp2.copy(PLAYER_POS); if (menu) tmp2.y += 0.9;
  if (me.zoom > 2) { const d = G.range || 420; r = clamp(d * 1.35 / me.zoom, 30, 160); tmp2.copy(camera.position).addScaledVector(tmp, d); }
  r = r > 20 ? Math.ceil(r / 15) * 15 : r; const c = sun.shadow.camera; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 1300; c.updateProjectionMatrix(); sun.shadow.normalBias = r / 1100; }
  const step = 2 * r / sun.shadow.mapSize.x * 8; tmp2.set(Math.round(tmp2.x / step) * step, Math.round(tmp2.y / step) * step, Math.round(tmp2.z / step) * step);
  sun.target.position.copy(tmp2); sun.position.copy(tmp2).addScaledVector(sunDir, r < 20 ? 120 : 600);
}
let dogT = 6, gustT = 4, brT = 1, brI = false; me.onEject = () => perch.eject();
function world(dt) { // everything that lives whether or not you are playing
  U.wind.value.set(wind.vec.x, wind.vec.z); fx.camYaw = me.yaw; fx.ambient(dt, camera, me.zoom); perch.step(dt);
  for (const p of village.smokes) if (Math.random() < dt * 7) fx.add({ x: p.x, y: p.y, z: p.z, vy: 1.6, life: 2.6, s0: 0.12, s1: 1.1, a: 0.3, c: [0.25, 0.24, 0.23], drag: 0.6, lift: 0.3, wind: 1 });
  if ((dogT -= dt) < 0) { dogT = rand(9, 30); audio.dog(village.dog.distanceTo(camera.position)); } if ((gustT -= dt) < 0) { gustT = rand(5, 13); audio.gust(); } if (!me.holding && (brT -= dt) < 0) { brI = !brI; brT = me.winded > 0.1 ? 0.7 : brI ? 1.5 : 2.4; if (G.mode === 'play') audio.calmBreath(brI); }
}
function update(dt) {
  G.time += dt; G.stats.time += dt; wind.update(dt); updateFlags(G.time); world(dt);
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
  let e = 0; for (const t of G.trucks) if (!t.dead && t.v > 0.5) e += 0.02 * clamp(1 - t.center.distanceTo(camera.position) / 750, 0, 1) * (me.scoped ? 1.3 : 1); audio.ambient(wind.speed, e, me.zoom > 2 ? 0.006 : 0.003);
  if (G.trucks.every((t) => t.neutralised)) { if (!G.clearT) hud.note('Convoy stopped. New convoy and full ammo in 8 seconds.', 7500); if ((G.clearT += dt) > 8) { spawnWave(); me.reserve = T.reserveAmmo; } }
}

let last = performance.now(), acc = 0, frames = 0, slow = 0;
const perf = { fps: 0, cpu: 0 }; const fpsEl = document.getElementById('fps'); let cpuAcc = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = Math.min(0.05, Math.max(0, raw)), t0 = performance.now();
  if (G.mode === 'play') update(dt); else if (G.mode === 'start' || G.mode === 'dead' || G.mode === 'inspect') idle(dt);
  const menu = G.mode === 'start' || G.mode === 'inspect'; hero.visible = menu; if (menu) { me.model.visible = false; heroCamera(dt); } U.time.value += dt;
  if (G.mode !== 'pause') { fx.update(dt, camera); updateShadow(); sky.position.copy(camera.position); }
  hud.update(me, G); draw(dt);
  cpuAcc += performance.now() - t0; acc += raw; frames++;
  if (acc >= 0.5) { perf.fps = frames / acc; perf.cpu = cpuAcc / frames; if (fpsEl) fpsEl.textContent = `${Math.round(perf.fps)} fps`;
    // lower internal resolution if the GPU cannot keep up (?res=1 pins it, ?res=0.5 pins half)
    if (!params.has('res')) { slow = perf.fps < 42 && acc < 2 ? slow + 1 : 0; if (slow >= 3 && resScale > 0.55) { resScale *= 0.85; slow = 0; resize(); } else if (slow >= 3 && renderer.shadowMap.autoUpdate) { renderer.shadowMap.autoUpdate = false; slow = 0; } }
    acc = frames = cpuAcc = 0; }
}
const sp = new THREE.Vector3(); let halfShadow = false; // last resort on slow GPUs: refresh shadows every other frame
function draw(dt) {
  renderer.info.reset(); if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = (halfShadow = !halfShadow); sp.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
  post.render(scene, camera, dt, { scope: me.lens && G.mode !== 'start' ? 1 : 0, bino: me.binos && me.zoom > 3 ? 1 : 0, height: 46, ex: me.maskX / 900, ey: -me.maskY / 900, sx: sp.z < 1 ? sp.x * 0.5 + 0.5 : -9, sy: sp.y * 0.5 + 0.5 });
  const u = me.bolt > 0 ? 1 - me.bolt / T.boltTime : -1; if (me.lens && u > 0.3 && G.mode === 'play') { // hand in, handle up, back, forward, down, out
    const S = (a, b) => smooth(a, b, u), on = S(0.3, 0.46) * (1 - S(0.88, 1)), pull = S(0.52, 0.64) * (1 - S(0.72, 0.84)), up = S(0.45, 0.53) * (1 - S(0.83, 0.89)), wide = innerWidth > innerHeight * 1.25; const x = wide ? 0.325 : 0.09, y = wide ? -0.085 : -0.215;
    vcam.aspect = innerWidth / innerHeight; vcam.fov = wide ? 50 : 62; vcam.updateProjectionMatrix(); hand.position.set(x + 0.18 + (1 - on) * 0.24, y - 0.172 + up * 0.03 - (1 - on) * 0.3, -0.372 + pull * 0.085); hand.rotation.set(0, 0, -up * 0.12); vbolt.position.set(x - 0.055, y - 0.005, -0.62); vbolt.visible = false; 
    renderer.setRenderTarget(null); renderer.autoClear = false; renderer.clearDepth(); renderer.render(vm, vcam); renderer.autoClear = true; }
}
function idle(dt) { // the valley keeps moving behind the start and death cards
  G.time += dt; wind.update(dt); updateFlags(G.time); world(dt); for (const t of G.trucks) t.update(dt, G.trucks, fx, () => {}); for (const m of G.men) m.update(dt); G.incoming.length = 0; me.scoped = false; me.update(dt, audio);
}
if (!params.has('fps')) fpsEl.hidden = true;
addEventListener('resize', () => { resize(); hud.key = ''; }); resize(); wind.reset(); spawnWave(); me.reset(0.1, -0.15);
document.body.classList.remove('loading'); hud.showCard('Ridgeline', 'Three technicals, six infantry, one rifle. Stop the convoy.', 'Start', null);
{ // compile everything an explosion will need now, so the first one does not hitch
  const w = [new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), burnt), new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01).setAttribute('color', new THREE.BufferAttribute(new Float32Array(72), 3)), burnt)]; for (const m of w) { m.position.copy(PLAYER_POS); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; scene.add(m); }
  const hid = scene.children.filter((o) => o.isMesh && !o.visible); for (const o of hid) { o.visible = true; o.frustumCulled = false; }
  const on = []; scene.traverse((o) => { if (o.isInstancedMesh && o.count === 0) { o.count = 1; on.push(o); } }); post.render(scene, camera, 0, { scope: 0, bino: 0, height: 46, ex: 0, ey: 0, sx: -9, sy: -9 }); post.first = true; for (const o of on) o.count = 0; for (const o of hid) o.visible = false; scene.remove(...w);
}
window.__game = { scene, post, step: (n, dt = 1 / 30) => { for (let i = 0; i < n && G.mode === 'play'; i++) { update(dt); fx.update(dt, camera); } }, explodeTruck, holdFor, setRes: (v) => { resScale = v; resize(); }, G, me, bullets, fx, wind, camera, renderer, perf, road, heightAt, hud, start, get targets() { return targets; }, THREE };
requestAnimationFrame(frame);
