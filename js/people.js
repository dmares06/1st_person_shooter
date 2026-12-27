import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { rand, damp, wrapAngle, clamp } from './util.js';
import { Kit } from './geo.js';
import { mats } from './materials.js';
import { heightAt, BLOCKS, PLAYER_POS } from './terrain.js';

const box = new THREE.BoxGeometry(1, 1, 1), hidden = new THREE.MeshBasicMaterial();
// Hit volumes are invisible boxes; what you see is separate, merged geometry.
export function hitBox(parent, w, h, d, x, y, z) { const m = new THREE.Mesh(box, hidden); m.visible = false; m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m); return m; }
export function part(mesh, zone, grow = 0) {
  const s = mesh.scale, g = grow + T.hitPadding; return { mesh, zone, pad: 0, half: new THREE.Vector3(0.5 + g / s.x, 0.5 + g / s.y, 0.5 + g / s.z) };
}

const LEG = 0.46, SKIN = '#7a4e33', LOOK = [
  { top: '#8b7a5c', pants: '#6b5c43', vest: '#3f3d2c', wrap: '#7d2e24', wrap2: '#c9b48e' }, { top: '#4f5a4a', pants: '#75664b', vest: '#5a4630', wrap: '#b9a684', wrap2: '#4a3a2a' },
  { top: '#a89878', pants: '#4a4238', vest: '#33362c', wrap: '#2b2f36', wrap2: '#8f8a7c' }, { top: '#5e4c3a', pants: '#8a7a5c', vest: '#46482f', wrap: '#5b6b52', wrap2: '#cbbd9a' }], cache = [];
