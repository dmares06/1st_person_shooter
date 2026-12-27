import * as THREE from '../vendor/three.module.min.js';
import { clamp, smooth } from './util.js';
import { noise3, smin, smax, cone, ell, rbox, union, Frame, sculpt, Kit } from './geo.js';
import { mats, textTexture } from './materials.js';

// Poses: joint positions in metres. Forward is -z, so the same body lies behind the rifle or stands for inspection.
const POSES = {
  prone: {
    pelvis: [0.1, 0.17, 0.86], waist: [0.07, 0.2, 0.66], chest: [0.04, 0.23, 0.36], neck: [0.025, 0.31, 0.18], torsoF: [0, -1, -0.12], head: [0.03, 0.418, 0.1], headUp: [0.1, 1, 0.12], headF: [0, -0.02, -1],
    R: { sh: [0.24, 0.27, 0.25], el: [0.31, 0.07, 0.05], ha: [0.107, 0.222, -0.073], hip: [0.2, 0.15, 0.9], kn: [0.38, 0.09, 1.3], an: [0.5, 0.09, 1.7], toe: [0.74, 0.04, 1.8] },
    L: { sh: [-0.17, 0.28, 0.24], el: [-0.24, 0.07, -0.06], ha: [0.0, 0.245, -0.37], hip: [0.0, 0.15, 0.92], kn: [-0.12, 0.09, 1.36], an: [-0.24, 0.09, 1.78], toe: [-0.47, 0.04, 1.89] },
    rifle: [[0.04, 0.36, -0.2], [0, 0, 0]], palmR: [-1, 0, -0.1], palmL: [0, 1, 0.1],
  },
  stand: {
    pelvis: [0, 0.98, 0.0], waist: [0, 1.1, -0.005], chest: [0, 1.33, 0.0], neck: [0, 1.53, 0.012], torsoF: [0, 0, -1], head: [0, 1.695, -0.015], headUp: [0, 1, 0.03], headF: [-0.16, -0.03, -1],
    R: { sh: [0.196, 1.45, 0.02], el: [0.33, 1.18, 0.06], ha: [0.19, 1.0, -0.19], hip: [0.105, 0.93, 0], kn: [0.15, 0.51, -0.05], an: [0.17, 0.1, 0.03], toe: [0.22, 0.045, -0.17] },
    L: { sh: [-0.196, 1.45, 0.02], el: [-0.34, 1.19, 0.03], ha: [-0.17, 0.95, -0.27], hip: [-0.105, 0.93, 0], kn: [-0.13, 0.51, -0.03], an: [-0.14, 0.1, 0.05], toe: [-0.19, 0.045, -0.15] },
    rifle: [[0.13, 1.07, -0.215], [-0.42, 1.0, 0.12]], palmR: [-0.7, 0.2, -0.7], palmL: [0.1, 0.9, 0.3],
  },
};
const TAN = '#8a7450', COY = [0.27, 0.195, 0.11], sub = (a, b) => a.map((v, i) => v - b[i]), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), add = (a, b) => a.map((v, i) => v + b[i]);
const box = (pts, p) => [[0, 1, 2].map((k) => Math.min(...pts.map((q) => q[k])) - p), [0, 1, 2].map((k) => Math.max(...pts.map((q) => q[k])) + p)];
const bounds = (F, a, b) => { const c = []; for (let i = 0; i < 8; i++) c.push(F.at(i & 1 ? a[0] : b[0], i & 2 ? a[1] : b[1], i & 4 ? a[2] : b[2])); return box(c, 0.02); };

