import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { clamp, lerp, damp, rand } from './util.js';
import { PLAYER_POS } from './terrain.js';
import { addBox } from './people.js';

export const ZOOMS = [4, 8, 12];
const BASE = Math.tan((55 * Math.PI) / 360), MIL = 0.001;

// Aim, breath, sway, recoil, zoom and the rifle's bolt/magazine state.
export class Shooter {
  constructor(scene, camera) {
    this.camera = camera; const g = this.model = new THREE.Group(); scene.add(g);
    const c = new THREE.MeshLambertMaterial({ color: 0x8a7a55 }), d = new THREE.MeshLambertMaterial({ color: 0x2a2924 }), s = new THREE.MeshLambertMaterial({ color: 0x9a6a48 });
    addBox(g, c, 0.5, 0.26, 0.95, 0, 0.2, 0.75); addBox(g, c, 0.24, 0.24, 0.28, 0, 0.42, 0.12); addBox(g, s, 0.17, 0.14, 0.1, 0, 0.38, -0.04);
    for (const x of [-0.16, 0.16]) addBox(g, c, 0.19, 0.18, 0.95, x * 1.3, 0.12, 1.65).rotation.y = x * 0.9;
    addBox(g, c, 0.14, 0.14, 0.55, -0.3, 0.2, 0.1).rotation.y = -0.5; addBox(g, c, 0.14, 0.14, 0.45, 0.3, 0.2, 0.15).rotation.y = 0.5;
    addBox(g, d, 0.07, 0.12, 0.8, 0.04, 0.3, -0.2); addBox(g, d, 0.04, 0.04, 0.95, 0.04, 0.33, -1); addBox(g, d, 0.07, 0.07, 0.36, 0.04, 0.43, -0.2); addBox(g, d, 0.03, 0.2, 0.03, 0.04, 0.18, -0.85);
    this.reset(0, -0.12);
  }
  reset(yaw, pitch) {
    Object.assign(this, { yaw, pitch, scoped: false, st: 0, zoomI: 0, zoom: 4, breath: 1, holding: false, winded: 0, sway: T.swayMils, t: rand(0, 50), swayX: 0, swayY: 0, holdT: 0,
      kick: 0, kickV: 0, kickX: 0, kickXV: 0, drift: { x: 0, y: 0, t: 0 }, roll: 0, shake: 0, bolt: 0, reload: 0, mag: T.magSize, reserve: T.reserveAmmo, binos: false, maskX: 0, maskY: 0, wantHold: false, needRelease: false });
  }
  get lens() { return this.scoped && this.st > 0.6; }
  look(dx, dy) { // radians at 1x
    const k = (this.scoped || this.binos) ? T.scopeSens / this.zoom : 1;
    this.yaw = clamp(this.yaw - dx * k, -1.35, 1.35); this.pitch = clamp(this.pitch - dy * k, -0.75, 0.3);
  }
  setScope(on) { if (on) this.binos = false; this.scoped = on; }
  zoomBy(d) { this.zoomI = clamp(this.zoomI + d, 0, ZOOMS.length - 1); }

  canFire() { return this.lens && this.bolt <= 0 && this.reload <= 0 && this.mag > 0; }
  fire() { // returns the bullet direction
    const dir = this.camera.getWorldDirection(new THREE.Vector3()), right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    dir.applyAxisAngle(right, this.zero());
    this.mag--; this.bolt = T.boltTime; this.boltStage = 0;
    this.kickV += T.recoilMils * 34; this.kickXV += rand(-1, 1) * T.recoilMils * 9;
    this.drift = { x: rand(-1, 1) * T.recoilDriftMils * MIL, y: rand(0.35, 1) * T.recoilDriftMils * MIL, t: 0.35 };
    return dir;
  }
  startReload() { if (this.reload > 0 || this.bolt > 0 || this.mag >= T.magSize || this.reserve <= 0) return false; this.reload = T.reloadTime; return true; }

