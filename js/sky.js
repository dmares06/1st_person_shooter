import * as THREE from '../vendor/three.module.min.js';
import { fbm, smooth, noise } from './util.js';
import { U, noiseTexture } from './materials.js';

// Aerial perspective for every fogged material: warm dust near, blue air far, glow toward the sun.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogV;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth=-mvPosition.z; vFogV=mvPosition.xyz*mat3(viewMatrix);\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogV; uniform float fogDensity;
#endif`;
export const AIR = `vec3 airCol(vec3 v,float d){ vec3 n=normalize(v); float s=max(dot(n,normalize(vec3(-.62,.5,.42))),0.); vec3 c=mix(vec3(.66,.535,.39),vec3(.40,.50,.63),smoothstep(500.,2300.,d)); return c+vec3(.4,.25,.1)*pow(s,6.); } float airAmt(float d){ return 1.-exp(-pow(d*.00066,1.7)); }`;
THREE.ShaderChunk.fog_pars_fragment += `\n#ifdef USE_FOG\n${AIR}\n#endif`;
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb=mix(gl_FragColor.rgb,airCol(vFogV,vFogDepth),airAmt(vFogDepth));\n#endif';

export function buildSky(scene, sunDir) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5200, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { s: { value: sunDir }, tN: { value: noiseTexture() }, t: U.time }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 s; uniform sampler2D tN; uniform float t; void main(){ vec3 n=normalize(d); float h=max(n.y,0.), sd=max(dot(n,s),0.); vec3 c=mix(vec3(.62,.60,.56),vec3(.15,.30,.56),pow(smoothstep(0.,.75,h),.55)); c+=vec3(.75,.42,.16)*pow(sd,7.)*.45+vec3(1.,.8,.5)*pow(sd,90.)*1.2+vec3(40.,33.,22.)*smoothstep(.99985,.99996,sd);
      vec2 p=n.xz/(n.y+.14); vec2 q=p*.09+vec2(t*.0006,0.); float w=texture2D(tN,q*vec2(.55,1.7)).r*.6+texture2D(tN,q*vec2(1.6,4.6)+.3).g*.28+texture2D(tN,q*vec2(5.,13.)).b*.14; float m=smoothstep(.5,.86,w+.10*texture2D(tN,q*.3).a)*smoothstep(.015,.2,h); c=mix(c,vec3(.93,.87,.8)+vec3(.5,.35,.2)*pow(sd,5.),m*.62); gl_FragColor=vec4(c,1.); }` }));
  sky.frustumCulled = false; scene.add(sky);
  // three ridgelines, each paler and bluer through the air shader
  [[760, 1250, 95, 1], [1300, 2100, 270, 2], [2200, 3400, 560, 3]].forEach(([r0, r1, H, k]) => {
    const g = new THREE.RingGeometry(r0, r1, 260, 14); g.rotateX(-Math.PI / 2); const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), u = (r - r0) / (r1 - r0), f = 0.0042 / k; let rg = 1 - Math.abs(fbm(x * f + k * 31, z * f + 7, 5) * 2 - 1); rg = Math.pow(rg, 2.2); const gully = 1 - Math.abs(noise(x * f * 5, z * f * 5) * 2 - 1); const y = -14 + H * smooth(0, 0.45, u) * (0.22 + rg * 0.95 + gully * 0.13); p.setY(i, y); const s = 0.75 + 0.4 * noise(x * 0.03 / k, y * 0.12 / k); c.set([0.40 * s, 0.265 * s, 0.155 * s], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
  });
  return sky;
}