function kits(v) {
  if (cache[v]) return cache[v]; const c = LOOK[v], o = {}, K = (f) => { const k = new Kit(); f(k); return k.build(); };
  o.torso = K((k) => {
    k.ball(c.top, 0.44, 0.34, 0.27, 0, 0.45, 0); k.ball(c.top, 0.39, 0.42, 0.26, 0, 0.26, 0.005); k.ball(c.pants, 0.36, 0.26, 0.27, 0, 0, 0); k.limb(c.top, [-0.19, 0.53, 0], [0.19, 0.53, 0], 0.085, 0.085); k.rod(c.top, [0, 0.16, 0], [0, -0.16, 0], 0.175, 0.225, 14); k.rod(SKIN, [0, 0.55, -0.01], [0, 0.7, 0.01], 0.056, 0.052);
    k.rb(c.vest, 0.35, 0.3, 0.05, 0, 0.35, 0.125, -0.06, 0, 0, 0.02); k.rb(c.vest, 0.34, 0.32, 0.04, 0, 0.36, -0.125, 0, 0, 0, 0.02); for (const s of [-1, 1]) { k.rod(c.vest, [s * 0.12, 0.48, 0.12], [s * 0.115, 0.58, 0], 0.024); k.rod(c.vest, [s * 0.115, 0.58, 0], [s * 0.12, 0.48, -0.12], 0.024); k.rb(c.vest, 0.05, 0.09, 0.2, s * 0.19, 0.26, 0, 0, 0, 0, 0.015); }
    for (let i = 0; i < 4; i++) { k.rb(c.vest, 0.076, 0.16, 0.05, -0.125 + i * 0.083, 0.26, 0.17, -0.05, 0, 0, 0.014); k.rb('#221f1a', 0.05, 0.03, 0.03, -0.125 + i * 0.083, 0.35, 0.165, 0, 0, 0, 0.005); } k.rod('#3a2c1c', [-0.2, 0.06, 0], [0.2, 0.06, 0], 0.02); k.rb('#6a5738', 0.11, 0.13, 0.07, -0.2, -0.02, -0.02, 0, 0, 0, 0.02);
    k.ball(c.wrap, 0.27, 0.13, 0.25, 0, 0.6, 0.015); k.ball(c.wrap2, 0.25, 0.09, 0.27, 0, 0.565, 0.03, 0.2); k.rod(c.wrap, [0.05, 0.58, 0.12], [0.09, 0.38, 0.17], 0.05, 0.02);
  });
  o.head = K((k) => {
    k.ball(SKIN, 0.158, 0.22, 0.19, 0, 0.13, 0.005); k.ball(SKIN, 0.12, 0.12, 0.13, 0, 0.055, 0.025); k.rod(SKIN, [0, 0.155, 0.095], [0, 0.115, 0.118], 0.011, 0.017, 7); for (const s of [-1, 1]) { k.ball('#1a0f09', 0.03, 0.013, 0.012, s * 0.034, 0.15, 0.093); k.ball('#1a0f09', 0.045, 0.011, 0.012, s * 0.034, 0.169, 0.094); k.ball(SKIN, 0.02, 0.05, 0.035, s * 0.08, 0.125, 0); }
    k.ball('#1c120c', 0.135, 0.1, 0.12, 0, 0.055, 0.04); k.ball('#1c120c', 0.075, 0.02, 0.03, 0, 0.097, 0.1); k.ball('#6e4030', 0.045, 0.012, 0.015, 0, 0.08, 0.108);
    if (v === 2) { k.ball('#4b4a33', 0.24, 0.2, 0.27, 0, 0.19, -0.005); k.rod('#3b3a29', [0, 0.175, 0], [0, 0.19, 0], 0.135, 0.125, 16); }
    else { k.ball(c.wrap, 0.215, 0.19, 0.235, 0, 0.205, -0.015); for (let i = 0; i < 4; i++) k.geo(new THREE.TorusGeometry(0.093, 0.022, 7, 18), i & 1 ? c.wrap2 : c.wrap, k.xf(0, 0.185 + i * 0.022, -0.005, 1, 1.14, 1, Math.PI / 2 + (i - 1.5) * 0.14, (i - 1.5) * 0.13, 0)); k.rod(c.wrap, [0.03, 0.2, -0.1], [0.05, -0.08, -0.15], 0.045, 0.03, 8); }
  });
  o.armU = K((k) => { k.limb(c.top, [0, 0, 0], [0, -0.28, 0], 0.075, 0.06); k.ball(c.top, 0.15, 0.09, 0.15, 0, -0.17, 0.005); });
  o.armF = K((k) => { k.limb(c.top, [0, 0, 0], [0, -0.17, 0], 0.057, 0.048); k.rod(SKIN, [0, -0.17, 0], [0, -0.26, 0], 0.034, 0.028); k.rb(SKIN, 0.045, 0.075, 0.075, 0, -0.29, 0.005, 0, 0, 0, 0.018); for (let i = 0; i < 4; i++) k.limb(SKIN, [0.004, -0.32, -0.024 + i * 0.019], [-0.022, -0.355, -0.022 + i * 0.018], 0.0095, 0.008, 5); k.limb(SKIN, [0, -0.28, 0.04], [-0.02, -0.325, 0.052], 0.011, 0.009, 5); });
  o.thigh = K((k) => { k.limb(c.pants, [0, 0, 0], [0, -LEG, 0], 0.105, 0.078, 11); k.ball(c.pants, 0.215, 0.16, 0.215, 0, -0.17, 0); k.rb(c.pants, 0.05, 0.16, 0.13, 0, -0.27, -0.06, 0, 0, 0, 0.02); });
  o.shin = K((k) => { k.limb(c.pants, [0, 0, 0], [0, -0.3, 0], 0.08, 0.066, 11); k.ball(c.pants, 0.17, 0.1, 0.17, 0, -0.29, 0); k.ball(c.pants, 0.165, 0.07, 0.165, 0, -0.21, 0); const B = v & 1 ? '#3d2b1b' : '#2a2520'; k.rod(B, [0, -0.29, 0], [0, -0.42, 0], 0.058, 0.055); k.ball(B, 0.11, 0.11, 0.2, 0, -0.41, 0.05); k.ball(B, 0.1, 0.075, 0.13, 0, -0.425, 0.125); k.rb('#171310', 0.1, 0.025, 0.29, 0, -LEG + 0.012, 0.055, 0, 0, 0, 0.01); });
  o.gun = K((k) => { const W = '#6a3e1f', B = '#1d1c1b'; k.rb(B, 0.038, 0.062, 0.25, 0, 0, 0, 0, 0, 0, 0.008); k.rb(W, 0.034, 0.075, 0.22, 0, -0.02, -0.24, -0.1, 0, 0, 0.012); k.rb(W, 0.044, 0.046, 0.17, 0, 0.002, 0.21, 0, 0, 0, 0.012); k.rod(B, [0, 0.01, 0.28], [0, 0.01, 0.53], 0.0085); k.rod(B, [0, 0.036, 0.1], [0, 0.036, 0.33], 0.011); k.rod(B, [0, 0.01, 0.45], [0, 0.055, 0.45], 0.006); k.rb(W, 0.028, 0.08, 0.035, 0, -0.065, -0.085, 0.35, 0, 0, 0.008); for (let i = 0; i < 4; i++) k.rb('#5a3a1f', 0.026, 0.05, 0.052, 0, -0.055 - i * 0.034, 0.055 + i * i * 0.006, -0.12 * i, 0, 0, 0.006); k.rod('#4b3a24', [0, -0.03, -0.3], [0.02, -0.13, 0.02], 0.006); k.rod('#4b3a24', [0.02, -0.13, 0.02], [0, -0.01, 0.28], 0.006); });
  return (cache[v] = o);
}
// Solve shoulder and elbow angles that put a hand on a point (torso space). Runs once per grip.
const solved = {};
function reach(key, side, target, out = 0.25) {
  if (solved[key]) return solved[key]; const v = new THREE.Vector3(), e = new THREE.Euler(), t = new THREE.Vector3(...target);
  const cost = ([x, z, f, k]) => { v.set(0, -0.31, 0).applyEuler(e.set(f, 0, k)); v.y -= 0.28; v.applyEuler(e.set(x, 0, z)); v.x += side * 0.225; v.y += 0.53; return v.distanceTo(t) + 0.004 * Math.abs(k) + 0.004 * Math.abs(z - side * out) + (f > -0.05 ? 1 : 0) + (f < -2.5 ? 1 : 0); };
  let b = [-0.6, side * out, -1.2, 0], c = cost(b), s = 0.6; for (let i = 0; i < 2500; i++) { const n = b.map((q) => q + (Math.random() - 0.5) * s), d = cost(n); if (d < c) { b = n; c = d; } s = 0.02 + 0.6 * (1 - i / 2500); } return (solved[key] = b);
}
const onGun = (() => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.1, -0.75, 0.25)).setPosition(0.05, 0.24, 0.3); return (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m).toArray(); })();
let serial = 0;
export class Person {
  // role: infantry | gunner | driver. Local +z is forward, origin at the feet.
  constructor(role) {
    this.role = role; this.alive = true; this.center = new THREE.Vector3(); this.radius = 1.6; const G = kits(serial++ % LOOK.length), vis = (geo, par, m = mats.cloth) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
    const g = this.group = new THREE.Group(), tilt = this.tilt = new THREE.Group(), hips = this.hips = new THREE.Group(); g.scale.setScalar(0.97 + Math.random() * 0.07);
    g.add(tilt); tilt.add(hips); hips.position.y = LEG * 2; const torso = this.torso = new THREE.Group(); hips.add(torso); vis(G.torso, torso); const chest = hitBox(torso, 0.42, 0.6, 0.29, 0, 0.3, 0.01);
    this.head = new THREE.Group(); this.head.position.y = 0.66; torso.add(this.head); vis(G.head, this.head); const face = hitBox(this.head, 0.2, 0.29, 0.23, 0, 0.15, 0);
    this.arms = [-1, 1].map((s) => { const a = new THREE.Group(); a.position.set(s * 0.225, 0.53, 0); torso.add(a); vis(G.armU, a); a.m = hitBox(a, 0.13, 0.3, 0.13, 0, -0.14, 0); a.fore = new THREE.Group(); a.fore.position.y = -0.28; a.add(a.fore); vis(G.armF, a.fore).scale.x = s; a.m2 = hitBox(a.fore, 0.11, 0.33, 0.11, 0, -0.15, 0); return a; });
    this.legs = [-1, 1].map((s) => { const t = new THREE.Group(); t.position.x = s * 0.105; hips.add(t); vis(G.thigh, t); t.m = hitBox(t, 0.18, LEG, 0.19, 0, -LEG / 2, 0); t.knee = new THREE.Group(); t.knee.position.y = -LEG; t.add(t.knee); vis(G.shin, t.knee); t.m2 = hitBox(t.knee, 0.15, LEG, 0.18, 0, -LEG / 2, 0.02); return t; });
    if (role === 'infantry') { this.gun = vis(G.gun, torso, mats.worn); this.gun.position.set(0.05, 0.24, 0.3); this.gun.rotation.set(0.1, -0.75, 0.25); }
    this.parts = [part(face, 'head', 0.01), part(chest, 'torso', 0.02), ...this.arms.flatMap((a) => [part(a.m, 'limb'), part(a.m2, 'limb')]), ...this.legs.flatMap((l) => [l.m, l.m2].map((m) => ({ ...part(m, 'limb'), leg: true })))];
    for (const p of this.parts) p.person = this;
    this.phase = rand(0, 6); this.fall = null; this.crouch = 0; this.limp = 0; this.act = null; this.actT = 0; this.aw = 0; this.lie = 0; this.down = false; this.pose(0, 0);
    if (role === 'driver') { this.legs.forEach((l) => (l.visible = false)); this.parts.forEach((p) => { if (p.leg) p.off = true; }); }
  }