function glove(side, S, palm, res) { // fingers closed round a grip
  const F = new Frame(S.ha, sub(S.ha, S.el), palm), s = side, f = [rbox([0, 0.045, 0], [0.041, 0.05, 0.017], 0.014), cone([0, -0.05, 0], [0, 0.0, 0], 0.034, 0.031)];
  for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.0205, l = [0.036, 0.042, 0.039, 0.03][i], y = 0.092; f.push(cone([x, y, 0], [x, y + l, 0.02], 0.0108, 0.0104), cone([x, y + l, 0.02], [x * 0.95, y + l * 0.75, 0.054], 0.0104, 0.0095), cone([x * 0.95, y + l * 0.75, 0.054], [x * 0.9, y - 0.004, 0.06], 0.0095, 0.0085)); }
  f.push(cone([s * 0.036, 0.02, 0.005], [s * 0.058, 0.055, 0.03], 0.0145, 0.0125), cone([s * 0.058, 0.055, 0.03], [s * 0.04, 0.088, 0.052], 0.0125, 0.0105));
  const knuckle = f.length; f.push(rbox([0, 0.082, -0.017], [0.037, 0.012, 0.009], 0.008)); const d = union(0.011, ...f), k = f[knuckle];
  const shape = F.put(d), kn = F.put(k), fr = F.put((x, y) => y);
  return sculpt(shape, ...bounds(F, [-0.085, -0.09, -0.04], [0.085, 0.16, 0.085]), res, (x, y, z) => (kn(x, y, z) < 0.003 ? [0.035, 0.033, 0.03] : fr(x, y, z) < 0.004 ? [0.05, 0.045, 0.035] : [0.19, 0.145, 0.09]));
}

export function buildRifle() {
  const g = new THREE.Group(), k = new Kit(), S = '#7d6a48', D = '#23211e', B = '#2f2c28';
  // stock, chassis, magazine, grip
  k.rb(S, 0.046, 0.105, 0.2, 0, -0.045, 0.27, 0, 0, 0, 0.012); k.rb(D, 0.042, 0.125, 0.026, 0, -0.045, 0.38, 0, 0, 0, 0.01); k.rb(S, 0.036, 0.03, 0.16, 0, 0.022, 0.25, 0, 0, 0, 0.012); k.rod(D, [0, 0.0, 0.1], [0, 0.0, 0.24], 0.016); k.rod(D, [0, -0.07, 0.14], [0, -0.07, 0.24], 0.009);
  k.rb(S, 0.05, 0.058, 0.42, 0, -0.042, -0.07, 0, 0, 0, 0.012); k.rb(S, 0.034, 0.11, 0.045, 0, -0.115, 0.085, 0.32, 0, 0, 0.012); k.rb(D, 0.03, 0.09, 0.075, 0, -0.105, -0.045, -0.06, 0, 0, 0.006); k.rod(D, [0, -0.075, 0.055], [0, -0.075, 0.005], 0.003); k.rod(D, [0, -0.075, 0.03], [0, -0.052, 0.025], 0.003);
  k.rb(S, 0.056, 0.056, 0.36, 0, -0.028, -0.45, 0, 0, 0, 0.012); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box(D, 0.003, 0.014, 0.034, s * 0.0275, -0.028, -0.32 - i * 0.052);
  k.rod(B, [0, 0, 0.1], [0, 0, -0.2], 0.0195, 0.0195, 16); k.rod(D, [0, 0, -0.2], [0, 0, -0.93], 0.0145, 0.0115, 16); k.rod(D, [0, 0, -0.9], [0, 0, -1.12], 0.021, 0.021, 18); k.rod('#0c0b0a', [0, 0, -1.12], [0, 0, -1.123], 0.009);
  for (let i = 0; i < 15; i++) k.box(D, 0.021, 0.006, 0.01, 0, 0.022, 0.06 - i * 0.019); k.box(D, 0.018, 0.006, 0.3, 0, 0.018, -0.075);
  // scope: tube, bells, turrets, rings
  const y = 0.073; k.rod(D, [0, y, 0.115], [0, y, -0.25], 0.0165, 0.0165, 18); k.rod(D, [0, y, 0.045], [0, y, 0.09], 0.0165, 0.0225, 18); k.rod(D, [0, y, 0.09], [0, y, 0.15], 0.0225, 0.0225, 18); k.rod(D, [0, y, -0.2], [0, y, -0.27], 0.0165, 0.031, 20); k.rod(D, [0, y, -0.27], [0, y, -0.36], 0.031, 0.031, 20); k.rod('#4a3b63', [0, y, -0.345], [0, y, -0.3605], 0.027, 0.027, 20);
  k.rod(B, [0, y, -0.06], [0, y + 0.044, -0.06], 0.014, 0.014, 14); k.rod(B, [0, y, -0.06], [0.04, y, -0.06], 0.013, 0.013, 14); for (const z of [0.02, -0.14]) { k.rb(B, 0.042, 0.03, 0.022, 0, y - 0.022, z, 0, 0, 0, 0.004); k.rod(B, [0, y, z - 0.011], [0, y, z + 0.011], 0.021, 0.021, 18); }
  // scrim wrap, bipod, sling
  for (let i = 0; i < 9; i++) k.rod(i % 2 ? '#8d7a55' : '#6d6042', [0, 0, -0.6 - i * 0.025], [0.002, 0.001, -0.619 - i * 0.025], 0.018 + (i % 3) * 0.0015, 0.0175, 9);
  for (const s of [-1, 1]) { k.rod(D, [s * 0.018, -0.05, -0.58], [s * 0.1, -0.31, -0.63], 0.0085, 0.006); k.ball('#141312', 0.026, 0.02, 0.026, s * 0.1, -0.31, -0.63); }
  const body = new THREE.Mesh(k.build(), mats.worn); body.castShadow = true; g.add(body);
  const b = new Kit(); b.rod('#8b8a86', [0, 0, 0], [0, 0, 0.09], 0.0095, 0.0095, 12); b.rod('#8b8a86', [0, 0, 0.075], [0.052, -0.022, 0.085], 0.005); b.ball('#1a1917', 0.024, 0.024, 0.024, 0.056, -0.024, 0.086); const bolt = g.bolt = new THREE.Mesh(b.build(), mats.worn); bolt.position.set(0, 0, 0.06); g.add(bolt);
  return g;
}

