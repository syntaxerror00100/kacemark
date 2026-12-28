// Turns the exported data into very few draw calls. All geometry sits in two shared buffers (light-mapped / vertex-lit), all surface
// textures in a few texture arrays, per-object values in a float texture; each shader variant is then one multi-draw over the visible ranges.
import * as THREE from 'three';
import { SURF_VS, SURF_FS, DEPTH_VS, DEPTH_FS } from './shaders.js';

const V3 = THREE.Vector3, u = value => ({ value });
const GRP = ['G', 'C', 'F2', 'R', 'S'], GBASE = { G: 0, C: 3.15, F2: 3.65, R: 6.4, S: -.6 };
const OPEN_BY = { G: 'C', F2: 'R', C: 'R' };               // rooms are lit "roof off" until this group has landed
const OUTSIDE = new Set(['out', 'site', 'street', 'balcony']);
const PW = 9;                                              // texels per part, see part() in shaders.js

const area = (g, s) => { // surface of a mesh, to skip specks far away
  const p = g.attributes.position.array, ix = g.index.array, k = [s.x / 65535, s.y / 65535, s.z / 65535]; let t = 0;
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 4, b = ix[i + 1] * 4, c = ix[i + 2] * 4, x = (p[b] - p[a]) * k[0], y = (p[b + 1] - p[a + 1]) * k[1], z = (p[b + 2] - p[a + 2]) * k[2], u = (p[c] - p[a]) * k[0], v = (p[c + 1] - p[a + 1]) * k[1], w = (p[c + 2] - p[a + 2]) * k[2]; t += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u); }
  return t / 2;
};

// surface textures of one size class: colour, normal and arm arrays
class Layers {
  constructor(size, lite, blank) { this.size = size; this.lite = lite; this.list = { col: [], nor: [], arm: [] }; this.at = { col: new Map(), nor: new Map(), arm: new Map() }; this.kCol = u(0); this.kDet = u(0); this.tex = { col: u(blank), nor: u(blank), arm: u(blank) }; this.left = { col: 0, nor: 0, arm: 0 }; }
  layer(kind, url) { if (!url || (this.lite && kind !== 'col')) return -1; const m = this.at[kind]; if (!m.has(url)) { m.set(url, m.size); this.list[kind].push(url); } return m.get(url); }
  px(kind) { return Math.max(32, this.size / (kind === 'arm' ? 2 : 1) / (this.lite ? Layers.cut : 1)); }
  make(r) {
    for (const k of ['col', 'nor', 'arm']) {
      const n = this.left[k] = this.list[k].length; if (!n) continue; const s = this.px(k), t = new THREE.DataArrayTexture(null, s, s, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = k === 'col' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = this.lite ? 2 : 8; t.source.dataReady = false; t.needsUpdate = true; r.initTexture(t); this[k] = t;
    }
  }
  put(r, kind, i, bm) { // straight into one layer; mip levels follow when the class is complete
    const gl = r.getContext(), s = this.px(kind); r.state.bindTexture(gl.TEXTURE_2D_ARRAY, r.properties.get(this[kind]).__webglTexture); r.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); r.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); r.state.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, bm); r.state.unbindTexture(); bm.close?.();
  }
  step(r, kind) { if (--this.left[kind]) return false; const gl = r.getContext(); r.state.bindTexture(gl.TEXTURE_2D_ARRAY, r.properties.get(this[kind]).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); r.state.unbindTexture(); this.tex[kind].value = this[kind]; return true; }
}

// one shader variant = one multi-draw; three.js already knows how to issue those for BatchedMesh, so speak its interface
class Batch extends THREE.Mesh {
  constructor(geo, mat, n) { super(geo, mat); this.isBatchedMesh = true; this._multiDrawStarts = new Int32Array(n); this._multiDrawCounts = new Int32Array(n); this._multiDrawCount = 0; this._multiDrawInstances = null; this._matricesTexture = this._indirectTexture = this._colorsTexture = null; this.frustumCulled = false; this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false; this.near = 0; this.end = -1; }
  reset() { this._multiDrawCount = 0; this.end = -1; this.near = 1e9; }
  push(p) { const s = p.start * 4, i = this._multiDrawCount; if (i && this.end === s) this._multiDrawCounts[i - 1] += p.count; else { this._multiDrawStarts[i] = s; this._multiDrawCounts[i] = p.count; this._multiDrawCount++; } this.end = s + p.count * 4; if (p.k < this.near) this.near = p.k; }
}

