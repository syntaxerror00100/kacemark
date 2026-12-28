// GLSL for every surface of the house. Light is baked: albedo * (day set * dayW + night set * nightW).
export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray;
#define PI 3.14159265
#define sat(x) clamp(x,0.,1.)
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
/* baked light is stored logarithmically: even steps from deep shade to full brightness */
vec3 unlog(vec3 e,float r){return (exp2(e*6.918863)-1.)*(r/120.);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+17.1;a*=.5;}return s;}
`;

// debug only (?lmfix=1): undoes sRGB-encoded light maps of the draft data; off by default
export const FIX = /* glsl */`
#ifdef LMFIX
vec3 FIX(vec3 l){return mix(l/12.92,pow((l+.055)/1.055,vec3(2.4)),step(.04045,l));}
#else
#define FIX(l) (l)
#endif
`;

// growth of an object while the house is being built. a = (delay, base height, mode, random)
export const ANIM = /* glsl */`
in vec4 anim; float gp, gBase;
bool build(inout vec3 w){
  if(gp>=1.)return true;
  float W=.30, t=clamp((gp*(1.+W)-anim.x)/W,0.,1.), base=anim.y*12.-1.;
  if(t<=0.)return false;
  if(anim.z<.5){ float e=1.-t, s=1.-e*e*e; s+=.05*sin(t*PI)*t; w.y=mix(min(gBase,base),base,min(s,1.))+(w.y-base)*s; }
  else { float q=smoothstep(0.,.22,t), k=t/.72, f=k<1.?1.-k*k:0.; if(k>=1.){float b=(t-.72)/.28; f=.045*sin(b*PI)*(1.-b*.6);} w.y=base+(w.y-base)*q+f*(2.2+1.6*anim.w); }
  return true;
}`;

// All objects live in two big vertex buffers. position.w = part number; what used to be per-object uniforms sits in a float texture.
export const PART = /* glsl */`
uniform highp sampler2D tPart; uniform vec4 grpS[5]; /* progress, base, open */ uniform vec4 dynS[DYN]; /* pivot, angle */
in vec4 position; int pid; vec4 P1;
vec4 part(int k){return texelFetch(tPart,ivec2(k,pid),0);}
vec3 place(inout vec3 n){
  pid=int(position.w*65535.+.5); vec4 a=part(0); P1=part(1); vec3 w=a.xyz+position.xyz*P1.xyz; int q=int(P1.w+.5),d=q>>3; vec4 g=grpS[q&7]; gp=g.x; gBase=g.y;
  if(d>0){vec4 D=dynS[d-1];float c=cos(D.w),s=sin(D.w);vec3 v=w-D.xyz;w=D.xyz+vec3(c*v.x+s*v.z,v.y,c*v.z-s*v.x);n=vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x);}
  return w;}
`;

// The sun is drawn live: two depth maps of the finished house (lot: fine, neighbourhood: coarse), penumbra widening with the distance to the blocker.
export const SUN = /* glsl */`
uniform vec3 sunE; uniform mat4 shM,shF; uniform vec4 shP; /* near: metres across, depth range | far: same */ uniform float frameK;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
#ifdef LITE
uniform highp sampler2DShadow tSh,tShF;
float sunVis(vec3 p,vec3 n,float c){
  vec3 s=(shM*vec4(p+n*(.022+.03*(1.-c)),1.)).xyz*.5+.5; if(all(lessThan(abs(s-.5),vec3(.496)))){ vec2 k=vec2(.0085/shP.x); s.z-=.010/shP.y; return .25*(texture(tSh,vec3(s.xy+k*vec2(.4,1.),s.z))+texture(tSh,vec3(s.xy+k*vec2(-1.,.4),s.z))+texture(tSh,vec3(s.xy+k*vec2(-.4,-1.),s.z))+texture(tSh,vec3(s.xy+k*vec2(1.,-.4),s.z))); }
  s=(shF*vec4(p+n*.10,1.)).xyz*.5+.5; if(any(greaterThan(abs(s-.5),vec3(.495))))return 1.; return texture(tShF,vec3(s.xy,s.z-.05/shP.w)); }
