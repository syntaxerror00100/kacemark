// Time of day. tod: 0 = midday, 0.5 = sunset (lamps just on), 1 = night.
import * as THREE from 'three';
import { SKY_VS, SKY_FS } from './shaders.js';

const C = (r, g, b) => new THREE.Vector3(r, g, b);
//            t    dayW  tint               zenith               mid                 horizon              glow                cloudA(dark)        cloudB(lit)          stars moon cover sun  expBias
const KEYS = [
  [0.00, 1.00, C(1, 1, 1), C(.055, .20, .66), C(.17, .43, .98), C(.52, .74, 1.02), C(.10, .09, .06), C(.72, .80, .92), C(1.55, 1.52, 1.45), 0, 0, .50, 1, 0],
  [0.24, .62, C(1.10, .90, .70), C(.13, .29, .66), C(.40, .52, .78), C(1.0, .82, .60), C(.60, .34, .12), C(.60, .56, .62), C(1.5, 1.15, .82), 0, 0, .48, .9, 0],
  [0.38, .22, C(1.35, .82, .52), C(.10, .19, .44), C(.36, .36, .50), C(1.0, .56, .30), C(1.0, .40, .10), C(.34, .27, .36), C(1.25, .62, .36), 0, 0, .47, .5, -.05],
  [0.50, .085, C(1.00, .92, 1.18), C(.045, .115, .33), C(.13, .245, .52), C(.62, .43, .33), C(.70, .27, .08), C(.085, .11, .22), C(.52, .33, .32), .12, 0, .50, 0, -.12],
  [0.66, .012, C(.62, .82, 1.5), C(.016, .035, .115), C(.036, .072, .20), C(.105, .115, .20), C(.10, .05, .035), C(.020, .028, .060), C(.075, .07, .11), .65, .5, .52, 0, -.40],
  [1.00, .0022, C(.55, .78, 1.6), C(.0045, .010, .036), C(.009, .018, .055), C(.022, .030, .062), C(.012, .008, .008), C(.006, .009, .02), C(.022, .026, .044), 1, 1, .55, 0, -.60],
];

// live sun on surfaces: time, colour (1 = noon strength). gone before the lamps take over
const SUN = [[0, C(1, 1, 1)], [.14, C(.90, .82, .70)], [.24, C(.74, .55, .34)], [.34, C(.40, .215, .085)], [.42, C(.10, .038, .012)], [.47, C(0, 0, 0)], [1, C(0, 0, 0)]];
const NOON = C(1, .915, .775).multiplyScalar(9 / Math.PI);

export class Sky {
  constructor(lite, equi) {
    const u = value => ({ value }); this.st = { dayW: 1, tint: C(1, 1, 1), sun: C(0, 0, 0), lamps: 0, bias: 0, stars: 0 };
    const U = this.U = { invVP: u(new THREE.Matrix4()), zen: u(C(0, 0, 0)), mid: u(C(0, 0, 0)), hor: u(C(0, 0, 0)), glowC: u(C(0, 0, 0)), cloudA: u(C(0, 0, 0)), cloudB: u(C(0, 0, 0)), sunDir: u(C(.4, .62, .72).normalize()), stars: u(0), moon: u(0), cov: u(.5), sunK: u(1), time: u(0), panoK: u(0), tPD: u(null), tPN: u(null), panoR: u(C(1, 1, 1)) };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: U, depthWrite: false, depthFunc: THREE.LessEqualDepth, defines: { EQUI2: equi } }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 900; this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false; this.set(0);
  }
  set(t) {
    t = Math.min(1, Math.max(0, t)); this.tod = t; let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
    const a = KEYS[i], b = KEYS[i + 1], k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))), U = this.U, s = this.st, m = j => a[j] + (b[j] - a[j]) * k, v = (j, o) => o.copy(a[j]).lerp(b[j], k);
    s.dayW = Math.exp(Math.log(a[1]) * (1 - k) + Math.log(b[1]) * k); v(2, s.tint); v(3, U.zen.value); v(4, U.mid.value); v(5, U.hor.value); v(6, U.glowC.value); v(7, U.cloudA.value); v(8, U.cloudB.value);
    U.stars.value = m(9); U.moon.value = m(10); U.cov.value = m(11); U.sunK.value = m(12); s.bias = m(13); s.stars = m(9);
    let j = 0; while (j < SUN.length - 2 && t > SUN[j + 1][0]) j++; s.sun.copy(SUN[j][1]).lerp(SUN[j + 1][1], Math.min(1, Math.max(0, (t - SUN[j][0]) / (SUN[j + 1][0] - SUN[j][0])))).multiply(NOON);
    s.lamps = t; return s;
  }
  // lamps come on room by room while the sun goes down
  static lamp(t, r) { const a = .36 + r * .10; return THREE.MathUtils.smoothstep(t, a, a + .035); }
  frame(cam, time) { this.U.invVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); this.U.time.value = time; }
}
