// Grass blades and fireflies.
import * as THREE from 'three';
import { COMMON, FIX, SUN } from './shaders.js';
const u = value => ({ value });
const inside = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

export class Grass {
  constructor(house, man, loader, lite) {
    this.house = house; this.cells = []; const L = man.lawn; if (!L?.polys?.length) return;
    const blade = new THREE.BufferGeometry(), V = [], I = []; // clump of 4 blades, 5 verts each
    const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(11), NB = lite ? 3 : 5;
    for (let b = 0; b < NB; b++) { const a = rnd() * 6.28, r = .012 + rnd() * .055, x = Math.cos(a * 2.3) * r, z = Math.sin(a * 2.3) * r, w = .0042 + rnd() * .002, h = .55 + rnd() * .45, l = .35 + rnd() * .5, o = V.length / 4; const c = Math.cos(a), s = Math.sin(a), A = b / NB;
      for (const [t, k] of [[0, 1], [.5, .8]]) for (const q of [-1, 1]) V.push(x + c * q * w * k - s * l * t * t * .06, h * t, z + s * q * w * k + c * l * t * t * .06, A + t * .1);
      V.push(x - s * l * .06, h, z + c * l * .06, A + .1); I.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4); }
    const P = new THREE.BufferAttribute(new Float32Array(V), 4), light = L.light, tex = k => { const t = house.getTex(light[k], 'data'); return t; };
    const un = this.un = { time: house.U.time, dayW: house.U.dayW, dayTint: house.U.dayTint, nightW: house.nightOf('site'), tD: u(house.blank.lm), tN: u(house.blank.lm), lR: u(new THREE.Vector2(light.rD || 1, light.rN || 1)), rect: u(new THREE.Vector4(...light.rect)), gp: house.gp.S, clay: house.U.clay, wave: house.U.wave, far: u(lite ? 9 : 16), lawnY: u(L.y ?? 0), ...Object.fromEntries(['sunE', 'shM', 'shF', 'shP', 'frameK', 'tSh', 'tShF', 'sunDir'].map(k => [k, house.U[k]])) };
    for (const [k, s] of [['day', 'tD'], ['night', 'tN']]) { const t = tex(k); if (t) (t.userData.uses ??= []).push([Object.assign(un, { kCol: un.kCol || u(0), kDet: u(1), _need: [] }), s]); }
    const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: un, vertexShader: `${COMMON}
in vec4 position; in vec4 ofs; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 cameraPosition; uniform float time,gp,far,lawnY; out vec3 vP; out vec3 vC; out float vY;
void main(){ float a=ofs.w*6.283*7., c=cos(a),s=sin(a); vec3 p=position.xyz; float d=distance(cameraPosition.xz,ofs.xz), k=smoothstep(far,far*.55,d+ofs.w*3.)*smoothstep(.55,1.,gp); float h=(.042+.045*fract(ofs.w*17.))*k; p.xz=mat2(c,s,-s,c)*p.xz*(1.+d*.035); float t=p.y; p.y*=h; vec3 w=vec3(ofs.x,lawnY,ofs.z)+p; float g=sin(time*1.4+ofs.x*1.1+ofs.z*.7)+.5*sin(time*3.1+ofs.x*3.); w.xz+=vec2(.010,.007)*g*t*t*k; vP=vec3(w.xz,t); vY=w.y; float r=fract(ofs.w*91.7+position.w*3.); vC=mix(vec3(.055,.115,.022),vec3(.16,.235,.055),r)*(.45+.75*t); vC=mix(vC,vec3(.27,.25,.09)*(.4+.7*t),step(.93,r)); gl_Position=k<=.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`,
      defines: { ...(house.lmfix ? { LMFIX: 1 } : {}), ...(lite ? { LITE: 1 } : {}) }, fragmentShader: `${COMMON}${SUN}uniform vec3 sunDir;
in vec3 vP; in vec3 vC; in float vY; uniform sampler2D tD,tN; uniform vec2 lR; uniform vec4 rect,wave; uniform vec3 dayTint; uniform float dayW,nightW,clay; out vec4 o;
void main(){ vec2 q=(vP.xy-rect.xy)/(rect.zw-rect.xy); q.y=1.-q.y; vec3 a=texture(tD,q).rgb,b=texture(tN,q).rgb; vec3 L=unlog(a,lR.x)*dayTint*dayW+unlog(b,lR.y)*nightW; if(sunE.x>.0005)L+=sunE*sunVis(vec3(vP.x,vY,vP.y),vec3(0.,1.,0.),.6)*(.42+.35*vP.z); vec3 c=vC*L*(1.1+.25*vP.z); if(clay>0.){float d=distance(vP.xy,wave.xy)-wave.z+vnoise(vP.xy*.55)*2.6; c=mix(c,vec3(.5,.49,.47),smoothstep(-.35,.35,d)*clay);} o=vec4(c,1.); }` });
    const S = 5, dens = lite ? 90 : 300, map = {};
    for (const p of L.polys) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const n = Math.round((x1 - x0) * (z1 - z0) * dens); for (let i = 0; i < n; i++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!inside(x, z, p) || (L.holes || []).some(h => inside(x, z, h))) continue; (map[Math.floor(x / S) + ',' + Math.floor(z / S)] ??= []).push(x, 0, z, rnd()); } }
    for (const [k, v] of Object.entries(map)) { const [i, j] = k.split(',').map(Number), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', P); g.setIndex(I); g.setAttribute('ofs', new THREE.InstancedBufferAttribute(new Float32Array(v), 4)); g.instanceCount = v.length / 4;
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.renderOrder = 5; const box = new THREE.Box3(new THREE.Vector3(i * S, -.1, j * S), new THREE.Vector3(i * S + S, .25, j * S + S)); house.scene.add(m); this.cells.push({ m, box, n: v.length / 4 }); }
  }
  cull(cam, fr, inHouse) { const far = this.un?.far.value; for (const c of this.cells) { const d = c.box.distanceToPoint(cam.position); c.m.visible = d < far && this.house.gp.S.value > .5 && fr.intersectsBox(c.box); if (c.m.visible) c.m.geometry.instanceCount = Math.max(1, Math.round(c.n * Math.min(1, Math.max(.22, 1.25 - d / far)) * (inHouse ? .7 : 1))); } }
}

