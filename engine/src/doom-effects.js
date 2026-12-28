import * as T from 'three'

// Single dynamic buffer for the spell filaments, moving ribbons and shock front.
export function sorcery(field){
 const geo=new T.BufferGeometry(),data=new Float32Array(6*960),colors=new Float32Array(data.length)
 const attr=new T.BufferAttribute(data,3).setUsage(T.DynamicDrawUsage)
 geo.setAttribute('position',attr);geo.setAttribute('color',new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage))
 const lines=new T.LineSegments(geo,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 const glow=new T.PointLight(0x18ff87,0,6)
 field.add(lines,glow);lines.frustumCulled=false
 const V=T.Vector3,a=new V(),b=new V(),u=new V(),v=new V(),center=new V(),trail=new V(),axis=new V()
 const {sin,cos,PI}=Math
 let n=0,radius=0,life=0
 function vertex(p,f){
   p.toArray(data,n);colors[n++]=.13*f;colors[n++]=1.87*f;colors[n++]=.77*f
 }
 function stroke(p,f){vertex(a,f);vertex(p,f);a.copy(p)}
 function ring(o,r,angle,sides,f){
   for(let i=0;i<=sides;i++){
     const t=angle+i*2*PI/sides
     b.copy(o).addScaledVector(u,cos(t)*r).addScaledVector(v,sin(t)*r)
     if(!i)a.copy(b);else stroke(b,f)
   }
 }
 function pulse(at,size){center.copy(at);radius=size;life=1}
 function draw(dt,t,state,pos,vel){
   n=0;glow.intensity=0
   const rush=Math.max(state.rush,state.blink?1:0,state.plunge?1:0)
   if(rush>.04&&vel.lengthSq()>1){
     axis.copy(vel).normalize();u.set(.02,1,0).cross(axis).normalize();v.crossVectors(axis,u)
     trail.copy(pos);trail.y+=1.18
     for(let j=0;j<8;j++)for(let i=0;i<=22;i++){
       const h=i/22,k=j*PI/4+2*h+t*2,r=.36+.6*h
       b.copy(trail).addScaledVector(axis,-h*(state.blink?13:5)*rush).addScaledVector(u,cos(k)*r).addScaledVector(v,sin(k)*r)
       if(!i)a.copy(b);else stroke(b,(1-h)*rush*(j%2?.86:.39))
     }
   }
   if(life>0){
     life=Math.max(0,life-dt*1.55)
     const r=radius*(1-life**3)
     u.set(1,0,0);v.set(0,0,1)
     ring(center,r,t,72,life*2);ring(center,r*.96,-t,12,life);ring(center,r*.84,t,6,life)
     for(let j=0;j<48;j++){
       const k=j*PI/24
       a.copy(center).addScaledVector(u,r*cos(k)).addScaledVector(v,r*sin(k))
       b.copy(a);b.y+=life*(1.5+sin(j*45));stroke(b,life)
     }
     glow.position.copy(center);glow.intensity=24*life*life
   }
   geo.setDrawRange(0,n/3);lines.visible=n>0
   if(n){attr.needsUpdate=true;geo.attributes.color.needsUpdate=true}
 }
 return {pulse,draw,clear(){life=glow.intensity=0;lines.visible=false}}
}
