import * as THREE from '../vendor/three.module.min.js';
import { noiseTexture, U } from './materials.js';

// HDR scene -> bloom + eye adaptation -> lens, haze, grade. The scope is optics here, not an overlay.
const VS = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(r, low) {
    this.r = r; this.low = low; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad);
    const rt = (o) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }); this.main = rt({ depthBuffer: true, samples: low ? 2 : 4 });
    this.b = [rt(), rt(), rt(), rt()]; this.e = [rt({ minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt({ minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })]; this.e.forEach((t) => t.setSize(1, 1)); this.first = true;
    const m = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });
    this.down = m('varying vec2 u; uniform sampler2D t; uniform vec2 px; vec3 ok(vec3 c){ return all(greaterThanEqual(c,vec3(0.)))?min(c,vec3(30.)):vec3(0.); } void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.); c+=ok(texture2D(t,u+o*px).rgb)*.17; c+=ok(texture2D(t,u+o*px*2.2).rgb)*.08; } gl_FragColor=vec4(c,1.); }', { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.adapt = m('uniform sampler2D t,p; uniform float k; void main(){ float s=0.; for(int i=0;i<5;i++) for(int j=0;j<5;j++){ vec2 q=.2+.15*vec2(float(i),float(j)); s+=log(max(dot(texture2D(t,q).rgb,vec3(.21,.72,.07)),.004)); } float l=clamp(exp(s/25.),.02,6.); gl_FragColor=vec4(mix(texture2D(p,vec2(.5)).r,l,k)); }', { t: { value: null }, p: { value: null }, k: { value: 1 } });
    this.out = m(`varying vec2 u; uniform sampler2D tS,b0,b1,b2,b3,tE,tN; uniform float uT,scope,bino,zoom,camY,grain; uniform vec2 res,eye,sunS; uniform mat4 cw; uniform vec2 tanF;
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      float hash(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
      void main(){ float mn=min(res.x,res.y); vec2 p=(u-.5)*res/mn; float R=.47, r=length(p)/R; vec2 uv=u; float ca=0.;
        // heat haze: grows with distance along the ground, shimmers upward
        vec3 rd=normalize(mat3(cw)*vec3((u*2.-1.)*tanF,-1.)); float gd=rd.y<-.001?camY/-rd.y:3000.; float hz=smoothstep(140.,620.,gd)*smoothstep(.09,.0,rd.y);
        vec2 hp=vec2(atan(rd.x,-rd.z)*90.,rd.y*150.); vec2 w=texture2D(tN,hp*.12+vec2(uT*.02,-uT*.16)).rg+texture2D(tN,hp*.37+vec2(-uT*.03,-uT*.31)).ba-1.; uv+=w*hz*vec2(.5,.85)*.00042/tanF;
        if(scope>.5){ float k=r*r; uv=.5+(uv-.5)*(1.-.035*k*k*step(r,1.1)); ca=.0026*k*k*k; }
        vec3 c; vec2 d=(u-.5); c.r=texture2D(tS,uv+d*ca).r; c.g=texture2D(tS,uv).g; c.b=texture2D(tS,uv-d*ca).b; if(!all(greaterThanEqual(c,vec3(0.)))) c=texture2D(b0,uv).rgb; c=min(c,vec3(60.));
        vec3 bl=texture2D(b0,uv).rgb*.3+texture2D(b1,uv).rgb*.3+texture2D(b2,uv).rgb*.25+texture2D(b3,uv).rgb*.15; float ex=clamp(.235/texture2D(tE,vec2(.5)).r,.5,2.);
        c=mix(c,bl,.045)+max(bl-2.2,0.)*.16; c*=ex; bl*=ex;
        // sun veil
        vec2 sd=(u-sunS)*vec2(res.x/res.y,1.); c+=vec3(1.,.72,.42)*.05*exp(-dot(sd,sd)*1.3)*(1.-.6*scope);
        if(scope>.5){ float soft=length(p-eye*.5)/R; c*=1.-.32*smoothstep(.7,1.,r); c*=smoothstep(1.,.86,length(p-eye)/R);
          vec2 q=p/R; float sp=smoothstep(.79,.86,texture2D(tN,q*2.1+.13).r*texture2D(tN,q*5.7+.4).g*1.45); float sc=smoothstep(.985,1.,sin(dot(q,vec2(41.,17.))+texture2D(tN,q*.7).r*9.))*smoothstep(.55,.8,texture2D(tN,q*.9+.6).b); c+=vec3(1.,.86,.62)*(sp*.028+sc*.01)*(.4+.6*r); // dust and hairlines on the glass
          c+=vec3(.5,.35,.75)*.03*smoothstep(.25,.0,abs(length(q-vec2(-.35,.42))-.22)); 
          vec3 o=bl*.05*smoothstep(1.9,1.05,r); float ring=smoothstep(1.,1.012,r)*smoothstep(1.075,1.06,r); o+=vec3(.9,.82,.7)*ring*(.012+.05*pow(max(0.,dot(normalize(p),normalize(vec2(-.6,.8)))),6.)); c=mix(c,o,smoothstep(.993,1.003,r)); }
        else if(bino>.5){ vec2 q=p; q.x=abs(q.x)-.2*min(1.6,res.x/res.y); float e=length(q)/.5; c*=1.-.3*smoothstep(.7,1.,e); c=mix(c,bl*.03,smoothstep(.96,1.,e)); }
        else c*=1.-.22*smoothstep(.35,.95,length(u-.5));
        c=aces(c*.92); float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,.98); c=mix(c,c*c*(3.-2.*c),.35); c=mix(c*vec3(.95,.99,1.06),c*vec3(1.035,1.,.94),smoothstep(.1,.7,l)); c+=(hash(u*res+fract(uT)*91.)-.5)*grain; c=mix(12.92*c,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c)); gl_FragColor=vec4(c,1.); }`,
      { tS: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, tE: { value: null }, tN: { value: noiseTexture() }, uT: U.time, scope: { value: 0 }, bino: { value: 0 }, zoom: { value: 1 }, camY: { value: 50 }, grain: { value: 0.012 }, res: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector2() }, sunS: { value: new THREE.Vector2() }, cw: { value: null }, tanF: { value: new THREE.Vector2() } });
  }
  size(w, h) { this.main.setSize(w, h); let a = w, b = h; for (const t of this.b) { a = Math.max(2, a >> (t === this.b[0] ? 2 : 1)); b = Math.max(2, b >> (t === this.b[0] ? 2 : 1)); t.setSize(a, b); } this.out.uniforms.res.value.set(w, h); }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, cam, dt, o) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, cam); let src = this.main;
    for (const t of this.b) { this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.pass(this.down, t); src = t; }
    const A = this.adapt.uniforms; A.t.value = this.b[2].texture; A.p.value = this.e[0].texture; A.k.value = this.first ? 1 : 1 - Math.exp(-1.5 * dt); this.first = false; this.pass(this.adapt, this.e[1]); this.e.reverse();
    const V = this.out.uniforms; V.tS.value = this.main.texture; this.b.forEach((t, i) => (V['b' + i].value = t.texture)); V.tE.value = this.e[0].texture; V.cw.value = cam.matrixWorld; const tf = Math.tan(cam.fov * Math.PI / 360); V.tanF.value.set(tf * cam.aspect, tf); V.scope.value = o.scope; V.bino.value = o.bino; V.camY.value = o.height; V.eye.value.set(o.ex, o.ey); V.sunS.value.set(o.sx, o.sy);
    this.pass(this.out, null);
  }
}