  // Leg swing is driven by distance covered, so feet track the ground.
  pose(dt, speed) {
    const run = speed > 3, stride = run ? 2.7 : 1.45;
    this.phase += speed * dt / stride * 6.283;
    const amp = clamp(speed, 0, 1) * Math.asin(Math.min(0.85, stride / 4 / (LEG * 2))) * (this.limp ? 0.6 : 1), c = this.crouch;
    this.legs.forEach((l, i) => {
      const ph = this.phase + i * Math.PI, sw = -amp * Math.sin(ph) * (this.limp && i ? 0.35 : 1);
      l.rotation.x = sw * (1 - c) - c * (i ? 1.5 : 0.35); l.knee.rotation.x = amp * 1.7 * Math.max(0, Math.cos(ph)) * (1 - c) + c * (i ? 1.5 : 1.9);
    });
    const drop = LEG * 2 * (1 - Math.cos(amp * Math.abs(Math.sin(this.phase)))) * 0.85;
    this.hips.position.y = LEG * 2 - drop * (1 - c) - c * 0.42;
    this.torso.rotation.x = (run ? 0.28 : 0.04) * clamp(speed, 0, 1) + c * 0.3; this.torso.rotation.z = this.limp ? Math.sin(this.phase) * 0.14 : 0;
    this.head.rotation.x = -this.torso.rotation.x * 0.8;
    this.head.rotation.y = this.look ? this.look : 0; const A = this.arms, set = (a, x, y, z, e, ez = 0) => { a.rotation.set(x, y, z); a.fore.rotation.set(e, 0, ez); };
    if (this.role === 'gunner') { for (const i of [0, 1]) { const s = i ? 1 : -1, r = reach('mg' + i, s, [s * 0.075, 0.09, 0.36]); set(A[i], r[0], 0, r[1], r[2], r[3]); } return; }
    if (this.role === 'driver') { set(A[0], -0.7, 0, 0.1, -0.9); set(A[1], -0.7, 0, -0.1, -0.9); return; }
    // both hands on the rifle, with one arm free to gesture
    const gr = reach('grip', 1, onGun(0.02, -0.06, -0.09)), fo = reach('fore', -1, onGun(0, -0.03, 0.2)); set(A[1], gr[0], 0, gr[1], gr[2], gr[3]); set(A[0], fo[0], 0, fo[1], fo[2], fo[3]); if (speed > 0.2) { const w = Math.sin(this.phase) * 0.06 * Math.min(speed, 4); this.torso.rotation.y = w; this.arms[0].rotation.x += w * 0.6; this.arms[1].rotation.x -= w * 0.6; } else this.torso.rotation.y = 0;
    this.aw = damp(this.aw, this.act ? 1 : 0, 6, dt || 1); if (this.act) this.last = this.act; const k = this.aw, a = A[0]; if (k > 0.01) { const t = (this.actT += dt), P = { shade: (() => { const r = reach('brow', -1, [-0.05, 0.875, 0.16], 0.9); return [r[0], 0, r[1], r[2], r[3]]; })(), point: [-1.45 + Math.sin(t * 2.4) * 0.09, 0, 0.35, -0.12, 0], wave: [-2.55, 0, 0.35 + Math.sin(t * 5) * 0.28, -0.55, 0], smoke: [-0.75 - 0.5 * Math.max(0, Math.sin(t * 0.9)), 0, 0.25, -1.75, 0.4], scratch: [-1.7, 0, 0.9, -2.05 + Math.sin(t * 13) * 0.06, 0.4], wounded: [-0.6 + Math.sin(t * 1.9) * 0.2, 0, 0.5, -1.2, 0.4], haul: [-0.5, 0, 0.1, -0.25, 0] }[this.last]; const L = (u, v) => u + (v - u) * k; a.rotation.set(L(a.rotation.x, P[0]), 0, L(a.rotation.z, P[2])); a.fore.rotation.set(L(a.fore.rotation.x, P[3]), 0, L(a.fore.rotation.z, P[4])); if (this.last === 'haul') { A[1].rotation.set(L(A[1].rotation.x, -0.5), 0, L(A[1].rotation.z, -0.1)); A[1].fore.rotation.x = L(A[1].fore.rotation.x, -0.25); this.torso.rotation.x = L(this.torso.rotation.x, 0.75); } if (this.last === 'shade') this.head.rotation.x -= 0.06 * k; }
    this.lie = damp(this.lie, this.down ? 1 : 0, 4, dt); if (this.lie > 0.01) { const l = this.lie; this.tilt.rotation.x = -1.45 * l; this.tilt.position.set(0, -0.01 * l, 0.85 * l); this.torso.rotation.x += 0.5 * l; this.legs[0].rotation.x -= 0.6 * l; this.legs[0].knee.rotation.x += (1.1 + Math.sin(this.phase + (this.actT || 0)) * 0.12) * l; this.head.rotation.x += 0.3 * l; }
  }

