// Fetching and decoding: manifest, meshopt geometry, textures.
import * as THREE from 'three';
import { MeshoptDecoder as Wasm } from './lib/meshopt_decoder.js';
let MeshoptDecoder = Wasm;

export const isLite = q => q === 'lite';

const wait = ms => new Promise(r => setTimeout(r, ms));
// a promise that gives up when nothing happens for a while: phones sometimes leave a download hanging without an error
const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(what + ' stalled')), ms); })]).finally(() => clearTimeout(t)); };
const QUIET = 15000, TRIES = 5;

// download one file piece by piece; a stalled or broken download starts again. sink: { start(), chunk(bytes), end() -> result }
async function pull(url, sink, onBytes = () => { }) {
  for (let k = 0; ; k++) {
    const ac = new AbortController(); let n = 0;
    try {
      const r = await within(fetch(url, { signal: ac.signal, cache: k ? 'reload' : 'default' }), QUIET, url); if (!r.ok) throw new Error(url + ' ' + r.status);
      sink.start();
      if (r.body?.getReader) { const rd = r.body.getReader(); for (;;) { const { done, value } = await within(rd.read(), QUIET, url); if (done) break; n += value.length; onBytes(value.length); sink.chunk(value); } }
      else { const b = new Uint8Array(await within(r.arrayBuffer(), QUIET * 6, url)); n = b.length; onBytes(n); sink.chunk(b); }
      return sink.end();
    } catch (e) { try { ac.abort(); } catch { } onBytes(-n); console.warn('download', k + 1, e.message || e); if (k + 1 >= TRIES) throw e; await wait(500 * (k + 1)); }
  }
}
const whole = () => { let parts, n; return { start() { parts = []; n = 0; }, chunk(b) { parts.push(b); n += b.length; }, end() { const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; } }; };

const fromB64 = s => { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s); const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); return u; };
// data files are JSON arrays with one row per line: { at, base64 } for geometry, { name, image: 'data:image/webp;base64,...' } for textures.
// Each row is unpacked as soon as it has arrived, straight into its place, so a phone never holds a whole file twice.
const rows = size => {
  let out, o, line, dec; const row = s => { s = s.trim(); if (s[0] !== '{') return; const r = JSON.parse(s.endsWith(',') ? s.slice(0, -1) : s), b = fromB64(r.base64 ?? r.image.slice(r.image.indexOf(',') + 1)); out.set(b, o); o += b.length; };
  const text = t => { for (let i; (i = t.indexOf('\n')) >= 0; t = t.slice(i + 1)) { line.push(t.slice(0, i)); row(line.join('')); line = []; } if (t) line.push(t); };
  return { start() { out = new Uint8Array(size); o = 0; line = []; dec = new TextDecoder(); }, chunk(b) { text(dec.decode(b, { stream: true })); }, end() { text(dec.decode() + '\n'); if (o !== size) throw new Error('incomplete file'); return out; } };
};

