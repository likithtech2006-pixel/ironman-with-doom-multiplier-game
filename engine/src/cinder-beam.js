// LEFT hand: the emerald beam, green with envy. A turbulent white-hot core inside a streaming plasma sheath, focusing rings and
// a flare at the palm, lightning that crawls along it and jumps between drones, and a violent cutting point.
// Everything is created once; sparks live on the graphics card and are only written when they are born.
import * as T from 'three';
// Adapted from beam.js in the supplied playcinderglass archive.
import {V,damp,makeRandom} from './cinder.js';
import {kit,NOISE} from './cinder-parts.js';

const SPARKS = 2000, ARCS = 14, NOVAS = 3, WIRES = 3;
const PREMULTIPLIED = {transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor};
const ADD = {transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending};

/** The beam's thickness in metres at s metres from the palm; it never gets thinner than a few pixels far away. */
const THICK = /* glsl */`
float thick(float s,float depth,float power){return max(.105*mix(.42,1.,smoothstep(0.,.9,s)),depth*.0037)*(.35+.65*power);}`;

export function createBeam(ctx) {
  const {scene, hero} = ctx, {rand, range} = makeRandom('beam');
  const from = {value: V()}, to = {value: V(0, 0, -1)}, t = {value: 0}, power = {value: 0}, shared = {from, to, t, power};
  // While it fires the eye closes down (game.js multiplies the exposure by `dim`), so the city falls into shadow and the beam is the
  // light in the scene. Everything of the beam's own is raised by the same amount, so only the rest of the world gets darker.
  const gain = {value: 1}, glare = {value: 0};
  const add = (geometry, material, order) => {
    material.uniforms.gain = gain;
    material.fragmentShader = 'uniform float gain;' + material.fragmentShader.replace(/}\s*$/, 'gl_FragColor.rgb*=gain;}');
    const m = new T.Mesh(geometry, material);
    m.frustumCulled = false; m.renderOrder = order; m.visible = false; scene.add(m); return m;
  };
  const instanced = (geometry, count, attributes) => {
    const g = new T.InstancedBufferGeometry().copy(geometry);
    g.instanceCount = count;
    for (const [name, data, n] of attributes) g.setAttribute(name, new T.InstancedBufferAttribute(data, n).setUsage(T.DynamicDrawUsage));
    return g;
  };

  // ======== the beam: one ribbon that always faces the lens ========
  const body = add(new T.PlaneGeometry(1, 1, 90, 1), new T.ShaderMaterial({
    ...PREMULTIPLIED, uniforms: shared,
    vertexShader: `uniform vec3 from,to;uniform float t,power;varying float x,s,r,left,near;${THICK}
void main(){
  float k=position.x+.5;k=k*k*.6+k*.4;                                    // more detail near the hand
  vec3 axis=to-from;float len=length(axis);axis/=len;s=k*len;left=len-s;
  vec3 p=from+axis*s,side=normalize(cross(axis,cameraPosition-p));
  float depth=-(viewMatrix*vec4(p,1.)).z;r=thick(s,depth,power);
  p+=side*(sin(s*1.7-t*31.)*.5+sin(s*4.1-t*47.)*.3)*r*.35*smoothstep(0.,2.,s)*smoothstep(0.,2.,left);
  x=position.y*2.*9.;p+=side*x*r;near=smoothstep(.4,1.4,depth);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
    fragmentShader: `varying float x,s,r,left,near;uniform float t,power;${NOISE}
void main(){
  float a=abs(x),run=s*1.1-t*30.;
  float n=fbm2(vec2(x*.55+3.,run)),fine=fbm2(vec2(x*1.5+11.,s*.55-t*19.)),wisp=fbm2(vec2(x*.42+sin(s*.8-t*9.)*.5+23.,s*.75-t*15.));
  float pulse=pow(.5+.5*sin(s*.95-t*36.),5.);                             // slugs of energy racing down it
  float edge=.20+.42*n+.38*pulse;
  float core=smoothstep(edge,edge*.35,a);
  float w=2.0+1.8*n+.6*pulse,tube=smoothstep(w,w*.45,a);                 // the coloured body: a solid, ragged-edged jet
  float veins=pow(1.-abs(fine-.5)*2.,5.);
  float licks=smoothstep(.48,.74,wisp)*exp(-a*a*.06)*smoothstep(.1,1.2,s);
  float haze=exp(-a*.55)*.30*smoothstep(9.,5.,a);
  float ends=smoothstep(-.02,.1,s);
  vec3 c=mix(vec3(0,1.15,.072),vec3(0,1.75,.279),clamp(veins*.9+smoothstep(1.7,.4,a)*.5,0.,1.))*tube;
  c+=vec3(0,.95,.099)*licks*(1.-tube*.7)+vec3(0,.42,.045)*haze;
  c=mix(c,vec3(.85,2.7,1.24)*(1.+.5*pulse),core);
  float cover=clamp(core+tube+licks*.75+haze*1.5,0.,1.);
  gl_FragColor=vec4(c,cover*.96)*ends*near*power;
}`,
  }), 10);

  // ======== filaments wound round it ========
  const wires = add(instanced(new T.PlaneGeometry(1, 1, 220, 1), WIRES, [['id', Float32Array.from({length: WIRES}, (_, i) => i), 1]]), new T.ShaderMaterial({
    ...ADD, uniforms: shared,
    vertexShader: `attribute float id;uniform vec3 from,to;uniform float t,power;varying float y,a;${THICK}${NOISE}
void main(){
  float k=position.x+.5;vec3 axis=to-from;float len=length(axis);axis/=len;float s=k*min(len,26.);
  vec3 u=normalize(cross(axis,vec3(0,.02,.45))),w=cross(u,axis),p=from+axis*s;
  float depth=-(viewMatrix*vec4(p,1.)).z,r=thick(s,depth,power);
  float g=id*1.571+s*(mod(id,2.)<.5?1.9:-2.6)-t*(11.+id*3.),wob=noise2(vec2(s*1.3-t*14.,id*9.));
  float R=r*(1.5+2.3*wob)*smoothstep(0.,.7,s)+.02;
  p+=(u*cos(g)+w*sin(g))*R;
  vec3 side=normalize(cross(axis,cameraPosition-p));
  y=position.y*2.;p+=side*y*max(.012,depth*.0016);
  a=smoothstep(.25,.75,noise2(vec2(s*.7-t*20.,id*5.)))*smoothstep(0.,.5,s)*smoothstep(1.,.75,k);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
    fragmentShader: 'varying float y,a;uniform float power;void main(){float g=smoothstep(1.,.0,abs(y));gl_FragColor=vec4(vec3(.05,1.7,.355)*g*a*power,1.);}',
  }), 8);

  // ======== lightning: jagged strips that jump to a new shape 24 times a second ========
  const arcFrom = new Float32Array(ARCS * 4), arcTo = new Float32Array(ARCS * 4); // w: seed, strength
  const arcGeometry = instanced(new T.PlaneGeometry(1, 1, 40, 1), ARCS, [['aFrom', arcFrom, 4], ['aTo', arcTo, 4]]);
  const arcs = add(arcGeometry, new T.ShaderMaterial({
    ...ADD, uniforms: {t},
    vertexShader: `attribute vec4 aFrom,aTo;uniform float t;varying float y,a;
float h(float n){return fract(sin(n*91.345+aFrom.w*47.13)*43758.5)-.5;}
float jag(float k,float n,float q){float i=floor(k*n);return mix(h(i+q),h(i+1.+q),fract(k*n));}
void main(){
  float k=position.x+.5,beat=floor(t*24.+aFrom.w)*13.7;vec3 d=aTo.xyz-aFrom.xyz;float len=length(d)+1e-4;d/=len;
  vec3 u=normalize(cross(d,vec3(.02,.1,.457))),w=cross(u,d),p=mix(aFrom.xyz,aTo.xyz,k);
  float env=pow(sin(clamp(k,0.,1.)*3.1416),.6)*len;
  p+=(u*(jag(k,6.,beat)*.34+jag(k,17.,beat+50.)*.13+jag(k,40.,beat+90.)*.05)+w*(jag(k,5.,beat+20.)*.34+jag(k,19.,beat+70.)*.12))*env;
  float depth=-(viewMatrix*vec4(p,1.)).z;vec3 side=normalize(cross(d,cameraPosition-p));
  y=position.y*2.;p+=side*y*max(.035,depth*.0042);
  a=aTo.w*(.45+.9*fract(sin(beat+aFrom.w)*917.3));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
    fragmentShader: 'varying float y,a;void main(){float q=abs(y);gl_FragColor=vec4((vec3(.5,2.5,.94)*smoothstep(.30,.08,q)+vec3(0,.8,.09)*pow(1.-q,2.))*a,1.);}',
  }), 8);

  // ======== the palm: focusing rings and a flare ========
  const rings = add(instanced(new T.PlaneGeometry(2, 2), 3, [['id', Float32Array.of(0, 1, 2), 1]]), new T.ShaderMaterial({
    ...ADD, uniforms: shared,
    vertexShader: `attribute float id;uniform vec3 from,to;uniform float t,power;varying vec2 q;varying float i;
void main(){
  i=id;q=position.xy;vec3 d=normalize(to-from),u=normalize(cross(d,vec3(0,.02,.45))),w=cross(u,d);
  float size=(id<.5?.15:id<1.5?.25:.18)*(1.+.06*sin(t*40.+id*2.))*power,out_=(id<.5?.08:id<1.5?.26:.50);
  vec3 p=from+d*out_+(u*q.x+w*q.y)*size;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
    fragmentShader: `varying vec2 q;varying float i;uniform float t,power;
void main(){
  float a=atan(q.y,q.x)+t*(i<.5?7.:i<1.5?-4.5:9.),seg=6.2832/6.,m=mod(a,seg)-seg*.5;
  float r=length(q)*mix(1.,cos(m)/cos(seg*.5),.8);                        // a six-sided ring
  float line=smoothstep(.10,.0,abs(r-.82)),fill=smoothstep(.45,.82,r)*step(r,.82)*.16,gap=smoothstep(.06,.14,abs(fract(a*.4775+i*.3)-.5));
  gl_FragColor=vec4(vec3(.25,2,.673)*(line*gap+fill)*power,1.);
}`,
  }), 8);
  const flareShader = fragment => ({
    vertexShader: `uniform vec3 at;uniform float size,pull;varying vec2 q;
void main(){q=position.xy;vec4 p=viewMatrix*vec4(at,1.);p.xyz-=normalize(p.xyz)*pull;p.xy+=q*size;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec2 q;uniform float t,power,age;${NOISE}
void main(){float r=length(q),g=atan(q.y,q.x);${fragment}}`,
  });
  const quad = new T.PlaneGeometry(2, 2);
  const muzzle = add(quad, new T.ShaderMaterial({
    ...ADD, uniforms: {t, power, age: {value: 0}, at: {value: V()}, size: {value: .95}, pull: {value: .12}},
    ...flareShader(`
  float spike=pow(noise2(vec2(g*5.1+sin(g)*2.,floor(t*30.)*3.7)),5.)*exp(-r*5.)*3.2;
  float flat_=exp(-abs(q.y)*85.)*exp(-abs(q.x)*3.4)*1.7;
  gl_FragColor=vec4((vec3(.75,1.05,.712)*exp(-r*r*620.)*1.2+vec3(0,.75,.108)*(exp(-r*10.)*.5+spike*.8+flat_*.8))*smoothstep(1.,.6,r)*power,1.);`),
  }), 9);

  // ======== the cutting point ========
  const burn = add(quad, new T.ShaderMaterial({
    ...PREMULTIPLIED, uniforms: {t, power, age: {value: 0}, at: {value: V()}, size: {value: 4.6}, pull: {value: 1.3}},
    ...flareShader(`
  float beat=floor(t*30.);
  float ray=pow(noise2(vec2(g*4.3+sin(g*2.)*1.5+beat*5.3,beat)),4.)*2.2+pow(noise2(vec2(g*11.+beat*2.1,beat*1.7)),7.)*5.;
  float spikes=ray*exp(-r*3.6)*(1.-smoothstep(.7,1.,r));
  float boil=fbm2(q*4.2+vec2(sin(g*3.)*.3,-t*6.)),rim=.08+.20*boil+.05*sin(t*44.);
  float k1=fract(t*3.1),k2=fract(t*3.1+.5);
  float waves=exp(-abs(r-k1*.9)*30.)*(1.-k1)*(1.-k1)+exp(-abs(r-k2*.9)*30.)*(1.-k2)*(1.-k2);
  waves*=smoothstep(.25,.7,noise2(vec2(g*2.5+3.,t*7.)));
  float fire=smoothstep(.30,.75,boil+.42-r*1.15)*smoothstep(.9,.3,r),halo=exp(-r*3.6)*smoothstep(1.,.6,r);
  vec3 c=mix(vec3(0,.62,.045),vec3(.04,1.75,.442),fire*fire)*fire*.85+vec3(.02,1.3,.21)*spikes*.9+vec3(.03,1,.191)*waves*.8+vec3(.01,.5,.062)*halo;
  gl_FragColor=vec4(c,clamp(fire*.9+halo*.5,0.,1.)*.85)*power;`),
  }), 8);

  // ======== the machine being cut: black against the glare, lit round its edges, its shell splitting open ========
  const prey = (() => {
    const k = kit(), m = new T.ShaderMaterial({
      transparent: true, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: {t, power, harm: {value: 0}, hit: {value: V()}},
      vertexShader: 'varying vec3 n,w,o;void main(){o=position;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;n=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `varying vec3 n,w,o;uniform float t,power,harm;uniform vec3 hit;${NOISE}
void main(){
  vec3 v=normalize(cameraPosition-w);float rim=pow(1.-abs(dot(normalize(n),v)),2.2),d=distance(w,hit);
  float crack=pow(1.-abs(fbm2(o.xz*2.6+o.y*3.1+5.)-.5)*2.,14.),open=smoothstep(0.,.25,harm*3.4-d*.8);
  float melt=smoothstep(.95,.15,d+fbm2(o.xy*4.+t*3.)*.6);
  vec3 c=vec3(.012,.03,.011)+vec3(.02,1.4,.286)*rim*1.2+vec3(.5,2.6,1.03)*crack*open*1.3+mix(vec3(1.9,.55,.10),vec3(1.3,2.5,1.45),melt)*melt*melt*1.2;
  gl_FragColor=vec4(c,smoothstep(0.,.3,power));
}`,
    });
    k.add(new T.OctahedronGeometry(.62, 0).scale(1, .5, 1.25), m).add(new T.SphereGeometry(.17, 12, 8), m, 0, 0, .72);
    for (const x of [-1, 1]) k.add(new T.BoxGeometry(1.3, .06, .3), m, x * .9, .08).add(new T.TorusGeometry(.42, .05, 6, 18).rotateX(Math.PI / 2), m, x * 1.55, .08);
    const mesh = add(k.geometries()[0][0], m, 9);
    return mesh;
  })();
  // where the beam bites: a small white point and a fan of molten spray thrown back along it
  const bite = add(quad, new T.ShaderMaterial({
    ...ADD, uniforms: {t, power, age: {value: 0}, at: {value: V()}, size: {value: 1.7}, pull: {value: .5}},
    ...flareShader(`
  float beat=floor(t*30.),ray=pow(noise2(vec2(g*6.3+sin(g*2.)*1.5+beat*5.3,beat)),5.)*4.;
  gl_FragColor=vec4((vec3(.9,2,1.08)*exp(-r*r*130.)*1.3+vec3(.04,1.5,.293)*(ray*exp(-r*4.)*.8+exp(-r*8.)*.35))*smoothstep(1.,.6,r)*power,1.);`),
  }), 11);

  // ======== a drone bursting: a shell of cyan light thrown outwards ========
  const novas = Array.from({length: NOVAS}, () => {
    const uniforms = {t, power: {value: 1}, age: {value: 1}, at: {value: V()}, size: {value: 7}, pull: {value: 1.5}};
    return {uniforms, mesh: add(quad, new T.ShaderMaterial({
      ...ADD, uniforms, ...flareShader(`
  float e=1.-pow(1.-age,3.),R=e*.86,n=fbm2(vec2(g*2.6+at0,age*2.));
  float shell=exp(-abs(r-R*(.88+.2*n))*mix(38.,20.,age))+smoothstep(R,R*.55,r)*smoothstep(0.,R,r)*.10;
  float web=pow(1.-abs(noise2(vec2(g*7.,r*9.-age*7.))-.5)*2.,9.)*smoothstep(R*1.02,R*.4,r)*.9;
  float flash=exp(-r*r*mix(24.,90.,age))*pow(1.-age,4.)*1.2;
  float f=(1.-age)*(1.-age);
  gl_FragColor=vec4((vec3(.1,1.6,.417)*(shell+web)*f+vec3(.15,1,.323)*flash)*smoothstep(1.,.85,r),1.);`.replace('at0', '1.7')),
    }), 9)};
  });
  let nextNova = 0;

  // ======== the air it lights up: a wide, smoky ball of blue and violet round the target ========
  const air = add(quad, new T.ShaderMaterial({
    ...ADD, uniforms: {t, power, age: {value: 0}, at: {value: V()}, size: {value: 15}, pull: {value: 5}},
    ...flareShader(`
  float n=fbm2(q*2.6+vec2(t*.5,-t*.8)),m=fbm2(q*5.5-vec2(t*.9,t*.4)+9.);
  float shafts=.55+.9*noise2(vec2(g*3.2+sin(g*2.)*1.3,t*2.4))*smoothstep(.04,.3,r);
  float ball=exp(-r*r*9.)*(.35+1.1*n)*shafts+exp(-r*2.6)*.16;
  vec3 c=mix(vec3(.02,.95,.142),vec3(.26,.95,.136),smoothstep(.08,.55,r+(m-.5)*.4));
  gl_FragColor=vec4(c*ball*smoothstep(1.,.45,r)*.30*power,1.);`),
  }), 7);

  // ======== sparks: written once when born, then flown by the vertex shader ========
  const born = new Float32Array(SPARKS * 4).fill(-99), speed = new Float32Array(SPARKS * 4), look = new Float32Array(SPARKS * 2); // pos+birth, velocity+life, size+tint
  const sparkGeometry = instanced(new T.PlaneGeometry(1, 1), SPARKS, [['born', born, 4], ['speed', speed, 4], ['look', look, 2]]);
  const sparks = add(sparkGeometry, new T.ShaderMaterial({
    ...ADD, uniforms: {t},
    vertexShader: `attribute vec4 born,speed;attribute vec2 look;uniform float t;varying vec2 q;varying vec3 c;varying float len;
void main(){
  float age=t-born.w,k=age/max(.01,speed.w);
  if(k<0.||k>1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float air=step(1.5,look.y),violet=look.y-air*2.,drag=mix(2.6,3.4,air),e=(1.-exp(-drag*age))/drag;vec3 p=born.xyz+speed.xyz*e;p.y-=mix(7.*age*age,-.25*age,air);p+=air*vec3(sin(age*2.1+born.x*9.),cos(age*1.7+born.y*7.),sin(age*1.3+born.z*5.))*.35*min(1.,age);vec3 v=speed.xyz*exp(-drag*age);v.y-=14.*age*(1.-air);
  float hit=step(p.y,.04);p.y=max(p.y,.04);v.y*=1.-hit;
  vec4 m=viewMatrix*vec4(p,1.);vec3 vv=(viewMatrix*vec4(v,0.)).xyz*.030;float depth=max(.1,-m.z),w=max(look.x,depth*mix(.0015,.0019,air));
  float l=length(vv.xy);vec2 axis=l>1e-4?vv.xy/l:vec2(1.,0.);len=min(l,1.6)/w;
  q=vec2(position.x*(len+2.)-len*.5,position.y*2.);m.xy+=axis*q.x*w+vec2(-axis.y,axis.x)*q.y*w;
  c=mix(mix(vec3(2.2,5.4,2.84),vec3(.08,3.2,.568),smoothstep(0.,.35,k)),vec3(1.3,4.2,.68),violet*mix(smoothstep(.2,.7,k),.85,air))*pow(1.-k,1.2)*smoothstep(.5,1.6,depth);
  c*=.7+.6*fract(sin(floor(t*40.)+born.w*77.)*437.5);
  gl_Position=projectionMatrix*m;
}`,
    fragmentShader: `varying vec2 q;varying vec3 c;varying float len;
void main(){float x=clamp(q.x,-len,0.),d=length(q-vec2(x,0.));if(d>1.)discard;gl_FragColor=vec4(c*smoothstep(1.,.1,d)*mix(1.,.1,-x/(len+.01)*step(.5,len)),1.);}`,
  }), 12);
  let nextSpark = 0, firstDirty = -1, dirty = 0;
  function spark(at, vx, vy, vz, life, size, tint) {
    const i = nextSpark++ % SPARKS, j = i * 4;
    born[j] = at.x; born[j + 1] = at.y; born[j + 2] = at.z; born[j + 3] = ctx.time;
    speed[j] = vx; speed[j + 1] = vy; speed[j + 2] = vz; speed[j + 3] = life;
    look[i * 2] = size; look[i * 2 + 1] = tint;
    if (firstDirty < 0) firstDirty = i;
    dirty++;
  }
  function flushSparks() {
    if (!dirty) return;
    for (const name of ['born', 'speed', 'look']) {
      const q = sparkGeometry.attributes[name], n = q.itemSize;
      q.clearUpdateRanges();
      if (firstDirty + dirty <= SPARKS) q.addUpdateRange(firstDirty * n, dirty * n); // wrapped round: send it all
      q.needsUpdate = true;
    }
    firstDirty = -1; dirty = 0;
  }

  // ======== lights: at the palm, half way over the road, and at the target. Always in the scene, at 0 ========
  const palmLight = new T.PointLight(0x1a8a3e, 0, 14, 1.9), roadLight = new T.PointLight(0x1c8a40, 0, 34, 1.7), hitLight = new T.PointLight(0x1f8a3c, 0, 85, 1.45);
  scene.add(palmLight, roadLight, hitLight);

  // ======== the rest of the picture gives way to it ========
  const hand = from.value, end = to.value, dir = V(), a = V(), b = V(), across = V(), above = V(), haze = new T.Color(), HAZE_BLUE = new T.Color(.05,.24,.076);
  let reach = 0, burst = 0, carry = 0;
  const parts = [body, wires, arcs, rings, muzzle, burn, bite, air];

  function setArc(i, p, q, strength) {
    const j = i * 4;
    arcFrom[j] = p.x; arcFrom[j + 1] = p.y; arcFrom[j + 2] = p.z; arcFrom[j + 3] = i * 3.1 + 1;
    arcTo[j] = q.x; arcTo[j + 1] = q.y; arcTo[j + 2] = q.z; arcTo[j + 3] = strength;
  }
  function updateArcs(length) {
    const step = Math.floor(ctx.time * 24);
    for (let i = 0; i < 6; i++) { // crawling over the beam, mostly near the hand
      const h = n => { const x = Math.sin((step + i * 17) * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
      const s = i < 2 ? h(1) * 1.6 : 1.5 + h(1) * Math.min(14, length * .5), l = (i < 3 ? .5 : 1.4) * (.6 + h(2)), k = h(3) * 6.283, out = (i < 3 ? .12 : .3) * (.5 + h(4));
      a.copy(hand).addScaledVector(dir, Math.min(s, length)); b.copy(hand).addScaledVector(dir, Math.min(s + l, length)).addScaledVector(across, Math.cos(k) * out).addScaledVector(above, Math.sin(k) * out);
      setArc(i, a, b, h(5) < .7 ? power.value * .6 : 0);
    }
    let n = 6; // leaping to the drones beside the one being cut
    if (ctx.aimTarget) for (const d of ctx.drones) {
      if (n >= 10) break;
      if (d.alive && d !== ctx.aimTarget && d.g.position.distanceToSquared(end) < 108 && ctx.clearPath(end,d.g.position)) setArc(n++, end, d.g.position, power.value);
    }
    for (; n < ARCS; n++) { // and thrown off into the air
      const k = (n * 2.4 + step * 1.37) % 6.283, l = 1.2 + ((step * 7 + n * 3) % 5) * .42;
      a.copy(end).addScaledVector(across, Math.cos(k) * l).addScaledVector(above, Math.sin(k) * l).addScaledVector(dir, -l * .5);
      setArc(n, end, a, n % 2 === step % 2 ? power.value * .7 : 0);
    }
    arcGeometry.attributes.aFrom.needsUpdate = arcGeometry.attributes.aTo.needsUpdate = true;
  }
  /** The drone under the beam gives way. */
  function shatter(at) {
    const n = novas[nextNova++ % NOVAS];
    n.uniforms.at.value.copy(at); n.uniforms.age.value = 0; n.mesh.visible = true;
    for (let i = 0; i < 190; i++) {
      a.set(range(-1, 1), range(-1, 1), range(-1, 1)).normalize().multiplyScalar(range(6, 34));
      spark(at, a.x, a.y + 2, a.z, range(.5, 1.5), range(.018, .05), (rand() < .35 ? 1 : 0) + (i % 2) * 2);
    }
    burst = 1;
  }

  return {
    shatter,
    clear(){
      reach=burst=carry=power.value=glare.value=0;
      this.dim=gain.value=1;
      for(const part of [...parts,prey,sparks,...novas.map(n=>n.mesh)])part.visible=false;
      palmLight.intensity=roadLight.intensity=hitLight.intensity=0;
    },
    /** True while the beam is out this frame. */
    firing: false,
    /** What game.js multiplies the exposure by. */
    dim: 1,
    update(dt) {
      const p = ctx.player, on = this.firing = p.beam && p.beamW > .35;
      t.value = ctx.time;
      if (on && !reach) ctx.shake(.3);
      power.value = on ? damp(power.value, 1, 22, dt) : damp(power.value, 0, 32, dt);
      const lit = power.value > .02;
      glare.value = damp(glare.value, on ? 1 : 0, on ? 13 : 5, dt); if (glare.value < .002) glare.value = 0;
      this.dim = 1 - .46 * glare.value; gain.value = 1 / this.dim; haze.copy(HAZE_BLUE).multiplyScalar(gain.value);
      for (const q of parts) q.visible = lit;
      sparks.visible = true;
      for (const n of novas) if (n.mesh.visible) { n.uniforms.age.value += dt / .55; if (n.uniforms.age.value >= 1) n.mesh.visible = false; }
      burst = Math.max(0, burst - dt * 5);
      const flicker = .86 + .14 * Math.sin(ctx.time * 61) * Math.sin(ctx.time * 37);
      if (on) {                                                                 // once he lets go it dies where it was, it does not follow his hand down
        hero.sockets.handL.getWorldPosition(hand);
        dir.copy(ctx.aim).sub(hand);               // it bites into the belly
        const prize = ctx.aimTarget, full = Math.max(.01,dir.length()); // stops on its shell, not in its middle
        dir.normalize();
        reach = Math.min(full, reach + dt * 490);                               // it leaps out, it does not just appear
        const length = Math.min(full, Math.max(1, reach)), there = ctx.contactPoint && reach >= full;
        for(const tip of [burn,bite,air])tip.visible=!!there;
        end.copy(hand).addScaledVector(dir, length);
        across.set(-dir.z, 0, dir.x).normalize(); above.crossVectors(across, dir);
        muzzle.material.uniforms.at.value.copy(hand).addScaledVector(dir, .07);
        burn.material.uniforms.at.value.copy(end).addScaledVector(dir, 1.2); bite.material.uniforms.at.value.copy(end); air.material.uniforms.at.value.copy(end);
        if (prize && there) {                                                    // it is shoved back and shakes itself apart
          prize.heave = damp(prize.heave || 0, 1, 9, dt);                      // thrown up on end, belly to the beam (game.js tilts it)
          const g = prize.g;
          g.position.addScaledVector(dir, dt * 2);
          prey.position.copy(g.position); prey.quaternion.copy(g.quaternion); prey.scale.copy(g.scale).multiplyScalar(1.03);
          prey.material.uniforms.harm.value = 1 - prize.hp; prey.material.uniforms.hit.value.copy(end);
        }
        prey.visible = !!prize && there;
        updateArcs(length);
        palmLight.position.copy(hand).addScaledVector(dir, .55).addScaledVector(above, .3).addScaledVector(across, -.5);
        roadLight.position.copy(hand).addScaledVector(dir, length * .55);
        hitLight.position.copy(end).addScaledVector(dir, -1.6);
        if (there) {
          ctx.shake(.053);
          carry += dt * 170;
          for (; carry > 1; carry--) {                                        // metal thrown back towards him and out to the sides
            const k = rand() * 6.283, wide = range(2, 22), back = range(-4, 20);
            spark(end, across.x * Math.cos(k) * wide + above.x * Math.sin(k) * wide - dir.x * back, above.y * Math.sin(k) * wide - dir.y * back + 2, across.z * Math.cos(k) * wide + above.z * Math.sin(k) * wide - dir.z * back, range(.3, 1.1), range(.02, .055), rand() < .25 ? 1 : 0);
          }
          for (let i = 0; i < 6; i++) if (rand() < dt * 60) {                   // ionised dust that hangs round the target
            a.set(range(-1, 1), range(-1, 1), range(-1, 1)).normalize().multiplyScalar(range(3, 30));
            spark(end, a.x, a.y, a.z, range(1, 2.4), range(.02, .06), rand() < .4 ? 3 : 2);
          }
          ctx.cut(dt,dir);
        }
        for (let i = 0; i < 2; i++) if (rand() < dt * 45) {            // grit blown off the palm and shed by the beam
          const s = i ? range(.5, Math.min(16, length)) : .1, k = rand() * 6.283, wide = range(.6, 3.4);
          spark(a.copy(hand).addScaledVector(dir, s), across.x * Math.cos(k) * wide + dir.x * 7, above.y * Math.sin(k) * wide + 1, across.z * Math.cos(k) * wide + dir.z * 7, range(.3, .8), range(.006, .014), 0);
        }
      }
      if (!on) { reach = 0; prey.visible = false; }
      const w = lit ? power.value * flicker : 0;
      palmLight.intensity = 22 * w * gain.value; roadLight.intensity = 130 * w * gain.value; hitLight.intensity = (520 * w + burst * 420) * gain.value;
      flushSparks();
    },
  };
}