#else
uniform highp sampler2D tSh,tShF;
float sunVis(vec3 p,vec3 n,float c){
  float a=ign(gl_FragCoord.xy+frameK*5.588238)*6.28318; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); float r=0.;
  vec3 s=(shM*vec4(p+n*(.011+.022*(1.-c)),1.)).xyz*.5+.5;
  if(all(lessThan(abs(s-.5),vec3(.496)))){
    float zb=s.z-.006/shP.y, b=0., k=0.;
    for(int i=0;i<7;i++){float q=(float(i)+.5)/7.,t=float(i)*2.39996;float z=textureLod(tSh,s.xy+R*vec2(cos(t),sin(t))*sqrt(q)*.075/shP.x,0.).r;if(z<zb){b+=z;k+=1.;}}
    if(k<.5)return 1.; if(k>6.5)return 0.;
    float w=clamp((s.z-b/k)*shP.y*.0070,.0035,.075)/shP.x;
    for(int i=0;i<11;i++){float q=(float(i)+.5)/11.,t=float(i)*2.39996+1.;r+=step(zb,textureLod(tSh,s.xy+R*vec2(cos(t),sin(t))*sqrt(q)*w,0.).r);}
    return r/11.;
  }
  s=(shF*vec4(p+n*.09,1.)).xyz*.5+.5; if(any(greaterThan(abs(s-.5),vec3(.495))))return 1.; float zb=s.z-.04/shP.w;
  for(int i=0;i<6;i++){float q=(float(i)+.5)/6.,t=float(i)*2.39996;r+=step(zb,textureLod(tShF,s.xy+R*vec2(cos(t),sin(t))*sqrt(q)*.07/shP.z,0.).r);} return r/6.; }
#endif
`;

// Reflections of what is on screen: marches through the previous frame (rgb = light, a = distance)
export const SSR = /* glsl */`
uniform sampler2D tPrev; uniform mat4 prevVP; uniform float ssrK;
vec4 ssr(vec3 p,vec3 r,float j,float ro){
  float t0=0.;
  for(int i=0;i<15;i++){
    float t=(exp2((float(i)+j)*.53)-1.)*.055+.012; vec4 c=prevVP*vec4(p+r*t,1.); if(c.w<.06)break; vec2 q=c.xy/c.w*.5+.5; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))break;
    float d=c.w-textureLod(tPrev,q,0.).a;
    if(d>.004*c.w){ if(d<(t-t0)*1.1+.05+.012*c.w){
        float lo=t0,hi=t; for(int k=0;k<4;k++){float m=.5*(lo+hi);c=prevVP*vec4(p+r*m,1.);q=c.xy/c.w*.5+.5;if(c.w-textureLod(tPrev,q,0.).a>.002*c.w)hi=m;else lo=m;}
        vec2 e=smoothstep(vec2(0.),vec2(.10),q)*smoothstep(vec2(0.),vec2(.10),1.-q); // rougher surface or farther hit: average a wider spot of the picture
        float rd=min(ro*ro*hi*1.5,.35)/c.w, an=j*6.28318; vec3 s=min(textureLod(tPrev,q,0.).rgb,vec3(8.)); float n=1.; for(int k=0;k<3;k++){ an+=2.39996; vec2 o=q+vec2(cos(an),sin(an)*1.6)*rd*sqrt((float(k)+j)*.3); if(c.w-textureLod(tPrev,o,0.).a<-1.5*c.w)continue; s+=min(textureLod(tPrev,o,0.).rgb,vec3(8.)); n+=1.; }
        return vec4(s/n,e.x*e.y*(1.-smoothstep(8.,14.,hi))); } }
    t0=t; }
  return vec4(0.); }