export class Fireflies {
  constructor(house, lite) {
    const n = lite ? 40 : 90, a = new Float32Array(n * 4), rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(5);
    for (let i = 0; i < n; i++) { const s = rnd(); let x, z; if (s < .35) { x = -.5 + rnd() * 18; z = 1.2 - rnd() * 4; } else if (s < .75) { x = 14.2 + rnd() * 3; z = -rnd() * 15; } else { x = 5 + rnd() * 12; z = -13.2 - rnd() * 2.6; } a.set([x, .35 + rnd() * 1.9, z, rnd()], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 4));
    this.U = { time: house.U.time, k: u(0), px: u(600) };
    const m = this.mesh = new THREE.Points(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.U,
      vertexShader: `precision highp float;in vec4 position;uniform mat4 viewMatrix,projectionMatrix;uniform float time,k,px;out float vA;void main(){float r=position.w*61.;vec3 w=position.xyz+vec3(sin(time*.31+r)+.4*sin(time*.9+r*3.),.35*sin(time*.47+r*2.),cos(time*.27+r*1.7)+.4*cos(time*.8+r))*.75;vA=k*pow(max(0.,sin(time*(.7+fract(r)*.7)+r*4.)),3.);vec4 v=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(px*.05/max(-v.z,.2),2.,26.);}`,
      fragmentShader: `precision highp float;in float vA;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;float a=exp(-d*d*9.)+.18*max(0.,1.-d);o=vec4(vec3(1.9,1.5,.35)*a*vA*2.2,1.);}` }));
    m.frustumCulled = false; m.renderOrder = 800; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; house.scene.add(m);
  }
  set(k, h) { this.U.k.value = k; this.U.px.value = h; this.mesh.visible = k > .01; }
}
