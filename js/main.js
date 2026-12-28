import * as THREE from 'three';
import { Loader } from './loader.js';
import { buildProbes } from './env.js';
import { House, Occlusion, lighter } from './house.js';
import { Sky } from './sky.js';
import { Grass, Fireflies } from './life.js';
import { Post } from './post.js';
import { Intro } from './intro.js';
import { Walk } from './walk.js';
import { UI, Sheet, touchFirst } from './ui.js';
import { Ambience } from './audio.js';

const Q = new URLSearchParams(location.search), $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const sheet = new Sheet(), app = window.__app = { mode: 'load', tod: 0, fov: 75 };
app.ready = new Promise(r => { app._ready = r; });

// Did the last visit die while loading? Then the device ran out of memory (it closes the page without a word and starts it again): go lighter this time.
const mark = { key: 'house-loading', get() { try { return +localStorage.getItem(this.key) || 0; } catch { return 0; } }, set(v) { try { v ? localStorage.setItem(this.key, v) : localStorage.removeItem(this.key); } catch { } } };
app.small = Q.has('small') || Date.now() - mark.get() < 7000; mark.set(Date.now()); const beat = setInterval(() => mark.set(Date.now()), 1500), calm = () => { clearInterval(beat); mark.set(0); };
// leaving: hand the graphics memory back at once, so that a reload has room
addEventListener('pagehide', () => { calm(); app.lost = true; app.leaving = true; app.renderer?.setAnimationLoop(null); app.renderer?.getContext().getExtension('WEBGL_lose_context')?.loseContext(); }); addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

function quality() { if (Q.get('q')) return Q.get('q'); return touchFirst || app.small || (navigator.deviceMemory || 8) <= 2 ? 'lite' : 'high'; }