`;

export const SURF_VS = /* glsl */`${COMMON}
uniform mat4 viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
in vec4 normal; in vec2 uv;
#ifdef LM
in vec2 uv2; out vec2 vL;
#else
in vec4 cd, ce; out vec4 vD; out vec3 vE;
#endif
${ANIM}${PART}
uniform highp sampler2D tZone; uniform float time;
#if defined(MIRROR)||defined(WET)
uniform mat4 mirrorM; out vec4 vM;
#endif
out vec3 vW, vN; out vec2 vU;
flat out vec4 fA,fB,fC,fE,fL,zA,zB,zC;
void main(){
  vec3 n=normal.xyz, w=place(n); vN=n;
  int z=int(part(0).w+.5); zA=texelFetch(tZone,ivec2(0,z),0); zB=texelFetch(tZone,ivec2(1,z),0); zC=texelFetch(tZone,ivec2(2,z),0); zB.w*=grpS[int(P1.w+.5)&7].z;
  vec4 u=part(2); vU=u.xy+uv*u.zw; vec4 r=part(3); fA=part(4); fB=part(5); fC=part(6); fE=part(7); fL=part(8);
#ifdef LM
  vL=uv2;
#else
  vD=vec4(unlog(cd.rgb,r.x),cd.a*cd.a); vE=unlog(ce.rgb,r.y);
#endif
#ifdef LEAF
  if(r.z>0.){ float h=max(0.,w.y-(anim.y*12.-1.)); float a=h*h/(h+.7); float ph=anim.w*40.+w.x*.8+w.z*.6; w.x+=a*(.030*sin(time*1.15+ph)+.010*sin(time*3.7+w.y*5.+ph)); w.z+=a*(.022*sin(time*.93+ph*1.3)+.010*sin(time*4.3+w.x*6.)); }
#endif
  bool on=build(w); vW=w;
#if defined(MIRROR)||defined(WET)
  vM=mirrorM*vec4(w,1.);
#endif
  gl_Position=on?projectionMatrix*viewMatrix*vec4(w,1.):vec4(2.,2.,2.,1.);
}`;

export const ENV = /* glsl */`
flat in vec4 fA,fB,fC,fE,fL,zA,zB,zC; /* colour+layer | rough metal nscale sheen | clearcoat trans glass emtex | emission night | nor arm emission-day | room: box, lamps, probe */
#define cAvg fA.rgb
#define pbr fB
#define pb2 fC
#define em fE.rgb
#define bMin zA.xyz
#define nightW zA.w
#define bMax zB.xyz
#define open zB.w
#define bPos zC.xyz
uniform sampler2DArray tEnv; uniform float envM; vec4 envI; /* layer day, layer night, last mip, box on */
uniform float dayW; uniform vec3 dayTint;
vec2 equi(vec3 d){return vec2(EQUI,asin(clamp(d.y,-1.,1.))/PI+.5);}
vec3 envLod(vec3 d,float l){vec2 u=equi(d);vec3 c=vec3(0.);
  if(dayW>.002)c+=textureLod(tEnv,vec3(u,envI.x),l).rgb*dayW*dayTint;
  if(nightW>.002)c+=textureLod(tEnv,vec3(u,envI.y),l).rgb*nightW;return c;}
