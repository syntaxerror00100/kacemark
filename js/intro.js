// The opening film: sheet on the counter -> walls -> furniture -> colour -> roof & garden -> sunset -> street -> front door.
// Everything is a pure function of time t so it can be scrubbed.
import * as THREE from 'three';
import { COMMON } from './shaders.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), ss = THREE.MathUtils.smoothstep, u = value => ({ value });
export const DUR = 33.4;

//  t     eye                 target             fov  aperture
const KEYS = [
  [0.0, [8.7, 30, -5.6], [8.6, 0, -7.0], 38, .0],
  [2.6, [8.6, 26, -4.2], [8.6, 0, -7.2], 38, .1],
  [5.2, [10.5, 19, 9.5], [8.5, .5, -7.0], 34, .75],
  [8.2, [19, 13.5, 8.5], [8.2, 1, -7.2], 32, .95],
  [11.4, [23, 12, 1], [8.2, 1.6, -7.2], 32, .95],
  [14.6, [23.5, 10.5, 9], [8.3, 2.6, -7.0], 34, .8],
  [17.6, [12.6, 9, 16.2], [8.4, 2.8, -6.0], 44, .4],
  [20.4, [17.2, 4.6, 14.4], [8.5, 3.2, -5.4], 44, .1],
  [23.0, [19.5, 1.75, 13.6], [8.9, 3.25, -5.6], 41, .0],
  [24.6, [18.8, 1.7, 12.8], [8.8, 3.2, -5.6], 41, .0],
  [26.8, [9.2, 1.62, 5.4], [7.4, 1.75, -2.2], 56, .0],
  [28.2, [7.40, 1.58, .7], [7.45, 1.85, -4.4], 62, .0],
  [29.5, [7.52, 1.58, -2.5], [8.5, 1.85, -4.3], 66, .0],
  [30.3, [8.12, 2.1, -3.46], [10.4, 2.0, -4.0], 68, .0],
  [31.0, [9.0, 2.12, -3.76], [10.7, 2.0, -5.2], 70, .0],
  [32.0, [9.85, 2.1, -4.6], [8.9, 1.85, -7.0], 70, .0],
  [33.4, [10.1, 2.07, -6.05], [6.6, 1.62, -6.75], 66, .0],
];

export class Path {
  constructor(keys) { this.k = keys; this.t = keys.map(k => k[0]); this.v = keys.map(k => [...k[1], ...k[2], k[3], k[4]]); }
  at(t) {
    const T = this.t, n = T.length; t = Math.min(T[n - 1], Math.max(T[0], t)); let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
    const h = T[i + 1] - T[i], s = (t - T[i]) / h, tan = (j, c) => { if (j === 0 || j === n - 1) return 0; const a = (this.v[j][c] - this.v[j - 1][c]) / (T[j] - T[j - 1]), b = (this.v[j + 1][c] - this.v[j][c]) / (T[j + 1] - T[j]); return a * b <= 0 && c > 5 ? 0 : (a * (T[j + 1] - T[j]) + b * (T[j] - T[j - 1])) / (T[j + 1] - T[j - 1]); };
    const s2 = s * s, s3 = s2 * s; return this.v[i].map((_, c) => (2 * s3 - 3 * s2 + 1) * this.v[i][c] + (s3 - 2 * s2 + s) * h * tan(i, c) + (-2 * s3 + 3 * s2) * this.v[i + 1][c] + (s3 - s2) * h * tan(i + 1, c));
  }
}

