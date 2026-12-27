import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smooth, noise, fbm, rng } from './util.js';

const SIZE = 1100, N = 361, CELL = SIZE / (N - 1), HALF = SIZE / 2;
export const PLAYER_POS = new THREE.Vector3(0, 0, 332); // y filled in by buildTerrain

// ---- convoy loop: near leg ~290 m from the ridge, far leg ~530 m
const LOOP = [[-250, 20], [-150, 70], [-40, 45], [60, 75], [170, 40], [255, -20], [230, -110], [130, -170],
  [20, -145], [-90, -195], [-200, -160], [-275, -70]];
const curve = new THREE.CatmullRomCurve3(LOOP.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
curve.arcLengthDivisions = 1200;
const RN = 900;
const roadPts = curve.getSpacedPoints(RN).slice(0, RN);
export const road = {
  length: curve.getLength(),
  // Position + heading at distance s along the loop.
  at(s, out) {
    const u = (((s / this.length) % 1) + 1) % 1 * RN, i = Math.floor(u), f = u - i;
    const a = roadPts[i % RN], b = roadPts[(i + 1) % RN];
    out.x = lerp(a.x, b.x, f); out.z = lerp(a.z, b.z, f);
    const p = roadPts[(i + RN - 2) % RN], q = roadPts[(i + 3) % RN];
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz);
    out.tx = dx / l; out.tz = dz / l;
    return out;
  },
};

function rawHeight(x, z) {
  let h = fbm(x * 0.006 + 40, z * 0.006 + 40, 3) * 15 - 7 + fbm(x * 0.024, z * 0.03, 2) * 3;
  // our ridge: steep near the lip so nothing blocks the view down
  const wob = (noise(x * 0.012 + 5, 3) - 0.5) * 50 * smooth(25, 110, Math.abs(x));
  const u = clamp((z + wob - 225) / 105, 0, 1);
  h = h * (1 - u * 0.8) + 46 * Math.pow(u, 1.7) + 18 * smooth(345, 520, z);
  // far wall and flanks
  h += smooth(-290, -510, z) * (35 + 50 * noise(x * 0.008, 7));
  h += smooth(330, 540, Math.abs(x)) * (22 + 45 * noise(z * 0.009, x > 0 ? 11 : 23));
  return h;
}

