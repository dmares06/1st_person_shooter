import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { rand, damp, clamp, wrapAngle } from './util.js';
import { heightAt, road, PLAYER_POS } from './terrain.js';
import { Person, hitBox, part } from './people.js';
import { Kit, noise3 } from './geo.js';
import { mats } from './materials.js';

export const burnt = new THREE.MeshStandardMaterial({ color: 0x1d1613, roughness: 1, flatShading: true }), glass = new THREE.MeshStandardMaterial({ color: 0x1c2624, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.5 });
// Extruded side profile with wheel arches. pts are [z, y].
function profile(k, c, pts, arches, w, x = 0, bevel = 0.035) {
  const s = new THREE.Shape(); let first = true; for (const p of pts) { if (p === 'arch') { const [z, r] = arches.shift(); s.absarc(z, 0.46, r, Math.PI, 0, true); } else if (first) { s.moveTo(...p); first = false; } else s.lineTo(...p); }
  const g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 }); g.translate(0, 0, -w / 2 + bevel); g.rotateY(-Math.PI / 2); return k.geo(g, c, k.xf(x, 0, 0, 1, 1, 1));
}
const cacheT = {};
function truckKits(v) {
  if (cacheT[v]) return cacheT[v]; const P = ['#c2b08a', '#66735a', '#a59372'][v], D = '#25221e', o = {}, k = new Kit(), S = '#8d8980';
  profile(k, P, [[-0.42, 0.62], [0.9, 0.62], [1.04, 0.5], 'arch', [2.3, 0.62], [2.46, 0.7], [2.44, 1.18], [2.3, 1.26], [1.08, 1.38], [0.98, 1.4], [-0.42, 1.4]], [[1.6, 0.53]], 1.76);
  for (const s of [-1, 1]) { k.geo(new THREE.TorusGeometry(0.55, 0.045, 6, 14, Math.PI), P, k.xf(s * 0.87, 0.46, 1.6, 1, 1, 1.4, 0, Math.PI / 2, 0)); k.geo(new THREE.TorusGeometry(0.55, 0.05, 6, 14, Math.PI), P, k.xf(s * 0.9, 0.46, -1.6, 1, 1, 1.4, 0, Math.PI / 2, 0));
    // greenhouse, doors, mirrors
    k.rod(P, [s * 0.79, 1.36, 1.02], [s * 0.68, 1.95, 0.62], 0.045); k.rod(P, [s * 0.8, 1.36, 0.02], [s * 0.7, 1.96, 0.02], 0.05); k.rod(P, [s * 0.8, 1.36, -0.4], [s * 0.7, 1.95, -0.34], 0.055); k.rb(P, 0.02, 0.06, 1.45, s * 0.86, 1.39, 0.3, 0, 0, 0, 0.008); k.box(D, 0.012, 0.72, 0.014, s * 0.885, 1.0, 0.93); k.box(D, 0.012, 0.72, 0.014, s * 0.885, 1.0, -0.1); k.rb(D, 0.03, 0.03, 0.15, s * 0.895, 1.2, 0.08, 0, 0, 0, 0.008); k.rod(D, [s * 0.86, 1.42, 0.9], [s * 1.04, 1.5, 0.92], 0.012); k.rb(D, 0.13, 0.2, 0.05, s * 1.08, 1.55, 0.92, 0, 0, 0, 0.015);
    k.rod('#e8dcb4', [s * 0.66, 0.98, 2.4], [s * 0.66, 0.98, 2.5], 0.12, 0.12, 14); k.rod(D, [s * 0.66, 0.98, 2.39], [s * 0.66, 0.98, 2.475], 0.145, 0.145, 14); k.rb('#c46a1c', 0.1, 0.09, 0.05, s * 0.83, 0.98, 2.44, 0, 0, 0, 0.01); k.rb('#7c1c12', 0.12, 0.24, 0.04, s * 0.83, 1.02, -2.64, 0, 0, 0, 0.01);
    profile(k, P, [[-2.6, 0.72], 'arch', [-0.5, 0.62], [-0.48, 1.42], [-2.6, 1.42]].map((q) => q), [[-1.6, 0.53]], 0.1, s * 0.86, 0.02); k.rod(P, [s * 0.86, 1.43, -2.6], [s * 0.86, 1.43, -0.5], 0.04); for (const z of [-0.75, -1.5, -2.35]) k.rod(D, [s * 0.86, 1.46, z], [s * 0.86, 1.52, z], 0.025);
    k.rod(D, [s * 0.94, 0.55, 0.85], [s * 0.94, 0.55, -0.0], 0.035); k.box('#1a1714', 0.02, 0.4, 0.42, s * 0.86, 0.42, -2.2); }
  k.rb(P, 1.5, 0.07, 1.12, 0, 1.98, 0.13, 0, 0, 0, 0.03); k.box(P, 1.42, 0.02, 1.2, 0, 1.36, 1.68, 0.1); for (const x of [-0.42, 0.42]) k.rb(P, 0.1, 0.03, 1.1, x, 1.355, 1.68, 0.1, 0, 0, 0.01); k.box(D, 1.36, 0.05, 0.12, 0, 1.39, 1.07);
  k.rb(D, 1.12, 0.3, 0.05, 0, 0.98, 2.455, 0, 0, 0, 0.015); for (let i = 0; i < 6; i++) k.box(S, 1.08, 0.012, 0.03, 0, 0.87 + i * 0.045, 2.485); k.rb('#3a3732', 1.86, 0.17, 0.14, 0, 0.66, 2.54, 0, 0, 0, 0.03); k.rod(D, [-0.6, 0.72, 2.66], [0.6, 0.72, 2.66], 0.032); for (const x of [-0.6, 0.6]) k.rod(D, [x, 0.6, 2.6], [x, 1.2, 2.66], 0.032); k.rod(D, [-0.6, 1.2, 2.66], [0.6, 1.2, 2.66], 0.032); k.box('#c9bf9c', 0.46, 0.13, 0.012, 0, 0.66, 2.62);
  k.box(D, 1.3, 0.16, 4.9, 0, 0.6, -0.1); k.rod(D, [-0.85, 0.46, 1.6], [0.85, 0.46, 1.6], 0.055); k.rod(D, [-0.85, 0.46, -1.6], [0.85, 0.46, -1.6], 0.06); k.ball(D, 0.26, 0.24, 0.26, 0, 0.46, -1.6); k.rod('#3b2418', [0.45, 0.45, 0.4], [0.5, 0.42, -2.72], 0.04);
  k.rb(P, 1.72, 0.6, 0.07, 0, 1.1, -2.6, 0, 0, 0, 0.02); k.box('#6d6047', 1.62, 0.05, 2.1, 0, 0.88, -1.54); k.rb('#35322c', 1.8, 0.14, 0.14, 0, 0.62, -2.68, 0, 0, 0, 0.03); k.box(P, 1.6, 0.5, 0.05, 0, 1.14, -0.46);
  // interior and cargo
  for (const x of [-0.4, 0.4]) { k.rb('#4a3b2a', 0.5, 0.62, 0.13, x, 1.45, -0.22, -0.12, 0, 0, 0.04); k.rb('#4a3b2a', 0.5, 0.12, 0.5, x, 1.28, 0.05, 0, 0, 0, 0.04); } k.rb(D, 1.5, 0.22, 0.3, 0, 1.4, 0.82, 0, 0, 0, 0.04); k.geo(new THREE.TorusGeometry(0.18, 0.017, 6, 16), D, k.xf(-0.4, 1.52, 0.6, 1, 1, 1, -0.5, 0, 0));
  k.rod('#1b1917', [0.52, 1.12, -0.72], [0.52, 1.3, -0.72], 0.4, 0.4, 16); k.rod('#6d6a64', [0.52, 1.3, -0.72], [0.52, 1.32, -0.72], 0.18, 0.18, 12); for (let i = 0; i < 3; i++) k.rb('#4b5038', 0.24, 0.2, 0.42, -0.62, 1.02 + (i === 2 ? 0.21 : 0), -0.75 - (i % 2) * 0.46, 0, i * 0.08, 0, 0.012); k.rod('#81765a', [-0.55, 2.1, 0.2], [0.5, 2.1, 0.16], 0.1, 0.1, 12); k.rod('#6c5a3c', [-0.4, 2.12, -0.12], [0.55, 2.1, -0.14], 0.08, 0.08, 10); for (const x of [-0.3, 0.3]) k.box('#2c251b', 0.035, 0.02, 0.62, x, 2.2, 0.03);
  for (const s of [-1, 1]) { k.rb('#a5341d', 0.27, 0.48, 0.42, s * 1.02, 0.88, -0.14, 0, 0, 0, 0.035); k.rb('#a5341d', 0.27, 0.48, 0.42, s * 1.02, 0.88, -0.58, 0, 0, 0, 0.035); for (const z of [-0.14, -0.58]) { k.rod('#7c2413', [s * 1.02, 1.12, z - 0.1], [s * 1.02, 1.17, z + 0.1], 0.02); k.rod('#d9c9a0', [s * 1.02, 1.12, z + 0.13], [s * 1.02, 1.17, z + 0.15], 0.03, 0.03, 8); k.rod('#7c2413', [s * 1.165, 0.7, z - 0.14], [s * 1.165, 1.05, z + 0.14], 0.012); k.rod('#7c2413', [s * 1.165, 1.05, z - 0.14], [s * 1.165, 0.7, z + 0.14], 0.012); } k.box(D, 0.32, 0.03, 0.95, s * 1.0, 0.63, -0.36); k.box(D, 0.02, 0.04, 0.92, s * 1.165, 0.95, -0.36); } // jerrycans: the fuel target
  k.rod(D, [-0.75, 1.35, 1.1], [-0.95, 2.9, 0.7], 0.008, 0.004, 5); o.body = k.build();
  const g = new Kit(); const pane = (a, b, c, d) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); q.computeVertexNormals(); g.geo(q, '#ffffff', new THREE.Matrix4()); }; pane([-0.77, 1.4, 1.0], [0.77, 1.4, 1.0], [0.66, 1.93, 0.62], [-0.66, 1.93, 0.62]); pane([0.75, 1.4, -0.42], [-0.75, 1.4, -0.42], [-0.66, 1.92, -0.35], [0.66, 1.92, -0.35]); o.glass = g.build(); return (cacheT[v] = o);
}
let wheelG, mountG, gunG;
function shared() {
  if (wheelG) return; const w = new Kit(), pf = [[0.24, -0.13], [0.38, -0.15], [0.43, -0.12], [0.45, -0.06], [0.45, 0.06], [0.43, 0.12], [0.38, 0.15], [0.24, 0.13]].map(([r, y]) => new THREE.Vector2(r, y)), t = new THREE.LatheGeometry(pf, 26); t.rotateZ(Math.PI / 2); w.geo(t, '#1d1a18', w.xf(0, 0, 0, 1, 1, 1)); for (let i = 0; i < 22; i++) for (const s of [-1, 1]) { const a = (i + (s > 0 ? 0.5 : 0)) / 22 * 6.283; w.box('#26221f', 0.13, 0.035, 0.05, s * 0.07, Math.cos(a) * 0.447, Math.sin(a) * 0.447, a, 0, 0); }
  w.rod('#7a736a', [-0.1, 0, 0], [0.1, 0, 0], 0.25, 0.25, 20); for (const s of [-1, 1]) { w.rod('#5d574f', [s * 0.1, 0, 0], [s * 0.125, 0, 0], 0.13, 0.09, 12); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; w.rod('#1b1815', [s * 0.095, Math.cos(a) * 0.185, Math.sin(a) * 0.185], [s * 0.104, Math.cos(a) * 0.185, Math.sin(a) * 0.185], 0.035, 0.035, 8); w.rod('#97908a', [s * 0.1, Math.cos(a) * 0.09, Math.sin(a) * 0.09], [s * 0.135, Math.cos(a) * 0.09, Math.sin(a) * 0.09], 0.013, 0.013, 6); } } wheelG = w.build();
  const D = '#2a2723', m = new Kit(); m.rod(D, [0, 0, 0], [0, 0.95, 0], 0.075, 0.055); for (const a of [0.5, 2.6, 4.7]) m.rod(D, [Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38], [0, 0.5, 0], 0.03); m.geo(new THREE.TorusGeometry(0.17, 0.03, 6, 16), D, m.xf(0, 0.88, 0, 1, 1, 1, Math.PI / 2)); mountG = m.build();
  const g = new Kit(), B = '#1c1b1a'; g.rb(B, 0.13, 0.16, 0.72, 0, 0, 0, 0, 0, 0, 0.018); g.rod(B, [0, 0.02, 0.3], [0, 0.02, 1.5], 0.026, 0.02, 12); g.rod(B, [0, 0.02, 0.36], [0, 0.02, 0.82], 0.045, 0.045, 12); for (let i = 0; i < 6; i++) g.rod('#050505', [-0.046, 0.02, 0.42 + i * 0.07], [0.046, 0.02, 0.42 + i * 0.07], 0.014, 0.014, 7); g.rod(B, [0, 0.02, 1.42], [0, 0.02, 1.58], 0.038, 0.038, 12); for (const s of [-1, 1]) { g.rod('#4b3a24', [s * 0.07, 0.06, -0.42], [s * 0.07, -0.1, -0.44], 0.019); g.rod(B, [s * 0.07, 0, -0.34], [s * 0.07, 0.03, -0.43], 0.013); } g.rb('#4b5038', 0.17, 0.22, 0.32, 0.19, -0.04, 0.1, 0, 0, 0, 0.012); for (let i = 0; i < 8; i++) g.rod('#a9823c', [0.06 + i * 0.013, 0.085 - i * i * 0.0012, 0.05], [0.06 + i * 0.013, 0.085 - i * i * 0.0012, 0.17], 0.009, 0.005, 6); g.rod(B, [0, 0.08, 0.3], [0, 0.15, 0.3], 0.006);
  for (const s of [-1, 1]) g.rb('#7d7256', 0.34, 0.62, 0.018, s * 0.27, 0.05, 0.42, 0, s * -0.22, 0, 0.006); gunG = g.build(); // gun shield with a sighting gap
}
const pt = {}, E = new THREE.Euler(0, 0, 0, 'YXZ');

