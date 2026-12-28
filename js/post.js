// HDR frame -> contact shading -> temporal anti-aliasing -> bloom -> (intro) depth of field -> AgX -> screen, with measured auto-exposure.
import * as THREE from 'three';
import { COMMON } from './shaders.js';
const u = value => ({ value }), VS = 'in vec3 position;out vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const H = COMMON + 'in vec2 v;out vec4 o;uniform sampler2D t;uniform vec2 px;';

export class Post {
  constructor(renderer, lite) {
    this.r = renderer; this.lite = lite; this.exp = 1; this.target = 1; this.w = this.h = 0; this.samples = 2; { const t = this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; }
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.tri = new THREE.Mesh(g); this.tri.frustumCulled = false; this.scene.add(this.tri);
    const M = (fs, un, x = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;' + VS, fragmentShader: fs, uniforms: { t: u(null), px: u(new THREE.Vector2()), ...un }, depthTest: false, depthWrite: false, ...x });
    this.mDown = M(H + `uniform float first,ex;vec3 s(vec2 d){vec3 c=min(texture(t,v+d*px).rgb,vec3(80.));return first>.5?c/(1.+lum(c)*ex*.03):c;}
void main(){vec3 a=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1));vec3 b=s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2));vec3 c=s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2));o=vec4(a*.125+b*.03125+c*.0625+s(vec2(0))*.125,1.);}`, { first: u(0), ex: u(1) });
    this.mUp = M(H + `uniform float k;void main(){vec3 c=texture(t,v).rgb*4.;c+=(texture(t,v+px*vec2(1,0)).rgb+texture(t,v-px*vec2(1,0)).rgb+texture(t,v+px*vec2(0,1)).rgb+texture(t,v-px*vec2(0,1)).rgb)*2.;c+=texture(t,v+px).rgb+texture(t,v-px).rgb+texture(t,v+px*vec2(1,-1)).rgb+texture(t,v+px*vec2(-1,1)).rgb;o=vec4(c/16.*k,1.);}`, { k: u(1) }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.mLum = M(H + `void main(){float s=0.;for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec2 q=v+(vec2(i,j)-1.5)*px*.25;float w=1.;s+=log2(max(lum(texture(t,q).rgb),1e-4));}float l=s/16.;o=vec4(sat((l+12.)/20.),0.,0.,1.);}`, {});
    const coc = `uniform sampler2D tD;uniform vec4 dof;/*focus,aperture,near,far*/float zAt(vec2 q){float d=texture(tD,q).r;return dof.z*dof.w/(dof.w-d*(dof.w-dof.z));}float coc(vec2 q){float z=zAt(q);return clamp(dof.y*(z-dof.x)/z,-1.,1.);}`;
    this.mDof = M(H + `\n#define ND ${lite ? 18 : 44}\n` + coc + `uniform float R;void main(){float c0=coc(v);vec3 s=texture(t,v).rgb;s=s/(1.+lum(s)*.12);float w=1.;float asp=px.y/px.x;for(int i=0;i<ND;i++){float k=(float(i)+.5)/float(ND),a=float(i)*2.39996,r=sqrt(k);vec2 d=vec2(cos(a),sin(a)*asp)*r*R*px.x;vec2 q=v+d;float c=coc(q);float ow=c>c0?min(abs(c),abs(c0)*1.6+.02):abs(c);float m=smoothstep(r-.12,r+.02,ow);vec3 x=texture(t,q).rgb;x=x/(1.+lum(x)*.12);s+=x*m;w+=m;}s/=w;o=vec4(s/(1.-min(.9,lum(s)*.12)),abs(c0));}`, { tD: u(null), dof: u(new THREE.Vector4(1, 0, .05, 100)), R: u(14) });
    this.mOut = M(H + `uniform sampler2D tB;uniform float ex,bl,vig,gr,time,sharp,fade,sat_;uniform vec2 res;uniform vec3 wb;
vec3 agx(vec3 c){const mat3 a=mat3(vec3(.6274,.0691,.0164),vec3(.3293,.9195,.0880),vec3(.0433,.0113,.8956));const mat3 z=mat3(vec3(1.6605,-.1246,-.0182),vec3(-.5876,1.1329,-.1006),vec3(-.0728,-.0083,1.1187));
 const mat3 I=mat3(vec3(.856627153315983,.137318972929847,.11189821299995),vec3(.0951212405381588,.761241990602591,.0767994186031903),vec3(.0482516061458583,.101439036467562,.811302368396859));const mat3 O=mat3(vec3(1.1271005818144368,-.1413297634984383,-.14132976349843826),vec3(-.11060664309660323,1.157823702216272,-.11060664309660294),vec3(-.016493938717834573,-.016493938717834257,1.2519364065950405));
 c=I*(a*c);c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.);vec3 x=c,x2=x*x,x4=x2*x2;c=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
 float l=lum(c);c=pow(max(c,0.),vec3(1.22));l=pow(max(l,0.),1.22);c=l+(c-l)*sat_;c=O*c;c=z*pow(max(c,0.),vec3(2.2));return clamp(c,0.,1.);}
void main(){vec3 c=texture(t,v).rgb;if(sharp>0.){vec3 n=texture(t,v+vec2(px.x,0)).rgb+texture(t,v-vec2(px.x,0)).rgb+texture(t,v+vec2(0,px.y)).rgb+texture(t,v-vec2(0,px.y)).rgb;vec3 d=c-n*.25;c=max(c*.0,c+clamp(d,-c*.25,c*.35)*sharp);}
 c=mix(c,texture(tB,v).rgb*.1667,bl);vec2 q=v-.5;q.x*=mix(1.,res.x/res.y,.5);c*=1.-vig*dot(q,q)*1.1;c=agx(c*ex*wb);c=mix(c*12.92,1.055*pow(c,vec3(.41666))-.055,step(.0031308,c));c+=(hash12(gl_FragCoord.xy+fract(time)*61.)-.5)*gr;o=vec4(c*fade,1.);}`, { tB: u(null), ex: u(1), bl: u(.06), vig: u(.55), gr: u(.018), time: u(0), sharp: u(.35), fade: u(1), sat_: u(1.18), res: u(new THREE.Vector2()), wb: u(new THREE.Vector3(1, 1, 1)) }); this.warm = 0;
    // --- contact shading: horizon search on the depth picture (half size), then an edge-aware blur
    const Z = `uniform sampler2D tD;uniform vec4 pj;/*tan x, tan y, near, far*/float lz(float d){return pj.z*pj.w/(pj.w-d*(pj.w-pj.z));}`;
    this.mAO = M(H + Z + `uniform float fk;float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 P(vec2 q){float z=lz(textureLod(tD,q,0.).r);return vec3((q*2.-1.)*pj.xy*z,-z);}
void main(){float d0=textureLod(tD,v,0.).r;vec3 p=P(v);float z=-p.z;if(d0>=.99999||z>45.){o=vec4(1.,min(z,6e4),0.,1.);return;}
 vec3 a=P(v+vec2(px.x,0.))-p,b=p-P(v-vec2(px.x,0.)),c=P(v+vec2(0.,px.y))-p,e=p-P(v-vec2(0.,px.y));vec3 dx=abs(a.z)<abs(b.z)?a:b,dy=abs(c.z)<abs(e.z)?c:e;vec3 N=normalize(cross(dx,dy)),V=normalize(-p);p+=N*.0015*z;
 const float R=.42;float rp=R/z/pj.y*.5;if(rp<px.y*1.5){o=vec4(1.,z,0.,1.);return;}rp=min(rp,.22);float j=ign(gl_FragCoord.xy+fk*5.588238),k=ign(gl_FragCoord.yx+31.+fk*2.7),s=0.;
 for(int i=0;i<2;i++){float f=(float(i)+j)*1.5707963;vec2 w=vec2(cos(f),sin(f));vec3 D=vec3(w,0.),oD=D-dot(D,V)*V,ax=normalize(cross(oD,V)),pN=N-ax*dot(N,ax);float ln=length(pN)+1e-5,cn=clamp(dot(pN,V)/ln,0.,1.),n=sign(dot(oD,pN))*acos(cn);vec2 hz;
  for(int q=0;q<2;q++){float sg=q==0?1.:-1.,lo=cos(n+sg*1.5707963),h=lo;for(int m=0;m<5;m++){float t=(float(m)+k)/5.;t=t*t;vec2 u=v+w*sg*vec2(rp*pj.y/pj.x,rp)*t+w*sg*px*1.2;vec3 g=P(u)-p;float l=length(g);h=max(h,mix(lo,dot(g/max(l,1e-5),V),sat(1.-(l-R*.55)/(R*.45))));}hz[q]=h;}
  float h1=acos(clamp(hz.x,-1.,1.)),h0=-acos(clamp(hz.y,-1.,1.));h1=n+min(h1-n,1.5707963);h0=n+max(h0-n,-1.5707963);
  s+=ln*.25*((cn+2.*h0*sin(n)-cos(2.*h0-n))+(cn+2.*h1*sin(n)-cos(2.*h1-n)));}
 o=vec4(sat(s*.5),z,0.,1.);}`, { tD: u(null), pj: u(new THREE.Vector4()), fk: u(0) });
    this.mBlur = M(H + `void main(){vec4 c=texture(t,v);float s=c.r,w=1.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){if(i==0&&j==0||abs(i)+abs(j)>3)continue;vec2 g=texture(t,v+vec2(i,j)*px).rg;float k=exp(-abs(g.g-c.g)/(c.g*.012+.004))*(1.-.12*float(abs(i)+abs(j)));s+=g.r*k;w+=k;}o=vec4(s/w,c.g,0.,1.);}`);
    // --- temporal anti-aliasing: every frame looks through a slightly different spot of each pixel; earlier frames are carried along with the camera. Alpha keeps the distance for reflections
    this.mTaa = M(H + Z + `uniform sampler2D tH,tA;uniform mat4 invVP,VP,pVP;uniform float al,aoK,ex;
vec3 tw(vec3 c){return c/(1.+lum(c)*ex);}vec3 ut(vec3 c){return c/max(1.-lum(c)*ex,.004);}
vec3 yc(vec3 c){return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25)));}vec3 rg(vec3 c){float t=c.x-c.z;return vec3(t+c.y,c.x+c.z,t-c.y);}
vec4 hist(vec2 q){vec2 z=1./px,p=q*z,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,a=(c-1.)*px,b=(c+w2/w)*px,d=(c+2.)*px;
 vec4 r=textureLod(tH,vec2(b.x,a.y),0.)*w.x*w0.y+textureLod(tH,vec2(a.x,b.y),0.)*w0.x*w.y+textureLod(tH,b,0.)*w.x*w.y+textureLod(tH,vec2(d.x,b.y),0.)*w3.x*w.y+textureLod(tH,vec2(b.x,d.y),0.)*w.x*w3.y;return vec4(max(r.rgb/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y),vec3(0.)),textureLod(tH,q,0.).a);}
void main(){vec3 c0=texture(t,v).rgb;float d=textureLod(tD,v,0.).r,z=lz(d);
 if(aoK>0.){float a=texture(tA,v).r;a=mix(1.,a,aoK*(1.-smoothstep(1.5,5.,lum(c0)*ex)));c0*=a;}
 if(al>=1.){o=vec4(c0,z);return;}
 float dn=d;vec2 off=vec2(0.);vec3 m=vec3(0.),m2=vec3(0.),cc=yc(tw(c0)),lo=cc,hi=cc;float k0=1.;{vec3 raw=texture(t,v).rgb;k0=lum(raw)>1e-6?lum(c0)/lum(raw):1.;}
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 q=vec2(i,j);vec3 s=i==0&&j==0?cc:yc(tw(texture(t,v+q*px).rgb*k0));m+=s;m2+=s*s;lo=min(lo,s);hi=max(hi,s);float e=textureLod(tD,v+q*px,0.).r;if(e<dn){dn=e;off=q;}}
 m/=9.;vec3 sd=sqrt(max(m2/9.-m*m,0.));vec2 vn=v+off*px;vec4 W=invVP*vec4(vn*2.-1.,dn*2.-1.,1.);W/=W.w;vec4 A=VP*W,B=pVP*W;vec2 h=v-(A.xy/A.w-B.xy/B.w)*.5;
 float a=al;if(B.w<=0.||any(lessThan(h,vec2(0.)))||any(greaterThan(h,vec2(1.)))){o=vec4(c0,z);return;}
 vec4 H0=hist(h);vec3 y=yc(tw(H0.rgb));vec3 bl=max(lo,m-1.25*sd),bh=min(hi,m+1.25*sd);bl=min(bl,cc);bh=max(bh,cc);vec3 ct=(bl+bh)*.5,ex2=(bh-bl)*.5+1e-5,dv=y-ct,un=abs(dv)/ex2;float mu=max(un.x,max(un.y,un.z));if(mu>1.)y=ct+dv/mu;
 float mv=length((h-v)/px);a=mix(a,max(a,.11),sat(mv*.25));float dz=abs(H0.a-B.w)/max(B.w,.05);a=mix(a,max(a,.35),smoothstep(.06,.25,dz)*step(dn,.99999));
 o=vec4(ut(rg(mix(y,cc,a))),z);if(any(isnan(o))||any(isinf(o)))o=vec4(c0,z);}`, { tD: u(null), tH: u(null), tA: u(null), pj: u(new THREE.Vector4()), invVP: u(new THREE.Matrix4()), VP: u(new THREE.Matrix4()), pVP: u(new THREE.Matrix4()), al: u(1), aoK: u(0), ex: u(1) });
    this.fx = { taa: !lite, ao: !lite, ssr: !lite }; this.hN = 0; this.fi = 0; this.pVP = new THREE.Matrix4(); this.VP = new THREE.Matrix4();
    this.lum = new THREE.WebGLRenderTarget(8, 8, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); this.buf = new Uint8Array(256); this.avg = -2; this.n = 0;
  }
  size(w, h) {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.main?.dispose(); this.main?.depthTexture?.dispose(); this.dofRT?.dispose(); (this.mips || []).forEach(m => m.dispose()); this.mir?.dispose(); this.dofRT = this.mir = null; for (const k of ['ao0', 'ao1', 'h0', 'h1']) { this[k]?.dispose(); this[k] = null; } this.hN = 0;
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: this.samples }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.mips = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < 6 && Math.min(a, b) > 4; i++) { this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); a >>= 1; b >>= 1; }
  }
  // before drawing: shift the view by a fraction of a pixel; what the last frames saw is lent to the reflections
  begin(cam, U) {
    this.fi = (this.fi + 1) % 1024; this.VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.frameK.value = this.fx.taa ? this.fi % 64 : 0; const ok = this.fx.taa && this.fx.ssr && this.hN > 0;
    U.ssrK.value = ok ? 1 : 0; U.tPrev.value = ok ? this.hist.texture : this.black; U.prevVP.value.copy(this.pVP); if (!this.fx.taa) return;
    const hal = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - .5; }, k = this.fi % 16 + 1, e = cam.projectionMatrix.elements; this.j8 = e[8]; this.j9 = e[9]; e[8] += hal(k, 2) * 2 / this.w; e[9] += hal(k, 3) * 2 / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  // after drawing: contact shading and the merge with earlier frames
  resolve(cam, { al = .07, aoK = .7, still } = {}) {
    if (!this.fx.taa && !this.fx.ao) return this.main.texture; const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, D = this.main.depthTexture, th = Math.tan(cam.fov * Math.PI / 360), pj = (this._pj ??= new THREE.Vector4()).set(th * cam.aspect, th, cam.near, cam.far);
    if (this.fx.ao) { this.ao0 ??= new THREE.WebGLRenderTarget(this.w >> 1, this.h >> 1, o); this.ao1 ??= new THREE.WebGLRenderTarget(this.w >> 1, this.h >> 1, o); this.pass(this.mAO, D, this.ao0, { tD: D, pj, fk: this.fx.taa ? this.fi % 64 : 0 }, [2 / this.w, 2 / this.h]); this.pass(this.mBlur, this.ao0.texture, this.ao1); }
    this.h0 ??= new THREE.WebGLRenderTarget(this.w, this.h, o); this.h1 ??= new THREE.WebGLRenderTarget(this.w, this.h, o); const dst = this.hist === this.h0 ? this.h1 : this.h0, src = dst === this.h0 ? this.h1 : this.h0, a = !this.fx.taa || !this.hN ? 1 : Math.max(al, 1 / (this.hN + 1));
    this.mTaa.uniforms.invVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); this.mTaa.uniforms.VP.value.copy(this.VP); this.mTaa.uniforms.pVP.value.copy(this.pVP);
    this.pass(this.mTaa, this.main.texture, dst, { tD: D, tH: src.texture, tA: this.fx.ao ? this.ao1.texture : this.black, pj, al: a, aoK: this.fx.ao ? aoK : 0, ex: this.exp }); this.hist = dst; this.hN++; this.pVP.copy(this.VP);
    if (this.fx.taa) { const e = cam.projectionMatrix.elements; e[8] = this.j8; e[9] = this.j9; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); } return dst.texture;
  }
  cut() { this.hN = 0; this.fresh = 0; this.ep = (this.ep || 0) + 1; this.busy = false; this.n = 0; } // view jumped: forget old light readings
  mirrorRT() { return this.mir ??= new THREE.WebGLRenderTarget(Math.round(this.w * .6), Math.round(this.h * .6), { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
  pass(mat, src, dst, un = {}, px) { const U = mat.uniforms; U.t.value = src; if (px) U.px.value.set(px[0], px[1]); else U.px.value.set(1 / src.image.width, 1 / src.image.height); for (const k in un) U[k].value = un[k]; this.tri.material = mat; this.r.setRenderTarget(dst); this.r.render(this.scene, this.cam); }
  run({ dt, time, dof, bias = 0, lo = -2, hi = 3, key = .16, fade = 1, bloom = .055, cam, still, warm = 0, al, aoK }) { // warm: how much the eye has got used to lamp light
    this.mOut.uniforms.sharp.value = this.fx.taa ? .55 : .35; this.warm += (warm - this.warm) * (still || this.fresh < 2 ? 1 : 1 - Math.exp(-dt * 1.2)); this.mOut.uniforms.wb.value.set(1 - .07 * this.warm, 1, 1 + .17 * this.warm);
    let img = this.resolve(cam, { al, aoK, still }); const M = this.mips;
    if (dof && dof.a > .001) { this.dofRT ??= new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, depthBuffer: false }); this.mDof.uniforms.dof.value.set(dof.f, dof.a, cam.near, cam.far); this.pass(this.mDof, img, this.dofRT, { tD: this.main.depthTexture, R: this.h * .030 }); img = this.dofRT.texture; }
    this.pass(this.mDown, img, M[0], { first: 1, ex: this.exp }); for (let i = 1; i < M.length; i++) this.pass(this.mDown, M[i - 1].texture, M[i], { first: 0 });
    if (this.n++ % (this.fresh < 2 ? 2 : 5) === 0 && !this.busy) { this.pass(this.mLum, M[Math.min(3, M.length - 1)].texture, this.lum); this.busy = true; const ep = this.ep; this.r.readRenderTargetPixelsAsync(this.lum, 0, 0, 8, 8, this.buf).then(b => { if (ep !== this.ep) return; let s = 0, w = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const k = 1.2 - Math.hypot(x - 3.5, y - 3.5) / 6; s += (b[(y * 8 + x) * 4] / 255 * 20 - 12) * k; w += k; } this.avg = s / w; this.busy = false; this.fresh = (this.fresh || 0) + 1; }).catch(() => { if (ep === this.ep) this.busy = false; }); }
    const ev = Math.min(hi, Math.max(lo, (Math.log2(key) - this.avg) * .80)) + bias; this.target = Math.pow(2, ev); const k = still || this.fresh < 3 ? 1 : 1 - Math.exp(-dt * (this.target < this.exp ? 2.6 : 1.5)); this.exp = Math.exp(Math.log(this.exp) + (Math.log(this.target) - Math.log(this.exp)) * k);
    for (let i = M.length - 1; i > 0; i--) this.pass(this.mUp, M[i].texture, M[i - 1], { k: 1 });
    // up-sampled chain holds sum of all levels -> normalise in the composite
    this.pass(this.mOut, img, null, { tB: M[0].texture, ex: this.exp, bl: bloom, time, fade });
  }
}
