import {sealData} from './ward-seal.js'
import * as T from 'three'
export const wardSeconds=5
const globe=new T.SphereGeometry(2.15,48,32)
// A single interleaved draw for the raised star and its obsidian splinters.
const bytes=Uint8Array.from(atob(sealData),c=>c.charCodeAt(0))
const buffer=new T.InterleavedBuffer(new Float32Array(bytes.buffer),6)
const emblem=new T.BufferGeometry()
emblem.setAttribute('position',new T.InterleavedBufferAttribute(buffer,3,0))
emblem.setAttribute('color',new T.InterleavedBufferAttribute(buffer,3,3))
export function ward(parent,localPilot=false){
 const uniforms={clock:{value:0},strength:{value:0},pulse:{value:0},contact:{value:new T.Vector3(0,0,-1)}}
 const shell=new T.Mesh(globe,new T.ShaderMaterial({
   transparent:true,depthWrite:false,uniforms,
   vertexShader:`
   varying vec3 p;
   varying float edge;
   void main(){
     p=normal;
     vec4 v=modelViewMatrix*vec4(position,1.);
     edge=1.-abs(dot(normalMatrix*normal,normalize(v.xyz))/length(normalMatrix*normal));
     gl_Position=projectionMatrix*v;
   }`,
   fragmentShader:`
   varying vec3 p;
   varying float edge;
   uniform float clock,strength,pulse;
   uniform vec3 contact;
   float field(vec3 v){
     return dot(sin(v*1.3+sin(v.zxy*2.1)),cos(v.yzx*1.85))*0.33;
   }
   void main(){
     vec3 q=normalize(p);
     float t=clock*.86;
     float d=field(q*3.2+t*.48);
     float smoke=field(q*5.+d*1.6-t*.4);
     float veins=abs(field(q*3.7+t*.22)+.22*smoke+.062*field(q*23.-t)+.028*field(q*49.+t));
     float arc=.007/(.004+veins);
     float rim=pow(max(edge,0.),2.2);
     float ring=abs(distance(q,contact)-(1.-pulse)*1.55);
     float surge=pulse*(.022/(ring+.008));
     // Turbulent black bands trail the moving green filaments.
     float vortex=sin(16.*q.y+8.*smoke+4.*d-t*2.);
     float ash=smoothstep(.42,.94,vortex)*smoothstep(.1,.62,abs(d));
     vec3 ink=mix(vec3(.002,.003,.008),vec3(.006,.18,.092),smoothstep(-.1,.6,smoke));
     vec3 color=ink*(1.-ash)+vec3(.11,1.75,.74)*(arc+rim*.8+surge)+vec3(.6,1.,.8)*pow(arc,3.);
     float opacity=.085+.52*ash+.38*smoothstep(.04,.54,-smoke)+arc+rim+surge;
     gl_FragColor=vec4(color,clamp(opacity,0.,1.)*strength);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`
 }))
 shell.visible=false;shell.renderOrder=4;parent.add(shell)
 const star=new T.Mesh(emblem,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false}))
 shell.add(star);star.renderOrder=5
 function draw(t,open,aiming=0){
   shell.visible=open>.02
   // Keep the pilot's sightline clear while firing. Radius and hit tests stay full size.
   const strength=localPilot?open*(1-.5*aiming):open
   uniforms.clock.value=t;uniforms.strength.value=strength
   uniforms.pulse.value=Math.max(0,1-(t-hitTime)*2.1)
   shell.scale.setScalar(.79+.21*open)
   star.material.opacity=strength*(localPilot?.38:.94);star.rotation.z=Math.sin(t*.75)*.09
 }
 let hitTime=-100
 return {shell,draw,hit(local){hitTime=uniforms.clock.value;uniforms.contact.value.copy(local).normalize()}}
}