export class Technical { // local +z forward, 5.2 m long
  constructor(scene, s, i) {
    this.scene = scene; this.s = s; this.lat = 0; this.latTarget = 0; this.v = T.convoySpeed; this.hp = 100; this.state = 'intact'; this.fuse = 0; this.alertT = 0; this.wait = 0; this.spin = 0;
    this.stopped = false; this.center = new THREE.Vector3(); this.radius = 4; this.burst = rand(1, 3); this.shots = 0; this.gunYaw = 0; this.smokeAcc = 0; this.dustAcc = 0; this.t = rand(0, 9); this.yaw = 0; this.slew = 0;
    shared(); const K = truckKits(i % 3), g = this.group = new THREE.Group(), body = this.body = new THREE.Group(); g.add(body); scene.add(g);
    this.parts = []; const vis = (geo, par, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; par.add(o); return o; }, hit = (z, ...a) => { const p = part(hitBox(body, ...a), z); p.truck = this; this.parts.push(p); };
    vis(K.body, body, mats.truck); vis(K.glass, body, glass).castShadow = false;
    hit('body', 1.7, 0.3, 5, 0, 0.68, 0); hit('engine', 1.78, 0.6, 1.4, 0, 1.08, 1.76); hit('body', 1.76, 0.6, 1.5, 0, 1.1, 0.32); hit('body', 1.5, 0.09, 1.12, 0, 1.98, 0.13);
    for (const x of [-0.88, 0.88]) hit('body', 0.1, 0.6, 2.1, x, 1.12, -1.55); hit('body', 1.75, 0.6, 0.08, 0, 1.12, -2.6); for (const x of [-1.02, 1.02]) hit('fuel', 0.34, 0.52, 0.95, x, 0.88, -0.36);
    this.wheels = [[-0.8, 1.6], [0.8, 1.6], [-0.8, -1.6], [0.8, -1.6]].map(([x, z]) => { const w = vis(wheelG, g, mats.worn); w.position.set(x, 0.45, z); this.parts.push({ mesh: w, zone: 'tire', half: new THREE.Vector3(0.16, 0.4, 0.4), truck: this }); return w; });
    const mount = this.mount = new THREE.Group(); mount.position.set(0, 0.9, -1.15); body.add(mount); vis(mountG, mount, mats.worn); this.gun = new THREE.Group(); this.gun.position.y = 1.0; mount.add(this.gun); vis(gunG, this.gun, mats.worn);
    this.gunner = new Person('gunner'); this.gunner.group.position.set(0, 0, -0.78); mount.add(this.gunner.group);
    this.driver = new Person('driver'); this.driver.group.scale.setScalar(0.92); this.driver.group.position.set(-0.4, 0.4, 0.05); body.add(this.driver.group);
    for (const p of [this.gunner, this.driver]) { p.truck = this; this.parts.push(...p.parts); } this.lastS = s;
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
    this.group.traverse((o) => { if (o.isMesh && o.visible) { o.material = burnt; if (o.parent === this.body && !this.crushed) { this.crushed = true; const g = o.geometry = o.geometry.clone(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = noise3(x * 2 + 9, y * 2, z * 2) - 0.5, m = noise3(x * 5, y * 5, z * 5 + 4) - 0.5, t = Math.max(0, y - 1.1); p.setXYZ(i, x * (1 + t * 0.12) + n * 0.3 + m * 0.07, y - t * t * 0.45 + n * 0.22 + m * 0.07, z + m * 0.3); } g.computeVertexNormals(); } } }); this.gunner.group.visible = this.driver.group.visible = false;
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
      else { w.rotation.x += this.v * dt / 0.45; w.scale.y = 1; w.position.y = w.flat ? 0.34 : 0.45; }
    }
    if (!this.dead && this.s - this.lastS > 1.6) { const l = this.s - this.lastS; this.lastS = this.s; const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw); for (const e of [-0.8, 0.8]) Technical.onTrack?.(this.group.position.x - sx * 2 + cz * e, this.group.position.z - cz * 2 - sx * e, sx, cz, 0.27, l + 0.12); }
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
  slump(p, dt) { p.sl = damp(p.sl ?? 0, 1, 5, dt); p.torso.rotation.x = p.sl * (p.role === 'driver' ? 0.7 : 1.15); if (p.role === 'gunner') { p.hips.position.y = 0.92 - 0.42 * p.sl; p.legs.forEach((l) => { l.rotation.x = -1.2 * p.sl; l.knee.rotation.x = 1.9 * p.sl; }); } p.arms.forEach((a) => { a.rotation.x = -0.4; a.fore.rotation.x = -0.2; }); }

  dispose() { this.scene.remove(this.group); for (const w of this.wheels) this.scene.remove(w); }
}
