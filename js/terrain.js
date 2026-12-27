import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smooth, noise, fbm, rng } from './util.js';
import { patch } from './materials.js';
import { noise3 } from './geo.js';
import { U } from './materials.js';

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
  const p = roadPts[bi], q = roadPts[(bi + 1) % RN]; return [Math.sqrt(best), bi, Math.sign((q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x)) || 1];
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

let DENS = 1;
export function buildTerrain(scene, low) {
  DENS = low ? 0.5 : 1;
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
    const [d, ri, sg] = roadInfo(x, z);
    roadD[k] = d * sg;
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

  // data map: signed distance to the road centre line, large-scale tone, bare-rock mask, hard-pan mask
  const T = 1024, px = new Float32Array(T * T * 4);
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    const x = (i + 0.5) / T * SIZE - HALF, z = (j + 0.5) / T * SIZE - HALF, gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const a = Math.floor(gx), b = Math.floor(gz), fx = gx - a, fz = gz - b, k = b * N + a, slope = Math.abs(H[k + 1] - H[k]) + Math.abs(H[k + N] - H[k]);
    const c = [roadD[k], roadD[k + 1], roadD[k + N], roadD[k + N + 1]], o = (j * T + i) * 4;
    px[o] = lerp(lerp(c[0], c[1], fx), lerp(c[2], c[3], fx), fz); px[o + 1] = fbm(x * 0.021, z * 0.021, 4); px[o + 2] = smooth(1.7, 3.6, slope); px[o + 3] = smooth(0.5, 0.63, fbm(x * 0.011 + 50, z * 0.011 + 8, 3)) * smooth(1.1, 0.5, slope);
  }
  const map = new THREE.DataTexture(px, T, T, THREE.RGBAFormat, THREE.FloatType); map.magFilter = map.minFilter = THREE.LinearFilter; const half = new Uint16Array(px.length); for (let i = 0; i < px.length; i++) half[i] = THREE.DataUtils.toHalfFloat(clamp(px[i], -400, 400)); map.image.data = half; map.type = THREE.HalfFloatType; map.needsUpdate = true;
  const sand = sandMaterial(map); if (low) sand.defines = { LOWQ: 1 }; 
  // tiles share one vertex buffer; tiles outside the view are skipped, which matters most when scoped
  const tiles = Array.from({ length: 100 }, () => []), nx = N - 1; for (let t = 0; t < idx.length; t += 3) { const v = Math.min(idx[t], idx[t + 1], idx[t + 2]), c = Math.min(9, Math.floor((v % N) / nx * 10)), r = Math.min(9, Math.floor(Math.floor(v / N) / nx * 10)); tiles[r * 10 + c].push(idx[t], idx[t + 1], idx[t + 2]); }
  for (const list of tiles) { const g = new THREE.BufferGeometry(), bb = new THREE.Box3(), q = new THREE.Vector3(); g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal); g.setIndex(list); for (const i of list) bb.expandByPoint(q.fromArray(pos, i * 3)); g.boundingBox = bb; g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(g, sand); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }

  // blocks
  const blockMat = plasterMaterial();
  for (const b of BLOCKS) {
    const y = Math.min(heightAt(b.x - b.w / 2, b.z), heightAt(b.x + b.w / 2, b.z), heightAt(b.x, b.z - b.d / 2), heightAt(b.x, b.z + b.d / 2));
    const m = new THREE.Mesh(wallGeometry(b), blockMat);
    m.position.set(b.x, y + (b.h - 1.5) / 2 + 0.3, b.z); m.rotation.y = b.rot;
    m.castShadow = m.receiveShadow = true; scene.add(m); m.updateMatrixWorld();
    b.mesh = m; b.y = y + 0.3; b.r = Math.hypot(b.w, b.d) / 2;
    b.half = new THREE.Vector3(b.w / 2, (b.h + 1.5) / 2, b.d / 2);
  }

  scatterNature(scene, sand);
  return { sand };
}

