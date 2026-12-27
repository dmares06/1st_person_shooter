import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { rand, damp, clamp, wrapAngle } from './util.js';
import { heightAt, road, PLAYER_POS } from './terrain.js';
import { Person, addBox, part } from './people.js';

const L = (c) => new THREE.MeshLambertMaterial({ color: c });
const M = { dark: L(0x26241f), tank: L(0xb5381c), gun: L(0x1b1b1b), burnt: L(0x2b221c), glass: new THREE.MeshLambertMaterial({ color: 0x223036, transparent: true, opacity: 0.35 }), rim: L(0x77706a) };
const PAINT = [0xc9b48a, 0x6d7a5a, 0xa8895c].map(L);
const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.3, 14); wheelGeo.rotateZ(Math.PI / 2);
const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.32, 8); rimGeo.rotateZ(Math.PI / 2);
const pt = {}, E = new THREE.Euler(0, 0, 0, 'YXZ');

export class Technical { // local +z forward, 5.2 m long
  constructor(scene, s, i) {
    this.scene = scene; this.s = s; this.lat = 0; this.latTarget = 0; this.v = T.convoySpeed; this.hp = 100; this.state = 'intact'; this.fuse = 0; this.alertT = 0; this.wait = 0; this.spin = 0;
    this.stopped = false; this.center = new THREE.Vector3(); this.radius = 4; this.burst = rand(1, 3); this.shots = 0; this.gunYaw = 0; this.smokeAcc = 0; this.dustAcc = 0; this.t = rand(0, 9); this.yaw = 0; this.slew = 0;
    const g = this.group = new THREE.Group(), body = this.body = new THREE.Group(), paint = PAINT[i % 3]; g.add(body); scene.add(g);
    this.parts = []; const hit = (m, z) => { const p = part(m, z); p.truck = this; this.parts.push(p); return m; };
    hit(addBox(body, M.dark, 1.7, 0.3, 5, 0, 0.68, 0), 'body');
    hit(addBox(body, paint, 1.78, 0.5, 1.35, 0, 1.08, 1.78), 'engine'); addBox(body, M.dark, 1.5, 0.3, 0.06, 0, 1.05, 2.47);
    hit(addBox(body, paint, 1.8, 0.55, 1.5, 0, 1.1, 0.4), 'body');
    for (const x of [-0.8, 0.8]) for (const z of [-0.28, 1.0]) addBox(body, paint, 0.1, 0.6, 0.1, x, 1.65, z);
    hit(addBox(body, paint, 1.72, 0.09, 1.45, 0, 1.98, 0.36), 'body'); addBox(body, M.glass, 1.5, 0.55, 0.04, 0, 1.65, 1.03);
    addBox(body, M.dark, 1.75, 0.08, 2.2, 0, 0.88, -1.45);
    for (const x of [-0.88, 0.88]) hit(addBox(body, paint, 0.08, 0.45, 2.2, x, 1.12, -1.45), 'body'); hit(addBox(body, paint, 1.75, 0.45, 0.08, 0, 1.12, -2.55), 'body');
    for (const x of [-1.0, 1.0]) hit(addBox(body, M.tank, 0.34, 0.5, 0.95, x, 0.86, -0.35), 'fuel');
    this.wheels = [[-0.88, 1.6], [0.88, 1.6], [-0.88, -1.6], [0.88, -1.6]].map(([x, z]) => {
      const w = new THREE.Mesh(wheelGeo, M.gun); w.position.set(x, 0.44, z); w.castShadow = true; w.add(new THREE.Mesh(rimGeo, M.rim)); g.add(w);
      const p = { mesh: w, zone: 'tire', half: new THREE.Vector3(0.16, 0.4, 0.4), truck: this }; this.parts.push(p); return w;
    });
    const mount = this.mount = new THREE.Group(); mount.position.set(0, 0.9, -1.15); body.add(mount);
    addBox(mount, M.dark, 0.12, 0.95, 0.12, 0, 0.45, 0);
    this.gun = new THREE.Group(); this.gun.position.y = 1.0; mount.add(this.gun);
    addBox(this.gun, M.gun, 0.14, 0.18, 0.8, 0, 0, 0.1); addBox(this.gun, M.gun, 0.07, 0.07, 1.1, 0, 0.02, 0.95); addBox(this.gun, M.dark, 0.28, 0.24, 0.22, 0.2, 0, 0.1);
    this.gunner = new Person('gunner'); this.gunner.group.position.set(0, 0, -0.72); mount.add(this.gunner.group);
    this.driver = new Person('driver'); this.driver.group.position.set(-0.4, 0.05, 0.15); body.add(this.driver.group);
    for (const p of [this.gunner, this.driver]) { p.truck = this; this.parts.push(...p.parts); }
    this.place(0);
  }
  get dead() { return this.state === 'wreck'; }
  get neutralised() { return this.dead || (this.stopped && !this.gunner.alive); }
  alert() { if (this.alertT <= 0 && !this.dead) this.burst = rand(1.2, 2.6); this.alertT = T.alertTime; }