vec3 boxP(vec3 p,vec3 r){if(envI.w<.5)return r;vec3 q=clamp(p,bMin+.01,bMax-.01);vec3 a=(bMax-q)/r,b=(bMin-q)/r;vec3 m=max(a,b);float t=min(min(m.x,m.y),m.z);return normalize(q+r*t-bPos);}
vec3 envSpec(vec3 p,vec3 r,float ro){return envLod(boxP(p,r),envI.z*pow(ro,.6));}
vec3 envIrr(vec3 n){return envLod(n,envI.z);}
vec2 brdf(float ro,float nv){vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04);vec4 r=ro*c0+c1;float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;return vec2(-1.04,1.04)*a+r.zw;}
`;

export const SURF_FS = /* glsl */`${COMMON}${FIX}
in vec3 vW, vN; in vec2 vU;
#ifdef LM
in vec2 vL; uniform sampler2D tLD,tLN,tLC; uniform vec3 lR;
#else
in vec4 vD; in vec3 vE;
#endif
uniform vec3 cameraPosition; uniform float time;
uniform float kCol,kDet; uniform sampler2DArray tCol;
#ifndef LITE
uniform sampler2DArray tNor,tArm;
#endif
${ENV}
uniform vec4 wave; uniform float clay; uniform vec3 sunDir;
${SUN}
#ifndef LITE
${SSR}
#endif
#if defined(MIRROR)||defined(WET)
uniform sampler2D tMir; uniform float mirK; in vec4 vM;
#endif
#ifdef WET
uniform vec3 skyH,skyZ; uniform float wetS; /* 1 after the evening shower, small at noon */
#endif
layout(location=0) out vec4 o;
#ifdef LM
#ifdef LITE
vec3 lmap(sampler2D t,vec2 u){return texture(t,u).rgb;}
#else
// smooth (cubic) reading of a light map, so its pixels never show
vec3 lmap(sampler2D t,vec2 u){vec2 z=vec2(textureSize(t,0)),d=fwidth(u)*z;if(max(d.x,d.y)>.7)return texture(t,u).rgb;vec2 p=u*z-.5,f=fract(p);p-=f;vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,a=(p-.5+w1/g0)/z,b=(p+1.5+w3/g1)/z;
  return (texture(t,a).rgb*g0.x+texture(t,vec2(b.x,a.y)).rgb*g1.x)*g0.y+(texture(t,vec2(a.x,b.y)).rgb*g0.x+texture(t,b).rgb*g1.x)*g1.y;}