// Eroded box: rounded, slightly uneven walls. Hit tests still use the clean box.
function wallGeometry(b) {
  const h = b.h + 1.5, g = new THREE.BoxGeometry(b.w, h, b.d, Math.ceil(b.w * 2.5), Math.ceil(h * 2.5), Math.max(1, Math.ceil(b.d * 2.5))), p = g.attributes.position, R = Math.min(0.12, b.d * 0.3);
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = noise3(x * 1.3 + b.x, y * 1.3, z * 1.3 + b.z) - 0.5, top = y > h / 2 - 0.01; const ex = Math.max(Math.abs(x) - b.w / 2 + R, 0), ey = Math.max(y - h / 2 + R, 0), ez = Math.max(Math.abs(z) - b.d / 2 + R, 0), l = Math.hypot(ex, ey, ez); if (l > R) { const k = R / l; x += Math.sign(x) * ex * (k - 1); y += ey * (k - 1); z += Math.sign(z) * ez * (k - 1); } x += Math.sign(x) * n * 0.05; z += Math.sign(z) * n * 0.05; if (top) y += (noise3(x * 0.9 + b.x, 3, z * 0.9 + b.z) - 0.6) * (b.h < 2 ? 0.45 : 0.16); p.setXYZ(i, x, y, z); }
  g.computeVertexNormals(); return g;
}

const GROUND_PARS = `uniform sampler2D tM; uniform vec2 uW; vec2 gM(vec2 p){ return p/${SIZE}.+.5; }
  float ripH(vec2 p){ vec2 d=vec2(.94,.34); float a=texture2D(tN,p*.021).r, b=texture2D(tN,p*.13).g; float w=dot(p,d)*20.+a*30.+b*5.; float s=sin(w)*.5+.5; return pow(s,1.6)*(.35+.9*b)*.022; }
  float duneH(vec2 p){ float a=texture2D(tN,p*.006).g; float w=dot(p,vec2(.9,.44))*1.7+a*26.; return pow(sin(w)*.5+.5,1.5)*.055*smoothstep(.35,.7,texture2D(tN,p*.011).b); }
  float hgt(vec2 p,float a,float b){ return (a>.01?ripH(p)*a:0.)+duneH(p)*b+texture2D(tN,p*.9).b*.012*(1.-b*.5); }
  vec2 crk(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; vec2 id; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)),o=fract(sin(vec2(dot(i+g,vec2(127.1,311.7)),dot(i+g,vec2(269.5,183.3))))*43758.5)*.8+.1; float d=length(g+o-f); if(d<a){ b=a; a=d; id=i+g; } else if(d<b) b=d; } return vec2(b-a,fract(sin(dot(id,vec2(41.3,289.1)))*4375.5)); }`;
