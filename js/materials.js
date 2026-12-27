import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, rng } from './util.js';

export const U = { time: { value: 0 }, wind: { value: new THREE.Vector2(1, 0) }, noise: { value: null } }; // shared by every shader

// Tiling fractal noise: r,g,b,a hold four independent fields.
export function noiseTexture() {
  if (U.noise.value) return U.noise.value; const n = 256, d = new Uint8Array(n * n * 4), R = rng(11);
  for (let c = 0; c < 4; c++) {
    const F = new Float32Array(n * n); let w = 0;
    for (let p = 6, a = 0.5; p <= 96; p *= 2, a *= 0.55) { const L = Float32Array.from({ length: p * p }, R); w += a;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * p, v = y / n * p, i = u | 0, j = v | 0, i1 = (i + 1) % p, j1 = (j + 1) % p; let f = u - i, g = v - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); F[y * n + x] += a * lerp(lerp(L[j * p + i], L[j * p + i1], f), lerp(L[j1 * p + i], L[j1 * p + i1], f), g); } }
    for (let i = 0; i < n * n; i++) d[i * 4 + c] = clamp((F[i] / w - 0.5) * 1.7 + 0.5, 0, 1) * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return (U.noise.value = t);
}

// Injects GLSL into a stock material. Available in snippets: vW world pos, vO object pos, vWN world normal, tN noise, uT time.
export function patch(mat, { pars = '', vert = '', color = '', normal = '', rough = '', uniforms = {} }) {
  noiseTexture(); mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tN: U.noise, uT: U.time, uW: U.wind }, uniforms);
    s.vertexShader = 'varying vec3 vW,vO,vWN; uniform float uT; uniform vec2 uW; uniform sampler2D tN;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      mat4 mW=modelMatrix;
      #ifdef USE_INSTANCING
        mW=modelMatrix*instanceMatrix;
      #endif
      ${vert}
      vO=position; vW=(mW*vec4(transformed,1.)).xyz; vWN=normalize(mat3(mW)*normal);`);
    s.fragmentShader = `varying vec3 vW,vO,vWN; uniform float uT; uniform sampler2D tN; ${pars}
      vec3 bump(vec3 n,vec3 p,float h){ vec3 dx=dFdx(p),dy=dFdy(p),r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(max(abs(det),1e-20)*n-g); }
      // three height taps instead of screen derivatives of one: no blocky 2x2 pattern
      vec3 bump3(vec3 n,vec3 p,float h,float hx,float hy){ vec3 dx=dFdx(p),dy=dFdy(p),r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*((hx-h)*r1+(hy-h)*r2); return normalize(max(abs(det),1e-20)*n-g); }
      vec3 bumpT(vec3 n,vec3 p,vec2 q,vec4 ch,float a){ return bump3(n,p,dot(texture2D(tN,q),ch)*a,dot(texture2D(tN,q+dFdx(q)),ch)*a,dot(texture2D(tN,q+dFdy(q)),ch)*a); }
      ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${color}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`);
  };
  mat.customProgramCacheKey = () => pars + vert + color + normal + rough; return mat;
}

const TRI = `vec3 tw=pow(abs(vWN),vec3(4.)); tw/=tw.x+tw.y+tw.z;`;
// Desert camouflage and woven cloth. Pattern is baked to a canvas-free texture; the weave is a bump in the shader.
function camoTexture() {
  const n = 256, d = new Uint8Array(n * n * 4), R = rng(5), pal = [[176, 152, 112], [142, 114, 78], [104, 84, 58], [180, 159, 120], [92, 92, 66]], fld = [];
  for (let k = 0; k < 4; k++) { const p = [9, 13, 18, 11][k], L = Float32Array.from({ length: p * p }, R); fld.push((x, y) => { const u = x / n * p, v = y / n * p, i = u | 0, j = v | 0, f = u - i, g = v - j, i1 = (i + 1) % p, j1 = (j + 1) % p; return lerp(lerp(L[j * p + i], L[j * p + i1], f), lerp(L[j1 * p + i], L[j1 * p + i1], f), g); }); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = x & ~1, b = y & ~1; let c = 0; if (fld[0](a, b) + (R() - 0.5) * 0.1 > 0.58) c = 1; if (fld[1](a, b) + (R() - 0.5) * 0.08 > 0.68) c = 2; if (fld[2](a, b) > 0.74) c = 3; if (fld[3](a, b) + (R() - 0.5) * 0.1 > 0.75) c = 4; const q = pal[c], o = (y * n + x) * 4; d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
let camo; const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...o });
const WEAVE = (f, a) => `{ float fw=length(fwidth(vO))*${f}.; if(fw<2.2){ vec3 q=vO*${f}.; ${TRI} float h=(sin(q.y+q.z)*sin(q.x+q.z)); normal=bump(normal,-vViewPosition,h*${a}*(1.-smoothstep(.8,2.2,fw))); } }`;
export const mats = {
  camo: patch(std({ roughness: 0.95 }), { uniforms: { tC: { get value() { return (camo ??= camoTexture()); } } }, pars: 'uniform sampler2D tC;',
    color: `{ vec3 tw=pow(abs(normalize(vWN)),vec3(5.)); tw/=tw.x+tw.y+tw.z; vec3 p=vO*1.9; vec3 c=texture2D(tC,p.zy).rgb*tw.x+texture2D(tC,p.xz).rgb*tw.y+texture2D(tC,p.xy).rgb*tw.z; float g=texture2D(tN,vO.xy*3.+vO.z*2.).r; diffuseColor.rgb*=c*(.82+.36*g); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.36,.21),.32*smoothstep(.45,.8,g)); }`, normal: WEAVE(2600, '.00012') }),
  nylon: patch(std({ roughness: 0.82 }), { color: `{ float g=texture2D(tN,vO.xy*4.+vO.z*3.).g; diffuseColor.rgb*=.8+.4*g; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.36,.21),.25*smoothstep(.5,.85,g)); }`, normal: WEAVE(1700, '.0002') }),
  skin: patch(std({ roughness: 0.55 }), { color: `{ float g=texture2D(tN,vO.xy*9.+vO.z*7.).b, q=texture2D(tN,vO.xy*5.).r; diffuseColor.rgb*=vec3(.94,.9,.88)+vec3(.12,.18,.2)*g; diffuseColor.rgb*=.95+.1*q; }`, normal: `normal=bumpT(normal,-vViewPosition,vO.xy*16.+vO.z*11.,vec4(0.,1.,0.,0.),.0007);` }),
  // painted metal, wood, plastic: dust settles on top faces, edges and blotches weather
  worn: patch(std({ roughness: 0.62, metalness: 0.15 }), { color: `{ float a=texture2D(tN,vO.xy*.9+vO.z*.7).r,b=texture2D(tN,vO.zy*4.1+vO.x*2.3).g; diffuseColor.rgb*=.78+.3*a+.16*b; float up=smoothstep(.35,.95,vWN.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.41,.26),clamp(up*.5+smoothstep(.62,.9,a)*.35,0.,.75)); }`, rough: 'roughnessFactor=clamp(roughnessFactor+.3*texture2D(tN,vO.xy*2.+vO.z).b-.1,.25,1.);' }),
  // vehicles: adds rust streaks and mud thrown up from the wheels
  truck: patch(std({ roughness: 0.6, metalness: 0.2 }), { color: `{ float a=texture2D(tN,vO.zy*.55+vO.x*.4).r,b=texture2D(tN,vec2(vO.z*2.6+vO.x,vO.y*.35)).g,c=texture2D(tN,vO.zy*3.3+vO.x).b; float rust=smoothstep(.6,.72,a*.55+b*.5); diffuseColor.rgb*=.8+.35*a; diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.17,.065,.025),vec3(.32,.13,.05),c),rust*.85); float mud=smoothstep(1.25,.45,vO.y+c*.35)+smoothstep(.4,.95,vWN.y)*.55; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.52,.38,.235)*(.8+.4*c),clamp(mud*.75,0.,.85)); }`, rough: 'roughnessFactor=mix(roughnessFactor,.95,texture2D(tN,vO.zy*.55+vO.x*.4).r);' }),
  cloth: patch(std({ roughness: 1, side: THREE.DoubleSide }), { color: `{ float a=texture2D(tN,vO.xy*2.4+vO.z*2.).r,b=texture2D(tN,vO.zy*7.+vO.x*5.).g; diffuseColor.rgb*=.66+.5*a+.22*b; }`, normal: `{ float f=length(fwidth(vO)); if(f<.05) normal=bumpT(normal,-vViewPosition,vO.xy*1.6+vO.z*1.3,vec4(0.,1.,0.,0.),.028); }` }),
  // cloth that billows: vertex colour alpha is not needed, sag comes from height above the anchor
  flutter: patch(std({ roughness: 1, side: THREE.DoubleSide }), { vert: `{ vec3 w=(mW*vec4(position,1.)).xyz; float k=length(uW)*.13*color.b*3.; transformed.z+=sin(w.x*2.3+w.y*1.7+uT*4.2)*.07*k; transformed.x+=sin(w.y*2.9+w.z*2.+uT*3.4)*.05*k; }`, color: `diffuseColor.rgb*=.75+.45*texture2D(tN,vO.xy*1.3+vO.z).r;` }),
};

export function textTexture(lines, { w = 256, h = 64, bg = '#a08a62', fg = '#2a2013', font = 46, border = true, stitch = '#c2ad82' } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 14; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,240,210'},.09)`; g.fillRect(Math.random() * w, Math.random() * h, 3, 1); }
  if (border) { g.strokeStyle = stitch; g.lineWidth = 2; g.setLineDash([5, 3]); g.strokeRect(5, 5, w - 10, h - 10); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash([]);
  lines.forEach((t, i) => { let f = font; do { g.font = `700 ${f}px "Arial Narrow","Roboto Condensed",Arial,sans-serif`; f -= 2; } while (g.measureText(t).width > w * 0.86 && f > 8); g.fillText(t, w / 2, h * (i + 0.5) / lines.length + 2); });
  for (let y = 0; y < h; y += 3) { g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(0, y, w, 1); } // thread rows
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