  update(dt, audio) {
    this.t += dt;
    // breath
    const can = this.wantHold && this.lens && !this.needRelease && this.breath > 0;
    if (can) {
      if (!this.holding) { this.holding = true; this.holdT = 0; audio.breath(true); }
      this.breath -= dt / T.breathTime; this.holdT += dt;
      if (this.breath <= 0) { this.breath = 0; this.winded = 1; this.needRelease = true; }
    } else { if (this.holding) { this.holding = false; audio.breath(false); } if (!this.wantHold) this.needRelease = false; this.breath = Math.min(1, this.breath + dt / T.breathRecover); }
    if (this.holding && this.breath <= 0) { this.holding = false; audio.breath(false); }
    this.winded = Math.max(0, this.winded - dt / T.breathRecover);
    const want = this.holding ? T.swayHeldMils : T.swayMils * (1 + (T.swayWinded - 1) * this.winded);
    this.sway = damp(this.sway, want, this.holding ? 5.5 : 3, dt);
    const t = this.t * (1 + this.winded * 0.5), S = this.sway * MIL;
    this.swayX = (Math.sin(t * 0.9) + 0.5 * Math.sin(t * 1.73 + 1.3) + 0.16 * Math.sin(t * 3.7)) / 1.5 * S;
    this.swayY = (0.8 * Math.sin(t * 1.35 + 0.6) + 0.45 * Math.sin(t * 0.71) + 0.4 * Math.sin(t * 2.1)) / 1.5 * S;
    if (this.holding) { const beat = audio.beat(dt, 0.95 - 0.42 * (1 - this.breath), 0.35 + 0.65 * (1 - this.breath)); this.swayY += beat * 0.13 * MIL * (1.2 - this.breath); }

    // recoil: stiff spring back to where you were, plus a small permanent drift you must correct
    for (let i = 0, n = 4, h = dt / n; i < n; i++) { this.kickV += (-this.kick * 260 - this.kickV * 21) * h; this.kick += this.kickV * h; this.kickXV += (-this.kickX * 220 - this.kickXV * 18) * h; this.kickX += this.kickXV * h; }
    if (this.drift.t > 0) { const u = Math.min(dt, this.drift.t) / 0.35; this.drift.t -= dt; this.yaw += this.drift.x * u; this.pitch += this.drift.y * u; }
    // bolt: opens after the scope settles, nudging the sight picture
    let boltX = 0, boltY = 0;
    if (this.bolt > 0) {
      const u = 1 - (this.bolt -= dt) / T.boltTime;
      if (this.boltStage === 0 && u > 0.42) { this.boltStage = 1; audio.bolt(0); } if (this.boltStage === 1 && u > 0.76) { this.boltStage = 2; audio.bolt(1); }
      const w = clamp((u - 0.4) / 0.6, 0, 1), e = Math.sin(w * Math.PI); this.boltAmt = e; boltX = -e * 5 * MIL; boltY = -Math.sin(w * Math.PI * 2) * 5 * MIL;
      if (this.bolt <= 0 && this.mag === 0) this.startReload();
    } else this.boltAmt = 0;
    if (this.reload > 0) {
      const u = 1 - (this.reload -= dt) / T.reloadTime; boltY -= Math.sin(clamp(u, 0, 1) * Math.PI) * 26 * MIL; this.boltAmt = Math.sin(clamp(u, 0, 1) * Math.PI);
      if (this.reload <= 0) { const n = Math.min(T.magSize - this.mag, this.reserve); this.mag += n; this.reserve -= n; audio.bolt(1); }
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const sh = this.shake ** 2 * 9 * MIL * T.shake, zk = 1 / Math.sqrt(this.zoom);

    this.st = clamp(this.st + (this.scoped ? dt : -dt) / 0.16, 0, 1);
    const target = this.scoped ? ZOOMS[this.zoomI] : this.binos ? 5 : 1;
    this.zoom = Math.exp(damp(Math.log(this.zoom), Math.log(target), 18, dt));
    const cam = this.camera, e = this.st * this.st * (3 - 2 * this.st), a = this.scoped ? 1 : 0;
    const yaw = this.yaw + this.swayX * a + (this.kickX * MIL + boltX) * a + rand(-1, 1) * sh * zk * 3, pitch = this.pitch + this.swayY * a + this.kick * MIL + boltY * a + rand(-1, 1) * sh * zk * 3;
    cam.rotation.set(pitch, yaw, this.kickX * 0.0009 * a + rand(-1, 1) * sh * 0.6, 'YXZ');
    // third person sits behind and above the shooter; the scope sits at the rifle
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw), back = this.binos ? 0 : 4.4 * (1 - e), up = lerp(2.15, 0.5, this.binos ? 1 : e), side = this.binos ? 0 : 1.35 * (1 - e);
    cam.position.set(PLAYER_POS.x + sx * back + cz * side, PLAYER_POS.y + up, PLAYER_POS.z + cz * back - sx * side);
    const asp = innerWidth / innerHeight; cam.aspect = asp; // zoom is relative to the shorter screen side, so phones match desktop
    cam.fov = 2 * Math.atan(BASE / this.zoom * Math.max(1, 1 / asp) * (this.zoom < 1.5 && asp < 1 ? 0.8 : 1)) * 180 / Math.PI; cam.near = this.zoom > 2 ? 2 : 0.15; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.model.visible = this.st < 0.5 && !this.binos; this.model.position.copy(PLAYER_POS); this.model.rotation.y = this.yaw;
    // eye-relief shadow: the scope ring slides when the rifle moves
    this.maskX = damp(this.maskX, -this.kickX * 2.2 - this.boltAmt * 34, 16, dt); this.maskY = damp(this.maskY, this.kick * 5 + this.boltAmt * 26, 16, dt);
  }
  zero() { return 0.5 * T.gravity * T.zeroRange / (T.bulletSpeed * T.bulletSpeed); }
  pxPerMil() { return (innerHeight / 2) / Math.tan(this.camera.fov * Math.PI / 360) * MIL; }
}