  // Ragdoll-lite: topple like a pendulum along the push; blasts add a ballistic arc first.
  die(dir, blast = 0) {
    if (!this.alive) return; this.alive = false; if (this.down) { this.fall = { done: true }; this.head.rotation.set(0.1, 0.7, 0); this.arms.forEach((a, i) => { a.rotation.set(0.1, 0, i ? -1.1 : 1.1); a.fore.rotation.set(-0.3, 0, 0); }); return; }
    const p = this.group.getWorldPosition(new THREE.Vector3()), l = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / l, dz = dir.z / l, yaw = this.group.rotation.y;
    const local = new THREE.Vector3(dx, 0, dz).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    const slope = Math.atan2(heightAt(p.x + dx * 1.5, p.z + dz * 1.5) - heightAt(p.x, p.z), 1.5);
    this.fall = { axis: new THREE.Vector3(local.z, 0, -local.x), a: 0.04, w: 1.1 + Math.random() * 0.8 + blast * 0.3, end: Math.PI / 2 - slope, buckle: Math.random() * 0.7, vy: blast, vx: dx * blast * 0.8, vz: dz * blast * 0.8, air: blast > 0, flail: rand(-1, 1) };
  }
  updateFall(dt) {
    const f = this.fall; if (!f || f.done) return;
    f.w += Math.sin(f.a + 0.1) * 8.5 * dt; f.a = Math.min(f.end, f.a + f.w * dt);
    const u = f.a / f.end, g = this.group;
    if (f.air) { f.vy -= 12 * dt; g.position.x += f.vx * dt; g.position.z += f.vz * dt; g.position.y += f.vy * dt; const y = heightAt(g.position.x, g.position.z); if (g.position.y < y) { g.position.y = y; f.air = false; } }
    this.tilt.quaternion.setFromAxisAngle(f.axis, f.a); this.tilt.position.y = 0.13 * u;
    this.legs[0].knee.rotation.x = f.buckle * u * 1.4; this.legs[0].rotation.x = -f.buckle * u; this.legs[1].rotation.x = 0.2 * u;
    this.arms.forEach((a, i) => { const s = i ? -1 : 1; a.rotation.set(-0.42 * (1 - u) + (f.flail * s - 0.4) * u * 1.3, 0, s * (0.3 + 0.75 * u)); a.fore.rotation.x = -1.15 * (1 - u) - 0.35 * u; });
    this.head.rotation.x = 0.35 * u * f.flail;
    if (u >= 1 && !f.air) f.done = true;
  }
}