const H = new Float32Array(N * N);
export function heightAt(x, z) { // exact match with the rendered triangles
  const gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * N + i;
  const b = H[k + 1], c = H[k + N];
  if (fx + fz < 1) { const a = H[k]; return a + (b - a) * fx + (c - a) * fz; }
  const d = H[k + N + 1]; return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

function roadInfo(x, z) {
  let best = 1e9, bi = 0;
  for (let i = 0; i < RN; i += 5) { const dx = roadPts[i].x - x, dz = roadPts[i].z - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
  for (let k = bi - 5; k <= bi + 5; k++) { const p = roadPts[(k + RN) % RN], dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = (k + RN) % RN; } }
  return [Math.sqrt(best), bi];
}
export const roadDistance = (x, z) => roadInfo(x, z)[0];

// First terrain hit along a segment, or null.
export function terrainHit(a, b, out) {
  if (b.y > heightAt(b.x, b.z)) return null;
  let lo = 0, hi = 1;
  for (let i = 0; i < 10; i++) {
    const m = (lo + hi) / 2, x = lerp(a.x, b.x, m), z = lerp(a.z, b.z, m);
    if (lerp(a.y, b.y, m) > heightAt(x, z)) lo = m; else hi = m;
  }
  return out.lerpVectors(a, b, hi);
}

// ---- static blocks. {x,z,w,d,h,rot}: used for rendering, bullet stops and enemy cover
export const BLOCKS = [
  { x: 35, z: -48, w: 11, d: 8, h: 4.2, rot: 0.15 }, { x: 58, z: -62, w: 8, d: 9, h: 6.5, rot: -0.1 },
  { x: 18, z: -72, w: 9, d: 7, h: 3.6, rot: 0.4 }, { x: 44, z: -28, w: 7, d: 0.6, h: 1.3, rot: 0.1 },
  { x: 24, z: -30, w: 6, d: 0.6, h: 1.3, rot: -0.12 }, { x: -128, z: -62, w: 9, d: 7, h: 3.8, rot: -0.3 },
  { x: -148, z: -50, w: 6, d: 0.7, h: 1.3, rot: 0.2 }, { x: -112, z: -40, w: 5, d: 0.7, h: 1.3, rot: -0.2 },
  { x: 100, z: 38, w: 5, d: 0.8, h: 1.3, rot: 0.1 }, { x: 88, z: 26, w: 4, d: 4, h: 3.2, rot: 0.3 },
  { x: -92, z: 22, w: 5, d: 0.8, h: 1.3, rot: 0 }, { x: -70, z: 12, w: 4, d: 3, h: 2.2, rot: 0.6 },
];

export function buildTerrain(scene) {
  // heights, with the road bed graded flat into the dunes
  const roadH = new Float32Array(RN);
  for (let i = 0; i < RN; i++) {
    let s = 0;
    for (let k = -24; k <= 24; k++) { const p = roadPts[(i + k + RN) % RN]; s += rawHeight(p.x, p.z); }
    roadH[i] = s / 49;
  }
  const perch = rawHeight(0, PLAYER_POS.z) + 1.2;
  const roadD = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * CELL - HALF, z = j * CELL - HALF, k = j * N + i;
    let h = rawHeight(x, z);
    const [d, ri] = roadInfo(x, z);
    roadD[k] = d;
    h = lerp(roadH[ri], h, smooth(8, 30, d));
    h = lerp(perch, h, smooth(3, 11, Math.hypot(x, z - PLAYER_POS.z)));
    H[k] = h;
  }
  PLAYER_POS.y = heightAt(PLAYER_POS.x, PLAYER_POS.z);

  const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), idx = new Uint32Array((N - 1) * (N - 1) * 6);
  for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    pos[k * 3] = i * CELL - HALF; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = j * CELL - HALF;
    uv[k * 2] = i / (N - 1); uv[k * 2 + 1] = j / (N - 1);
    if (i < N - 1 && j < N - 1) { idx[q++] = k; idx[q++] = k + N; idx[q++] = k + 1; idx[q++] = k + 1; idx[q++] = k + N; idx[q++] = k + N + 1; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();

  // colour map: sand, road, wheel ruts (about 1 m per texel)
  const T = 1024, px = new Uint8Array(T * T * 4);
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    const x = (i + 0.5) / T * SIZE - HALF, z = (j + 0.5) / T * SIZE - HALF;
    const gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const a = Math.floor(gx), b = Math.floor(gz), fx = gx - a, fz = gz - b, k = b * N + a;
    const d = lerp(lerp(roadD[k], roadD[k + 1], fx), lerp(roadD[k + N], roadD[k + N + 1], fx), fz);
    const slope = Math.abs(H[k + 1] - H[k]) + Math.abs(H[k + N] - H[k]);
    let v = 0.86 + 0.22 * fbm(x * 0.03, z * 0.03, 3) + 0.1 * (noise(x * 0.9, z * 0.9) - 0.5);
    const rock = smooth(1.6, 3.2, slope) * 0.6, r = 1 - smooth(3.2, 5.2, d + noise(x * 0.4, z * 0.4) * 1.2);
    v *= 1 - 0.2 * r - (d > 0.7 && d < 1.7 ? 0.1 : 0);
    const o = (j * T + i) * 4;
    px[o] = lerp(lerp(206, 150, rock), 176, r) * v; px[o + 1] = lerp(lerp(168, 116, rock), 146, r) * v;
    px[o + 2] = lerp(lerp(112, 84, rock), 108, r) * v; px[o + 3] = 255;
  }
  const map = new THREE.DataTexture(px, T, T);
  map.colorSpace = THREE.SRGBColorSpace; map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map }));
  ground.receiveShadow = true; scene.add(ground);

  // distant mountain ring
  const rg = new THREE.RingGeometry(520, 2600, 90, 14); rg.rotateX(-Math.PI / 2);
  const rp = rg.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i), z = rp.getZ(i), r = Math.hypot(x, z);
    rp.setY(i, -12 + smooth(700, 1500, r) * 330 * Math.pow(fbm(x * 0.0022 + 9, z * 0.0022 + 3, 4), 1.5) * 1.5 + smooth(560, 900, r) * 20);
  }
  const ring = new THREE.Mesh(rg.toNonIndexed(), new THREE.MeshLambertMaterial({ color: 0xb08a62 }));
  ring.geometry.computeVertexNormals(); scene.add(ring);

  // blocks
  const blockMat = new THREE.MeshLambertMaterial({ color: 0xb8976c });
  for (const b of BLOCKS) {
    const y = Math.min(heightAt(b.x - b.w / 2, b.z), heightAt(b.x + b.w / 2, b.z), heightAt(b.x, b.z - b.d / 2), heightAt(b.x, b.z + b.d / 2));
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h + 1.5, b.d), blockMat);
    m.position.set(b.x, y + (b.h - 1.5) / 2 + 0.3, b.z); m.rotation.y = b.rot;
    m.castShadow = m.receiveShadow = true; scene.add(m); m.updateMatrixWorld();
    b.mesh = m; b.r = Math.hypot(b.w, b.d) / 2;
    b.half = new THREE.Vector3(b.w / 2, (b.h + 1.5) / 2, b.d / 2);
  }

  // rocks and scrub: scale and motion cues inside the scope
  const R = rng(7), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
  const scatter = (g, mat, count, minRoad, size, tint) => {
    const im = new THREE.InstancedMesh(g, mat, count); let n = 0;
    for (let tries = 0; n < count && tries < count * 6; tries++) {
      const x = (R() - 0.5) * 900, z = R() * 720 - 420;
      if (fbm(x * 0.012 + 80, z * 0.012, 2) < 0.38 + R() * 0.2) continue;
      if (roadInfo(x, z)[0] < minRoad || Math.hypot(x, z - PLAYER_POS.z) < 16) continue;
      if (BLOCKS.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + 1)) continue;
      const k = size[0] + (size[1] - size[0]) * Math.pow(R(), 3);
      p.set(x, heightAt(x, z) + k * 0.15, z); q.setFromEuler(e.set(R() * 0.4, R() * 6.3, R() * 0.4));
      s.set(k * (0.8 + R() * 0.5), k * (0.6 + R() * 0.4), k * (0.8 + R() * 0.5));
      im.setMatrixAt(n, m4.compose(p, q, s)); im.setColorAt(n++, col.setHex(tint).multiplyScalar(0.8 + R() * 0.4));
    }
    im.count = n; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
  };
  scatter(new THREE.DodecahedronGeometry(0.6, 0), new THREE.MeshLambertMaterial({ flatShading: true }), 420, 7, [0.4, 4], 0x9c7a56);
  scatter(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshLambertMaterial({ flatShading: true }), 1000, 5.5, [0.5, 1.8], 0x7d7a45);
}