  damage(zone) { // returns seconds until it blows, if this hit doomed it
    if (this.dead) return;
    if (zone === 'fuel') this.ignite(T.fuelDelay);
    else if (zone === 'engine') { this.ignite(T.engineDelay); this.stopped = true; }
    else if ((this.hp -= 34) <= 0) this.ignite(2.4); else if (this.hp < 70) this.state = this.state === 'intact' ? 'smoking' : this.state;
  }
  ignite(t) { this.fuse = this.state === 'burning' ? Math.min(this.fuse, t) : t; this.state = 'burning'; }
  blowTire(i) { const w = this.wheels[i]; w.flat = true; if (!this.stopped) this.slew = (w.position.x > 0 ? 1 : -1) * 0.5; this.stopped = true; }
  loseDriver() { if (!this.stopped) this.slew = rand(-1, 1) > 0 ? 0.4 : -0.4; this.stopped = true; }

  wreck() {
    this.state = 'wreck'; this.stopped = true; this.fly = { vy: rand(7, 10.5) * Math.sqrt(T.explosionSize), y: 0, rx: 0, rz: 0, wx: rand(-2.4, 2.4), wz: rand(1.6, 3.4) * (Math.random() < 0.5 ? -1 : 1) };
    this.group.traverse((o) => { if (o.isMesh) o.material = M.burnt; }); this.gunner.group.visible = this.driver.group.visible = false;
    for (const p of this.parts) if (p.person) p.off = true; else p.zone = 'wreck';
    this.gunner.alive = this.driver.alive = false;
    this.wheels.forEach((w, i) => { if (i % 2 === 0 || Math.random() < 0.4) w.loose = { vx: rand(-9, 9), vy: rand(8, 15), vz: rand(-9, 9), rest: false }; });
  }

  place(dt) {
    road.at(this.s, pt); const nx = -pt.tz, nz = pt.tx, x = pt.x + nx * this.lat, z = pt.z + nz * this.lat;
    const yaw = Math.atan2(pt.tx, pt.tz) + this.spin, sx = Math.sin(yaw), cz = Math.cos(yaw);
    const f = heightAt(x + sx * 1.6, z + cz * 1.6), b = heightAt(x - sx * 1.6, z - cz * 1.6), l = heightAt(x + cz * 0.88, z - sx * 0.88), r = heightAt(x - cz * 0.88, z + sx * 0.88);
    const y = (f + b + l + r) / 4; this.yaw = yaw; let fy = 0, fx = 0, fz = 0;
    if (this.fly) { const k = this.fly; if (!k.rest) { k.vy -= 14 * dt; k.y += k.vy * dt; k.rx += k.wx * dt; k.rz += k.wz * dt; if (k.y <= 0) { k.y = 0; if (Math.abs(k.vy) < 4) k.rest = true; k.vy *= -0.25; k.wx *= 0.3; k.wz *= 0.3; const s = Math.round(k.rz / Math.PI) * Math.PI; k.rzT = s + rand(-0.2, 0.2); k.rxT = Math.round(k.rx / 6.283) * 6.283; } } if (k.rzT !== undefined && k.y < 0.5) { k.rz = damp(k.rz, k.rzT, 9, dt); k.rx = damp(k.rx, k.rxT, 9, dt); } fy = k.y + Math.abs(Math.sin(k.rz / 2)) * 1.7 + (k.rest ? -0.25 : 0); fx = k.rx; fz = k.rz; }
    this.group.position.set(x, y + fy, z); this.group.quaternion.setFromEuler(E.set(-Math.atan2(f - b, 3.2) + fx, yaw, Math.atan2(l - r, 1.76) + fz));
    this.center.set(x, y + 1.2 + fy, z);
    const j = Math.min(1, this.v / 8), flat = this.wheels.findIndex((w) => w.flat);
    this.body.position.y = j * (Math.sin(this.t * 11) * 0.025 + Math.sin(this.t * 17.3) * 0.018); this.body.rotation.x = j * Math.sin(this.t * 7.1) * 0.012;
    this.body.rotation.z = flat >= 0 ? (this.wheels[flat].position.x > 0 ? -0.07 : 0.07) : j * Math.sin(this.t * 5.3) * 0.014;
  }

