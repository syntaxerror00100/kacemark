// Reflection probes: equirect images -> one RGBA16F 2D array (layers = probes x day/night), GGX-prefiltered mips.
import * as THREE from 'three';

const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FS0 = `#version 300 es
precision highp float;uniform sampler2D t;uniform float range;uniform vec2 px;out vec4 o;void main(){vec3 c=texture(t,gl_FragCoord.xy*px).rgb;o=vec4(c*c*range,1.);}`;
const FS1 = equi => `#version 300 es
precision highp float;uniform sampler2D t;uniform vec2 px;uniform float rough,base,irr;out vec4 o;
#define PI 3.14159265
vec2 uvOf(vec3 d){return vec2(${equi},asin(clamp(d.y,-1.,1.))/PI+.5);}
float rad(uint b){b=(b<<16u)|(b>>16u);b=((b&0x55555555u)<<1u)|((b&0xAAAAAAAAu)>>1u);b=((b&0x33333333u)<<2u)|((b&0xCCCCCCCCu)>>2u);b=((b&0x0F0F0F0Fu)<<4u)|((b&0xF0F0F0F0u)>>4u);b=((b&0x00FF00FFu)<<8u)|((b&0xFF00FF00u)>>8u);return float(b)*2.3283064365386963e-10;}
void main(){vec2 u=gl_FragCoord.xy*px;float a=(u.x-.5)*2.*PI,e=(u.y-.5)*PI;vec3 n=DIR;vec3 up=abs(n.y)<.99?vec3(0,1,0):vec3(1,0,0),T=normalize(cross(up,n)),B=cross(n,T);vec3 s=vec3(0.);float w=0.;const int N=256;float al=rough*rough;
 for(int i=0;i<N;i++){vec2 x=vec2((float(i)+.5)/float(N),rad(uint(i)));float ph=2.*PI*x.y;vec3 l;float pdf,k;
  if(irr>.5){float r=sqrt(x.x);l=T*r*cos(ph)+B*r*sin(ph)+n*sqrt(1.-x.x);pdf=sqrt(1.-x.x)/PI;k=1.;}
  else{float c=sqrt((1.-x.x)/(1.+(al*al-1.)*x.x)),q=sqrt(1.-c*c);vec3 h=T*q*cos(ph)+B*q*sin(ph)+n*c;l=2.*dot(n,h)*h-n;k=dot(n,l);if(k<=0.)continue;float d=c*c*(al*al-1.)+1.;pdf=al*al/(PI*d*d)/4.;}
  float lod=clamp(.5*log2((base*base*.5)/(4.*PI)/(float(N)*max(pdf,1e-4))*2.)+1.,0.,20.);vec3 c=textureLod(t,uvOf(l),lod).rgb;c=min(c,vec3(irr>.5?40.:18.));s+=c*k;w+=k;}
 o=vec4(s/max(w,1e-4),1.);}`;

export async function buildProbes(renderer, loader, man, lite, onStep) {
  const gl = renderer.getContext(), P = man.probes, layers = P.length * 2;
  const mode = man.equi === '-z' ? '-z' : 'x';
  const equi = mode === 'x' ? 'atan(d.z,d.x)/(2.*PI)+.5' : 'atan(d.x,-d.z)/(2.*PI)+.5', dir = mode === 'x' ? 'vec3(cos(e)*cos(a),sin(e),cos(e)*sin(a))' : 'vec3(cos(e)*sin(a),sin(e),-cos(e)*cos(a))';
  const range = [], near = (p, k) => P.filter(q => q[k]).map(q => [q, Math.hypot(q.pos[0] - p.pos[0], (q.pos[1] - p.pos[1]) * 3, q.pos[2] - p.pos[2])]).sort((a, b) => a[1] - b[1])[0]?.[0]; // a probe that is not baked yet borrows its neighbour
  const imgs = new Array(layers); await loader.pool(P.flatMap((p, i) => [['day', 0], ['night', 1]].map(([k, o]) => async () => { const q = p[k] ? p : near(p, k); if (!q) return; range[i * 2 + o] = q[o ? 'rN' : 'rD'] || 1; imgs[i * 2 + o] = await loader.bitmap(q[k], { max: lite ? 256 : 512 }); onStep?.(); })), 6);
  const W = Math.max(64, ...imgs.filter(Boolean).map(b => b.width)), H = W / 2, last = Math.max(1, Math.round(Math.log2(W)) - 4);
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const prog = f => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); return p; };
  const p0 = prog(FS0), p1 = prog(FS1(equi).replace('DIR', dir)), U = (p, n) => gl.getUniformLocation(p, n), vao = gl.createVertexArray(), fb = gl.createFramebuffer();
  const arr = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, arr); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, last + 1, gl.RGBA16F, W, H, layers);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
  const src = gl.createTexture(), hdr = gl.createTexture(), par = (min, wrap) => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
  gl.bindTexture(gl.TEXTURE_2D, hdr); gl.texStorage2D(gl.TEXTURE_2D, Math.log2(W) + 1 | 0, gl.RGBA16F, W, H); par(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  const state = () => { gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindVertexArray(vao); for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(c); gl.colorMask(true, true, true, true); };
  state();
  for (let i = 0; i < layers; i++) {
    const bm = imgs[i]; if (!bm) continue; const q = P[i >> 1];
    gl.bindTexture(gl.TEXTURE_2D, src); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bm); par(gl.LINEAR, gl.CLAMP_TO_EDGE); bm.close?.();
    gl.useProgram(p0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hdr, 0); gl.viewport(0, 0, W, H); gl.uniform1i(U(p0, 't'), 0); gl.uniform1f(U(p0, 'range'), range[i] || 1); gl.uniform2f(U(p0, 'px'), 1 / W, 1 / H); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, 0, i); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, hdr); gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(p1); gl.uniform1i(U(p1, 't'), 0); gl.uniform1f(U(p1, 'base'), W);
    for (let m = 1; m <= last; m++) { const w = W >> m, h = H >> m; gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, m, i); gl.viewport(0, 0, w, h); gl.uniform2f(U(p1, 'px'), 1 / w, 1 / h); gl.uniform1f(U(p1, 'rough'), Math.pow(m / last, 1 / .6)); gl.uniform1f(U(p1, 'irr'), m === last ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    if (i % 6 === 5) { renderer.resetState(); await new Promise(r => setTimeout(r)); state(); }
  }
  gl.deleteTexture(src); gl.deleteTexture(hdr); gl.deleteFramebuffer(fb); gl.deleteVertexArray(vao); gl.deleteProgram(p0); gl.deleteProgram(p1); renderer.resetState();
  const t = new THREE.ExternalTexture(arr); t.isDataArrayTexture = true; return { tex: t, last, equi };
}