// single-stroke hand lettering, unit = x-height
const G = {
  b: [[[0, 2.1], [.03, 1.1], [.05, .1]], [[.05, .7], [.3, 1], [.62, .75], [.55, .2], [.25, 0], [.06, .2]]], u: [[[0, 1], [.02, .35], [.22, .02], [.5, .25], [.6, .95]], [[.6, .95], [.6, .3], [.72, .02]]], i: [[[.05, .95], [.06, .3], [.14, .02]], [[.08, 1.42], [.1, 1.46]]],
  l: [[[.05, 2.1], [.03, .9], [.12, .03]]], d: [[[.58, .85], [.3, 1], [.02, .6], [.12, .08], [.42, .1], [.6, .5]], [[.62, 2.1], [.6, 1], [.66, .05]]], t: [[[.2, 1.75], [.2, .6], [.3, .03], [.45, .1]], [[0, 1.12], [.45, 1.2]]], h: [[[0, 2.1], [.02, 1], [.03, .02]], [[.03, .6], [.28, 1], [.52, .75], [.54, .02]]],
  s: [[[.5, .88], [.25, 1], [.08, .75], [.3, .52], [.5, .28], [.3, .0], [.02, .12]]], '!': [[[.12, 2.1], [.1, 1.2], [.08, .55]], [[.08, .1], [.09, .05]]], ' ': [],
  y: [[[0, 1], [.06, .4], [.28, .1], [.52, .4]], [[.6, 1], [.52, .2], [.36, -.55], [.1, -.72], [0, -.5]]], a: [[[.56, .82], [.3, 1], [.03, .6], [.12, .08], [.4, .12], [.56, .55]], [[.58, .98], [.56, .4], [.7, .04]]],
  X: [[[0, 1.95], [.35, 1.1], [.78, .02]], [[.78, 2], [.42, 1.05], [-.02, 0]]], m: [[[0, 1], [.03, .5], [.04, .02]], [[.04, .6], [.22, 1], [.42, .75], [.44, .02]], [[.44, .62], [.62, 1], [.82, .75], [.86, .04]]],
};
const smooth = (p, n = 7) => { const o = [], q = [p[0], ...p, p[p.length - 1]]; for (let i = 1; i < q.length - 2; i++) for (let k = 0; k < n; k++) { const t = k / n, a = q[i - 1], b = q[i], c = q[i + 1], d = q[i + 2]; o.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } o.push(p[p.length - 1]); return o; };
export function handwriting() { // strokes in metres on the plan (blender plan axes, origin at first letter baseline)
  const out = [], S = .56; let y = 0;
  for (const [line, x0] of [['build', .1], ['this!', .3]]) { let x = x0; for (const c of line) { const w = { i: .32, l: .32, t: .58, '!': .3, ' ': .34, X: 1, m: 1.12 }[c] ?? .84; for (const s of G[c]) out.push(smooth(s).map(([a, b]) => [(x + a + b * .16) * S, y + (b + .06 * Math.sin(x * 3)) * S * .92])); x += w; } y -= 1.45; }
  return out;
}

export class Intro {
  constructor(house, sky, man, loader, lite) {
    this.h = house; this.sky = sky; this.man = man; this.path = new Path(KEYS); this.active = false; this.t = 0; const s = this.set = new THREE.Group(); s.matrixWorldAutoUpdate = true;
    // --- the sheet of paper, the counter it lies on
    const P = man.plan, [x0, y0, x1, y1] = P?.rect || [-4, -6, 22, 20]; this.rect = [x0, y0, x1, y1]; const cx = (x0 + x1) / 2, cz = -(y0 + y1) / 2, W = x1 - x0, D = y1 - y0;
    const cv = this.cv = document.createElement('canvas'), R = lite ? 1024 : 2048; const A = D / W; cv.width = A > 1 ? Math.round(R / A) : R; cv.height = A > 1 ? R : Math.round(R * A); this.ink = new THREE.CanvasTexture(cv); this.ink.anisotropy = 8; this.ink.colorSpace = THREE.NoColorSpace; this.inkN = -1;
    // free margin of the sheet for the note: right of the lot, upper half
    this.note = P?.note || [Math.min(x1 - 3.4, 17.6), Math.min(y1 - 2.2, 14.8)];
    this.strokes = handwriting().map(q => q.map(([a, b]) => [a + this.note[0], b + this.note[1]]));
    this.len = this.strokes.map(q => q.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - q[i][0], p[1] - q[i][1]), 0) + .25); this.tot = this.len.reduce((a, b) => a + b, 0);
    this.planTex = P ? house.getTex(P.tex, 'col') : null; if (this.planTex) { this.planTex.wrapS = this.planTex.wrapT = THREE.ClampToEdgeWrapping; }
    const counter = man.materials.find(m => /soapstone/.test(m.name));
    this.U = { tPlan: u(house.blank.col), tInk: u(this.ink), kCol: u(0), kDet: u(1), _need: [], tTop: u(house.blank.arm), dayW: u(1), tPD: sky.U.tPD, tPN: sky.U.tPN, panoR: sky.U.panoR, wave: house.U.wave, tSh: house.lite ? u(house.blank.col) : house.U.tSh, shM: house.U.shM, sunDir: house.U.sunDir, sunK: u(1), rect: u(new THREE.Vector4(x0, -y1, x1, -y0)), fade: u(1), topK: u(0) };
    if (this.planTex) (this.planTex.userData.uses ??= []).push([this.U, 'tPlan']); if (counter?.col) { const t = house.getTex(counter.col, 'col'); (t.userData.uses ??= []).push([Object.assign(Object.create(null), { tTop: this.U.tTop, kCol: this.U.topK, kDet: u(1), _need: [] }), 'tTop']); }
    const vs = `precision highp float;in vec3 position;in vec2 uv;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;out vec3 w;out vec2 q;void main(){q=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
    const fs = paper => `${COMMON}