export class Loader {
  constructor(base, lite, onProgress) { this.base = base; this.lite = lite; this.on = onProgress; this.done = 0; this.total = 1; this.free = lite ? 3 : 6; this.queue = []; this.busy = new Set(); }
  // only a few downloads at a time
  async slot(name, job) { if (this.free > 0) this.free--; else await new Promise(r => this.queue.push(r)); this.busy.add(name); try { return await job(); } finally { this.busy.delete(name); const n = this.queue.shift(); if (n) n(); else this.free++; } }
  async manifest() {
    const m = this.man = JSON.parse(new TextDecoder().decode(await this.slot('manifest', () => pull(this.base + 'manifest.json', whole()))));
    if (this.lite && m.phone) { m.packs = m.phone.packs; this.alt = m.phone.files; } // phones get their own, smaller pictures
    this.packOf = new Map(); this.packP = {}; for (const p of m.packs || []) for (const [k, v] of Object.entries(p.items)) this.packOf.set(k, [p.file, v]);
    const end = L => L.reduce((a, v) => Math.max(a, v[0] + v[1]), 0); this.binLen = m.bins.map((_, i) => end(m.meshes.filter(q => q.bin === i).flatMap(q => Object.values(q.b)))); this.packLen = Object.fromEntries(m.packs.map(p => [p.file, end(Object.values(p.items))]));
    this.total = [...m.binSizes, ...m.packs.map(p => p.size)].reduce((a, b) => a + b, 0) || 1;
    return m;
  }
  count(n) { this.done += n; this.on(Math.min(1, this.done / this.total)); }
  // texture packs: one request holds many small images
  pack(file) { return this.packP[file] ??= this.slot(file, () => pull(this.base + file, rows(this.packLen[file]), n => this.count(n))).catch(e => { delete this.packP[file]; throw e; }); }
  async bytes(url) { const p = this.packOf.get(url); if (!p) return this.slot(url, () => pull(this.base + (this.alt?.[url] || url), whole())); const b = await this.pack(p[0]); return b.subarray(p[1][0], p[1][0] + p[1][1]); }
  freePacks() { this.packP = {}; }
  async geometry() {
    const m = this.man;
    try { if (!Wasm.supported) throw 0; await within(Wasm.ready, 4000, 'decoder'); } catch { ({ MeshoptDecoder } = await import('./meshopt_js.js')); } // plain JS when WebAssembly is not allowed
    // each file is unpacked into meshes and dropped before the next ones pile up
    const out = new Array(m.meshes.length); let t = performance.now();
    await Promise.all(m.bins.map((f, i) => this.slot(f, async () => {
      const bin = await pull(this.base + f, rows(this.binLen[i]), n => this.count(n));
      for (let k = 0; k < m.meshes.length; k++) { if (m.meshes[k].bin !== i) continue; out[k] = this.decode(m.meshes[k], bin); if (performance.now() - t > 24) { await wait(0); t = performance.now(); } }
    })));
    return out;
  }
  decode(q, bin) {
    const g = new THREE.BufferGeometry(), nv = q.nv, b = q.b;
    const dec = (blk, st) => { const u = new Uint8Array(nv * st); MeshoptDecoder.decodeVertexBuffer(u, nv, st, bin.subarray(blk[0], blk[0] + blk[1])); return u.buffer; };
    g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(dec(b.p, 8)), 4, true));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(dec(b.n, 4)), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(dec(b.u, 4)), 2, true));
    if (b.a) g.setAttribute('anim', new THREE.BufferAttribute(new Uint16Array(dec(b.a, 8)), 4, true));
    if (q.kind === 'lm') g.setAttribute('uv2', new THREE.BufferAttribute(new Uint16Array(dec(b.l, 4)), 2, true));
    else { g.setAttribute('cd', new THREE.BufferAttribute(new Uint8Array(dec(b.d, 4)), 4, true)); g.setAttribute('ce', new THREE.BufferAttribute(new Uint8Array(dec(b.e, 4)), 4, true)); }
    const sz = nv < 65536 ? 2 : 4, iu = new Uint8Array(Math.ceil(q.ni * sz / 4) * 4);
    MeshoptDecoder.decodeIndexBuffer(iu.subarray(0, q.ni * sz), q.ni, sz, bin.subarray(b.i[0], b.i[0] + b.i[1]));
    g.setIndex(new THREE.BufferAttribute(sz === 2 ? new Uint16Array(iu.buffer, 0, q.ni) : new Uint32Array(iu.buffer, 0, q.ni), 1));
    return g;
  }
  // --- textures
  async bitmap(url, { half = false, flip = true, max = 0, size = 0 } = {}) { // size: exact square, for texture arrays
    const blob = new Blob([await this.bytes(url)], { type: url.endsWith('png') ? 'image/png' : url.endsWith('jpg') ? 'image/jpeg' : 'image/webp' });
    const o = { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    let bm = await createImageBitmap(blob, o);
    if (size) {
      if (bm.width === size && bm.height === size) return bm; const a = await createImageBitmap(blob, { ...o, resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }).catch(() => null);
      if (a && a.width === size && a.height === size) { bm.close(); return a; } const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(bm, 0, 0, size, size); bm.close(); a?.close(); return c; // browsers that ignore the resize option
    }
    const k = half ? .5 : max && bm.width > max ? max / bm.width : 1;
    if (k < 1 && bm.width > 64) { const w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k)); bm.close(); bm = await createImageBitmap(blob, { ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }
    return bm;
  }
  apply(tex, bm, kind) {
    tex.image = bm; tex.flipY = false; tex.premultiplyAlpha = false; tex.unpackAlignment = 1;
    if (kind === 'nor' || kind === 'arm') { tex.format = THREE.RGBAFormat; }
    tex.onUpdate = () => { tex.onUpdate = null; bm.close?.(); };   // free the CPU copy once it is on the GPU
    tex.needsUpdate = true;
  }
  texture(url, kind, aniso = 8) {
    const t = new THREE.Texture(); t.wrapS = t.wrapT = kind === 'lm' || kind === 'data' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.colorSpace = kind === 'col' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = kind === 'lm' ? 2 : this.lite ? 2 : aniso;
    const mip = kind !== 'lm' && kind !== 'data'; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
    t.userData.url = url; t.userData.kind = kind; return t;
  }
  async pool(jobs, n = 6) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch (e) { console.warn('asset', e.message || e); } } })); }
}