export function buildSoldier(poseName, name, fine = 1) {
  const J = POSES[poseName], g = new THREE.Group(), T = new Frame(J.chest, sub(J.neck, J.waist), J.torsoF), H = new Frame(J.head, J.headUp, J.headF), R = J.R, L = J.L, prone = poseName === 'prone', q = 1 / fine;
  const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const folds = (x, y, z) => (noise3(x * 17, y * 26, z * 17) - 0.5) * 0.013 + (noise3(x * 46 + 9, y * 60, z * 46) - 0.5) * 0.0045 + (Math.abs(noise3(x * 13 + 3, y * 22 + 5, z * 13) - 0.5) - 0.2) * 0.016;
  const pull = (j, r) => (x, y, z) => { const d = Math.hypot(x - j[0], y - j[1], z - j[2]); return d > r ? 0 : (1 - d / r) * Math.sin(d * 210 + noise3(x * 12, y * 12, z * 12) * 5) * 0.0042; }; // creases bunch round joints
  // --- torso and arms: shirt
  const shirt = union(0.055, T.put(ell([0, 0.02, 0], [0.175, 0.23, 0.115])), cone(J.waist, J.chest, 0.142, 0.147), cone(R.sh, L.sh, 0.074, 0.074), cone(J.neck, mix(J.neck, J.chest, 0.4), 0.062, 0.1));
  const sleeve = (S) => { const c = union(0.03, cone(S.sh, S.el, 0.073, 0.058), cone(S.el, mix(S.el, S.ha, 0.4), 0.057, 0.055), cone(mix(S.el, S.ha, 0.4), mix(S.el, S.ha, 0.84), 0.055, 0.038)), a = pull(S.el, 0.14), b = pull(S.sh, 0.12), e = pull(S.ha, 0.13); return (x, y, z) => c(x, y, z) + folds(x, y, z) + a(x, y, z) + b(x, y, z) * 0.7 + e(x, y, z) * 0.6; };
  const sR = sleeve(R), sL = sleeve(L), cuff = (S) => cone(mix(S.el, S.ha, 0.74), mix(S.el, S.ha, 0.8), 0.041, 0.041);
  const cR = cuff(R), cL = cuff(L), upR = (x, y, z) => smin(sR(x, y, z), cR(x, y, z), 0.006);
  const arms = (x, y, z) => smin(smin(shirt(x, y, z) + folds(x, y, z), sL(x, y, z), 0.05), cL(x, y, z), 0.006);
  mesh(sculpt(arms, ...box([J.waist, J.neck, L.sh, L.el, L.ha, R.sh], 0.2), 0.0095 * q), mats.camo);
  // the right arm is its own piece so it can work the bolt
  const arm = g.arm = new THREE.Group(); arm.position.set(...R.el); g.add(arm); const put = (geo, mat) => { geo.translate(-R.el[0], -R.el[1], -R.el[2]); const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; arm.add(m); return m; };
  mesh(sculpt((x, y, z) => cone(R.sh, R.el, 0.071, 0.055)(x, y, z) + folds(x, y, z) + pull(R.el, 0.14)(x, y, z), ...box([R.sh, R.el], 0.1), 0.0095 * q), mats.camo);
  const fore = cone(R.el, R.ha, 0.055, 0.036); put(sculpt((x, y, z) => smax(upR(x, y, z), fore(x, y, z) - 0.03, 0.01), ...box([R.el, R.ha], 0.09), 0.008 * q), mats.camo);
  put(glove(1, R, J.palmR, 0.0044 * q), mats.nylon); mesh(glove(-1, L, J.palmL, 0.0044 * q), mats.nylon);
  // --- trousers with cargo pockets, knee pads, boots
  const leg = (S) => { const F = new Frame(mix(S.hip, S.kn, 0.55), sub(S.hip, S.kn), J.torsoF), side = S === R ? 1 : -1, sg = F.x.x * side > 0 ? 1 : -1, c = union(0.035, cone(S.hip, S.kn, 0.108, 0.078), cone(S.kn, mix(S.kn, S.an, 0.42), 0.077, 0.081), cone(mix(S.kn, S.an, 0.42), mix(S.kn, S.an, 0.84), 0.081, 0.067)), p = F.put(rbox([sg * 0.094, 0, -0.01], [0.022, 0.085, 0.065], 0.014)), fl = F.put(rbox([sg * 0.103, 0.062, -0.01], [0.022, 0.025, 0.069], 0.01)), a = pull(S.kn, 0.2), b = pull(mix(S.kn, S.an, 0.85), 0.16); return (x, y, z) => smin(smin(c(x, y, z) + folds(x, y, z) * 1.25 + a(x, y, z) + b(x, y, z) * 1.4, p(x, y, z) + folds(x, y, z) * 0.4, 0.012), fl(x, y, z), 0.004); };
  const lR = leg(R), lL = leg(L), hips = union(0.05, cone(R.hip, L.hip, 0.108, 0.108), cone(J.pelvis, J.waist, 0.138, 0.14));
  mesh(sculpt((x, y, z) => smin(hips(x, y, z) + folds(x, y, z), Math.min(lR(x, y, z), lL(x, y, z)), 0.035), ...box([J.waist, R.hip, L.hip, R.kn, L.kn, R.an, L.an], 0.16), 0.0105 * q), mats.camo);
  const bootOf = (S) => { const F = new Frame(S.an, sub(S.kn, S.an), sub(S.toe, S.an)), len = Math.hypot(...sub(S.toe, S.an)), t = F.put((x, y, z) => { let d = union(0.03, cone([0, 0.13, -0.005], [0, 0, -0.005], 0.052, 0.046), cone([0, -0.045, -0.035], [0, -0.05, 0.13], 0.043, 0.041), ell([0, -0.052, 0.15], [0.047, 0.04, 0.062]))(x, y, z); d = smin(d, rbox([0, -0.092, 0.05], [0.047, 0.014, 0.142], 0.012)(x, y, z), 0.006); if (z > 0.02 && y > -0.04) d += Math.abs(x) < 0.02 ? 0.002 * Math.sin(y * 330 + z * 330) : 0; return d; }), pr = prone ? S.an : null;
    return mesh(sculpt(t, ...bounds(F, [-0.08, -0.13, -0.11], [0.08, 0.2, 0.24]), 0.0062 * q, ((yf) => (x, y, z) => (yf(x, y, z) < -0.08 ? [0.045, 0.04, 0.032] : [0.33, 0.235, 0.14]))(F.put((x, y) => y))), mats.nylon); };
  bootOf(R); bootOf(L);
  const pads = [R, L].map((S) => { const F = new Frame(S.kn, sub(S.hip, S.kn), prone ? [0, -1, 0] : [0, 0, -1]); return [F, F.put((x, y, z) => smax(ell([0, 0, 0.045], [0.066, 0.088, 0.05])(x, y, z), -(z - 0.03), 0.01))]; });
  for (const [F, f] of pads) mesh(sculpt(f, ...bounds(F, [-0.08, -0.1, 0], [0.08, 0.1, 0.11]), 0.007 * q, () => [0.16, 0.13, 0.085]), mats.nylon);

  // --- plate carrier, modelled in the chest frame (+z out of the chest)
  const zF = 0.128, zB = -0.128, pouch = (x, y, z, w, h, d) => { const b = rbox([x, y, z], [w, h, d], 0.012), f = rbox([x, y + h * 0.72, z], [w + 0.002, h * 0.34, d + 0.004], 0.008); return (a, c, e) => Math.min(b(a, c, e), f(a, c, e)); };
  const plate = (z) => (x, y, zz) => { const b = rbox([0, 0.01, z], [0.142, 0.17, 0.02], 0.016)(x, y, zz - Math.abs(x) ** 2 * (z > 0 ? -1.1 : 1.1)); return smax(b, (Math.abs(x) * 0.8 + y - 0.225) * 0.78, 0.015); };
  const strap = (s) => { const pts = [[s * 0.098, 0.13, zF], [s * 0.112, 0.205, 0.075], [s * 0.115, 0.225, 0], [s * 0.112, 0.2, -0.08], [s * 0.098, 0.13, zB]], c = pts.slice(1).map((p, i) => cone(pts[i], p, 0.023, 0.023)); return (x, y, z) => { let d = 9; for (const f of c) d = Math.min(d, f(x, y, z)); return smax(d, Math.abs(Math.abs(x) - 0.108) - 0.03, 0.006); }; };
  const belt = (y0, h, rx, rz) => (x, y, z) => { const k = Math.hypot(x / rx, z / rz), d = (k - 1) * rz; return smax(Math.abs(d) - 0.011, Math.abs(y - y0) - h, 0.006); };
  const gear = [plate(zF), plate(zB), strap(1), strap(-1), belt(-0.07, 0.062, 0.176, 0.142), belt(-0.232, 0.024, 0.156, 0.152)];
  for (const x of [-0.086, 0, 0.086]) gear.push(pouch(x, -0.085, zF + 0.038, 0.038, 0.066, 0.017)); // magazines
  gear.push(pouch(-0.052, 0.062, zF + 0.026, 0.055, 0.034, 0.01), pouch(0.182, -0.075, 0.0, 0.022, 0.075, 0.04), pouch(-0.185, -0.08, 0.01, 0.026, 0.062, 0.058), pouch(0.09, -0.24, 0.145, 0.05, 0.05, 0.026), pouch(-0.14, -0.245, 0.095, 0.034, 0.045, 0.04), pouch(0, -0.09, zB - 0.035, 0.09, 0.06, 0.022), pouch(0, 0.07, zB - 0.032, 0.075, 0.09, 0.02));
  const vest = (x, y, z) => { let d = 9; for (const f of gear) { const e = f(x, y, z); if (e < d) d = e; } return d; };
  const rows = (x, y, z) => { const w = ((y + 1) % 0.038) / 0.038, line = w < 0.62 ? 1.16 : 0.66, st = ((x + 1) % 0.038) / 0.038 < 0.1 ? 0.75 : 1, v = line * st * (0.9 + 0.2 * noise3(x * 30, y * 30, z * 30)); return COY.map((c) => c * v); };
  const vestF = T.put(vest); let gx; const colF = (() => { const X = T.put((x) => x), Y = T.put((x, y) => y), Z = T.put((x, y, z) => z); return (x, y, z) => rows(X(x, y, z), Y(x, y, z), Z(x, y, z)); })();
  const vg = sculpt(vestF, ...bounds(T, [-0.26, -0.33, -0.23], [0.26, 0.28, 0.23]), 0.0068 * q, colF); mesh(vg, mats.nylon);

  // --- head
  // chin strap: raised and dyed directly on the face so it follows the jaw
  const strapAt = (ax, y, z) => { const u = (0.05 - y) / 0.135, side = y < 0.06 && y > -0.088 && ax > 0.03 ? smooth(0.0095, 0.0055, Math.abs(z - 0.028 - u * 0.03)) : 0, chin = z > 0.035 && ax < 0.06 ? smooth(0.011, 0.007, Math.abs(y + 0.086)) : 0; return Math.max(side, chin); };
  const face = (x, y, z) => { // chin -y, nose +z
    let d = union(0.05, ell([0, 0.045, -0.012], [0.074, 0.093, 0.096]), ell([0, -0.035, 0.02], [0.053, 0.072, 0.072]), cone([0, -0.13, -0.035], [0, -0.03, -0.03], 0.057, 0.055))(x, y, z); const ax = Math.abs(x);
    d = smin(d, ell([0, -0.083, 0.06], [0.026, 0.02, 0.024])(x, y, z), 0.03); d = smin(d, cone([0, 0.026, 0.083], [0, -0.013, 0.108], 0.0085, 0.0125)(x, y, z), 0.014); d = smin(d, ell([ax > 0 ? 0.0115 : 0, -0.017, 0.096], [0.0095, 0.007, 0.011])(ax, y, z), 0.007);
    d = smin(d, cone([0.012, 0.043, 0.082], [0.046, 0.04, 0.064], 0.0065, 0.006)(ax, y, z), 0.018); d = smax(d, -ell([0.031, 0.022, 0.093], [0.017, 0.012, 0.016])(ax, y, z), 0.014); d = smin(d, ell([0.045, -0.004, 0.062], [0.021, 0.016, 0.016])(ax, y, z), 0.022);
    d = smin(d, ell([0, -0.0425, 0.089], [0.0205, 0.0042, 0.0075])(x, y, z), 0.006); d = smin(d, ell([0, -0.0525, 0.0868], [0.0175, 0.0052, 0.0078])(x, y, z), 0.007); d = smax(d, -cone([-0.021, -0.0474, 0.1], [0.021, -0.0474, 0.1], 0.0022, 0.0022)(x, y, z), 0.003);
    d = smin(d, ell([0.078, 0.004, -0.018], [0.011, 0.03, 0.019])(ax, y, z), 0.006); return d - 0.0032 * strapAt(ax, y, z); };
  const skinC = (x, y, z) => { const ax = Math.abs(x); if (strapAt(ax, y, z) > 0.5) return [0.15, 0.11, 0.065]; const st = smooth(-0.012, -0.035, y) * smooth(-0.03, 0.02, z) * (0.6 + 0.8 * noise3(x * 420, y * 420, z * 420)), lip = ax < 0.022 && Math.abs(y + 0.048) < 0.009 && z > 0.088 ? 1 : 0, red = smooth(0.03, 0, Math.hypot(ax - 0.045, y + 0.008)) * 0.5 + smooth(0.018, 0, Math.hypot(x, y + 0.01)) * 0.5, c = [0.42 + red * 0.03, 0.245 - red * 0.02, 0.15 - red * 0.015]; const k = clamp(st * 0.66, 0, 0.72) * (1 - lip); return [c[0] * (1 - k) + 0.09 * k, c[1] * (1 - k) - lip * 0.035 + 0.06 * k, c[2] * (1 - k) - lip * 0.012 + 0.045 * k]; };
  const loc = (f) => { const X = H.put((x) => x), Y = H.put((x, y) => y), Z = H.put((x, y, z) => z); return (x, y, z) => f(X(x, y, z), Y(x, y, z), Z(x, y, z)); };
  mesh(sculpt(H.put(face), ...bounds(H, [-0.1, -0.15, -0.12], [0.1, 0.15, 0.13]), 0.0036 * q, loc(skinC)), mats.skin);
  const helmet = (x, y, z) => { const ax = Math.abs(x), o = ell([0, 0.045, -0.012], [0.112, 0.128, 0.134]), i = ell([0, 0.04, -0.012], [0.1, 0.116, 0.121]); let d = smax(o(x, y, z), -i(x, y, z), 0.004); const rim = z > 0.03 ? 0.063 : z > -0.02 ? 0.063 - (0.03 - z) * 0.4 : 0.043 - (-0.02 - z) * 0.9; return smax(d, (rim - y) * 0.75, 0.008) + (noise3(x * 40, y * 40, z * 40) - 0.5) * 0.003; };
  mesh(sculpt(H.put(helmet), ...bounds(H, [-0.13, -0.05, -0.17], [0.13, 0.2, 0.15]), 0.0056 * q), mats.camo);
  // shemagh bunched at the neck
  const scarf = (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) { const yy = -0.095 - i * 0.021, r = 0.074 + i * 0.013, a = Math.atan2(x, z), t = y - yy - 0.012 * Math.sin(a * 2 + i * 1.7) - (z > 0 ? -0.014 : 0.01); d = smin(d, Math.hypot(Math.hypot(x, z + 0.025) - r, t) - 0.019, 0.009); } return smin(d, cone([0.02, -0.15, 0.085], [0.045, -0.235, 0.1], 0.028, 0.012)(x, y, z), 0.025) + (noise3(x * 30, y * 70, z * 30) - 0.5) * 0.011; };
  mesh(sculpt(H.put(scarf), ...bounds(H, [-0.16, -0.26, -0.17], [0.16, -0.04, 0.15]), 0.0062 * q, loc((x, y, z) => { const c = (Math.sin(x * 260) > 0.2) !== (Math.sin((y + z) * 260) > 0.2); return c ? [0.4, 0.32, 0.2] : [0.17, 0.125, 0.075]; })), mats.cloth);

  // --- hard gear in each frame
  const hk = new Kit(); hk.base = H.m; const BK = '#1d1b18';
  for (const s of [-1, 1]) { hk.ball(BK, 0.034, 0.078, 0.066, s * 0.092, 0.006, -0.016); hk.ball('#4a4131', 0.03, 0.06, 0.05, s * 0.101, 0.006, -0.016); hk.rb(BK, 0.012, 0.02, 0.12, s * 0.112, 0.07, -0.01, 0, 0, 0, 0.004); hk.rod(BK, [s * 0.077, 0.03, 0.045], [s * 0.084, 0.025, -0.01], 0.003); }
  hk.rod(BK, [-0.095, -0.02, 0.0], [-0.062, -0.05, 0.085], 0.0026); hk.ball(BK, 0.014, 0.012, 0.022, -0.042, -0.052, 0.103); // headset microphone
  hk.rb(BK, 0.046, 0.042, 0.016, 0, 0.115, 0.108, -0.42, 0, 0, 0.004); hk.rb('#3a352c', 0.028, 0.02, 0.018, 0, 0.12, 0.118, -0.42, 0, 0, 0.004); hk.rb('#2c3a30', 0.042, 0.024, 0.02, 0, 0.17, -0.03, 0, 0, 0, 0.006); // shroud, strobe
  for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; hk.box('#54452c', 0.029, 0.022, 0.004, Math.sin(a) * 0.1125, 0.083, Math.cos(a) * 0.131 - 0.012, 0, Math.atan2(Math.sin(a) / 0.112, Math.cos(a) / 0.133), 0); }
  mesh(hk.build(), mats.worn);
  const lensF = (x, y, z) => { const ax = Math.abs(x), sh = Math.abs(ell([0, 0.02, -0.004], [0.083, 0.13, 0.108])(x, y, z)) - 0.0028, dx = ax - 0.034, dy = y - 0.018 + ax * 0.09, o = Math.hypot(Math.max(Math.abs(dx) - 0.018, 0), Math.max(Math.abs(dy) - 0.006, 0)) - 0.0165, br = Math.max(ax - 0.02, Math.abs(y - 0.029) - 0.0055); return smax(sh, Math.max(smin(o, br, 0.006), -z + 0.02), 0.0012); };
  const lm = new THREE.Mesh(sculpt(H.put(lensF), ...bounds(H, [-0.09, -0.02, 0.01], [0.09, 0.06, 0.12]), 0.0022 * q), new THREE.MeshPhysicalMaterial({ color: 0x1a110a, roughness: 0.07, metalness: 0.2, clearcoat: 1, envMapIntensity: 1.8 })); lm.castShadow = true; g.add(lm); // wraparound ballistic glasses
  const tk = new Kit(); tk.base = T.m; tk.rb(BK, 0.05, 0.12, 0.034, -0.19, 0.015, 0.045, 0, 0, 0, 0.006); tk.rod(BK, [-0.2, 0.07, 0.04], [-0.215, 0.36, 0.0], 0.0045, 0.003); tk.rod(BK, [-0.185, 0.07, 0.05], [-0.137, 0.1, 0.145], 0.004); tk.rb(BK, 0.036, 0.05, 0.02, -0.135, 0.075, 0.15, 0, 0, 0, 0.006); // radio and push-to-talk
  tk.rod('#b9b3a2', [0.1, 0.115, 0.158], [0.108, 0.02, 0.16], 0.0085, 0.0085); tk.rb('#3b352a', 0.03, 0.02, 0.02, 0.1, 0.125, 0.156, 0, 0, 0, 0.004); tk.rb('#c9641c', 0.012, 0.05, 0.02, 0.14, -0.1, 0.17, 0, 0, 0, 0.003); // chemlight, tourniquet
  for (const s of [-1, 1]) for (const y of [0.15, -0.07]) tk.rb(BK, 0.03, 0.022, 0.012, s * 0.108, y + 0.02, 0.152, 0, 0, 0, 0.004); mesh(tk.build(), mats.worn);

  // --- sewn-on tapes: chest name, unit tape, blood group, and the name on the back of the helmet
  const tape = (F, w, h, x, y, z, ry, rx, key, curve = 0) => { const gm = new THREE.PlaneGeometry(w, h, 10, 1); if (curve) { const p = gm.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -(p.getX(i) ** 2) * curve); gm.computeVertexNormals(); } const m = new THREE.Mesh(gm, new THREE.MeshStandardMaterial({ roughness: 0.95 })); m.matrixAutoUpdate = false; m.matrix.copy(F.m).multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1))); m.receiveShadow = true; m.userData.tape = key; g.add(m); return m; };
  const tapes = [tape(T, 0.138, 0.036, -0.04, 0.12, 0.153, 0, 0, 'name'), tape(T, 0.096, 0.03, -0.052, 0.056, 0.1665, 0, 0, 'unit'), tape(T, 0.046, 0.026, 0.062, 0.12, 0.153, 0, 0, 'blood'), tape(H, 0.1, 0.024, 0, 0.083, -0.1475, Math.PI, 0, 'name', 6), tape(T, 0.12, 0.03, 0, 0.1, -0.1835, Math.PI, 0, 'name')];
  const armF = new Frame(mix(L.sh, L.el, 0.42), sub(L.sh, L.el), prone ? [-1, 0.35, 0] : [-1, 0, -0.35]); tapes.push(tape(armF, 0.062, 0.074, 0, 0, 0.078, 0, 0, 'patch', 7));
  g.setName = (n) => { for (const m of tapes) { m.material.map?.dispose(); const k = m.userData.tape; m.material.map = k === 'name' ? textTexture([n], { w: 512, h: 134, font: 112 }) : k === 'blood' ? textTexture(['O POS'], { w: 200, h: 104, font: 64 }) : k === 'unit' ? textTexture(['OVERWATCH'], { w: 384, h: 120, font: 70, bg: '#6f6145', fg: '#e2d3ad' }) : patchTexture(); m.material.needsUpdate = true; } }; g.setName(name);

  const rifle = g.rifle = buildRifle(); rifle.position.set(...J.rifle[0]); rifle.rotation.set(...(prone ? J.rifle[1] : [-0.75, 0.72, 0.35])); g.add(rifle);
  // breathing and working the bolt. u: bolt cycle 0..1 or -1
  const e0 = arm.rotation.clone(); g.animate = (t, u, breath = 1) => { const b = Math.sin(t * 1.5) * breath; g.scale.y = 1 + b * 0.006; const w = u >= 0 ? Math.sin(clamp((u - 0.35) / 0.65, 0, 1) * Math.PI) : 0, k = u >= 0 ? smooth(0.48, 0.62, u) * (1 - smooth(0.74, 0.88, u)) : 0; arm.rotation.set(e0.x + w * 0.12 - k * 0.1, e0.y - w * 0.05, e0.z - w * 0.1); arm.position.set(R.el[0] + w * 0.03, R.el[1] + w * 0.02, R.el[2] + w * 0.02 + k * 0.07); rifle.bolt.position.z = 0.06 + k * 0.085; rifle.bolt.rotation.z = w * 0.95; };
  return g;
}
function patchTexture() { // invented unit badge: a kite hawk over dunes
  const c = document.createElement('canvas'); c.width = 208; c.height = 248; const g = c.getContext('2d'); g.fillStyle = '#4b4330'; g.fillRect(0, 0, 208, 248); g.strokeStyle = '#c2ad82'; g.lineWidth = 9; g.strokeRect(8, 8, 192, 232); g.fillStyle = '#a5824c'; g.beginPath(); g.moveTo(12, 190); g.quadraticCurveTo(70, 140, 120, 180); g.quadraticCurveTo(160, 205, 196, 165); g.lineTo(196, 236); g.lineTo(12, 236); g.fill();
  g.fillStyle = '#e2d3ad'; g.beginPath(); g.moveTo(104, 118); g.lineTo(28, 62); g.quadraticCurveTo(76, 66, 98, 84); g.lineTo(104, 62); g.lineTo(110, 84); g.quadraticCurveTo(132, 66, 180, 62); g.closePath(); g.fill(); g.font = '700 25px Arial'; g.textAlign = 'center'; g.fillStyle = '#241c10'; g.fillText('RIDGELINE', 104, 222); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