Layers.cut = 2; export const lighter = () => { Layers.cut = 4; House.small = true; }; // after a crash: smaller textures and shadow maps

export class House {
  constructor(renderer, man, loader, env, lite) {
    this.r = renderer; this.man = man; this.loader = loader; this.lite = lite; this.env = env;
    this.scene = new THREE.Scene(); this.scene.matrixAutoUpdate = false; this.scene.matrixWorldAutoUpdate = false;
    const nd = this.nDyn = Math.max(1, (man.dyn || []).length), flat = (w, h) => { const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    this.U = { time: u(0), dayW: u(1), dayTint: u(new V3(1, 1, 1)), clay: u(0), wave: u(new THREE.Vector4(8, -6, 0, 0)), sunDir: u(new V3(.4, .62, .72).normalize()), sunE: u(new V3()), tEnv: u(env.tex), envM: u(env.last), tSh: u(null), tShF: u(null), shM: u(new THREE.Matrix4()), shF: u(new THREE.Matrix4()), shP: u(new THREE.Vector4(30, 90, 130, 200)), frameK: u(0), tPrev: u(null), prevVP: u(new THREE.Matrix4()), ssrK: u(0), skyH: u(new V3()), skyZ: u(new V3()), tMir: u(null), mirrorM: u(new THREE.Matrix4()), wetK: u(0), wetS: u(1), tPart: u(null), tZone: u(null), grpS: u(GRP.map(g => new THREE.Vector4(1, GBASE[g], 0, 0))), dynS: u(Array.from({ length: nd }, () => new THREE.Vector4())) };
    this.gp = {}; this.open = {}; for (const g of GRP) { this.gp[g] = u(1); this.open[g] = u(0); }
    this.zones = [...new Set([...man.meshes.map(q => q.zone), 'site'])]; this.zoneN = {}; this.tZone = this.U.tZone.value = flat(3, this.zones.length);
    this.zones.forEach((z, i) => { const pi = man.zoneProbe[z] ?? 0, P = man.probes[pi], b = P.box; this.zoneN[z] = u(0); this.tZone.image.data.set([b[0], b[1], b[2], 0, b[3], b[4], b[5], OUTSIDE.has(z) ? 0 : 1, ...P.pos, (pi + 1) * (b[3] - b[0] < 30 ? 1 : -1)], i * 12); });
    this.meshes = []; this.glass = []; this.mirrors = []; this.wet = []; this.tvs = []; this.clusters = {}; this.batches = []; this.dyn = {}; this.tex = new Map();
    const px = c => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.needsUpdate = true; return t; }, arr = new THREE.DataArrayTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1); arr.needsUpdate = true;
    this.blank = { col: px([255, 255, 255, 255]), arm: px([255, 128, 0, 255]), lm: px([90, 90, 90, 255]) }; this.classes = Object.fromEntries([256, 512, 1024].map(k => [k, new Layers(k, lite, arr)]));
    this._v = new V3(); this.frustum = new THREE.Frustum(); this.m4 = new THREE.Matrix4();
  }
  nightOf(zone) { return this.zoneN[zone] ??= u(0); }
  getTex(url, kind) { if (!url) return null; if (!this.tex.has(url)) { const t = this.loader.texture(url, kind); t.userData.uses = []; this.tex.set(url, t); } return this.tex.get(url); }
  atlas(i) { this.atl ??= []; if (!this.atl[i]) { const a = this.man.atlases[i], mk = k => (a[k] ? this.getTex(a[k], 'lm') : null) || this.blank.lm; this.atl[i] = { day: mk('day'), night: mk('night'), clay: mk('clay'), rD: a.rD, rN: a.rN, rC: a.rC }; } return this.atl[i]; }
  sizeOf(m) { return m.cls || 512; }
  variant(q) { // which shader variant draws this mesh
    const m = this.man.materials[q.mat], v = { atlas: q.kind === 'lm' ? q.atlas : -1, cls: m.col || m.nor || m.arm ? this.sizeOf(m) : 512, mask: !!m.alpha, two: !!(m.two || q.ds), leaf: m.trans > 0 || /leaf|banana|pine|fern|grass|palm|shrub/i.test(m.name), glass: !!m.glass, mirror: !!m.mirror, wet: /wet/.test(m.name) };
    v.key = Object.values(v).join('|'); return v;
  }
  material(v) {
    const U = this.U, A = v.atlas >= 0 ? this.atlas(v.atlas) : null, C = this.classes[v.cls], defs = { EQUI: this.env.equi, DYN: this.nDyn };
    if (A) defs.LM = 1; if (v.mask) defs.MASK = 1; if (v.two) defs.TWO = 1; if (v.leaf) defs.LEAF = 1; if (this.lite) defs.LITE = 1; if (v.glass) defs.GLASS = 1; if (v.mirror) defs.MIRROR = 1; if (v.wet) defs.WET = 1; if (this.lmfix) defs.LMFIX = 1;
    const un = { tPart: U.tPart, tZone: U.tZone, grpS: U.grpS, dynS: U.dynS, time: U.time, tEnv: U.tEnv, envM: U.envM, dayW: U.dayW, dayTint: U.dayTint, wave: U.wave, clay: U.clay, sunDir: U.sunDir, sunE: U.sunE, tSh: U.tSh, tShF: U.tShF, shM: U.shM, shF: U.shF, shP: U.shP, frameK: U.frameK, kCol: C.kCol, kDet: C.kDet, tCol: C.tex.col };
    if (!this.lite) Object.assign(un, { tNor: C.tex.nor, tArm: C.tex.arm, tPrev: U.tPrev, prevVP: U.prevVP, ssrK: U.ssrK });
    if (A) { un.lR = u(new V3(A.rD, A.rN, A.rC ?? 1)); for (const [k, t] of [['tLD', A.day], ['tLN', A.night], ['tLC', A.clay]]) { un[k] = u(this.blank.lm); if (t !== this.blank.lm) t.userData.uses.push([un, k]); } }
    if (v.mirror || v.wet) Object.assign(un, { tMir: U.tMir, mirrorM: U.mirrorM, mirK: v.wet ? U.wetK : u(0) }); if (v.wet) Object.assign(un, { skyH: U.skyH, skyZ: U.skyZ, wetS: U.wetS });
    const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SURF_VS, fragmentShader: SURF_FS, uniforms: un, defines: defs, side: v.two || v.glass ? THREE.DoubleSide : THREE.FrontSide });
    if (v.mask) mat.alphaToCoverage = true; if (v.glass) { mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor; }
    return mat;
  }
  build(geos) {
    const man = this.man; (man.dyn || []).forEach((d, i) => { this.dyn[d.name] = { ...d, i, open: d.kind === 'door' ? 0 : 1, want: 0, ang: 0, meshes: [] }; });
    const data = this.pd = new Float32Array(PW * 4 * man.meshes.length), groups = new Map();
    // --- one record per mesh
    man.meshes.forEach((q, id) => {
      const g = geos[id], m = man.materials[q.mat], v = this.variant(q), L = this.classes[v.cls], mn = new V3(...q.min), ext = new V3(...q.max).sub(mn), sz = q.qs ? new V3(q.qs, q.qs, q.qs) : ext, d = q.dyn && this.dyn[q.dyn], out = OUTSIDE.has(q.zone), o = id * PW * 4; for (const k of 'xyz') if (sz[k] < 1e-4) sz[k] = 1e-4;
      data.set([mn.x, mn.y, mn.z, this.zones.indexOf(q.zone), sz.x, sz.y, sz.z, GRP.indexOf(q.grp) + (d ? (d.i + 1) * 8 : 0), q.uvo[0], q.uvo[1], q.uvs[0], q.uvs[1], q.rD ?? 1, q.rN ?? 1, v.leaf && out && !d ? 1 : 0, 0, ...(m.c || [.8, .8, .8]), L.layer('col', m.col), m.rough ?? .6, m.metal || 0, m.nscale ?? 1, m.sheen || 0, +m.cc || 0, m.trans || 0, m.glass || 0, m.emtex ? 1 : 0, ...(m.em || [0, 0, 0]), m.em ? m.emN || 0 : 0, L.layer('nor', m.nor), L.layer('arm', m.arm), m.em ? m.emD || 0 : 0, 0], o);
      const box = new THREE.Box3(mn, mn.clone().add(ext)); if (d) box.expandByScalar(1.1);
      const p = { id, q, g, c: null, box, name: m.name, lamp: !!m.em, size: Math.sqrt(area(g, sz)), glass: v.glass, visible: true, k: 0, start: 0, count: q.ni }; if (d) d.meshes.push(p);
      if (/^tvscreen/.test(m.name)) this.tvs.push({ part: p, on: [data[o + 31], data[o + 34]], p: box.getCenter(new V3()) }); if (v.wet) this.wet.push(p);
      for (const x of m.mirror ? this.panes(p) : out && !d && !v.wet ? this.cells(p) : [p]) { this.join(x, out && !d); const k = x.pane ? v.key + '|' + this.mirrors.length : v.key; if (x.pane) this.mirrors.push(x.pane); if (!groups.has(k)) groups.set(k, { v, list: [] }); groups.get(k).list.push(x); }
    });
    // --- shared buffers: ranges ordered by variant, then room, so neighbours merge into one range
    const kinds = { lm: { nv: 0, ni: 0 }, vc: { nv: 0, ni: 0 } }, all = [...groups.values()], seen = new Set(), base = new Int32Array(man.meshes.length).fill(-1);
    for (const G of all) { G.list.sort((a, b) => a.c.i - b.c.i); for (const p of G.list) { const K = kinds[p.q.kind]; K.ni += p.count; if (!seen.has(p.id)) { seen.add(p.id); K.nv += p.q.nv; } } }
    for (const [kind, K] of Object.entries(kinds)) { K.a = { position: new Uint16Array(K.nv * 4), normal: new Int8Array(K.nv * 4), uv: new Uint16Array(K.nv * 2), anim: new Uint16Array(K.nv * 4), ...(kind === 'lm' ? { uv2: new Uint16Array(K.nv * 2) } : { cd: new Uint8Array(K.nv * 4), ce: new Uint8Array(K.nv * 4) }) }; K.i = new Uint32Array(K.ni); K.v = K.n = 0; }
    for (const G of all) for (const p of G.list) {
      const K = kinds[p.q.kind], nv = p.q.nv; if (base[p.id] < 0) { base[p.id] = K.v; for (const [k, a] of Object.entries(K.a)) { const s = p.g.attributes[k]; if (s) a.set(s.array, K.v * a.length / K.nv); } for (let i = 0; i < nv; i++) K.a.position[(K.v + i) * 4 + 3] = p.id; K.v += nv; }
      const src = p.tri || p.g.index.array, b = base[p.id]; for (let i = 0; i < p.count; i++) K.i[K.n + i] = src[i] + b; p.start = K.n; K.n += p.count;
    }
    this.kinds = kinds; const keep = this.keep, free = function () { if (!keep) this.array = null; }; // the GPU has it now
    for (const K of Object.values(kinds)) { const g = K.g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(K.a)) { const t = new THREE.BufferAttribute(a, a.length / K.nv, true); t.onUpload(free); g.setAttribute(k, t); } const ix = new THREE.BufferAttribute(K.i, 1); ix.onUpload(free); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new V3(), 1e4); }
    this.tPart = this.U.tPart.value = new THREE.DataTexture(data, PW, man.meshes.length, THREE.RGBAFormat, THREE.FloatType); this.tPart.needsUpdate = true;
    for (const G of all) { const b = new Batch(kinds[G.v.atlas >= 0 ? 'lm' : 'vc'].g, this.material(G.v), G.list.length); b.lm = G.v.atlas >= 0; b.v = G.v; for (const p of G.list) { p.batch = b; p.g = p.tri = null; this.meshes.push(p); if (p.glass) this.glass.push(p); p.c.list.push(p); if (p.pane) p.pane.mirK = b.material.uniforms.mirK; } this.batches.push(b); this.scene.add(b); }
    for (const L of Object.values(this.classes)) L.make(this.r); this.order = Object.values(this.clusters); this.flush(); return this;
  }
  // rooms are culled as a whole, the garden and the street in square cells
  join(p, out) { const q = p.q, S = q.zone === 'street' ? 14 : 7, ck = q.zone + '|' + q.grp + (out ? '|' + Math.floor((p.box.min.x + p.box.max.x) / 2 / S) + ',' + Math.floor((p.box.min.z + p.box.max.z) / 2 / S) : ''); (p.c = this.clusters[ck] ??= { key: ck, i: Object.keys(this.clusters).length, out: OUTSIDE.has(q.zone), box: new THREE.Box3(), list: [], vis: true, seen: 0, k: 0 }).box.union(p.box); }
  cells(p) {
    const S = p.q.zone === 'street' ? 14 : 7, mn = p.q.min, ext = p.q.max.map((v, i) => v - mn[i]), sz = p.q.qs ? [p.q.qs, p.q.qs, p.q.qs] : ext, n = p.count / 3; if (n < 60 || Math.max(ext[0], ext[2]) < S) return [p];
    const pos = p.g.attributes.position.array, ix = p.g.index.array, map = new Map(), at = (i, k) => mn[k] + pos[i * 4 + k] / 65535 * sz[k];
    for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t + 1], c = ix[t + 2], k = Math.floor((at(a, 0) + at(b, 0) + at(c, 0)) / 3 / S) + ',' + Math.floor((at(a, 2) + at(b, 2) + at(c, 2)) / 3 / S); let e = map.get(k); if (!e) map.set(k, e = { tri: [], box: new THREE.Box3() }); for (const i of [a, b, c]) { e.tri.push(i); e.box.expandByPoint(this._v.set(at(i, 0), at(i, 1), at(i, 2))); } }
    return [...map.values()].map(e => ({ ...p, tri: e.tri, count: e.tri.length, box: e.box, size: p.size * Math.sqrt(e.tri.length / ix.length) }));
  }
  panes(p) { // split a mirror into its planes so each one can own a live reflection
    const pos = p.g.attributes.position.array, nor = p.g.attributes.normal.array, ix = p.g.index.array, mn = p.q.min, sz = p.q.qs ? [p.q.qs, p.q.qs, p.q.qs] : p.q.max.map((v, i) => v - mn[i]), groups = new Map(), P = i => new V3(...[0, 1, 2].map(k => mn[k] + pos[i * 4 + k] / 65535 * sz[k])), rest = [], out = [];
    for (let t = 0; t < ix.length; t += 3) { const a = P(ix[t]), n = new V3(nor[ix[t] * 4], nor[ix[t] * 4 + 1], nor[ix[t] * 4 + 2]).normalize(), d = a.dot(n), k = [n.x, n.y, n.z, d].map(v => Math.round(v * 40)).join(); if (!groups.has(k)) groups.set(k, { n, a, tri: [] }); groups.get(k).tri.push(ix[t], ix[t + 1], ix[t + 2]); }
    for (const s of groups.values()) { const bx = new THREE.Box3(); for (const i of s.tri) bx.expandByPoint(P(i)); const d = bx.getSize(new V3()).toArray().sort((x, y) => y - x); if (d[1] > .2) { const x = { ...p, box: bx, tri: s.tri, count: s.tri.length }; x.pane = { mesh: x, n: s.n, p: s.a, box: bx, vis: true, seen: 0 }; out.push(x); } else rest.push(...s.tri); }
    if (rest.length) out.push({ ...p, tri: rest, count: rest.length }); return out;
  }
  emit(t, k) { const o = t.part.id * PW * 4; this.pd[o + 31] = t.on[0] * k; this.pd[o + 34] = t.on[1] * k; this.tPart.needsUpdate = true; }
  // stream textures; colour maps first so rooms never look unfinished for long
  textureJobs(onStep) {
    const jobs = [], half = this.lite && !this.man.phone, order = { lm: 0, data: 0, col: 1, nor: 2, arm: 2 }, fades = this.fades = [], rest = () => new Promise(r => { requestAnimationFrame(r); setTimeout(r, 80); }); // the timer: a page that is not in view gets no frames
    for (const t of this.tex.values()) jobs.push(Object.assign(async () => {
      const k = t.userData.kind, bm = await this.loader.bitmap(t.userData.url, { half, max: k === 'lm' ? 4096 : 2048 }); this.loader.apply(t, bm, k); this.r.initTexture(t); t.userData.ok = true;
      for (const [un, slot] of t.userData.uses) { un[slot].value = t; if (k === 'col' && un.kCol) fades.push(un.kCol); } onStep?.(k); await rest();
    }, { kind: t.userData.kind }));
    for (const L of Object.values(this.classes)) for (const kind of ['col', 'nor', 'arm']) L.list[kind].forEach((url, i) => jobs.push(Object.assign(async () => {
      try { L.put(this.r, kind, i, await this.loader.bitmap(url, { size: L.px(kind) })); } finally { if (L.step(this.r, kind)) { if (kind === 'col') fades.push(L.kCol); else if (!L.left.nor && !L.left.arm) fades.push(L.kDet); } } onStep?.(kind); await rest();
    }, { kind })));
    return jobs.sort((a, b) => order[a.kind] - order[b.kind]);
  }
  tickFades(dt) { if (this.fades) for (let i = this.fades.length; i--;) { const f = this.fades[i]; f.value = Math.min(1, f.value + dt * 2.5); if (f.value >= 1) this.fades.splice(i, 1); } }
  setGroup(g, v) { this.gp[g].value = v; }
  updateOpen() { for (const [g, by] of Object.entries(OPEN_BY)) { const p = this.gp[by].value; this.open[g].value = 1 - THREE.MathUtils.smoothstep(p, .1, .95); } }
  get built() { return Object.values(this.gp).every(v => v.value >= 1); }
  // doors & fans
  tick(dt, t, cam, auto) {
    this.U.time.value = t; this.tickFades(dt);
    for (const d of Object.values(this.dyn)) {
      if (d.kind === 'fan') d.ang = (d.ang + dt * (d.speed || 4)) % (Math.PI * 2);
      else {
        if (auto) { const dx = cam.x - (d.cx ?? d.pivot[0]), dz = cam.z - (d.cz ?? d.pivot[2]), r = Math.hypot(dx, dz), same = Math.abs(cam.y - d.pivot[1] - 1.2) < 2.2; if (d.hold > 0) d.hold -= dt; else if (r < 2.5 && same) d.want = 1; else if (r > 3.6) d.want = 0; }
        const s = 1 - Math.exp(-dt * 3.2); d.open += (d.want - d.open) * s; d.ang = (d.closed || 0) * (1 - d.open);
      }
      this.U.dynS.value[d.i].set(d.pivot[0], d.pivot[1], d.pivot[2], d.ang);
    }
    GRP.forEach((g, i) => { const v = this.U.grpS.value[i]; v.x = this.gp[g].value; v.z = this.open[g].value; });
    const z = this.tZone.image.data; let ch = false; this.zones.forEach((n, i) => { const w = this.zoneN[n].value, o = i * 12 + 3; if (Math.abs(z[o] - w) > 1e-5) { z[o] = w; ch = true; } }); if (ch) this.tZone.needsUpdate = true;
  }
  // visibility: frustum and apparent size per object + hardware occlusion queries per room; then flush() writes the draw lists
  cull(cam, occ, skip, tiny, k0 = 1) { // tiny: leave out specks; things inside rooms count for less when seen from the street
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4); let n = 0; const p = cam.position, done = this.built;
    for (const c of this.order) { c.k = c.box.distanceToPoint(p); c.show = (!occ || !c.occ || c.vis) && (!done || this.frustum.intersectsBox(c.box)); c.f = k0 * (c.out ? 1 : 1 / (1 + Math.max(0, c.k - 4) * .35)); }
    for (const m of this.meshes) {
      const g = this.gp[m.q.grp].value; m.visible = m !== skip && g > 0 && m.c.show && (g < 1 || this.frustum.intersectsBox(m.box));
      if (m.visible) { m.k = m.box.distanceToPoint(p); if (tiny && m.size * this.pxK * m.c.f < m.k) m.visible = false; else n++; }
    }
    return n;
  }
  flush() {
    for (const b of this.batches) b.reset(); this.order.sort((a, b) => a.k - b.k);
    for (const c of this.order) for (const p of c.list) if (p.visible && !p.glass) p.batch.push(p);
    this.glass.sort((a, b) => b.k - a.k); for (const p of this.glass) if (p.visible) p.batch.push(p);
    let n = 0; for (const b of this.batches) { b.visible = b._multiDrawCount > 0; n += b._multiDrawCount; } this.ranges = n;
  }
  sortOpaque(a, b) { return a.renderOrder - b.renderOrder || (a.object.near || 0) - (b.object.near || 0) || (b.object.lm ? 1 : 0) - (a.object.lm ? 1 : 0); }
  sortGlass(a, b) { return a.renderOrder - b.renderOrder || (b.object.near || 0) - (a.object.near || 0); }
  // Sun depth maps. While the house is being built: large parts only, a few times per second. Once it stands: everything, cut-out leaves included, drawn once and kept.
  shadow(on, cam) {
    const U = this.U, SM = this.sm ??= this.makeShadow(); if (!on) { U.tSh.value = SM.blank; U.tShF.value = SM.blank; return; }
    const full = this.built, doors = Object.values(this.dyn).filter(d => d.kind === 'door'), sig = (full ? 'all' : Object.values(this.gp).map(v => v.value.toFixed(3)).join()) + '|' + (this.classes[512].kCol.value > 0) + doors.map(d => Math.abs(d.open - d.want) < .02 ? d.want : d.was ??= 0).join(''); for (const d of doors) if (Math.abs(d.open - d.want) < .02) d.was = d.want;
    U.tSh.value = SM.near.depthTexture; U.tShF.value = SM.far.depthTexture; if (sig === SM.sig) return; const now = this.U.time.value; if (!full && SM.sig && now - SM.at < .07 && now >= SM.at) return;
    const first = !SM.done && full; SM.sig = sig; SM.at = now; const sky = this.scene.children.filter(o => !o.isBatchedMesh && o.visible); sky.forEach(o => o.visible = false); for (const b of this.batches) { b.keep = b.material; b.material = b.v.mask ? this.depthMat(b.v.cls) : this.depthMat(0); }
    const vis = this.meshes.map(m => m.visible); let n = 0;
    for (const [rt, c, far] of [[SM.near, SM.cn, false], [SM.far, SM.cf, true]]) {
      if (far && !first && SM.farOK) continue; if (far) SM.farOK = full; this.m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4);
      for (const m of this.meshes) { m.visible = this.gp[m.q.grp].value > 0 && !m.glass && !m.pane && m.size > (far ? .5 : full ? .05 : .3) && this.frustum.intersectsBox(m.box); n += m.visible; } this.flush();
      this.r.setRenderTarget(rt); this.r.clear(); this.r.render(this.scene, c); }
    if (full) SM.done = true; this.meshes.forEach((m, i) => { m.visible = vis[i]; }); for (const b of this.batches) b.material = b.keep; sky.forEach(o => o.visible = true); this.shadowDraws = n;
  }
  depthMat(cls) { const U = this.U, C = this.classes[cls]; return (this._dm ??= {})[cls] ??= new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: DEPTH_VS, fragmentShader: DEPTH_FS, uniforms: { tPart: U.tPart, grpS: U.grpS, dynS: U.dynS, ...(C ? { tCol: C.tex.col } : {}) }, defines: { DYN: this.nDyn, ...(C ? { MASK: 1 } : {}) }, side: THREE.DoubleSide }); }
  makeShadow() {
    const U = this.U, s = U.sunDir.value, cmp = this.lite, tex = (w, h, d) => { const t = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); if (cmp) { t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter; } else t.minFilter = t.magFilter = THREE.NearestFilter; return t; };
    const mk = (n, R, ctr, back, deep) => { const rt = new THREE.WebGLRenderTarget(n, n, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); rt.depthTexture = tex(n, n); const c = new THREE.OrthographicCamera(-R, R, R, -R, 1, deep); c.position.copy(ctr).addScaledVector(s, back); c.lookAt(ctr); c.updateMatrixWorld(); c.updateProjectionMatrix(); return [rt, c]; };
    const max = this.r.capabilities.maxTextureSize, [near, cn] = mk(House.small ? 1024 : this.lite ? 2048 : Math.min(4096, max), 14.2, new V3(9, 2.2, -5.6), 34, 70), [far, cf] = mk(this.lite ? 1024 : 2048, 62, new V3(10, 2, -3), 90, 190);
    const blank = new THREE.WebGLRenderTarget(1, 1); blank.depthTexture = tex(1, 1); this.r.setRenderTarget(blank); this.r.clear(); this.r.setRenderTarget(null);
    U.shM.value.multiplyMatrices(cn.projectionMatrix, cn.matrixWorldInverse); U.shF.value.multiplyMatrices(cf.projectionMatrix, cf.matrixWorldInverse); U.shP.value.set(28.4, 69, 124, 189); return { near, far, cn, cf, blank: blank.depthTexture, blankRT: blank, sig: null, at: -1 };
  }
}