#endif
#endif
void main(){
  envI=vec4(abs(zC.w)*2.-2.,abs(zC.w)*2.-1.,envM,step(0.,zC.w)); vec2 emS=vec2(fE.w,fL.z);
  vec3 Ng=normalize(vN), V=normalize(cameraPosition-vW); float fr=gl_FrontFacing?1.:-1.;
#ifdef TWO
  if(dot(Ng,V)<0.)Ng=-Ng;
#endif
  vec3 N=Ng; vec3 alb=cAvg; float ro=pbr.x, me=pbr.y, ao=1.; float A=1.;
  vec4 tc=vec4(1.); if(fA.w>=0.){ tc=texture(tCol,vec3(vU,fA.w)); alb=mix(cAvg,tc.rgb,kCol); }
#ifdef MASK
  A=mix(1.,tc.a,kCol); A=(A-.5)/max(fwidth(A),1e-3)+.5; if(A<=.02)discard;
#endif
#ifndef LITE
  if(kDet>0.&&fL.x>=0.){
    vec3 arm=fL.y>=0.?texture(tArm,vec3(vU,fL.y)).rgb:vec3(1.,ro,me); ao=mix(1.,arm.r,kDet); ro=mix(ro,arm.g,kDet); me=mix(me,max(arm.b,step(.5,pbr.y)*pbr.y),kDet);
    vec3 nt=texture(tNor,vec3(vU,fL.x)).xyz*2.-1.; nt.xy*=pbr.z*kDet;
    vec3 q0=dFdx(vW),q1=dFdy(vW);vec2 s0=dFdx(vU),s1=dFdy(vU);vec3 qp1=cross(q1,Ng),qp0=cross(Ng,q0);vec3 T=qp1*s0.x+qp0*s1.x,B=qp1*s0.y+qp0*s1.y;float d=max(dot(T,T),dot(B,B));
    if(d>0.){float sc=inversesqrt(d);N=normalize(T*sc*nt.x+B*sc*nt.y+Ng*max(nt.z,.05));}
    float va=dot(fwidth(N),vec3(1.))*.18; ro=min(1.,sqrt(ro*ro+va*va)); }
#endif
#ifdef WET
  ro=mix(max(ro,.6),ro,wetS); if(lum(cAvg)<.06)alb*=mix(2.6,1.,wetS);
#endif
  // --- baked light
  vec3 Ld,Ln; float cl;
#ifdef LM
  Ld=dayW>.001?unlog(lmap(tLD,vL),lR.x):vec3(0.); Ln=nightW>.001?unlog(lmap(tLN,vL),lR.y):vec3(0.); cl=texture(tLC,vL).r; cl=FIX(vec3(cl*cl*lR.z)).x;
#else
  Ld=vD.rgb; Ln=vE; cl=vD.a;
#endif
  vec3 L=Ld*dayTint*dayW+Ln*nightW; if(open>0.)L=mix(L,vec3(1.05,1.,.93)*cl*(.9*dayW+.06)+Ln*nightW,open);
  // --- live sun
  float cS=dot(Ng,sunDir), vis=0.; bool lit=sunE.x>.0005&&open<.99;
#ifdef LEAF
  if(lit)vis=sunVis(vW,Ng*sign(cS),abs(cS));
#else
  if(lit&&cS>0.)vis=sunVis(vW,Ng,cS);
#endif
  vis*=1.-open;
  float NV=sat(dot(N,V));
  vec3 iG=envIrr(Ng); float eG=lum(iG)+1e-4;
#ifdef LEAF
  { vec3 f=envIrr(vec3(Ng.x,abs(Ng.y),Ng.z))*(.45+.55*cl); L=max(mix(L,f,.15),f*.5); } // thin leaves share light between both faces
#endif
#ifndef LITE
  if(kDet>0.&&fL.x>=0.){vec3 r=(envIrr(N)+.02*iG)/(iG*1.02+1e-4); L*=clamp(mix(vec3(lum(r)),r,.5),.35,1.7);}
#endif
  float so=sat(lum(L)/eG*1.1); so=mix(so*so,so,.6)*ao+.02;
  float nS=sat(min(sat(dot(N,sunDir)),cS*3.)); vec3 Ls=sunE*vis*nS;
#ifdef LEAF
  Ls=sunE*vis*(.55*sat(cS)+.25*sat(cS*.5+.5)+(.35+pb2.y)*.7*sat(-cS)); // light glows through thin leaves
#endif
  vec3 col=alb*(1.-me)*(L*ao+Ls*mix(1.,ao,.35));
#ifdef LEAF
  col+=alb*L*pb2.y*.25;
#endif
  if(pbr.w>0.){float f=1.-NV;col+=pbr.w*f*f*f*L*(alb*.6+.12);}
  vec3 R=reflect(-V,N); R=dot(R,Ng)<0.?normalize(R-Ng*dot(R,Ng)*1.02):R;
  vec4 sr=vec4(0.); vec3 F0=mix(vec3(.04),alb,me); vec2 ab=brdf(ro,NV); vec3 Fs=F0*ab.x+ab.y, sp=envSpec(vW,R,ro)*Fs*so;
#if !defined(LITE)&&!defined(LEAF)&&!defined(GLASS)&&!defined(MIRROR)
  { float sk=ssrK*(1.-smoothstep(.28,.50,ro))*smoothstep(.016,.034,max(Fs.r,max(Fs.g,Fs.b)));
  #ifdef WET
    sk*=1.-mirK;
  #endif
    if(sk>.06){ vec2 h=vec2(ign(gl_FragCoord.xy+frameK*5.588238),ign(gl_FragCoord.yx*1.13+17.+frameK*3.7)); float a=ro*ro,ph=6.28318*h.x,ct=sqrt((1.-h.y*.42)/(1.+(a*a-1.)*h.y*.42)),st=sqrt(max(0.,1.-ct*ct)); vec3 T=normalize(cross(abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.),N)),B=cross(N,T); vec3 H=normalize(T*cos(ph)*st+B*sin(ph)*st+N*ct), r2=reflect(-V,H); if(dot(r2,Ng)>.01){ vec4 q=ssr(vW+Ng*.004,r2,h.x,ro); sp=mix(sp,q.rgb*Fs,q.a*sk); sr=vec4(q.rgb,q.a*sk*step(ro,.12)); } } }