// One ground shader for dunes, drifts and berms. Everything is keyed to world position so pieces meet without seams.
function sandMaterial(map) {
  return patch(new THREE.MeshLambertMaterial({ side: THREE.FrontSide }), { uniforms: { tM: { value: map }, uW: U.wind }, pars: GROUND_PARS + 'float gH; float gR;',
    color: `{ vec2 p=vW.xz; vec4 m=texture2D(tM,gM(p)); float fw=length(fwidth(p)), n1=texture2D(tN,p*.045).r, n2=texture2D(tN,p*.31).g, n3=texture2D(tN,p*1.9).b, gr=texture2D(tN,p*9.).r; float near1=1.-smoothstep(.02,.16,fw), near2=1.-smoothstep(.25,1.3,fw);
      float rd=abs(m.r)+(n2-.5)*1.3+(n1-.5)*1.4; float road=1.-smoothstep(3.,4.7,rd); float rut=(1.-smoothstep(.16,.42,abs(abs(m.r+(n1-.5)*.5)-.92)))*road; float berm=smoothstep(3.6,4.5,rd)*(1.-smoothstep(4.5,6.2,rd)); float pan=m.a*(1.-road)*(1.-berm); float rock=smoothstep(.35,.8,m.b+(n1-.5)*.7);
      vec3 s=mix(vec3(.50,.315,.16),vec3(.62,.425,.235),m.g*.7+n1*.45); s*=.9+.2*n2; s=mix(s,vec3(.44,.27,.145),.3*smoothstep(.55,.8,n1));
      s=mix(s,vec3(.36,.235,.14)*(.7+.6*n3)*(.8+.5*sin(vW.y*2.6+n1*7.)*.4+.2),rock); s=mix(s,vec3(.60,.445,.29)*(.85+.25*n2),pan*.8); s=mix(s,vec3(.52,.36,.215)*(.86+.26*n2),road*.85); s*=1.-.3*rut; s*=1.+.08*berm;
      float peb=smoothstep(.74,.86,texture2D(tN,p*2.7).a)*near1*(.3+road*.5+rock*.5+pan*.3); s=mix(s,vec3(.27,.19,.125),peb*.8); s*=mix(1.,.8+.4*gr,near1*.7);
      gH=0.; gR=0.; float rp=(1.-road)*(1.-rock)*(1.-pan)*(1.-berm*.6); if(fw<.16) { float h=ripH(p); s*=1.+(h*28.-.32)*.22*rp*near1; } gR=rp;
      if(pan>.05&&fw<.22){ vec2 c=crk(p*1.5+n2*.5); float e=1.-smoothstep(.02,.075+fw*.5,c.x); s*=1.-.62*e*pan*(1.-smoothstep(.08,.22,fw)); s*=.94+.12*c.y*pan; }
      // road mirage: the far track mirrors the sky at grazing angles
      vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW); float mir=smoothstep(.135,.075,V.y)*smoothstep(380.,560.,dist)*smoothstep(7.,1.5,abs(m.r))*smoothstep(.42,.6,texture2D(tN,vec2(p.x*.02,p.y*.07-uT*.05)).r); s=mix(s,vec3(.62,.66,.70),mir*.85);
      diffuseColor.rgb=s; }`,
    normal: `{ vec2 p=vW.xz,px=p+dFdx(p),py=p+dFdy(p); float fw=length(fwidth(p)),a=gR*(1.-smoothstep(.02,.16,fw)),b=gR*(1.-smoothstep(.25,1.3,fw)); 
#ifdef LOWQ
 if(fw<1.3) normal=bump(normal,-vViewPosition,hgt(p,a,b));
#else
 if(fw<1.3) normal=bump3(normal,-vViewPosition,hgt(p,a,b),hgt(px,a,b),hgt(py,a,b));
#endif
 }` });
}
function plasterMaterial() {
  return patch(new THREE.MeshStandardMaterial({ roughness: 1 }), {
    pars: 'float gH;', color: `{ vec3 an=abs(vWN); vec2 p=an.y>.7?vO.xz:(an.x>an.z?vO.zy:vO.xy); float off=dot(floor(vW.xz/40.),vec2(.37,.61)); float a=texture2D(tN,p*.16+off).r,b=texture2D(tN,p*.62+off).g,c=texture2D(tN,p*2.9).b,st=texture2D(tN,vec2(p.x*1.1+off,p.y*.09)).a; float fw=length(fwidth(p));
      vec3 pl=mix(vec3(.50,.375,.245),vec3(.62,.49,.335),a)*(.84+.3*c); pl*=1.-.3*smoothstep(.52,.75,st)*smoothstep(-1.,1.2,vO.y); 
      float bare=smoothstep(.70,.725,a*.6+b*.47); vec2 q=p*vec2(3.1,8.); q.x+=step(1.,mod(q.y,2.))*.5; vec2 f=fract(q); float mort=max(smoothstep(.09,.03,min(f.x,1.-f.x)*2.),smoothstep(.16,.06,min(f.y,1.-f.y)*2.)); float id=fract(sin(dot(floor(q),vec2(12.9,78.2)))*4375.5); vec3 br=mix(vec3(.42,.265,.155),vec3(.54,.355,.215),id)*(.8+.4*c); br=mix(br,vec3(.36,.27,.185),mort*(1.-smoothstep(.05,.2,fw)));
      float cr=1.-smoothstep(.0,.014+fw*.6,abs(texture2D(tN,p*.33+off*2.).r-.5+(b-.5)*.1)); cr*=smoothstep(.45,.62,texture2D(tN,p*.21+.7).g)*(1.-smoothstep(.04,.16,fw)); pl*=1.-.55*cr;
      float hole=0.; { vec2 g=floor(p*1.3),h=fract(p*1.3)-.5; float r=fract(sin(dot(g+off,vec2(91.7,47.3)))*9371.); if(r>.8){ vec2 o=(vec2(fract(r*37.),fract(r*91.))-.5)*.5; hole=1.-smoothstep(.028,.06,length(h-o)*(.8+.5*c)); } } pl=mix(pl,vec3(.2,.13,.085),hole);
      vec3 col=mix(pl,br,bare); col=mix(col,vec3(.62,.45,.27)*(.9+.2*c),smoothstep(.35,.95,vWN.y)*.6); diffuseColor.rgb=col; gH=-bare*.03-mort*bare*.02-cr*.012-hole*.03+c*.006; }`, normal: 'normal=bump(normal,-vViewPosition,gH);' });
}