in vec3 w;in vec2 q;out vec4 o;uniform sampler2D tPlan,tInk,tTop,tPD,tPN,tSh;uniform mat4 shM;uniform vec3 cameraPosition,sunDir,panoR;uniform float kCol,sunK,fade,topK;uniform vec4 rect;
float sh(vec3 p){vec3 s=(shM*vec4(p,1.)).xyz*.5+.5;if(any(lessThan(s,vec3(0.)))||any(greaterThan(s,vec3(1.))))return 1.;float r=0.,a=hash12(gl_FragCoord.xy)*6.28;for(int i=0;i<12;i++){float k=(float(i)+.5)/12.,t=float(i)*2.4+a;r+=step(s.z-.002,textureLod(tSh,s.xy+vec2(cos(t),sin(t))*sqrt(k)*.006,0.).r);}return r/12.;}
vec3 pano(vec3 d,float l){vec2 e=vec2(EQUI2,asin(clamp(d.y,-1.,1.))/PI+.5);vec3 a=textureLod(tPD,e,l).rgb,b=textureLod(tPN,e,l).rgb;return a*a*panoR.x*panoR.z+b*b*panoR.y*(1.-panoR.z);}
void main(){vec3 V=normalize(cameraPosition-w);vec3 amb=vec3(.62,.63,.66)*mix(.16,1.,panoR.z);float s=mix(1.,sh(w+vec3(0,.02,0)),sunK);vec3 sun=vec3(1.15,1.04,.90)*s*sunDir.y*sunK*mix(.10,1.,panoR.z);
${paper ? `vec3 c=mix(vec3(.80,.785,.75),texture(tPlan,q).rgb,kCol);float f=vnoise(w.xz*9.)*.5+vnoise(w.xz*31.)*.5;c*=.965+.05*f;vec4 k=texture(tInk,q);c=mix(c,vec3(.62,.028,.035),k.r*.93);o=vec4(c*(amb+sun),1.);`
      : `vec2 t=w.xz*.0125*.55;vec3 c=mix(vec3(.05,.053,.055),texture(tTop,t).rgb,topK)*(.9+.2*vnoise(w.xz*3.));vec2 b=max(rect.xy-w.xz,w.xz-rect.zw);float e=length(max(b,0.));float ao=1.-.55*exp(-e*1.1);vec3 R=reflect(-V,normalize(vec3((vnoise(w.xz*7.)-.5)*.05,1.,(vnoise(w.xz*7.+9.)-.5)*.05)));float F=.045+.6*pow(1.-max(V.y,0.),4.);o=vec4(c*(amb+sun)*ao+pano(R,0.)*F*ao,1.);`} float far=length(w.xz-(rect.xy+rect.zw)*.5)/length(rect.zw-rect.xy);o.a=smoothstep(0.,.35,fade*1.35-min(far*.35,.7)*(1.-fade)-hash12(gl_FragCoord.xy)*.04);if(fade>=1.)o.a=1.;}`;
    const mk = (g, paper) => { const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs(paper), uniforms: this.U, transparent: true, defines: { EQUI2: house.env.equi } })); m.rotation.x = -Math.PI / 2; m.frustumCulled = false; m.renderOrder = paper ? -19 : -20; s.add(m); return m; };
    const pg = new THREE.PlaneGeometry(W, D), cg = new THREE.PlaneGeometry(W * 7, D * 9); this.paper = mk(pg, true); this.paper.position.set(cx, -.03, cz); this.counter = mk(cg, false); this.counter.position.set(cx + W * 1.6, -.16, cz);
    s.visible = false; house.scene.add(s); this.setY(0);
  }
  setY(dy) { this.paper.position.y = -.03 - dy; this.counter.position.y = -.16 - dy; this.set.updateMatrixWorld(true); }
  drawInk(k) { // k 0..1 pen progress
    const n = Math.round(k * 200); if (n === this.inkN) return; this.inkN = n; const c = this.cv.getContext('2d'), [x0, y0, x1, y1] = this.rect, sx = this.cv.width / (x1 - x0), sy = this.cv.height / (y1 - y0); c.fillStyle = '#000'; c.fillRect(0, 0, this.cv.width, this.cv.height); c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round'; let left = k * this.tot;
    this.strokes.forEach((q, i) => { if (left <= 0) return; let L = left; left -= this.len[i]; c.lineWidth = sx * (.135 + .025 * Math.sin(i * 2.1)); c.beginPath(); q.forEach(([x, y], j) => { if (j) { const p = q[j - 1], d = Math.hypot(x - p[0], y - p[1]); if (L <= 0) return; if (d > L) { x = p[0] + (x - p[0]) * L / d; y = p[1] + (y - p[1]) * L / d; } L -= d; } c[j ? 'lineTo' : 'moveTo']((x - x0) * sx, (y1 - y) * sy); }); c.stroke(); });
    this.ink.needsUpdate = true;
  }
  start() { this.active = true; this.h._ss = null; this.t = 0; this.set.visible = true; this.h.U.clay.value = 1; }
  // returns camera state for time t
  eval(t) {
    this.t = t; const h = this.h, r = (a, b) => ss(t, a, b), lin = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
    this.drawInk(lin(.5, 2.7));
    h.setGroup('G', lin(2.9, 8.4)); h.setGroup('C', lin(11.6, 13.6)); h.setGroup('F2', lin(12.6, 15.6)); h.setGroup('R', lin(15.2, 17.2)); h.setGroup('S', lin(13.0, 17.4)); h.updateOpen();
    const w = h.U.wave.value; w.set(7.4, -6.6, t < 8.6 ? -6 : (t - 8.6) * (6 + (t - 8.6) * 1.6), 0); h.U.clay.value = t < 19 ? 1 : 0;
    const real = r(16.2, 18.8); this.sky.U.panoK.value = 1 - real; this.setY(r(13.6, 15) * .22 + r(16.9, 19) * 3); this.U.fade.value = 1 - r(16.9, 18.8); this.set.visible = t < 18.8;
    const tod = .02 + .48 * r(18.8, 23.6); const night = this.sky.st.panoDay = 1 - r(18.8, 22.5) * .9; this.sky.U.panoR.value.z = night; this.U.sunK.value = h.lite ? 0 : 1;
    const c = this.path.at(t), eye = V(c[0], c[1], c[2]), at = V(c[3], c[4], c[5]);
    return { eye, at, fov: c[6], ap: Math.max(0, c[7]), focus: eye.distanceTo(at) * .97, tod, shadow: t < 19 && t > 2.6, gate: t > 25.6, door: t > 28.6, end: t >= DUR, sky: real };
  }
  stop() { this.active = false; this.set.visible = false; const h = this.h; for (const g of Object.keys(h.gp)) h.setGroup(g, 1); h.updateOpen(); h.U.clay.value = 0; this.sky.U.panoK.value = 0; }
}
