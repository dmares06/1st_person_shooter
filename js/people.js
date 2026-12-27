import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { rand, damp, wrapAngle, clamp } from './util.js';
import { heightAt, BLOCKS, PLAYER_POS } from './terrain.js';

const box = new THREE.BoxGeometry(1, 1, 1);
const mats = {
  skin: new THREE.MeshLambertMaterial({ color: 0x9a6a48 }), cloth: new THREE.MeshLambertMaterial({ color: 0x4b4a38 }),
  vest: new THREE.MeshLambertMaterial({ color: 0x33362c }), wrap: new THREE.MeshLambertMaterial({ color: 0x8c2f24 }),
  gun: new THREE.MeshLambertMaterial({ color: 0x1f1f1f }),
};
export function addBox(parent, mat, w, h, d, x, y, z) {
  const m = new THREE.Mesh(box, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
const HALF = new THREE.Vector3(0.5, 0.5, 0.5);
// Boxes are unit cubes scaled by the mesh, so padding (metres) becomes a larger half-extent.
export function part(mesh, zone, grow = 0) {
  const s = mesh.scale; return { mesh, zone, pad: 0, half: new THREE.Vector3(HALF.x + (grow + T.hitPadding) / s.x, HALF.y + (grow + T.hitPadding) / s.y, HALF.z + (grow + T.hitPadding) / s.z) };
}

const LEG = 0.46;
export class Person {
  // role: infantry | gunner | driver. Local +z is forward, origin at the feet.
  constructor(role) {
    this.role = role; this.alive = true; this.center = new THREE.Vector3(); this.radius = 1.4;
    const g = this.group = new THREE.Group(), tilt = this.tilt = new THREE.Group(), hips = this.hips = new THREE.Group();
    g.add(tilt); tilt.add(hips); hips.position.y = LEG * 2;
    const torso = this.torso = new THREE.Group(); hips.add(torso);
    const chest = addBox(torso, mats.vest, 0.46, 0.6, 0.28, 0, 0.33, 0);
    this.head = new THREE.Group(); this.head.position.y = 0.66; torso.add(this.head);
    const face = addBox(this.head, mats.skin, 0.2, 0.25, 0.22, 0, 0.13, 0), wrap = addBox(this.head, mats.wrap, 0.25, 0.14, 0.27, 0, 0.22, 0);
    this.arms = [-1, 1].map((s) => { const a = new THREE.Group(); a.position.set(s * 0.29, 0.56, 0); torso.add(a); a.m = addBox(a, mats.cloth, 0.13, 0.58, 0.14, 0, -0.26, 0); return a; });
    this.legs = [-1, 1].map((s) => {
      const t = new THREE.Group(); t.position.x = s * 0.12; hips.add(t); t.m = addBox(t, mats.cloth, 0.17, LEG, 0.19, 0, -LEG / 2, 0);
      t.knee = new THREE.Group(); t.knee.position.y = -LEG; t.add(t.knee); t.m2 = addBox(t.knee, mats.cloth, 0.14, LEG, 0.16, 0, -LEG / 2, 0); addBox(t.knee, mats.gun, 0.14, 0.09, 0.28, 0, -LEG + 0.04, 0.05); return t;
    });
    if (role === 'infantry') this.gun = addBox(torso, mats.gun, 0.06, 0.1, 0.85, 0.08, 0.3, 0.25);
    this.parts = [part(face, 'head', 0.02), part(wrap, 'head', 0.02), part(chest, 'torso', 0.02), ...this.arms.map((a) => part(a.m, 'limb')), ...this.legs.flatMap((l) => [part(l.m, 'limb'), part(l.m2, 'limb')])];
    for (const p of this.parts) p.person = this;
    this.phase = rand(0, 6); this.fall = null; this.crouch = 0; this.limp = 0;
    this.pose(0, 0);
    if (role === 'driver') { this.legs.forEach((l) => (l.visible = false)); this.parts.forEach((p) => { if (p.mesh.parent.parent !== torso && p.zone === 'limb') p.off = true; }); }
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
    if (this.role === 'infantry') { this.arms[1].rotation.set(-0.75, 0, -0.25); this.arms[0].rotation.set(-1.05, 0, 0.55); }
    else { this.arms[0].rotation.set(-1.25, 0, 0.15); this.arms[1].rotation.set(-1.25, 0, -0.15); }
  }

  // Ragdoll-lite: topple like a pendulum along the push; blasts add a ballistic arc first.
  die(dir, blast = 0) {
    if (!this.alive) return; this.alive = false;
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
    this.arms[0].rotation.set(-1.05 + 2 * u * f.flail, 0, 0.55 - 1.5 * u); this.arms[1].rotation.set(-0.75 - 1.4 * u, 0, -0.25 + 1.2 * u);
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
    if (!fresh) return; this.state = 'react'; this.pause = rand(0.15, 0.6);
    // nearest block, on the side hidden from the ridge
    let best = null, bd = 60;
    for (const b of BLOCKS) { const d = Math.hypot(b.x - this.x, b.z - this.z); if (d < bd) { bd = d; best = b; } }
    if (best) { const dx = best.x - PLAYER_POS.x, dz = best.z - PLAYER_POS.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, side = rand(-1, 1) * best.w * 0.25, c = Math.cos(best.rot), s = Math.sin(best.rot);
      let o = 0, x, z; do { o += 0.2; x = best.x + ux * o - uz * side; z = best.z + uz * o + ux * side; } // walk out of the (rotated) block
      while (Math.abs((x - best.x) * c - (z - best.z) * s) < best.w / 2 + 0.6 && Math.abs((x - best.x) * s + (z - best.z) * c) < best.d / 2 + 0.6);
      this.cover = [x, z]; }
    else { const a = rand(0, 6.28); this.cover = [this.x + Math.cos(a) * 18, this.z + Math.sin(a) * 18]; }
  }
  wound() { this.limp = 1; this.alert(); }
  update(dt) {
    if (!this.alive) { this.updateFall(dt); this.center.copy(this.group.position).y += 0.3; return; }
    let target = null, sp = 0; this.pause -= dt;
    if (this.state === 'patrol') {
      const p = this.path[this.i];
      if (this.pause <= 0) { target = p; sp = this.walk; }
      if (Math.hypot(p[0] - this.x, p[1] - this.z) < 0.6) { this.i = (this.i + 1) % this.path.length; if (this.path.length > 1) this.pause = Math.random() < 0.4 ? rand(1, 4) : 0; else this.pause = 1; }
    } else if (this.state === 'react') { if (this.pause <= 0) { this.state = 'run'; this.pause = this.limp ? 45 : 15; } }
    else if (this.state === 'run') { target = this.cover; sp = 5.6; if (Math.hypot(target[0] - this.x, target[1] - this.z) < 0.7 || this.pause <= 0) { this.state = 'hide'; this.pause = rand(2, 5); target = null; } }
    else if (this.state === 'hide') { this.peek = this.pause < 0; if (this.pause < -1.6) this.pause = rand(2, 5); if ((this.alertT -= dt) < 0) { this.state = 'patrol'; this.pause = 0.5; } }
    if (this.limp) sp *= 0.33;
    if (!target) sp = 0;
    this.v = damp(this.v, sp, 6, dt); if (this.v < 0.05) this.v = 0;
    let want = this.yaw;
    if (target) want = Math.atan2(target[0] - this.x, target[1] - this.z);
    else if (this.state === 'hide' || this.state === 'react') want = Math.atan2(PLAYER_POS.x - this.x, PLAYER_POS.z - this.z);
    this.yaw += clamp(wrapAngle(want - this.yaw), -6 * dt, 6 * dt);
    if (this.v) {
      this.x += Math.sin(this.yaw) * this.v * dt; this.z += Math.cos(this.yaw) * this.v * dt;
      for (const b of BLOCKS) { // slide around blocks
        const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = this.x - b.x, dz = this.z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c, ox = b.w / 2 + 0.4 - Math.abs(lx), oz = b.d / 2 + 0.4 - Math.abs(lz);
        if (ox > 0 && oz > 0) { let nx = lx, nz = lz; if (ox < oz) { nx += Math.sign(lx) * ox; nz += 2.5 * dt * (Math.sign(lz) || 1); } else { nz += Math.sign(lz) * oz; nx += 2.5 * dt * (Math.sign(lx) || 1); } this.x = b.x + nx * c + nz * s; this.z = b.z - nx * s + nz * c; }
      }
    }
    this.crouch = damp(this.crouch, this.state === 'hide' && !this.peek ? 1 : 0, 7, dt);
    this.pose(dt, this.v); this.place();
  }
}