async function boot() {
  const lite = app.lite = quality() === 'lite', canvas = $('view'); if (app.small) lighter(); sheet.set(.01, 'Drawing the plan'); app.at = 'graphics';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
  if (!gl) return fail('Your browser has WebGL 2 switched off or does not support it. Try a recent Chrome, Edge, Firefox or Safari, with hardware acceleration on.');
  const r = app.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false }); r.autoClear = false; r.info.autoReset = false; r.debug.checkShaderErrors = Q.has('debug');
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (app.leaving) return; app.lost = true; fail('The graphics card dropped the picture. Reload to walk back in.'); });
  const base = Q.get('data') ? Q.get('data').replace(/\/?$/, '/') : 'data/'; let geo = 0, tex = 0, texN = 1;
  const show = m => sheet.set(.03 + geo * .77 + tex / texN * .2, m), L = app.loader = new Loader(base, lite, k => { geo = k; show(k < .45 ? 'Drawing the plan' : 'Raising the walls'); });
  app.at = 'list'; const man = app.man = await L.manifest(); app.at = 'files'; show(); const geoP = L.geometry(); geoP.catch(() => { }); for (const p of man.packs || []) L.pack(p.file).catch(() => { });
  const env = app.env = await buildProbes(r, L, man, lite); const house = app.house = new House(r, man, L, env, lite); house.lmfix = Q.has('lmfix'); house.keep = Q.has('debug'); { const x = gl.getExtension('WEBGL_provoking_vertex'); x?.provokingVertexWEBGL(x.FIRST_VERTEX_CONVENTION_WEBGL); } /* flat values: cheaper on Metal */ await geoP; app.at = 'textures'; await Promise.all((man.packs || []).map(p => L.pack(p.file).catch(() => { }))); app.at = 'building'; house.build(await geoP);
  const sky = app.sky = new Sky(lite, env.equi); house.scene.add(sky.mesh); house.U.skyH.value = sky.U.hor.value; house.U.skyZ.value = sky.U.zen.value; app.grass = new Grass(house, man, L, lite); app.fire = new Fireflies(house, lite);
  const kp = man.probes.find(p => p.name === 'kitchen'), pn = man.pano?.day && man.pano?.night ? man.pano : kp?.day && kp?.night ? kp : null;
  if (pn) { const a = house.getTex(pn.day, 'data'), b = house.getTex(pn.night, 'data'); a.userData.uses.push([{ tPD: sky.U.tPD, kCol: { value: 0 }, kDet: { value: 1 }, _need: [] }, 'tPD']); b.userData.uses.push([{ tPN: sky.U.tPN, kCol: { value: 0 }, kDet: { value: 1 }, _need: [] }, 'tPN']); a.wrapS = b.wrapS = THREE.RepeatWrapping; sky.U.panoR.value.set(pn.rD, pn.rN, 1); } else { sky.U.tPD.value = sky.U.tPN.value = house.blank.lm; }
  const cam = app.cam = new THREE.PerspectiveCamera(66, 1, .05, 320); cam.matrixAutoUpdate = true; cam.rotation.order = 'YXZ';
  app.intro = new Intro(house, sky, man, L, lite); app.occ = new Occlusion(r, house); app.post = new Post(r, lite); r.setOpaqueSort(house.sortOpaque); r.setTransparentSort(house.sortGlass);
  house.shadow(false);
  app.walk = new Walk(man, cam, canvas); app.audio = new Ambience(); app.ui = new UI(app); app.walk.joystick($('stick'), $('stick').firstElementChild); wire(); size(); addEventListener('resize', size);
  // --- textures: light and colour first; bump detail may finish while the film runs
  const jobs = house.textureJobs(k => { tex++; show(tex / texN > .5 ? 'Furnishing the rooms' : 'Raising the walls'); }), first = jobs.filter(j => j.kind === 'lm' || j.kind === 'data' || j.kind === 'col'), later = jobs.filter(j => !first.includes(j)); texN = first.length + 2; show();
  app.at = 'pictures'; await L.pool(first, lite ? 3 : 6); app.at = 'shaders'; show('Opening the gate'); setTime(0); warm(); try { await Promise.race([r.compileAsync(house.scene, cam), new Promise(q => setTimeout(q, 25000))]); } catch (e) { console.warn(e); } r.setRenderTarget(app.post.main); r.render(house.scene, cam); r.setRenderTarget(null); /* everything on the GPU before the film starts */ sheet.set(1);
  app.more = L.pool(later, 4).then(() => { app.loaded = true; L.freePacks(); }); app.at = 'done'; setTimeout(calm, 5000); if (Q.has('wait')) await app.more;
  const start = Q.get('night') != null ? (+Q.get('night') === 1 ? 1 : +Q.get('night')) : .5;
  const hash = () => man.rooms.find(q => q.name === decodeURIComponent(location.hash.slice(1)))?.name; addEventListener('hashchange', () => { const n = hash(); if (n && app.mode === 'walk') app.goto(n); });
  if (Q.has('skip') || still || hash()) { house.setGroup('G', 1); app.startWalk(Q.get('room') || hash(), Q.has('t') ? +Q.get('t') : start); } else app.playIntro();
  app.last = performance.now(); if (Q.has('manual')) app.manual = true; r.setAnimationLoop(app.manual ? null : frame); if (app.manual) frame(performance.now());
  app._ready(true);
}
function warm() { const h = app.house; h.cull(app.cam, false); for (const m of h.meshes) m.visible = true; h.flush(); }
function fail(why) { calm(); app.failed = true; app.renderer?.setAnimationLoop(null); const f = $('fail'); document.body.classList.remove('loading', 'walk', 'film'); f.hidden = false; $('why').textContent = why; $('retry').onclick = () => location.reload(); app._ready(false); }