function scatterNature(scene, sand) {
  const R = rng(7), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color(), big = [];
  const scatter = (g, mat, count, minRoad, size, tint, onPut, shadow = true, area = [900, 720, -420]) => {
    if (count > 500) count = Math.round(count * DENS);
    const im = new THREE.InstancedMesh(g, mat, count); let n = 0;
    for (let tries = 0; n < count && tries < count * 8; tries++) {
      const x = (R() - 0.5) * area[0], z = R() * area[1] + area[2];
      if (fbm(x * 0.012 + 80, z * 0.012, 2) < 0.38 + R() * 0.2) continue;
      if (roadInfo(x, z)[0] < minRoad || Math.hypot(x, z - PLAYER_POS.z) < 13) continue;
      if (BLOCKS.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + 1)) continue;
      const k = size[0] + (size[1] - size[0]) * Math.pow(R(), 3), y = heightAt(x, z);
      p.set(x, y, z); q.setFromEuler(e.set((R() - 0.5) * 0.25, R() * 6.3, (R() - 0.5) * 0.25)); s.set(k * (0.8 + R() * 0.5), k * (0.7 + R() * 0.45), k * (0.8 + R() * 0.5));
      im.setMatrixAt(n, m4.compose(p, q, s)); im.setColorAt(n++, col.setHex(tint).multiplyScalar(0.75 + R() * 0.5)); onPut?.(x, y, z, k);
    }
    im.count = n; im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
  };
  const rock = (seed, det) => { let g = new THREE.IcosahedronGeometry(0.62, det); const v = g.attributes.position; for (let i = 0; i < v.count; i++) { let x = v.getX(i), y = v.getY(i), z = v.getZ(i); const f = 0.72 + 0.55 * noise3(x * 2.1 + seed, y * 2.1, z * 2.1) + 0.16 * noise3(x * 7 + seed, y * 7, z * 7); y = Math.round(y * 5) / 5 * 0.35 + y * 0.65; v.setXYZ(i, x * f, y * f * 0.85 + 0.12, z * f); } g.computeVertexNormals(); return g; };
  const rockM = patch(new THREE.MeshLambertMaterial({ flatShading: true }), { color: `{ float a=texture2D(tN,vO.xy*.7+vO.z*.5).r,b=texture2D(tN,vO.zy*3.+vO.x*2.).g; diffuseColor.rgb*=.6+.5*a+.35*b; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.43,.24),smoothstep(.4,.9,vWN.y)*.45+smoothstep(.22,.0,vO.y)*.6); }`, normal: 'normal=bumpT(normal,-vViewPosition,vO.xy*.9+vO.z*.7,vec4(0.,0.,1.,0.),.1);' });
  const keep = (x, y, z, k) => { if (k > 0.9) big.push([x, y, z, k]); };
  for (let i = 0; i < 3; i++) scatter(rock(i * 9 + 1, 2), rockM, 150, 7, [0.4, 4.2], 0xb58f68, keep);
  scatter(rock(40, 1), rockM, 1300, 3.6, [0.08, 0.4], 0xa98660, null, false);
  // sand piled in the lee of big rocks and along walls: same ground shader, so it blends in
  const pile = new THREE.SphereGeometry(1, 20, 8, 0, 6.283, 0, 1.5708), ims = new THREE.InstancedMesh(pile, sand, big.length + BLOCKS.length * 4); let n = 0;
  for (const [x, , z, k] of big) { const px = x + k * 0.75, pz = z - k * 0.25; ims.setMatrixAt(n++, m4.compose(p.set(px, heightAt(px, pz) - 0.06, pz), q.setFromEuler(e.set(0, 0.35, 0)), s.set(k * 1.7, k * 0.32, k * 0.85))); }
  for (const b of BLOCKS) for (let i = 0; i < 4; i++) { const along = i & 1 ? b.d : b.w, sx = i & 1 ? (i > 1 ? 1 : -1) * b.w / 2 : (R() - 0.5) * b.w * 0.5, sz = i & 1 ? (R() - 0.5) * b.d * 0.5 : (i > 1 ? 1 : -1) * b.d / 2, c = Math.cos(b.rot), t = Math.sin(b.rot), x = b.x + sx * c + sz * t, z = b.z - sx * t + sz * c; ims.setMatrixAt(n++, m4.compose(p.set(x, heightAt(x, z) - 0.08, z), q.setFromEuler(e.set(0, b.rot + (i & 1 ? Math.PI / 2 : 0), 0)), s.set(along * 0.42, 0.16 + R() * 0.32, 0.7 + R() * 0.7))); }
  ims.count = n; ims.receiveShadow = true; ims.frustumCulled = false; scene.add(ims);

  // vegetation: crossed blades that bend with the wind
  const plant = (blades, len, spread, width, twig) => { const P = [], C = []; for (let i = 0; i < blades; i++) { const a = R() * 6.283, l = len * (0.5 + R() * 0.6), t = spread * (0.35 + R() * 0.75), bx = Math.cos(a) * 0.09 * R(), bz = Math.sin(a) * 0.09 * R(), w = width * (0.6 + R() * 0.7), px = -Math.sin(a) * w, pz = Math.cos(a) * w; let x0 = bx, y0 = -0.03, z0 = bz; for (let k = 1; k <= 3; k++) { const u = k / 3, x1 = bx + Math.cos(a) * t * u * u ** 0.4, z1 = bz + Math.sin(a) * t * u * u ** 0.4, y1 = l * u * (1 - 0.25 * u * t / spread), w0 = 1 - (k - 1) / 3 * (twig ? 0.5 : 0.8), w1 = 1 - u * (twig ? 0.5 : 0.97), c = 0.45 + 0.6 * u; P.push(x0 - px * w0, y0, z0 - pz * w0, x0 + px * w0, y0, z0 + pz * w0, x1 + px * w1, y1, z1 + pz * w1, x0 - px * w0, y0, z0 - pz * w0, x1 + px * w1, y1, z1 + pz * w1, x1 - px * w1, y1, z1 - pz * w1); for (let v = 0; v < 6; v++) C.push(c, c, c);
      if (twig && k > 1) for (let b = 0; b < 3; b++) { const aa = a + (R() - 0.5) * 2.6, ll = l * 0.24 * (0.5 + R()), q1 = 0.013 + R() * 0.014; P.push(x1 - q1, y1, z1, x1 + q1, y1, z1 + q1, x1 + Math.cos(aa) * ll, y1 + ll * (0.3 + R() * 0.7), z1 + Math.sin(aa) * ll); C.push(c, c, c, c, c, c, c * 1.1, c * 1.1, c * 0.9); } x0 = x1; y0 = y1; z0 = z1; } }
    const g = new THREE.BufferGeometry(), n2 = P.length / 3, N2 = new Float32Array(P.length); for (let i = 0; i < n2; i++) { const l = Math.hypot(P[i * 3], 0.5, P[i * 3 + 2]); N2.set([P[i * 3] / l, 0.5 / l, P[i * 3 + 2] / l], i * 3); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N2, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g; };
  const leaf = () => patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { vert: `{ vec3 o=(mW*vec4(0.,0.,0.,1.)).xyz; float b=length(uW), k=position.y*position.y; float g=texture2D(tN,o.xz*.006-normalize(uW+.001)*uT*.035).r; vec2 d=(uW*(.05+.11*g)+normalize(uW+.001)*sin(uT*(5.+b*.5)+o.x*3.1+position.x*7.)*.018*b)*k; mat3 im=inverse(mat3(mW)); transformed+=im*vec3(d.x,-length(d)*.3,d.y); }`, color: 'diffuseColor.rgb*=.75+.5*texture2D(tN,vW.xz*.7).r;' });
  scatter(plant(12, 0.95, 0.7, 0.016, true), leaf(), 800, 5.5, [0.55, 1.7], 0x9a8a55);
  scatter(plant(11, 0.6, 0.42, 0.016, false), leaf(), 1700, 5, [0.5, 1.5], 0xc4a865, null, false);
  scatter(plant(22, 0.45, 0.35, 0.007, false), leaf(), 90, 5, [0.5, 1], 0xc4a865, null, true, [60, 40, 305]); // close to the firing position
}