// Occlusion queries: draw each room's bounding box against the depth buffer, skip the room next frames when nothing passed.
export class Occlusion {
  constructor(renderer, house) {
    this.gl = renderer.getContext(); this.list = []; const mat = this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;in vec3 position;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;void main(){gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}', fragmentShader: 'precision mediump float;out vec4 o;void main(){o=vec4(0.);}', colorWrite: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
    const geo = new THREE.BoxGeometry(1, 1, 1), gl = this.gl;
    for (const c of [...Object.values(house.clusters), ...house.mirrors]) {
      const s = c.box.getSize(new V3()), pane = !!c.mirK; if (s.x > 14 && s.z > 12 && c.box.min.y < .5 && !/street/.test(c.key)) continue;           // wraps the whole house: always drawn
      c.occ = true; const m = new THREE.Mesh(geo, mat), b = c.box.clone().expandByScalar(pane ? .02 : .12); b.getCenter(m.position); b.getSize(m.scale); m.updateMatrix(); m.matrixWorld.copy(m.matrix); m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.frustumCulled = false; m.renderOrder = -10; m.visible = false;
      const it = { c, m, b, q: null, busy: false, issued: false };
      m.onBeforeRender = () => { if (it.busy) return; it.q ??= gl.createQuery(); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, it.q); it.issued = true; };
      m.onAfterRender = () => { if (!it.issued) return; gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); it.issued = false; it.busy = true; };
      house.scene.add(m); this.list.push(it);
    }
  }
  before(on, cam, frustum) {
    const gl = this.gl; this.on = on; this.n = (this.n || 0) + 1;
    for (const [i, it] of this.list.entries()) {
      const c = it.c; if (!on) { it.m.visible = false; c.vis = true; continue; }
      if (it.busy && gl.getQueryParameter(it.q, gl.QUERY_RESULT_AVAILABLE)) { it.busy = false; const ok = gl.getQueryParameter(it.q, gl.QUERY_RESULT); if (ok) c.seen = 4; else c.seen--; }
      const inside = it.b.distanceToPoint(cam.position) < .5, fr = frustum.intersectsBox(it.b);
      if (inside || (fr && !it.fr)) c.seen = 4; it.fr = fr; c.vis = c.seen > 0; it.m.visible = fr && !inside && !it.busy && (c.seen < 3 || (this.n + i) % 4 === 0); // rooms in view are asked again every fourth frame
    }
  }
  hide() { for (const it of this.list) { it.w = it.m.visible; it.m.visible = false; } }
  show() { for (const it of this.list) it.m.visible = it.w; }
}