function size() { const w = innerWidth, h = innerHeight, r = app.renderer, cap = app.small ? 1 : app.lite ? 1.35 : 2, budget = app.small ? .7e6 : app.lite ? 1.1e6 : 3.4e6; let p = Math.min(devicePixelRatio || 1, cap) * (app.scale || 1); p = Math.min(p, Math.sqrt(budget / (w * h))); if (Q.get('pr')) p = +Q.get('pr'); r.setPixelRatio(p); r.setSize(w, h, false); const s = r.getDrawingBufferSize(new THREE.Vector2()); app.post.size(s.x, s.y); app.cam.aspect = w / h; app.cam.updateProjectionMatrix(); app.post.mOut.uniforms.res.value.copy(s); }
// walking: how wide the view is. Upright phones need a much taller angle to see enough sideways; very wide screens are limited so the edges do not stretch
const walkFov = f => { const a = app.cam.aspect, D = Math.PI / 360, up = Math.atan(Math.tan(f * D) * Math.min(1.75, 1.5 / a)) / D; return a < 1.5 ? THREE.MathUtils.clamp(up, f, 88 + (f - 62) * .92) : Math.min(f, Math.atan(Math.tan((112 + Math.max(0, f - 75) * .8) * D) / a) / D); };
const fovFor = f => { const a = app.cam.aspect; return a >= 1.5 ? f : THREE.MathUtils.clamp(2 * Math.atan(Math.tan(f * Math.PI / 360) * Math.min(1.75, 1.5 / a)) * 180 / Math.PI, f, 88); }; // portrait screens need a taller view

function setTime(t) { const s = app.sky.set(t), U = app.house.U; app.tod = t; U.dayW.value = s.dayW; U.dayTint.value.copy(s.tint); U.sunE.value.copy(s.sun); U.wetS.value = .12 + .88 * THREE.MathUtils.smoothstep(t, .08, .42); let i = 0; for (const [z, u] of Object.entries(app.house.zoneN)) { const k = ((++i * 7) % 11) / 11; u.value = Math.max(dayLamp(z) * Math.min(1, s.dayW), OUTZ.has(z) ? Sky.lamp(t, .15) : Sky.lamp(t, k)); } app.fire.set(app.fireK = THREE.MathUtils.smoothstep(t, .44, .6), app.post?.h || 600); }
// some lamps stay on indoors by day (manifest.dayLamp; this table is the fallback)
const DAYL = { default: 0, living: .22, dining: .25, kitchen: .35, foyer: .35, stair: .25, hall: .25, guest: .3, gbath: .8, powder: .9, master: .22, mwic: .6, mbath: .55, boy: .25, cbath: .55, girl: .22, service: .1, garage: .05 }, dayLamp = z => { const m = app.man.dayLamp || DAYL; return z in m ? m[z] : m.default || 0; };
const OUTZ = new Set(['out', 'site', 'street', 'balcony']);
app.goTime = (t, dur = 2.5) => { app.tw = { a: app.tod, b: t, k: 0, d: still ? .01 : dur }; app.goal = t; app.ui.time(t); };
app.cycleTime = () => { const g = app.goal ?? app.tod; app.goTime(g < .25 ? .5 : g < .75 ? 1 : 0); };
app.setNight = v => { app.tw = null; app.goal = v; setTime(v); app.ui.time(v); app.post.cut(); };

