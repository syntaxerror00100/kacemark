// Interface: loading drawing, hints, map with room jumping, time-of-day control.
const $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
export const touchFirst = matchMedia('(pointer:coarse)').matches;

// ground-floor lines (metres, front of the house at the bottom) drawn while the download runs
const PLAN = ['M2.1 -8.3H6.1V-8.7M2.1 -8.3V-11.6H6.1M6.1 -11.6V-12.8H7.2M9 -12.8H13.8V-4.6H11.4V-3H8.9V-3.4M8.9 -4.4V-4.6H8M5.6 -4.6H4.6V-8.3', 'M9.9 -12.8V-8.7H10.3M11.1 -8.7H13.7M9.9 -11.4H12.3V-11.6M12.3 -12.3V-12.8', 'M12.6 -8.7V-8.5M12.6 -7.8V-4.7M12.6 -6.4H13.7M11.4 -4.6V-5.8', 'M11.4 -5.8H12.6M11.4 -6.1H12.6M11.4 -6.4H12.6M11.4 -6.6H12.6M11.4 -6.9H12.6M11.4 -7.2H12.6M11.4 -7.4H12.6', 'M.1 0V-14.7H2.3V-15.8H17.1L17.2 -2.7C17 -1.2 15.8 -.2 14.5 0H7.9M6.9 0H4.6M.1 -8.2H2.1M.1 -11.7H2.1M.1 -14.7H6V-11.6', 'M4.6 -2.9H8.9M4.6 -2.6H8.9M4.6 -2.3H8.9M4.6 -2.3V-4.6M6 -12.9V-14.9H10.2V-12.9', 'M5.5 -6.1H8M5.5 -6.1V-5.2H8V-6.1M6 -7.9H8.2V-7.1H6ZM7.5 -11.7H8.5V-9.7H7.5ZM10.9 -10.8H13.5V-9.4H10.9Z', 'M0 1.2H17.2M0 .95V1.45M4.6 .95V1.45M8.9 .95V1.45M13.8 .95V1.45M17.2 .95V1.45'];
const WT = [.2, .13, .13, .05, .07, .05, .05, .05];
export class Sheet {
  constructor() { const s = $('sheet'); this.p = PLAN.map((d, i) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', d); e.setAttribute('stroke-width', WT[i]); s.append(e); const L = e.getTotalLength(); e.style.strokeDasharray = L + ' ' + L; e.style.strokeDashoffset = L; return [e, L]; }); this.sum = this.p.reduce((a, b) => a + b[1], 0); this.k = 0; }
  set(k, msg) { this.k = k = Math.max(this.k, Math.min(1, k)); let l = k * this.sum; for (const [e, L] of this.p) { e.style.strokeDashoffset = Math.max(0, L - Math.max(0, l)); l -= L; } $('pct').textContent = Math.round(k * 100) + '%'; if (msg) $('msg').textContent = msg; }
}

export class UI {
  constructor(app) {
    this.app = app; const b = document.body, on = (id, f) => $(id).addEventListener('click', f); if (touchFirst) b.classList.add('touch');
    on('skip', () => app.skipIntro()); on('bReplay', () => app.playIntro()); on('bPhoto', () => this.photo(true)); on('unhide', () => this.photo(false)); on('bHelp', () => this.help()); on('helpX', () => { $('help').close(); if (!touchFirst) app.walk.lock(); });
    on('bSound', () => $('bSound').setAttribute('aria-pressed', app.audio.toggle())); on('bMap', () => b.classList.toggle('map')); on('bFull', () => this.full()); if (!document.fullscreenEnabled) $('bFull').hidden = true;
    for (const q of $('sky').querySelectorAll('button')) q.addEventListener('click', () => app.goTime(+q.dataset.t)); $('tod').addEventListener('input', e => app.goTime(+e.target.value, .35)); $('sky').addEventListener('submit', e => e.preventDefault());
    for (const q of document.querySelectorAll('.tabs button')) q.addEventListener('click', () => { this.pin = +q.dataset.f; this.floor(+q.dataset.f); });
    const K = touchFirst ? [['Walk', 'Left stick; push it to the edge to go faster'], ['Look', 'Drag anywhere else'], ['Use', 'Tap doors, the television or the plan on the kitchen counter'], ['Jump', 'Open the map and tap a room']] : [['Walk', 'W A S D or arrow keys, Shift to hurry'], ['Look', 'Click the picture, then move the mouse. Esc frees the pointer. Dragging works too'], ['Use', 'E or click: doors, television, the plan on the kitchen counter'], ['Jump', 'Choose a room on the map'], ['Time', 'N steps through day, sunset and night'], ['Photo', 'P hides the controls'], ['Film', 'B plays the building film again']];
    for (const [a, c] of K) { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = c; $('keys').append(t, d); }
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; const k = e.code; if (app.mode === 'film') { if (k === 'Escape' || k === 'Space' || k === 'Enter') { if (document.activeElement?.id !== 'skip') app.skipIntro(); } return; }
      if (app.mode !== 'walk' || $('help').open) return; if (k === 'KeyN') app.cycleTime(); else if (k === 'KeyP') this.photo(!b.classList.contains('photo')); else if (k === 'KeyF') this.full(); else if (k === 'KeyH') this.help(); else if (k === 'KeyB') app.playIntro(); else if (k === 'KeyM') b.classList.toggle(innerWidth > 1000 ? 'nomap' : 'map'); else if (k === 'KeyE') app.use();
    });
    let st; addEventListener('pointermove', () => { if (!b.classList.contains('photo')) return; b.classList.add('stir'); clearTimeout(st); st = setTimeout(() => b.classList.remove('stir'), 1600); });
    this.comfort(); this.map();
  }
  // width of the view and the resting dot: remembered on this device
  comfort() {
    const key = 'house-view', f = $('fov'), d = $('dotOn'); let v = {}; try { v = JSON.parse(localStorage.getItem(key)) || {}; } catch { } if (+v.fov >= 60 && +v.fov <= 95) f.value = v.fov; if (v.dot === false) d.checked = false;
    const set = save => { this.app.fov = +f.value; f.setAttribute('aria-valuetext', f.value + ' degrees'); document.body.classList.toggle('nodot', !d.checked); if (save) try { localStorage.setItem(key, JSON.stringify({ fov: +f.value, dot: d.checked })); } catch { } };
    f.addEventListener('input', () => set(true)); d.addEventListener('change', () => set(true)); set();
  }
  photo(v) { document.body.classList.toggle('photo', v); $('unhide').hidden = !v; if (v) { document.body.classList.add('stir'); setTimeout(() => document.body.classList.remove('stir'), 1800); } }
  help() { document.exitPointerLock?.(); $('help').showModal(); }
  full() { try { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); p?.catch?.(() => { }); } catch { } }
  mode(m) { const c = document.body.classList; c.remove('loading', 'film', 'walk', 'map'); c.add(m); }
  time(t) { if (document.activeElement !== $('tod') || Math.abs($('tod').value - t) > .02) $('tod').value = t; for (const q of $('sky').querySelectorAll('button')) q.setAttribute('aria-pressed', Math.abs(+q.dataset.t - t) < .06); $('tod').setAttribute('aria-valuetext', t < .3 ? 'day' : t < .62 ? 'sunset' : 'night'); }
  hint(text, act) { const h = $('hint'), key = text || ''; if (this._h === key) return; this._h = key; if (text) { h.replaceChildren(); if (act) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', act); h.append(b); } else h.textContent = text; } h.classList.toggle('on', !!text); }
  room(r) { if (!r || this.cur === r.name) return; this.cur = r.name; const e = $('room'); clearTimeout(this._r); e.textContent = r.label; e.classList.remove('off'); this._r = setTimeout(() => e.classList.add('off'), 3200); if (this.pin == null) this.floor(r.floor === 1 ? 1 : 0); this.dirty = true; }
  fail(why) { document.body.classList.remove('loading'); $('fail').hidden = false; $('why').textContent = why; $('retry').addEventListener('click', () => location.reload()); }
  // --- map
  map() {
    const m = this.app.man, c = this.cv = $('plan'); c.width = c.height = 640; this.k2 = 640 / 300; this.rs = m.rooms.filter(r => r.box); this.fl = 0;
    c.addEventListener('click', e => { const r = c.getBoundingClientRect(), b = this.mb, s = this.ms, x = (e.clientX - r.left) / r.width * c.width / s + b[0], z = (e.clientY - r.top) / r.height * c.height / s + b[1]; let best = null, bd = 1e9; for (const q of this.onFloor()) { const k = q.box, dx = Math.max(k[0] - x, x - k[3], 0), dz = Math.max(k[2] - z, z - k[5], 0), ar = (k[3] - k[0]) * (k[5] - k[2]), d = Math.hypot(dx, dz) * 100 + ar * .01; if (d < bd) { bd = d; best = q; } } if (best) this.jump(best); });
    this.floor(0); document.fonts?.ready.then(() => { this.base = null; this.dirty = true; });
  }
  onFloor() { return this.rs.filter(q => q.floor === this.fl || (q.floor === 'out' && this.fl === 0)); }
  jump(r) { this.app.goto(r.name); document.body.classList.remove('map'); document.activeElement?.blur?.(); }
  floor(f) {
    if (this.fl !== f || !this.base) { this.fl = f; this.base = null; const b = this.mb = f ? [-.7, -14.6, 15.9, 2] : [-1, -16.4, 18.6, 3.2], s = this.ms = this.cv.width / (b[2] - b[0]); this.X = x => (x - b[0]) * s; this.Z = z => (z - b[1]) * s; $('rooms').replaceChildren(...this.onFloor().map(r => { const q = document.createElement('button'); q.type = 'button'; q.textContent = r.label; q.addEventListener('click', () => this.jump(r)); return q; })); }
    for (const q of document.querySelectorAll('.tabs button')) q.setAttribute('aria-pressed', +q.dataset.f === f); this.dirty = true;
  }
  drawBase() {
    const m = this.app.man, c = document.createElement('canvas'), w = c.width = c.height = this.cv.width, g = c.getContext('2d'), X = this.X, Z = this.Z, s = this.ms, up = this.fl === 1, lo = up ? 3.65 : .45; this.base = c; g.fillStyle = '#f6f5f1'; g.fillRect(0, 0, w, w);
    if (!up) { g.fillStyle = '#e4e2dc'; g.fillRect(0, Z(3.05), w, w); if (m.lawn?.polys) { g.fillStyle = '#d3e2c2'; for (const p of m.lawn.polys) { g.beginPath(); p.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); g.closePath(); g.fill(); } } }
    for (const r of m.rooms) { if (r.floor !== this.fl) continue; const b = r.box; g.fillStyle = '#fff'; g.fillRect(X(b[0]), Z(b[2]), (b[3] - b[0]) * s, (b[5] - b[2]) * s); }
    for (const q of m.coll) { const [x, z, hx, hz, a, y0, y1] = q; if (y1 < lo + .3 || y0 > lo + 1.4 || Math.max(hx, hz) > 30) continue; const wall = Math.min(hx, hz) < .16 && Math.max(hx, hz) > .2 && y1 - y0 > 1.6; g.save(); g.translate(X(x), Z(z)); g.rotate(-a); const u = hx * s, v = hz * s; if (wall) { g.fillStyle = '#1e2020'; const t = Math.max(2, Math.min(u, v)); hx < hz ? g.fillRect(-t, -v, t * 2, v * 2) : g.fillRect(-u, -t, u * 2, t * 2); } else { g.strokeStyle = '#c3c0b7'; g.lineWidth = 1.5; g.strokeRect(-u, -v, u * 2, v * 2); } g.restore(); }
    // names: biggest rooms first, skip what would collide (the list below has them all)
    const px = 13 * this.k2, used = []; g.fillStyle = '#1e2020'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = `500 ${px}px "Jost Variable",Jost,"Century Gothic",Futura,sans-serif`; const ar = r => (r.box[3] - r.box[0]) * (r.box[5] - r.box[2]);
    for (const r of this.onFloor().sort((a, b) => (a.floor === 'out') - (b.floor === 'out') || ar(b) - ar(a))) {
      const b = r.box, wd = (b[3] - b[0]) * s, L = r.label.includes(' ') && g.measureText(r.label).width > wd - 8 ? r.label.split(' ') : [r.label], W = Math.max(...L.map(t => g.measureText(t).width)), hh = L.length * px * .98; if (r.floor !== 'out' && W > wd * 1.3) continue; const cx = Math.min(w - W / 2 - 6, Math.max(W / 2 + 6, X((b[0] + b[3]) / 2))), cy = Math.min(w - hh / 2 - 6, Math.max(hh / 2 + 6, Z((b[2] + b[5]) / 2)));
      if (used.some(([a, d, e, f]) => Math.abs(a - cx) < (e + W) / 2 + 2 && Math.abs(d - cy) < (f + hh) / 2)) continue; used.push([cx, cy, W, hh]); L.forEach((t, i) => { const y = cy + (i - (L.length - 1) / 2) * px * .98; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 6; g.strokeText(t, cx, y); g.fillText(t, cx, y); });
    }
  }
  tick(pos, yaw) {
    const k = [pos.x.toFixed(1), pos.z.toFixed(1), yaw.toFixed(1), this.fl].join(); if (k === this._k && !this.dirty) return; this._k = k; this.dirty = false; if (!this.base) this.drawBase(); const g = this.cv.getContext('2d'); g.drawImage(this.base, 0, 0); if (pos.y > 2.4 !== (this.fl === 1)) return;
    g.save(); g.translate(this.X(pos.x), this.Z(pos.z)); g.rotate(-yaw); g.fillStyle = 'rgba(200,35,44,.20)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 84, -Math.PI / 2 - .55, -Math.PI / 2 + .55); g.closePath(); g.fill(); g.restore(); g.fillStyle = '#c8232c'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(this.X(pos.x), this.Z(pos.z), 12, 0, 7); g.fill(); g.stroke();
  }
}