#endif
#ifdef WET
  { float w=smoothstep(.72,.42,ro)*wetS; sp=mix(sp,mix(skyH,skyZ,smoothstep(0.,.8,R.y))*(F0*ab.x+ab.y),w*.85); } // open sky in the puddles
  #ifndef LITE
  if(mirK>0.){ vec2 q=vM.xy/vM.w+(N.xz-Ng.xz)*vec2(.05,.12); float ld=ro*5.5,k=ro*.11; vec3 m=vec3(0.); float j=hash12(gl_FragCoord.xy)-.5;
    for(int i=0;i<6;i++){float f=(float(i)+.5+j)/6.-.5; m+=min(textureLod(tMir,q+vec2(f*k*.18,f*k),ld).rgb,vec3(12.));} m/=6.;
    sp=mix(sp,m*(F0*ab.x+ab.y),mirK*wetS*smoothstep(.72,.42,ro)*smoothstep(0.,.03,min(min(q.x,1.-q.x),min(q.y,1.-q.y))+.02)); }
  #endif
#endif
  if(vis>0.){ vec3 H=normalize(V+sunDir);float nh=sat(dot(N,H)),a2=max(ro*ro,.012);a2*=a2;float d=nh*nh*(a2-1.)+1.,D=a2/(PI*d*d),k=(ro+1.)*(ro+1.)*.125; float vg=.25/((NV*(1.-k)+k)*(nS*(1.-k)+k)); sp+=min(D*vg,24.)*nS*sunE*PI*vis*(F0+(1.-F0)*pow(1.-sat(dot(V,H)),5.)); }
  if(pb2.x>0.){float f0=.04*pb2.x,f=f0+(1.-f0)*pow(1.-sat(dot(Ng,V)),5.);vec3 Rc=reflect(-V,Ng);vec3 c=mix(envSpec(vW,Rc,.06)*sat(so*1.4),sr.rgb,sr.a);col=col*(1.-f)+c*f;sp*=1.-f;}
  col+=sp;
  if(emS.x+emS.y>0.){vec3 e=em*(emS.x*nightW+emS.y*dayW);
    e*=mix(vec3(1.),tc.rgb,pb2.w);
    col+=e;}
#ifdef GLASS
  { float f=.04+.96*pow(1.-abs(dot(N,V)),5.); vec3 e=envSpec(vW,R,ro)*1.05; float g=pb2.z;
    if(g>.99){ col=e*f+alb*.004*L; A=f+.05; }
    else if(g>.7){ col=alb*L*.6+e*f; A=.62+f*.3; }
    else { col=alb*(L*.85+envIrr(-Ng)*.25)+e*f; A=.86; } }
#endif
#ifdef MIRROR
  { vec3 e=envSpec(vW,reflect(-V,Ng),.0)*min(1.,so+.35); if(mirK>0.)e=mix(e,textureLod(tMir,vM.xy/vM.w,0.).rgb,mirK); col=e*.9; }
#endif
  if(clay>0.){
    float n=vnoise(vW.xz*.55+vW.y*.3)*2.6+vnoise(vW.xz*2.3+vW.y)*.9, d=distance(vW.xz,wave.xy)+n+vW.y*.35-wave.z, k=smoothstep(-.35,.35,d)*clay;
    float sh=cS>0.?(lit?vis:sunVis(vW,Ng,cS)):0.;
    vec3 cc=vec3(.86,.835,.80)*(vec3(.58,.62,.70)*(.22+.78*cl)*(.74+.26*Ng.y)+vec3(1.34,1.16,.94)*sat(dot(Ng,sunDir))*sh*.95);
#ifdef GLASS
    A=mix(A,.10,k);
#endif
    vec3 glow=vec3(1.,.55,.22)*smoothstep(.7,0.,abs(d))*.55*clay*step(.01,wave.z);
    col=mix(col,cc,k)+glow*(1.-k*.5);
  }
#ifdef GLASS
  o=vec4(min(pb2.z>.99?col:col*A,60.),A);
#else
  o=vec4(min(max(col,0.),60.),A);
