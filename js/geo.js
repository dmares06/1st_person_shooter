import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp } from './util.js';

// ---------- noise
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  return lerp(lerp(lerp(h3(i, j, k), h3(i + 1, j, k), u), lerp(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), lerp(lerp(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), lerp(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w);
}

// ---------- signed distance sculpting: shapes are functions (x,y,z) -> distance
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const cone = (a, b, r0, r1) => { // tapered capsule
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l = bx * bx + by * by + bz * bz || 1e-9;
  return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * bx + py * by + pz * bz) / l, 0, 1); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (r0 + (r1 - r0) * t); };
};
export const ell = (c, r) => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.sqrt(a * a + b * b + d * d); return (k - 1) * Math.min(r[0], r[1], r[2]); };
export const rbox = (c, h, r) => (x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; };
export const union = (k, ...f) => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = k ? smin(d, f[i](x, y, z), k) : Math.min(d, f[i](x, y, z)); return d; };

// A local frame: o origin, up (local +y), fwd (local +z). Shapes modelled once can be worn in any pose.
export class Frame {
  constructor(o, up, fwd) {
    const V = (a) => new THREE.Vector3(...a); this.o = V(o); this.y = V(up).normalize(); this.z = V(fwd); this.z.addScaledVector(this.y, -this.z.dot(this.y)).normalize(); this.x = new THREE.Vector3().crossVectors(this.y, this.z);
    this.m = new THREE.Matrix4().makeBasis(this.x, this.y, this.z).setPosition(this.o);
  }
  put(f) { const { o, x: X, y: Y, z: Z } = this; return (x, y, z) => { x -= o.x; y -= o.y; z -= o.z; return f(x * X.x + y * X.y + z * X.z, x * Y.x + y * Y.y + z * Y.z, x * Z.x + y * Z.y + z * Z.z); }; }
  at(x, y, z) { const v = new THREE.Vector3(x, y, z).applyMatrix4(this.m); return [v.x, v.y, v.z]; }
}

// Surface nets over a sparse grid: only blocks near the surface are evaluated densely.
export function sculpt(f, min, max, h, color) {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1, ny = Math.ceil((max[1] - min[1]) / h) + 1, nz = Math.ceil((max[2] - min[2]) / h) + 1, D = new Float32Array(nx * ny * nz), B = 5, lim = h * B * 0.87 * 1.4;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(min[0] + (i + B / 2) * h, min[1] + (j + B / 2) * h, min[2] + (k + B / 2) * h), near = Math.abs(c) < lim;
    for (let c2 = k; c2 < Math.min(k + B, nz); c2++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++) D[(c2 * ny + b) * nx + a] = near ? f(min[0] + a * h, min[1] + b * h, min[2] + c2 * h) : c;
  }
  const P = [], id = new Int32Array(nx * ny * nz).fill(-1), I = [], sx = 1, sy = nx, sz = nx * ny, E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], g = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = k * sz + j * sy + i; let m = 0; for (let c = 0; c < 8; c++) { g[c] = D[o + (c & 1) + (c >> 1 & 1) * sy + (c >> 2) * sz]; if (g[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue; let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) if ((g[a] < 0) !== (g[b] < 0)) { const t = g[a] / (g[a] - g[b]); x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t); n++; }
    id[o] = P.length / 3; P.push(min[0] + (i + x / n) * h, min[1] + (j + y / n) * h, min[2] + (k + z / n) * h);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = k * sz + j * sy + i, s = D[o] < 0;
    if (s !== D[o + sx] < 0) quad(id[o - sy - sz], id[o - sz], id[o], id[o - sy], !s);
    if (s !== D[o + sy] < 0) quad(id[o - sx - sz], id[o - sx], id[o], id[o - sz], !s);
    if (s !== D[o + sz] < 0) quad(id[o - sx - sy], id[o - sy], id[o], id[o - sx], !s);
  }
  const n = P.length / 3, N = new Float32Array(n * 3), C = new Float32Array(n * 3), e = h * 0.6, c = [1, 1, 1];
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], p = f(x + e, y - e, z - e), q0 = f(x - e, y - e, z + e), r = f(x - e, y + e, z - e), w = f(x + e, y + e, z + e), a = p - q0 - r + w, b = r + w - p - q0, d = q0 + w - p - r, l = Math.hypot(a, b, d) || 1;
    N[i * 3] = a / l; N[i * 3 + 1] = b / l; N[i * 3 + 2] = d / l; const q = color ? color(x, y, z) : c; C.set(q, i * 3);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setIndex(I); return geo;
}

// ---------- Kit: many small primitives merged into one vertex-coloured mesh (one draw call)
const G = {}, once = (k, f) => (G[k] ??= f().toNonIndexed());
const col = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Eu = new THREE.Euler(), Va = new THREE.Vector3(), Vb = new THREE.Vector3(), Vs = new THREE.Vector3(), NM = new THREE.Matrix3();
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.base = null; }
  geo(g, c, m, jitter = 0) {
    if (g.index) g = g.toNonIndexed(); if (this.base) m = this.base.clone().multiply(m); NM.getNormalMatrix(m); col.set(c); if (jitter) col.multiplyScalar(1 + (Math.random() - 0.5) * jitter); const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { Va.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(Va.x, Va.y, Va.z); Va.fromBufferAttribute(n, i).applyMatrix3(NM).normalize(); this.n.push(Va.x, Va.y, Va.z); this.c.push(col.r, col.g, col.b); } return this;
  }
  xf(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) { return M.clone().compose(Va.set(x, y, z), Q.setFromEuler(Eu.set(rx, ry, rz)), Vs.set(sx, sy, sz)); }
  box(c, w, h, d, x, y, z, rx, ry, rz) { return this.geo(once('b', () => new THREE.BoxGeometry(1, 1, 1)), c, this.xf(x, y, z, w, h, d, rx, ry, rz)); }
  ball(c, w, h, d, x, y, z, rx, ry, rz) { return this.geo(once('s', () => new THREE.SphereGeometry(0.5, 14, 10)), c, this.xf(x, y, z, w, h, d, rx, ry, rz)); }
  // chamfered box
  rb(c, w, h, d, x, y, z, rx, ry, rz, r = 0.02) { const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelSize: r, bevelThickness: r, bevelSegments: 2 }); g.translate(0, 0, -d / 2 + r); return this.geo(g, c, this.xf(x, y, z, 1, 1, 1, rx, ry, rz)); }
  // cylinder / cone between two points
  rod(c, a, b, r0, r1 = r0, seg = 10) { Va.set(...a); Vb.set(...b); const l = Va.distanceTo(Vb), g = new THREE.CylinderGeometry(r1, r0, l, seg), m = new THREE.Matrix4().compose(Va.clone().lerp(Vb, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), Vb.clone().sub(Va).normalize()), new THREE.Vector3(1, 1, 1)); return this.geo(g, c, m); }
  limb(c, a, b, r0, r1 = r0, seg = 9) { this.rod(c, a, b, r0, r1, seg); this.ball(c, r0 * 2, r0 * 2, r0 * 2, ...a); return this.ball(c, r1 * 2, r1 * 2, r1 * 2, ...b); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g; }
}
