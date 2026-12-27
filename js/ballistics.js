import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { noise } from './util.js';
import { terrainHit, BLOCKS } from './terrain.js';

const inv = new THREE.Matrix4(), la = new THREE.Vector3(), lb = new THREE.Vector3(), tmp = new THREE.Vector3(), g = new THREE.Vector3();

// Segment a->b against a mesh-local box. Returns 0..1 along the segment, or -1.
export function segBox(a, b, mesh, half, pad) {
  inv.copy(mesh.matrixWorld).invert(); la.copy(a).applyMatrix4(inv); lb.copy(b).applyMatrix4(inv);
  let t0 = 0, t1 = 1;
  for (const k of ['x', 'y', 'z']) {
    const d = lb[k] - la[k], h = half[k] + pad;
    if (Math.abs(d) < 1e-9) { if (Math.abs(la[k]) > h) return -1; continue; }
    let u = (-h - la[k]) / d, v = (h - la[k]) / d; if (u > v) [u, v] = [v, u];
    if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return -1;
  }
  return t0;
}

function segPointDist2(a, b, p) {
  tmp.subVectors(b, a); const l2 = tmp.lengthSq();
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * tmp.x + (p.y - a.y) * tmp.y + (p.z - a.z) * tmp.z) / l2)) : 0;
  return tmp.multiplyScalar(t).add(a).distanceToSquared(p);
}

// Nearest thing on the segment. targets: [{center, radius, parts:[{mesh, half, zone, ...}]}]
export function traceSegment(a, b, targets, pad = 0) {
  let best = 2, hit = null;
  for (const t of targets) {
    if (segPointDist2(a, b, t.center) > t.radius * t.radius) continue;
    for (const p of t.parts) {
      if (p.off) continue;
      const u = segBox(a, b, p.mesh, p.half, p.pad ?? pad);
      if (u >= 0 && u < best) { best = u; hit = { target: t, part: p, zone: p.zone }; }
    }
  }
  for (const bl of BLOCKS) {
    if (segPointDist2(a, b, bl.mesh.position) > (bl.r + bl.h) ** 2) continue;
    const u = segBox(a, b, bl.mesh, bl.half, 0);
    if (u >= 0 && u < best) { best = u; hit = { zone: 'wall' }; }
  }
  const gp = terrainHit(a, b, new THREE.Vector3());
  if (gp) { const u = gp.distanceTo(a) / b.distanceTo(a); if (u < best) { best = u; hit = { zone: 'ground' }; } }
  if (hit) hit.point = new THREE.Vector3().lerpVectors(a, b, best);
  return hit;
}

export const wind = {
  vec: new THREE.Vector3(), speed: 0, side: 1, t: 0,
  reset() { this.side = Math.random() < 0.5 ? -1 : 1; this.t = Math.random() * 500; this.update(0); },
  update(dt) {
    this.t += dt;
    this.speed = T.windStrength * (0.3 + 0.7 * noise(this.t * 0.07, 1));
    const a = (noise(this.t * 0.03, 9) - 0.5) * 1.6; // mostly crosswind
    this.vec.set(Math.cos(a) * this.side, 0, Math.sin(a)).multiplyScalar(this.speed);
  },
};

export const zeroAngle = () => 0.5 * T.gravity * T.zeroRange / (T.bulletSpeed * T.bulletSpeed);

// Hold needed at a distance, in mils. up = aim above the target; right = aim right of it.
export function holdFor(dist, crosswind) {
  const t = dist / T.bulletSpeed;
  return { up: (0.5 * T.gravity * t * t / dist - zeroAngle()) * 1000, right: -0.5 * crosswind * T.windDrift * t * t / dist * 1000, time: t };
}

export class Bullets {
  constructor() { this.list = []; }
  fire(pos, dir) {
    const b = { pos: pos.clone(), vel: dir.clone().multiplyScalar(T.bulletSpeed), dir: dir.clone(), from: pos.clone(), t: 0 };
    this.list.push(b); return b;
  }
  update(dt, targets, onHit) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i], n = Math.max(1, Math.ceil(T.bulletSpeed * dt / 6)), h = dt / n;
      let done = false;
      for (let k = 0; k < n && !done; k++) {
        g.set(wind.vec.x * T.windDrift, -T.gravity, wind.vec.z * T.windDrift);
        const next = b.pos.clone().addScaledVector(b.vel, h).addScaledVector(g, 0.5 * h * h);
        b.vel.addScaledVector(g, h);
        const hit = traceSegment(b.pos, next, targets, T.hitPadding);
        if (hit) { done = true; b.pos.copy(hit.point); hit.dist = hit.point.distanceTo(b.from); hit.dir = b.vel.clone().normalize(); hit.bullet = b; this.list.splice(i, 1); onHit(hit); }
        else b.pos.copy(next);
      }
      b.t += dt;
      if (!done && b.t > 4) this.list.splice(i, 1);
    }
  }
}
