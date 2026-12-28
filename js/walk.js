// First-person walking: keyboard / mouse / touch, collisions against oriented boxes, stairs and floors.
import * as THREE from 'three';
const EYE = 1.62, RAD = .16, STEP = .5;

export class Walk {
  constructor(man, cam, el) {
    this.cam = cam; this.el = el; this.pos = new THREE.Vector3(7, .45, -6); this.yaw = 0; this.pitch = 0; this.vel = new THREE.Vector3(); this.keys = new Set(); this.on = false; this.bob = 0; this.eyeY = null; this.joy = { x: 0, y: 0, id: null }; this.look = { id: null }; this.sens = 1; this.dy = 0; this.tYaw = 0; this.tPitch = 0;
    this.coll = man.coll.map(c => { const [x, z, hx, hz, a, y0, y1] = c; return { x, z, hx, hz, c: Math.cos(a), s: Math.sin(a), y0, y1, r: Math.hypot(hx, hz) }; });
    this.grid = new Map(); this.coll.forEach((c, i) => { for (let a = Math.floor((c.x - c.r - .3) / 2); a <= Math.floor((c.x + c.r + .3) / 2); a++) for (let b = Math.floor((c.z - c.r - .3) / 2); b <= Math.floor((c.z + c.r + .3) / 2); b++) { const k = a + ',' + b; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(c); } });
    this.surf = man.walk; this.hole = man.void; this.bounds = man.bounds || [-7, -18, 29, 15.5];
    this.bind();
  }
  // the road lies a kerb below the lot; it curves round the corner
  ground(x, z) { const y = -z, cx = 12.36, cy = 5.15; return (x < cx && y < -3.05) || (y > cy && x > 20.56) || (x >= cx && y <= cy && Math.hypot(x - cx, y - cy) > 8.2) ? -.13 : 0; }
  // highest surface not above feet + step
  height(x, z, feet) {
    let best = this.ground(x, z); const lim = feet + STEP;
    for (const w of this.surf) { const r = w.r; if (x < r[0] || x > r[2] || z < r[1] || z > r[3]) continue; let y = w.y0; if (w.ax) { const k = w.ax === 'x' ? (x - r[0]) / (r[2] - r[0]) : (z - r[1]) / (r[3] - r[1]); y = w.y0 + (w.y1 - w.y0) * k; } else if (this.hole && y > 3.5 && x > this.hole[0] && x < this.hole[2] && z > this.hole[1] && z < this.hole[3]) continue; if (y <= lim && y > best) best = y; }
    return best;
  }
  solve(x, z, feet) { // push a circle out of the boxes; a few passes give sliding along walls and corners
    const list = this.grid.get(Math.floor(x / 2) + ',' + Math.floor(z / 2)); if (!list) return [x, z];
    for (let it = 0; it < 4; it++) {
      let hit = false;
      for (const c of list) {
        if (c.y1 < feet + STEP || c.y0 > feet + EYE) continue; const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > (c.r + RAD) ** 2) continue;
        const u = dx * c.c - dz * c.s, v = dx * c.s + dz * c.c, cu = Math.max(-c.hx, Math.min(c.hx, u)), cv = Math.max(-c.hz, Math.min(c.hz, v)); let nu = u - cu, nv = v - cv, d2 = nu * nu + nv * nv, pu = u, pv = v;
        if (d2 >= RAD * RAD) continue;
        if (d2 > 1e-10) { const d = Math.sqrt(d2); pu = cu + nu / d * RAD; pv = cv + nv / d * RAD; } else { const a = c.hx - Math.abs(u), b = c.hz - Math.abs(v); if (a < b) pu = Math.sign(u || 1) * (c.hx + RAD); else pv = Math.sign(v || 1) * (c.hz + RAD); }
        x = c.x + pu * c.c + pv * c.s; z = c.z - pu * c.s + pv * c.c; hit = true;
      }
      if (!hit) break;
    }
    return [x, z];
  }
  place(x, y, z, yaw = 0, pitch = 0) { this.pos.set(x, y, z); this.pos.y = this.height(x, z, y + .05); this.yaw = this.tYaw = yaw; this.pitch = this.tPitch = pitch; this.vel.set(0, 0, 0); this.eyeY = this.pos.y; this.dy = 0; this.apply(0); }
  update(dt) {
    dt = Math.min(dt, .1); const K = this.keys, f = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - this.joy.y, s = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0) + this.joy.x;
    const t = (K.has('ArrowLeft') ? 1 : 0) - (K.has('ArrowRight') ? 1 : 0); this.tYaw += t * dt * 1.9;
    const q = 1 - Math.exp(-dt * 22); this.yaw += (this.tYaw - this.yaw) * q; this.pitch += (this.tPitch - this.pitch) * q;
    const L = Math.hypot(f, s), run = K.has('ShiftLeft') || K.has('ShiftRight') || L > .97 && this.joy.id !== null, sp = this.on ? (run ? 3.4 : 1.75) * Math.min(1, L) : 0, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), nx = L ? (s * cy - f * sy) / L : 0, nz = L ? (-s * sy - f * cy) / L : 0;
    const a = 1 - Math.exp(-dt * 10); this.vel.x += (nx * sp - this.vel.x) * a; this.vel.z += (nz * sp - this.vel.z) * a;
    const d = Math.hypot(this.vel.x, this.vel.z) * dt, n = Math.max(1, Math.ceil(d / .08)); let { x, y, z } = this.pos; const ox = x, oz = z;
    for (let i = 0; i < n; i++) { let ax = x + this.vel.x * dt / n, az = z + this.vel.z * dt / n; [ax, az] = this.solve(ax, az, y); const b = this.bounds; ax = Math.max(b[0], Math.min(b[2], ax)); az = Math.max(b[1], Math.min(b[3], az)); let h = this.height(ax, az, y);
      if (y - h >= STEP && !this.dy) { const e = [[ax, z], [x, az], [x, z]].find(q => y - this.height(q[0], q[1], y) < STEP); if (e) { [ax, az] = e; h = this.height(ax, az, y); } } // never walk off an open edge: stop there or slide along it
      x = ax; z = az; if (h >= y || y - h < STEP) { y = h; this.dy = 0; } else { this.dy = Math.min(6, this.dy + 9.8 * dt / n); y = Math.max(h, y - this.dy * dt / n); } }
    this.pos.set(x, y, z); const mv = Math.hypot(x - ox, z - oz) / Math.max(dt, 1e-3); this.moving = mv; this.bob += mv * dt * 4.6; this.apply(dt, mv);
  }
  apply(dt, mv = 0) {
    this.eyeY ??= this.pos.y; this.eyeY += (this.pos.y - this.eyeY) * (dt ? 1 - Math.exp(-dt * 11) : 1); const k = this.still ? 0 : Math.min(1, mv / 1.7); this.bk = (this.bk || 0) + (k - (this.bk || 0)) * Math.min(1, dt * 6);
    this.cam.position.set(this.pos.x, this.eyeY + EYE + Math.sin(this.bob * 2) * .012 * this.bk, this.pos.z); this.cam.rotation.set(this.pitch, this.yaw, Math.sin(this.bob) * .0012 * this.bk, 'YXZ'); this.cam.updateMatrixWorld();
  }
  turn(dx, dy) { this.tYaw -= dx * .0022 * this.sens; this.tPitch = Math.max(-1.45, Math.min(1.45, this.tPitch - dy * .0022 * this.sens)); this.touched?.(); }
  bind() {
    const el = this.el, d = document;
    addEventListener('keydown', e => { if (e.target.closest?.('input,textarea,select') || e.metaKey || e.ctrlKey) return; if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) { this.keys.add(e.code); if (this.on) { if (e.code.startsWith('Arrow')) e.preventDefault(); this.touched?.(); } } });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    d.addEventListener('pointerlockchange', () => { this.locked = d.pointerLockElement === el; this.onLock?.(this.locked); });
    d.addEventListener('mousemove', e => { if (this.locked && this.on && Math.abs(e.movementX) < 400) this.turn(e.movementX, e.movementY); });
    el.addEventListener('pointerdown', e => { if (!this.on || this.locked) return; if (e.pointerType === 'mouse' && e.button) return; this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 0, t: performance.now(), type: e.pointerType }; try { el.setPointerCapture(e.pointerId); } catch { } });
    el.addEventListener('pointermove', e => { const l = this.look; if (l.id !== e.pointerId) return; const dx = e.clientX - l.x, dy = e.clientY - l.y; l.x = e.clientX; l.y = e.clientY; l.m += Math.abs(dx) + Math.abs(dy); const k = l.type === 'mouse' ? 1.5 : 2.4; this.turn(-dx * k, -dy * k); });
    const up = e => { const l = this.look; if (l.id !== e.pointerId) return; this.look = { id: null }; if (e.type === 'pointerup' && l.m < 7 && performance.now() - l.t < 350) this.onTap?.(e, l.type); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  lock() { try { const p = this.el.requestPointerLock?.(); p?.catch?.(() => { }); } catch { } }
  joystick(el, knob) {
    const j = this.joy; const mv = e => { if (e.pointerId !== j.id) return; const r = el.getBoundingClientRect(), R = r.width / 2 - 8; let x = (e.clientX - r.left - r.width / 2) / R, y = (e.clientY - r.top - r.height / 2) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } j.x = Math.abs(x) < .08 ? 0 : x; j.y = Math.abs(y) < .08 ? 0 : y; knob.style.transform = `translate(${x * R * .62}px,${y * R * .62}px)`; this.touched?.(); };
    const end = e => { if (e.pointerId !== j.id) return; j.id = null; j.x = j.y = 0; knob.style.transform = ''; };
    el.addEventListener('pointerdown', e => { j.id = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch { } mv(e); e.preventDefault(); }); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
}