app.cut = () => { app.post?.cut(); app.black = app.manual ? 0 : .42; };
app.playIntro = () => { app.mode = 'film'; app.t0 = 0; document.exitPointerLock?.(); app.walk.on = false; app.ui.mode('film'); app.tw = null; app.intro.start(); for (const d of Object.values(app.house.dyn)) if (d.kind === 'door') { d.want = 0; d.open = 0; } app.cut(); };
app.skipIntro = () => { if (app.mode === 'film') app.startWalk('arrive', .5); };
app.startWalk = (room, t) => { app.intro.stop(); app.mode = 'walk'; app.ui.mode('walk'); app.walk.on = true; app.sinceWalk = 0; if (t != null) { setTime(t); app.goal = t; app.ui.time(t); } app.cut(); app.goto(room || 'arrive'); };
app.goto = name => { const w = app.walk; if (name === 'arrive') w.place(10.1, .45, -7.75, 1.968, -.09); /* beside the sofa: living room, front window and kitchen in one view */ else { const r = app.man.rooms.find(q => q.name === name) || app.man.rooms[0]; w.place(...r.spawn.slice(0, 3), r.spawn[3] * Math.PI / 180, r.spawn[4] * Math.PI / 180); } app.ui.pin = null; app.ui.cur = null; app.cut(); };
app.setPose = ([x, y, z, yaw, pitch]) => { app.free = y == null ? null : [x, y, z, yaw * Math.PI / 180, pitch * Math.PI / 180]; app.post.cut(); };
app.introTime = t => { if (app.mode !== 'film') app.playIntro(); app.t0 = t; app.hold = true; app.cut(); };
app.stats = () => ({ calls: app.calls, tris: app.tris, drawn: app.drawn, ranges: app.house.ranges, reflected: app.refl, batches: app.house.batches.length, meshes: app.house.meshes.length, programs: app.renderer.info.programs?.length, textures: app.renderer.info.memory.textures, exposure: app.post.exp, avg: app.post.avg, tod: app.tod, pos: app.walk.pos.toArray().map(v => +v.toFixed(3)), yaw: app.walk.yaw, fps: app.fps, scale: app.scale || 1, mode: app.mode, clusters: Object.values(app.house.clusters).filter(c => c.occ && !c.vis).length });

// --- things you can use
const planPos = () => { const q = app.man.plan?.quad; return q ? new THREE.Vector3(...[0, 1, 2].map(i => (q[0][i] + q[1][i] + q[2][i] + q[3][i]) / 4)) : null; };
function target() {
  const p = app.cam.position, d = app.cam.getWorldDirection(new THREE.Vector3()); let best = null, bs = .72; const test = (pt, reach, o, min = 0) => { const v = pt.clone().sub(p), l = v.length(); if (l > reach || Math.abs(v.y) > 1.7) return; const s = v.dot(d) / l; if (s < min) return; if (s > bs) { bs = s; best = o; } };
  const pp = planPos(); if (pp) test(pp, 1.9, { text: 'Build the house again', act: app.playIntro });
  for (const o of app.house.tvs) test(o.p, 3, { text: o.off ? 'Turn the television on' : 'Turn the television off', act: () => { o.off = !o.off; app.house.emit(o, o.off ? .02 : 1); } }, .93);
  for (const o of Object.values(app.house.dyn)) if (o.kind === 'door') test(o.mid ??= mid(o), 2.0, { door: o, text: o.want ? 'Close' : 'Open', act: () => { o.want = o.want ? 0 : 1; o.hold = 6; } });
  return best;
}
const mid = o => { const b = new THREE.Box3(); o.meshes.forEach(m => b.union(m.box)); return b.getCenter(new THREE.Vector3()); };
app.use = () => { const t = target(); t?.act(); };
function wire() {
  const w = app.walk; w.touched = () => { app.moved = true; }; w.onTap = (e, type) => { if (app.mode !== 'walk') return; const t = target(); if (t && !t.door) return t.act(); if (t?.door && type !== 'mouse') return t.act(); if (type === 'mouse') w.lock(); };
  addEventListener('mousedown', () => { if (w.locked && app.mode === 'walk') app.use(); }); document.addEventListener('visibilitychange', () => { app.last = performance.now(); });
}
function roomAt(p) { let best = null, ar = 1e9; for (const r of app.man.rooms) { const b = r.box; if (p.x < b[0] || p.x > b[3] || p.z < b[2] || p.z > b[5]) continue; if (r.floor === 1 ? p.y < 2.6 : r.floor === 0 ? p.y > 2.6 : false) continue; const a = (b[3] - b[0]) * (b[5] - b[2]) * (r.floor === 'out' ? 50 : 1); if (a < ar) { ar = a; best = r; } } return best; }

