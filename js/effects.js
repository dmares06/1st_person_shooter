import * as THREE from '../vendor/three.module.min.js';
import { TUNING as T } from './tuning.js';
import { rand, clamp, lerp } from './util.js';
import { heightAt } from './terrain.js';
import { AIR } from './sky.js';
import { wind } from './ballistics.js';

const MAX = 2200, DEBRIS = 90;
const SMOKE = [0.075, 0.065, 0.06], DUST = [0.80, 0.66, 0.47];

function noiseTexture() { // tiling fractal noise
  const n = 128, d = new Uint8Array(n * n * 4), lat = {};
  const v = (x, y, p) => { const k = `${((x % p) + p) % p},${((y % p) + p) % p},${p}`; return (lat[k] ??= Math.random()); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0, a = 0.5, w = 0;
    for (let p = 6; p <= 48; p *= 2) {
      const u = x / n * p, t = y / n * p, i = Math.floor(u), j = Math.floor(t); let f = u - i, g = t - j;
      f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
      s += a * lerp(lerp(v(i, j, p), v(i + 1, j, p), f), lerp(v(i, j + 1, p), v(i + 1, j + 1, p), f), g); w += a; a *= 0.55;
    }
    d.fill(clamp((s / w - 0.5) * 1.7 + 0.5, 0, 1) * 255, (y * n + x) * 4, (y * n + x) * 4 + 4);
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export class Effects {
  constructor(scene, sun, fogColor) {
    this.scene = scene; this.parts = []; this.glints = []; this.emitters = []; this.later = []; this.rings = [];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('iPos', this.aPos = mk(4)); g.setAttribute('iA', this.aA = mk(4)); g.setAttribute('iC', this.aC = mk(4));
    this.geo = g;
    const f = fogColor.clone().convertLinearToSRGB();
    // One premultiplied-alpha draw call covers fire, smoke and dust; "heat" turns a puff into flame.
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tN: { value: noiseTexture() }, sun: { value: sun.clone().normalize() }, fog: { value: new THREE.Vector3(f.r, f.g, f.b) } },
      vertexShader: `attribute vec4 iPos,iA,iC; varying vec2 vP,vN; varying vec4 vC; varying vec3 vA,vS; varying vec3 vF; uniform vec3 sun;
        void main(){ vec4 mv=viewMatrix*vec4(iPos.xyz,1.); vF=mv.xyz*mat3(viewMatrix); mv.xy+=position.xy*iPos.w; vP=position.xy;
          float c=cos(iA.x),s=sin(iA.x); vN=mat2(c,-s,s,c)*position.xy*.32+iC.w; vC=iC; vA=iA.yzw; vS=(viewMatrix*vec4(sun,0.)).xyz; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec2 vP,vN; varying vec4 vC; varying vec3 vA,vS; varying vec3 vF; uniform sampler2D tN; uniform vec3 fog; ${AIR}
        void main(){ float r=length(vP); if(r>1.) discard; float n=texture2D(tN,vN).r, n2=texture2D(tN,vN*2.3+.37).r;
          float d=smoothstep(1.,.45,r+(n-.4)*.75); d*=smoothstep(vA.z,vA.z+.3,n*.65+n2*.35+.12);
          float a=d*vA.x; if(a<.004) discard;
          vec3 N=normalize(vec3(vP+(n-.5)*1.3,sqrt(max(.05,1.-r*r)))); float l=clamp(dot(N,vS)*.6+.4,0.,1.)*(.7+.6*n2); vec3 base=pow(vC.rgb,vec3(2.2)); base=mix(vec3(dot(base,vec3(.4,.5,.1))),base,.72);
          vec3 col=base*(vec3(.34,.40,.50)+vec3(1.62,1.34,1.04)*l); float h=vA.y*(.35+n*1.1)*(1.25-r*.75);
          vec3 fire=pow(vec3(min(h*2.4,1.3),pow(clamp(h,0.,2.),1.6)*.82,pow(clamp(h,0.,2.),3.4)*.3),vec3(2.2))*(1.6+3.*h); float k=clamp(h*1.9-.15,0.,1.);
          col=mix(col,fire,k); float dd=length(vF); col=mix(col,airCol(vF,dd),airAmt(dd)*(1.-k)); gl_FragColor=vec4(col*a,a*(1.-k*.35)); }`,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; scene.add(this.mesh);

    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.35, 0.7), new THREE.MeshStandardMaterial({ color: 0x1f1815, roughness: 0.9 }), DEBRIS);
    this.debris.frustumCulled = false; this.debris.castShadow = true; this.debris.count = 0; scene.add(this.debris); this.chunks = [];
    this.light = new THREE.PointLight(0xff8a30, 0, 170, 1.7); scene.add(this.light); // always present: toggling lights recompiles shaders
    this.ringGeo = new THREE.RingGeometry(0.86, 1, 56); this.ringGeo.rotateX(-Math.PI / 2);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.v = new THREE.Vector3();
  }

  // o: x,y,z, vx,vy,vz, life, s0,s1 (size), a (alpha), c (rgb), heat, cool (life fraction until heat is gone), drag, lift, wind
  add(o) {
    if (this.parts.length >= MAX - 60) return;
    this.parts.push({ vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, a: 1, c: DUST, heat: 0, cool: 0.6, drag: 1, lift: 0, wind: 0, fadeIn: 0.05, erode: 0.5,
      t: 0, rot: rand(0, 6.3), vr: rand(-0.5, 0.5), seed: Math.random() * 7, ...o });
  }
  glint(p, size, heat = 2, a = 1) { this.glints.push({ x: p.x, y: p.y, z: p.z, size, heat, a }); } // one frame only

  dust(p, k = 1, n = 9) { // bullet impact: must read clearly at 500 m, it is how you correct
    for (let i = 0; i < n; i++) this.add({ x: p.x, y: p.y + 0.1, z: p.z, vx: rand(-2, 2) * k, vy: rand(2, 8.5) * k, vz: rand(-2, 2) * k, life: rand(0.8, 1.7), s0: 0.25 * k, s1: rand(1, 2) * k, a: 0.85, drag: 2.6, lift: -0.5, wind: 0.8 });
    this.add({ x: p.x, y: p.y + 0.3, z: p.z, life: 0.09, s0: 0.5 * k, s1: 0.9 * k, heat: 1.6, cool: 1.2 });
  }
  hitPuff(p, dir) { // stylised cloth/dust puff, no gore
    for (let i = 0; i < 7; i++) this.add({ x: p.x, y: p.y, z: p.z, vx: dir.x * 4 + rand(-1.2, 1.2), vy: rand(-0.3, 1.6), vz: dir.z * 4 + rand(-1.2, 1.2), life: rand(0.35, 0.8), s0: 0.12, s1: rand(0.4, 0.8), a: 0.85, c: [0.42, 0.2, 0.14], drag: 4, wind: 0.6 });
  }
  sparks(p, n = 8, k = 1) {
    for (let i = 0; i < n; i++) this.add({ x: p.x, y: p.y, z: p.z, vx: rand(-7, 7) * k, vy: rand(1, 9) * k, vz: rand(-7, 7) * k, life: rand(0.25, 0.7), s0: 0.13 * k, s1: 0.03, heat: 2.2, cool: 1.3, drag: 0.6, lift: -14, erode: 0 });
  }
  wheelDust(x, y, z, speed) {
    this.add({ x: x + rand(-0.8, 0.8), y: y + 0.3, z: z + rand(-0.8, 0.8), vy: rand(0.5, 1.4), life: rand(2.6, 4.6), s0: 0.6, s1: rand(3, 5.2), a: clamp(speed / 26, 0.08, 0.5), drag: 0.8, lift: 0.12, wind: 1, fadeIn: 0.12 });
  }
  // air that is never empty: blowing sand, motes near the ridge, and a wandering dust devil
  ambient(dt, camera, zoom) {
    const w = wind.vec, R = Math.random; this.aAcc = (this.aAcc || 0) + dt * (2 + wind.speed); while (this.aAcc > 1) { this.aAcc--; const x = rand(-300, 300), z = rand(-240, 200); this.add({ x, y: heightAt(x, z) + 0.6, z, vx: w.x * 1.4, vz: w.z * 1.4, life: rand(3, 6), s0: 2.5, s1: rand(6, 11), a: 0.075 + wind.speed * 0.012, c: [0.82, 0.68, 0.5], drag: 0.1, wind: 0.5, fadeIn: 0.35, erode: 0.25 }); }
    if (zoom < 2) { this.mAcc = (this.mAcc || 0) + dt * 14; while (this.mAcc > 1) { this.mAcc--; const d = rand(1.5, 7), a = rand(-0.8, 0.8) + (this.camYaw || 0); this.add({ x: camera.position.x - Math.sin(a) * d, y: camera.position.y + rand(-0.9, 1.1), z: camera.position.z - Math.cos(a) * d, vx: w.x * 0.2, vy: rand(-0.05, 0.12), vz: w.z * 0.2, life: rand(1.5, 3.5), s0: 0.006, s1: 0.008 * rand(0.7, 1.6), a: 0.5, c: [1, 0.92, 0.75], drag: 0.4, wind: 0.12, fadeIn: 0.3, erode: 0 }); } }
    const D = (this.devil ??= { x: -90, z: -120, a: 2, t: 0, acc: 0 }); D.t += dt; D.a += Math.sin(D.t * 0.31) * 0.5 * dt; D.x += (Math.cos(D.a) * 2.2 + w.x * 0.4) * dt; D.z += (Math.sin(D.a) * 2.2 + w.z * 0.4) * dt; if (Math.hypot(D.x, D.z + 70) > 230) D.a = Math.atan2(-70 - D.z, -D.x); const str = Math.max(0, Math.sin(D.t * 0.045)); D.acc += dt * 26 * str;
    while (D.acc > 1) { D.acc--; const u = R(), h = u * u * 26, r = 0.5 + h * 0.12, a = R() * 6.28, y = heightAt(D.x, D.z); this.add({ x: D.x + Math.cos(a) * r + Math.sin(D.t + h * 0.1) * h * 0.08, y: y + h, z: D.z + Math.sin(a) * r, vx: -Math.sin(a) * 6, vy: 3, vz: Math.cos(a) * 6, life: rand(0.9, 1.8), s0: 0.8 + h * 0.05, s1: 1.8 + h * 0.13, a: 0.2 * (1 - u * 0.6), drag: 1.2, wind: 0.3, fadeIn: 0.25 }); }
  }
  smokeWisp(p, k = 1, burning = false) {
    this.add({ x: p.x + rand(-0.4, 0.4) * k, y: p.y, z: p.z + rand(-0.4, 0.4) * k, vy: rand(2, 4), life: rand(1.6, 2.8), s0: 0.4 * k, s1: rand(1.8, 3) * k, a: 0.6, c: burning ? SMOKE : [0.35, 0.33, 0.32], drag: 0.5, lift: 0.7, wind: 1.1 });
    if (burning) this.add({ x: p.x + rand(-0.6, 0.6), y: p.y, z: p.z + rand(-0.6, 0.6), vy: rand(2, 5), life: rand(0.35, 0.7), s0: rand(0.6, 1.1) * k, s1: 0.3, heat: 1.7, cool: 1, c: SMOKE, drag: 1, wind: 0.5 });
  }
  muzzle(p, d) {
    for (let i = 0; i < 9; i++) this.add({ x: p.x, y: p.y, z: p.z, vx: d.x * rand(1, 7) + rand(-1, 1), vy: d.y * 4 + rand(-0.3, 0.8), vz: d.z * rand(1, 7) + rand(-1, 1), life: rand(0.35, 0.9), s0: 0.08, s1: rand(0.3, 0.7), a: 0.3, drag: 3, wind: 0.7 });
  }

  explode(p, scale = 1, big = true) {
    const k = T.explosionSize * scale, y0 = heightAt(p.x, p.z), px = p.x, pz = p.z, py = Math.max(p.y, y0 + 0.6);
    this.add({ x: px, y: py + 1, z: pz, life: 0.13, s0: 15 * k, s1: 24 * k, heat: 3, cool: 1.6, erode: 0, fadeIn: 0 });           // flash
    const n = big ? 54 : 16;
    for (let i = 0; i < n; i++) {                                                                                                   // fireball
      const a = rand(0, 6.283), e = Math.acos(rand(-0.05, 1)), sp = rand(9, 34) * k, h = Math.sin(e);
      this.add({ x: px, y: py, z: pz, vx: Math.cos(a) * h * sp, vy: Math.cos(e) * sp * 0.95, vz: Math.sin(a) * h * sp, life: rand(1, 2.3), s0: 2 * k, s1: rand(5, 8.5) * k, heat: rand(1.3, 1.9), cool: rand(0.55, 0.85), c: SMOKE, a: 0.96, drag: 3.6, lift: 6 * k, wind: 0.5, fadeIn: 0.02 });
    }
    if (big) {
      for (let i = 0; i < 20; i++) this.add({ x: px + rand(-2, 2) * k, y: py, z: pz + rand(-2, 2) * k, vx: rand(-4, 4) * k, vy: rand(12, 36) * k, vz: rand(-4, 4) * k, life: rand(1.9, 3.6), s0: 3 * k, s1: rand(6, 10.5) * k, heat: rand(1.4, 2), cool: rand(0.5, 0.75), c: SMOKE, a: 0.96, drag: 1.8, lift: 5 * k, wind: 0.8, fadeIn: 0.03 }); // rising cap
      for (let i = 0; i < 56; i++) {                                                                                                // dust ring
        const a = i / 56 * 6.283 + rand(-0.05, 0.05), sp = rand(30, 46) * k;
        this.add({ x: px + Math.cos(a) * 2, y: y0 + 0.7, z: pz + Math.sin(a) * 2, vx: Math.cos(a) * sp, vy: rand(0, 2.5), vz: Math.sin(a) * sp, life: rand(1.7, 3.2), s0: 1.2 * k, s1: rand(4, 7) * k, a: 0.6, drag: 2.3, lift: 0.4, wind: 0.8, fadeIn: 0.05, ground: 0.6 });
      }
      const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffeccc, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      ring.position.set(px, y0 + 1.2, pz); this.scene.add(ring); this.rings.push({ m: ring, t: 0, k });
      this.emitters.push({ x: px, y: y0 + 1, z: pz, t: 0, life: 38, acc: 0, k: Math.sqrt(T.explosionSize) });
      for (let i = 0, c = 2 + (Math.random() * 2 | 0); i < c; i++) this.later.push({ t: rand(0.45, 2.6), f: () => { this.explode({ x: px + rand(-3, 3), y: y0 + rand(1, 2.5), z: pz + rand(-3, 3) }, 0.3, false); this.onPop?.(px, y0, pz); } });
    }
    for (let i = 0, c = big ? 60 : 12; i < c; i++) this.add({ x: px, y: py, z: pz, vx: rand(-28, 28) * k, vy: rand(6, 38) * k, vz: rand(-28, 28) * k, life: rand(0.8, 2.3), s0: rand(0.15, 0.32), s1: 0.08, heat: 2.4, cool: 1.2, drag: 0.7, lift: -12, erode: 0 });
    for (let i = 0, c = big ? 26 : 4; i < c; i++) {
      if (this.chunks.length >= DEBRIS) this.chunks.shift();
      this.chunks.push({ x: px, y: py + 0.5, z: pz, vx: rand(-17, 17) * k, vy: rand(8, 27) * k, vz: rand(-17, 17) * k, r: [rand(0, 6), rand(0, 6), rand(0, 6)], w: [rand(-12, 12), rand(-12, 12), rand(-12, 12)], s: rand(0.2, 0.9), t: 0, smoke: i < 9, acc: 0, rest: false });
    }
    this.light.position.set(px, py + 5 * k, pz); this.light.intensity = Math.max(this.light.intensity, (big ? 26000 : 3500) * k);
  }

  clear() { this.parts.length = this.emitters.length = this.later.length = this.chunks.length = 0; for (const r of this.rings) this.dropRing(r); this.rings.length = 0; this.light.intensity = 0; }
  dropRing(r) { this.scene.remove(r.m); r.m.material.dispose(); }

  update(dt, camera) {
    const P = this.parts, w = wind.vec;
    for (let i = this.later.length - 1; i >= 0; i--) { const l = this.later[i]; if ((l.t -= dt) <= 0) { this.later.splice(i, 1); l.f(); } }
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; if ((e.t += dt) > e.life) { this.emitters.splice(i, 1); continue; }
      const fade = 1 - e.t / e.life; e.acc += dt * (4 + 5 * fade);
      while (e.acc > 1) {
        e.acc--;
        this.add({ x: e.x + rand(-1, 1), y: e.y, z: e.z + rand(-1, 1), vy: rand(5, 8), life: rand(5, 9), s0: 1.2 * e.k, s1: rand(6, 10) * e.k, a: 0.35 + 0.5 * fade, c: SMOKE, drag: 0.35, lift: 1.4, wind: 1.1, fadeIn: 0.04 });
        this.add({ x: e.x + rand(-1.5, 1.5), y: e.y - 0.2, z: e.z + rand(-1.5, 1.5), vy: rand(2, 6), life: rand(0.4, 0.9), s0: rand(1, 2) * (0.4 + fade), s1: 0.4, heat: 1.8, cool: 1, c: SMOKE, drag: 1, wind: 0.5 });
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const u = r.t / 0.5;
      if (u >= 1) { this.dropRing(r); this.rings.splice(i, 1); continue; }
      const s = r.k * 34 * (1 - (1 - u) ** 2) + 1; r.m.scale.set(s, 1, s); r.m.material.opacity = 0.55 * (1 - u);
    }
    this.light.intensity *= Math.exp(-5 * dt); if (this.light.intensity < 1) this.light.intensity = 0;

    let nc = 0;
    for (const c of this.chunks) {
      if (!c.rest) {
        c.t += dt; c.vy -= 16 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        for (let k = 0; k < 3; k++) c.r[k] += c.w[k] * dt;
        const g = heightAt(c.x, c.z) + 0.1;
        if (c.y < g) { c.y = g; if (Math.abs(c.vy) < 3) c.rest = true; c.vy *= -0.35; c.vx *= 0.5; c.vz *= 0.5; c.w = c.w.map((v) => v * 0.5); }
        if (c.smoke && c.t < 2.2) { c.acc += dt; while (c.acc > 0.045) { c.acc -= 0.045; this.add({ x: c.x, y: c.y, z: c.z, life: rand(0.7, 1.4), s0: 0.45, s1: rand(1, 1.9), heat: Math.max(0, 1.5 - c.t * 1.5), cool: 0.5, c: SMOKE, a: 0.7, wind: 0.6, lift: 0.8 }); } }
      }
      this.debris.setMatrixAt(nc++, this.m.compose(this.v.set(c.x, c.y, c.z), this.q.setFromEuler(this.e.set(...c.r)), this.s.setScalar(c.s)));
    }
    this.debris.count = nc; this.debris.instanceMatrix.needsUpdate = true;

    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, f = camera.getWorldDirection(this.v);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.t += dt;
      if (p.t >= p.life) { P[i] = P[P.length - 1]; P.pop(); continue; }
      const k = Math.exp(-p.drag * dt), wi = p.wind * (1 - k) + p.wind * dt * 0.6;
      p.vx = p.vx * k + w.x * wi; p.vz = p.vz * k + w.z * wi; p.vy = p.vy * k + p.lift * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.ground) p.y = Math.max(p.y, heightAt(p.x, p.z) + p.ground);
      p.d = (p.x - cx) * f.x + (p.y - cy) * f.y + (p.z - cz) * f.z;
    }
    P.sort((a, b) => b.d - a.d);
    const A = this.aPos.array, B = this.aA.array, C = this.aC.array; let n = 0;
    for (const p of P) {
      if (p.d < 0.3) continue;
      const u = p.t / p.life, i = n++ * 4, grow = 1 - (1 - u) ** 2.4;
      A[i] = p.x; A[i + 1] = p.y; A[i + 2] = p.z; A[i + 3] = lerp(p.s0, p.s1, grow);
      B[i] = p.rot; B[i + 1] = p.a * Math.min(1, p.fadeIn ? u / p.fadeIn : 1) * (1 - Math.max(0, (u - 0.55) / 0.45) ** 1.5);
      B[i + 2] = p.heat * Math.max(0, 1 - u / p.cool); B[i + 3] = u * p.erode;
      C[i] = p.c[0]; C[i + 1] = p.c[1]; C[i + 2] = p.c[2]; C[i + 3] = p.seed;
    }
    for (const g of this.glints) {
      if (n >= MAX) break; const i = n++ * 4;
      A[i] = g.x; A[i + 1] = g.y; A[i + 2] = g.z; A[i + 3] = g.size; B[i] = 0; B[i + 1] = g.a; B[i + 2] = g.heat; B[i + 3] = -0.4; C[i] = C[i + 1] = C[i + 2] = 1; C[i + 3] = 0.3;
    }
    this.glints.length = 0; this.geo.instanceCount = this.count = n;
    for (const a of [this.aPos, this.aA, this.aC]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
}