// ---------- infantry AI (stage 1: patrol -> alerted -> calm)
export class Infantry extends Person {
  constructor(scene, path, speed = 1.35) {
    super('infantry'); this.path = path; this.i = 0; this.walk = speed; this.state = 'patrol'; this.pause = rand(0, 2); this.alertT = 0; this.v = 0; this.yaw = rand(0, 6);
    this.x = path[0][0]; this.z = path[0][1]; scene.add(this.group); this.place();
  }
  place() { this.group.position.set(this.x, heightAt(this.x, this.z), this.z); this.group.rotation.y = this.yaw; this.center.copy(this.group.position).y += 0.95; }
  alert() {
    if (!this.alive) return; const fresh = this.state === 'patrol'; this.alertT = T.alertTime * rand(0.8, 1.2);
    this.act = null; this.look = 0; if (!fresh) return; this.state = 'react'; this.pause = rand(0.15, 0.6);
    // nearest block, on the side hidden from the ridge
    let best = null, bd = 60;
    for (const b of BLOCKS) { const d = Math.hypot(b.x - this.x, b.z - this.z); if (d < bd) { bd = d; best = b; } }
    if (best) { const dx = best.x - PLAYER_POS.x, dz = best.z - PLAYER_POS.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, side = rand(-1, 1) * best.w * 0.25, c = Math.cos(best.rot), s = Math.sin(best.rot);
      let o = 0, x, z; do { o += 0.2; x = best.x + ux * o - uz * side; z = best.z + uz * o + ux * side; } // walk out of the (rotated) block
      while (Math.abs((x - best.x) * c - (z - best.z) * s) < best.w / 2 + 0.6 && Math.abs((x - best.x) * s + (z - best.z) * c) < best.d / 2 + 0.6);
      this.cover = [x, z]; }
    else { const a = rand(0, 6.28); this.cover = [this.x + Math.cos(a) * 18, this.z + Math.sin(a) * 18]; }
  }
  wound(leg, mates) {
    this.limp = 1; this.alert(); if (!leg) return; // hit in the leg: goes down, and a comrade may come for them
    this.down = true; this.state = 'down'; this.act = 'wounded'; let best = null, bd = 60; for (const m of mates) if (m !== this && m.alive && !m.down && !m.buddy) { const d = Math.hypot(m.x - this.x, m.z - this.z); if (d < bd) { bd = d; best = m; } }
    if (best) { best.alert(); best.buddy = this; best.state = 'rescue'; best.pause = 1; }
  }
  update(dt) {
    if (!this.alive) { this.updateFall(dt); this.center.copy(this.group.position).y += 0.3; return; }
    let target = null, sp = 0, back = false; this.pause -= dt;
    if (this.buddy && (!this.buddy.alive || !['rescue', 'drag'].includes(this.state))) { this.buddy = null; this.act = null; if (this.state !== 'patrol') { this.state = 'run'; this.pause = 15; } }
    if (this.state === 'rescue') { target = [this.buddy.x, this.buddy.z]; sp = this.pause > 0 ? 0 : 5.2; if (Math.hypot(target[0] - this.x, target[1] - this.z) < 1.3) { this.state = 'drag'; this.act = 'haul'; this.actT = 0; this.pause = 40; this.cover = this.buddy.cover || this.cover; } }
    if (this.state === 'drag') { const b = this.buddy; target = this.cover; sp = 0.95; back = true; const dx = b.x - this.x, dz = b.z - this.z, l = Math.hypot(dx, dz) || 1; if (l > 1) { b.x = this.x + dx / l; b.z = this.z + dz / l; b.yaw = Math.atan2(dx, dz); } if (Math.hypot(target[0] - this.x, target[1] - this.z) < 0.7 || this.pause <= 0) { this.state = 'hide'; this.act = this.buddy = null; this.pause = 3; } }
    if (this.state === 'down') { this.pose(dt, 0); this.actT += dt; this.place(); this.center.y -= 0.65; return; }
    if (this.state === 'patrol') {
      const p = this.path[this.i];
      if (this.pause <= 0) { target = p; sp = this.walk; }
      if (Math.hypot(p[0] - this.x, p[1] - this.z) < 0.6) { this.i = (this.i + 1) % this.path.length; if (this.path.length > 1) this.pause = Math.random() < 0.55 ? rand(2, 6) : 0; else this.pause = 1; }
      if (this.pause > 0 && this.v < 0.1) { if ((this.actN = (this.actN ?? rand(0, 3)) - dt) < 0) { this.act = this.act ? null : ['shade', 'point', 'smoke', 'scratch', 'wave', 'shade'][(Math.random() * 6) | 0]; this.actT = 0; this.actN = this.act ? rand(2.5, 5) : rand(0.6, 3); this.look = this.act === 'shade' ? rand(-0.7, 0.7) : this.act ? 0 : rand(-0.5, 0.5); } } else if (this.act) this.act = null; if (this.path.length > 1 && this.v > 0.2) this.look = 0;
    } else if (this.state === 'react') { if (this.pause <= 0) { this.state = 'run'; this.pause = this.limp ? 45 : 15; } }
    else if (this.state === 'run') { target = this.cover; sp = 5.6; if (Math.hypot(target[0] - this.x, target[1] - this.z) < 0.7 || this.pause <= 0) { this.state = 'hide'; this.pause = rand(2, 5); target = null; } }
    else if (this.state === 'hide') { this.peek = this.pause < 0; if (this.pause < -1.6) this.pause = rand(2, 5); if ((this.alertT -= dt) < 0) { this.state = 'patrol'; this.pause = 0.5; } }
    if (this.limp && !back) sp *= 0.33;
    if (!target) sp = 0;
    this.v = damp(this.v, sp, 6, dt); if (this.v < 0.05) this.v = 0;
    let want = this.yaw;
    if (target) want = Math.atan2(target[0] - this.x, target[1] - this.z) + (back ? Math.PI : 0);
    else if (this.state === 'hide' || this.state === 'react') want = Math.atan2(PLAYER_POS.x - this.x, PLAYER_POS.z - this.z);
    this.yaw += clamp(wrapAngle(want - this.yaw), -6 * dt, 6 * dt);
    if (this.v) {
      const dir = back ? -1 : 1; this.x += Math.sin(this.yaw) * this.v * dt * dir; this.z += Math.cos(this.yaw) * this.v * dt * dir;
      for (const b of BLOCKS) { // slide around blocks
        const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = this.x - b.x, dz = this.z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c, ox = b.w / 2 + 0.4 - Math.abs(lx), oz = b.d / 2 + 0.4 - Math.abs(lz);
        if (ox > 0 && oz > 0) { let nx = lx, nz = lz; if (ox < oz) { nx += Math.sign(lx) * ox; nz += 2.5 * dt * (Math.sign(lz) || 1); } else { nz += Math.sign(lz) * oz; nx += 2.5 * dt * (Math.sign(lx) || 1); } this.x = b.x + nx * c + nz * s; this.z = b.z - nx * s + nz * c; }
      }
    }
    this.crouch = damp(this.crouch, (this.state === 'hide' && !this.peek) || this.state === 'react' ? 1 : 0, 7, dt);
    const st = Math.floor(this.phase / Math.PI + 0.5); this.pose(dt, this.v); this.place(); if (this.v > 0.3 && st !== this.st) { this.st = st; const s = st & 1 ? 0.105 : -0.105, sx = Math.sin(this.yaw), cz = Math.cos(this.yaw); Infantry.onStep?.(this.x + cz * s, this.z - sx * s, sx, cz, this.v); }
  }
}
