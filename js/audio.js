// Optional synthesised ambience: birds by day, crickets at dusk, soft air. Off until asked for.
export class Ambience {
  toggle() { this.on = !this.on; if (this.on) this.start(); const c = this.c; if (c) { c.resume?.(); this.out.gain.setTargetAtTime(this.on ? .5 : 0, c.currentTime, .4); } return this.on; }
  start() {
    if (this.c) return; const A = window.AudioContext || window.webkitAudioContext; if (!A) { this.on = false; return; } const c = this.c = new A(), o = this.out = c.createGain(); o.gain.value = 0; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 9000; this.lp.connect(o); o.connect(c.destination);
    const n = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .985 + (Math.random() * 2 - 1) * .015; d[i] = b * 5; } const s = c.createBufferSource(); s.buffer = n; s.loop = true; const g = c.createGain(); g.gain.value = .10; s.connect(g).connect(this.lp); s.start();
    this.cr = c.createGain(); this.cr.gain.value = 0; this.cr.connect(this.lp);
    for (const [f, r, p, v] of [[4150, 17, -.6, .030], [4620, 21, .5, .022], [3780, 14, .1, .018]]) { const q = c.createOscillator(); q.frequency.value = f; const am = c.createGain(); am.gain.value = 0; const l = c.createOscillator(); l.type = 'square'; l.frequency.value = r; const lg = c.createGain(); lg.gain.value = v; const slow = c.createOscillator(); slow.frequency.value = .23 + r * .011; const sg = c.createGain(); sg.gain.value = .5; const gate = c.createGain(); gate.gain.value = .5; slow.connect(sg).connect(gate.gain); l.connect(lg).connect(am.gain); const pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (pan.pan) pan.pan.value = p; q.connect(am).connect(gate).connect(pan).connect(this.cr); q.start(); l.start(); slow.start(); }
    this.next = c.currentTime + 1;
  }
  tick(tod, inside) {
    if (!this.on || !this.c) return; const c = this.c, t = c.currentTime; this.cr.gain.setTargetAtTime(Math.min(1, Math.max(0, (tod - .36) * 5)), t, .6); this.lp.frequency.setTargetAtTime(inside ? 1500 : 9000, t, .4);
    if (tod < .42 && t > this.next) { this.next = t + .5 + Math.random() * 3; const f = 2300 + Math.random() * 1900, n = 2 + (Math.random() * 5 | 0), pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (pan.pan) pan.pan.value = Math.random() * 1.6 - .8; pan.connect(this.lp); for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), a = t + i * (.10 + Math.random() * .05); o.frequency.setValueAtTime(f * (1 + Math.random() * .2), a); o.frequency.exponentialRampToValueAtTime(f * (.75 + Math.random() * .6), a + .08); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(.035, a + .015); g.gain.exponentialRampToValueAtTime(.0005, a + .10); o.connect(g).connect(pan); o.start(a); o.stop(a + .12); } }
  }
}