  update(dt, trucks, fx, fire) {
    this.t += dt; this.alertT -= dt;
    let want = this.stopped ? 0 : this.alertT > 0 ? T.convoyAlertSpeed : T.convoySpeed, near = false;
    if (!this.stopped) for (const o of trucks) { // keep convoy spacing; wait behind anything dead, then swing around it
      if (o === this) continue; let ds = (o.s - this.s) % road.length; if (ds < -road.length / 2) ds += road.length; if (ds > road.length / 2) ds -= road.length;
      if (ds > -14 && ds < 32 && o.stopped) near = true;
      if (ds <= 0 || ds > 40 || Math.abs(o.lat - this.latTarget) > 3.4) continue;
      if (o.stopped) { want = Math.min(want, clamp((ds - 13) * 0.8, 0, 99)); if (ds < 17 && (this.wait += dt) > 3) { this.latTarget = o.lat > 0 ? o.lat - 5 : o.lat + 5; this.wait = 0; } }
      else if (ds < 20) want = Math.min(want, o.v * clamp((ds - 9) / 11, 0, 1));
    }
    if (!near) this.latTarget = 0;
    if (this.latTarget) want = Math.min(want, 5);
    this.v += clamp(want - this.v, -(this.dead ? 30 : this.stopped ? 5.5 : 7) * dt, 3.5 * dt); if (this.stopped && this.v < 0.15) this.v = 0;
    this.s += this.v * dt;
    if (this.stopped && this.v) { this.lat = clamp(this.lat + this.slew * this.v * dt * 0.6, -6, 6); this.spin = damp(this.spin, -this.slew * 1.1, 2, dt); }
    else if (!this.stopped) { const d = clamp(this.latTarget - this.lat, -1, 1) * Math.min(0.4, 0.4) * this.v; this.lat += d * dt; this.spin = damp(this.spin, this.v > 0.5 ? -Math.atan2(d, this.v) : this.spin, 5, dt); }
    this.place(dt);
    for (const w of this.wheels) {
      if (w.loose) { const l = w.loose; if (l.rest) continue; l.vy -= 14 * dt; if (!l.w) { l.w = w.getWorldPosition(new THREE.Vector3()); this.scene.attach(w); } l.w.x += l.vx * dt; l.w.y += l.vy * dt; l.w.z += l.vz * dt; w.rotation.x += 9 * dt; const h = heightAt(l.w.x, l.w.z) + 0.3; if (l.w.y < h) { l.w.y = h; l.vy *= -0.4; l.vx *= 0.7; l.vz *= 0.7; if (Math.abs(l.vy) < 1.2) l.rest = true; } w.position.copy(l.w); }
      else { w.rotation.x += this.v * dt / 0.44; w.scale.y = 1; w.position.y = w.flat ? 0.34 : 0.44; }
    }
    if (this.dead) return;
    // dust trail
    this.dustAcc += dt * this.v * 1.1;
    while (this.dustAcc > 1) { this.dustAcc--; const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw); fx.wheelDust(this.center.x - sx * 2.3, this.center.y - 1.1, this.center.z - cz * 2.3, this.v); }
    if (this.state !== 'intact') {
      this.smokeAcc += dt * (this.state === 'burning' ? 26 : 9); const p = this.eng ??= new THREE.Vector3();
      while (this.smokeAcc > 1) { this.smokeAcc--; this.body.localToWorld(p.set(0, 1.35, 1.7)); fx.smokeWisp(p, 1, this.state === 'burning'); }
      if (this.state === 'burning' && (this.fuse -= dt) <= 0) return 'explode';
    }
    // gunner
    const G = this.gunner; if (!G.alive) { this.slump(G, dt); } if (!this.driver.alive) this.slump(this.driver, dt);
    if (G.alive) {
      const hot = this.alertT > 0, dx = PLAYER_POS.x - this.center.x, dz = PLAYER_POS.z - this.center.z;
      const wantYaw = hot ? wrapAngle(Math.atan2(dx, dz) - this.yaw) : Math.sin(this.t * 0.4) * 0.6;
      this.gunYaw += clamp(wrapAngle(wantYaw - this.gunYaw), -2 * dt, 2 * dt); this.mount.rotation.y = this.gunYaw;
      this.gun.rotation.x = hot ? -Math.atan2(PLAYER_POS.y - this.center.y, Math.hypot(dx, dz)) : 0;
      if (hot && Math.abs(wrapAngle(wantYaw - this.gunYaw)) < 0.15 && (this.burst -= dt) <= 0) {
        if (this.shots <= 0) this.shots = 5 + (Math.random() * 4 | 0);
        this.shots--; this.burst = this.shots > 0 ? 0.13 : rand(1.3, 2.6); fire(this, this.gun.localToWorld(new THREE.Vector3(0, 0, 1.55)));
      }
    }
  }
  slump(p, dt) { p.sl = damp(p.sl ?? 0, 1, 5, dt); p.torso.rotation.x = p.sl * (p.role === 'driver' ? 0.7 : 1.15); if (p.role === 'gunner') { p.hips.position.y = 0.92 - 0.42 * p.sl; p.legs.forEach((l) => { l.rotation.x = -1.2 * p.sl; l.knee.rotation.x = 1.9 * p.sl; }); } p.arms.forEach((a) => (a.rotation.x = -0.4)); }

  dispose() { this.scene.remove(this.group); for (const w of this.wheels) this.scene.remove(w); }
}