#endif
}`;

export const DEPTH_VS = /* glsl */`${COMMON}
uniform mat4 viewMatrix, projectionMatrix;
#ifdef MASK
in vec2 uv; out vec3 vT;
#endif
${ANIM}${PART}
void main(){vec3 n=vec3(0.),w=place(n);
#ifdef MASK
  vec4 u=part(2);vT=vec3(u.xy+uv*u.zw,part(4).w);
#endif
  bool on=build(w);gl_Position=on?projectionMatrix*viewMatrix*vec4(w,1.):vec4(2.,2.,2.,1.);}`;
export const DEPTH_FS = `precision highp float;precision highp sampler2DArray;layout(location=0) out vec4 o;
#ifdef MASK
in vec3 vT;uniform sampler2DArray tCol;
#endif
void main(){
#ifdef MASK
  if(vT.z>=0.&&texture(tCol,vT).a<.5)discard;
#endif
  o=vec4(1.);}`;

export const SKY_VS = /* glsl */`precision highp float;in vec3 position;uniform mat4 invVP;uniform vec3 cameraPosition;out vec3 vR;void main(){vec4 p=invVP*vec4(position.xy,1.,1.);vR=p.xyz/p.w-cameraPosition;gl_Position=vec4(position.xy,1.,1.);}`;
export const SKY_FS = /* glsl */`${COMMON}
in vec3 vR; layout(location=0) out vec4 o; uniform vec3 zen,mid,hor,glowC,cloudA,cloudB,sunDir; uniform float stars,time,moon,cov,sunK; uniform float panoK; uniform sampler2D tPD,tPN; uniform vec3 panoR; 
void main(){
  vec3 d=normalize(vR); float h=d.y;
  float t=sat(h*1.0); vec3 c=mix(hor,mid,smoothstep(-.02,.28,h)); c=mix(c,zen,smoothstep(.18,.85,h));
  float sd=dot(normalize(vec3(d.x,max(d.y,0.)*.6,d.z)),normalize(vec3(sunDir.x,.08,sunDir.z)));
  c+=glowC*(pow(sat(sd*.5+.5),6.)*exp(-max(h,0.)*4.2));
  c+=sunK*vec3(1.,.86,.62)*(smoothstep(.99955,.9998,dot(d,sunDir))*30.+pow(sat(dot(d,sunDir)),90.)*.55+pow(sat(dot(d,sunDir)),9.)*.10);
  if(h>.0){
    vec2 p=d.xz/(h+.12); float n=fbm(p*.75+vec2(time*.004,0.)),n2=fbm(p*2.1+vec2(time*.006,3.)); float f=smoothstep(cov,cov+.34,n*.72+n2*.36); float m=f*smoothstep(.0,.16,h);
    float li=sat(.55+2.6*(n-fbm(p*.75+sunDir.xz*.22+vec2(time*.004,0.)))+.4*(n-n2)); c=mix(c,mix(cloudA,cloudB,li),m*.82);
    if(stars>.001){vec3 q=d*170.;vec3 ip=floor(q);float r=fract(sin(dot(ip,vec3(12.98,78.23,37.72)))*43758.5);vec3 f3=fract(q)-.5;float s=step(.9925,r)*smoothstep(.34,.0,length(f3))*(.6+.4*sin(time*(2.+r*5.)+r*90.));c+=stars*s*vec3(.9,.95,1.1)*(1.-m)*smoothstep(.02,.25,h)*(.4+1.6*fract(r*91.));}
    if(moon>.001){vec3 md=normalize(vec3(-.52,.50,-.62));float a=dot(d,md);float dk=smoothstep(.99977,.99985,a);vec3 bx=normalize(cross(md,vec3(0,1,0)));vec2 uvm=vec2(dot(d,bx),dot(d,cross(bx,md)))*90.;c=mix(c,vec3(1.05,1.02,.92)*(.72+.35*fbm(uvm+3.)),dk*moon);c+=moon*vec3(.55,.65,.9)*(pow(sat(a),900.)*.35+pow(sat(a),60.)*.035);}
  } else c=mix(hor*.35,hor,smoothstep(-.25,0.,h));
  if(panoK>0.){vec2 u=vec2(EQUI2,asin(clamp(d.y,-1.,1.))/PI+.5);vec3 a=textureLod(tPD,u,0.).rgb,b=textureLod(tPN,u,0.).rgb;c=mix(c,a*a*panoR.x*panoR.z+b*b*panoR.y*(1.-panoR.z),panoK);}
  o=vec4(c,1.);
}`;