function frame(now) {
  if (app.lost) return; const dt = Math.min(.1, Math.max(.001, (now - app.last) / 1000)); app.last = now; app.clock = (app.clock || 0) + dt; const { house, cam, sky, post, walk, renderer: r } = app; let dof = null, sh = false, ex = { key: .15, lo: -1.6, hi: 3.2 };
  if (app.tw) { const w = app.tw; w.k = Math.min(1, w.k + dt / w.d); const e = w.k * w.k * (3 - 2 * w.k); setTime(w.a + (w.b - w.a) * e); if (w.k >= 1) app.tw = null; }
  let inside = false; if (app.mode === 'walk') sh = true;
  if (app.mode === 'film') {
    if (!app.hold) app.t0 += dt * 1.12; const s = app.intro.eval(app.t0); cam.position.copy(s.eye); { const dx = s.at.x - s.eye.x, dz = s.at.z - s.eye.z, h = Math.hypot(dx, dz), y = Math.abs(s.at.y - s.eye.y), k = THREE.MathUtils.smoothstep(h / (y + h), .02, .3); cam.up.set(0, k, k - 1 - 1e-3).normalize(); } cam.lookAt(s.at); cam.fov = fovFor(s.fov); cam.near = s.eye.y > 6 ? 1 : .08; cam.far = 600; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); setTime(s.tod); app.ui.time(s.tod);
    if (s.ap > .01) dof = { f: s.focus, a: s.ap }; sh = app.lite ? house.built : s.shadow || house.built; const D = house.dyn; if (D.gate_ped) D.gate_ped.want = s.gate ? 1 : 0; if (D.door_main) D.door_main.want = s.door ? 1 : 0; ex = { key: .24 + .16 * (1 - THREE.MathUtils.smoothstep(s.tod, .12, .5)), lo: -1.3, hi: s.sky > .9 ? 3 : 1.2 }; if (app.hold) for (const d of Object.values(D)) if (d.kind === 'door') d.open = d.want;
    if (s.end && !app.hold) app.startWalk('arrive', .5);
  } else {
    if (app.free) { cam.position.set(...app.free.slice(0, 3)); cam.rotation.set(app.free[4], app.free[3], 0, 'YXZ'); cam.updateMatrixWorld(); } else walk.update(dt);
    const f = walkFov(app.fov); if (Math.abs(cam.fov - f) > .01 || cam.far !== 320) { cam.fov = f; cam.near = .05; cam.far = 320; cam.updateProjectionMatrix(); }
    const p = app.free ? { x: cam.position.x, y: cam.position.y - 1.6, z: cam.position.z } : walk.pos, room = roomAt(p); app.room = room; inside = room && room.floor !== 'out'; app.ui.room(room); app.ui.tick(walk.pos, walk.yaw);
    app.sinceWalk += dt; const t = app.tick % 6 === 0 ? (app.tgt = target()) : app.tgt; const near = t && (!t.door || t.door.hold > 0 || !t.door.want); if (near) app.ui.hint(touchFirst ? t.text : (walk.locked ? 'E  ' : 'E  ') + t.text, t.act); else if (!app.moved && app.sinceWalk > 1.2) app.ui.hint(touchFirst ? 'Left stick to walk, drag to look around' : 'Click to look around, W A S D to walk'); else app.ui.hint('');
  }
  app.tick = (app.tick || 0) + 1; const T = sky.st; if (app.mode === 'walk') { const day = 1 - THREE.MathUtils.smoothstep(app.tod, .2, .5); ex.key = inside ? .28 + .09 * day : .17 + .25 * day; if (inside) ex.hi = 4; ex.warm = inside ? 1 : 0; } else ex.warm = THREE.MathUtils.smoothstep(app.intro.t, 30.4, 32.4); ex.bias = T.bias * (inside ? .35 : 1);
  house.tick(dt, app.clock, cam.position, app.mode === 'walk'); sky.frame(cam, app.clock); app.audio.tick(app.tod, inside);
  r.info.reset(); house.shadow(sh && house.U.sunE.value.x > .0005 || !app.lite && house.U.clay.value > 0);
  const whole = app.mode === 'walk' || (house.built && app.intro.t > 18.8), occ = !app.noOcc && whole; house.pxK = post.h / (2 * Math.tan(cam.fov * Math.PI / 360)) / (app.lite ? 16 : 7); house.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); house.frustum.setFromProjectionMatrix(house.m4); app.occ.before(occ, cam, house.frustum); app.drawn = house.cull(cam, occ, null, whole || app.lite); app.grass.cull(cam, house.frustum, inside); mirrors(cam); house.flush();
  post.begin(cam, house.U); r.setRenderTarget(post.main); r.setClearColor(0x000000, 1); r.clear(); r.render(house.scene, cam); app.calls = r.info.render.calls; app.tris = r.info.render.triangles;
  app.black = Math.max(0, (app.black || 0) - (post.fresh > 0 || app.black > .3 ? dt : 0)); const fade = 1 - THREE.MathUtils.smoothstep(app.black, 0, .3); post.run({ dt, fade, time: app.clock, dof, cam, still: app.manual || app.hold, al: app.mode === 'film' ? (whole ? .10 : .24) : .06, aoK: app.mode === 'film' && !whole ? .45 : .65, ...ex, bloom: .05 + .05 * T.lamps }); perf(dt);
}
// one live planar reflection per frame: the closest mirror in view, or the wet street
const Rm = { cam: new THREE.PerspectiveCamera(), v: new THREE.Vector3(), pl: new THREE.Plane(), q: new THREE.Vector4(), up: new THREE.Vector3(0, 1, 0), p: new THREE.Vector3() };
function mirrors(cam) {
  const h = app.house, off = app.lite || (app.mode === 'film' && app.intro.t < 18.6); let best = null, bd = 6.5; h.U.wetK.value = 0; for (const m of h.mirrors) m.mirK.value = 0; app.refl = 0; if (off || Q.has('nomirror')) return; const dry = h.U.wetS.value < .2;
  if (app.mode === 'walk') for (const m of h.mirrors) { if (!m.mesh.visible || !m.vis) continue; const d = m.box.distanceToPoint(cam.position); if (d < bd && Rm.v.copy(cam.position).sub(m.p).dot(m.n) > .02) { bd = d; best = m; } }
  let wet = false; if (!best && !dry && (app.mode === 'film' || !app.room || app.room.floor === 'out') && cam.position.z > -3) { const w = h.wet.filter(m => m.visible); if (w.length) { wet = true; best = { n: Rm.up, p: Rm.p.set(0, Math.min(...w.map(m => m.box.max.y)) - .005, 0), mesh: null }; } }
  if (!best) return; const c = Rm.cam, n = best.n, side = Rm.v.copy(cam.position).sub(best.p).dot(n); if (side < .02) return; c.position.copy(cam.position).addScaledVector(n, -2 * side); const ref = v => v.addScaledVector(n, -2 * v.dot(n)); const look = ref(cam.getWorldDirection(new THREE.Vector3())), up = ref(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion)); c.up.copy(up); c.lookAt(c.position.clone().add(look)); c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
  h.U.mirrorM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  const vis = h.meshes.map(m => m.visible), gv = app.grass.cells.map(q => q.m.visible), y0 = best.p.y + .05, ey = cam.position.y; app.occ.hide(); h.cull(c, wet && app.occ.on, best.mesh, true, wet ? .22 : .5);
  // the reflection only needs what can matter in it: for the street large shapes near by (rooms: walls, curtains, lamps), for a mirror its own surroundings
  for (const m of h.meshes) { if (!m.visible) continue; const b = m.box; if (wet ? b.max.y < y0 || m.k > 45 || (!m.c.out && m.size < 2 && !m.lamp) : (m.k > 9 || b.min.y > ey + 1.9 || b.max.y < ey - 1.9) && Math.max(b.max.x - b.min.x, b.max.z - b.min.z) < 9) m.visible = false; }
  h.flush();
  Rm.pl.setFromNormalAndCoplanarPoint(n, best.p).applyMatrix4(c.matrixWorldInverse); const P = Rm.pl, e = c.projectionMatrix.elements, q = Rm.q; q.set((Math.sign(P.normal.x) + e[8]) / e[0], (Math.sign(P.normal.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); const k = 2 / (P.normal.x * q.x + P.normal.y * q.y + P.normal.z * q.z + P.constant * q.w); e[2] = P.normal.x * k; e[6] = P.normal.y * k; e[10] = P.normal.z * k + 1; e[14] = P.constant * k; c.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
  for (const g of app.grass.cells) g.m.visible = false; app.sky.frame(c, app.clock); const r = app.renderer, rt = app.post.mirrorRT(); h.U.tMir.value = null; h.U.ssrK.value = 0; r.setRenderTarget(rt); r.clear(); r.render(h.scene, c); h.U.tMir.value = rt.texture; if (wet) h.U.wetK.value = 1; else best.mirK.value = 1; app.refl = r.info.render.triangles;
  h.meshes.forEach((m, i) => { m.visible = vis[i]; }); app.grass.cells.forEach((g, i) => { g.m.visible = gv[i]; }); for (const m of h.meshes) if (m.visible) m.k = m.box.distanceToPoint(cam.position); for (const q of h.order) q.k = q.box.distanceToPoint(cam.position); app.sky.frame(cam, app.clock); app.occ.show();
}
// keep it fluid: when frames are slow give up a little resolution first, then the reflections, then the contact shading; take it back when there is room
const STEPS = [[1, 1, 1], [.85, 1, 1], [.85, 0, 1], [.72, 0, 1], [.62, 0, 0], [.5, 0, 0]];
app.quality = i => { const [s, ssr, ao] = STEPS[i], fx = app.post.fx; app.step = i; if (!app.lite) { fx.ssr = !!ssr; fx.ao = !!ao; } if ((app.scale || 1) !== s) { app.scale = s; size(); } };
function perf(dt) {
  const p = perf; if (app.manual || document.hidden) return; p.a = (p.a ?? dt) + (dt - (p.a ?? dt)) * .04; p.n = (p.n || 0) + 1; app.fps = Math.round(1 / p.a); if (p.n < 90) return; const i = app.step || 0, set = v => { app.quality(v); p.n = 0; };
  if (p.from) { const [i0, a0, miss] = p.from; p.from = null; if (p.a > a0 * .94) { if (miss) { p.stuck = true; return set(Math.max(0, i0 - 1)); } p.miss = 1; } else p.miss = 0; } // two steps without any gain: the limit is elsewhere, keep the better picture
  if (p.a > 1 / 42 && i < STEPS.length - 1 && !p.stuck) { p.from = [i, p.a, p.miss]; set(i + 1); } else if (p.a < 1 / 57 && i > 0 && p.n > 600) set(i - 1);
}
app.frame = (dt = 1 / 60) => frame(app.last + dt * 1000);
window.__loadState = () => app.at + (app.loader?.busy.size ? ': ' + [...app.loader.busy].join(', ').replace(/\.(json|webp)|data\/|phone\//g, '') : '');
boot().catch(e => { console.error(e); $('fail').querySelector('h1').textContent = 'The house did not finish loading'; fail('Check the connection and try again. (' + window.__loadState() + ': ' + String(e?.message || e).slice(0, 90) + ')'); });
