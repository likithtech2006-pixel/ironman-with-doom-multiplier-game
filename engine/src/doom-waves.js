// Cinderglass two-rank escort, retargeted to the city's collision queries.
// Nine reusable pilots and forty tracers put a hard bound on endless play.
import * as T from 'three'
import {kit,buildDrone} from './cinder-parts.js'
import {V,makeRandom,damp} from './cinder.js'

export function droneWaves({scene,player,actions,explode}){
 const {range}=makeRandom('sky-guard'),k=kit()
 const glow=new T.MeshBasicMaterial({color:0xffffff})
 buildDrone(k,{shell:new T.MeshStandardMaterial({color:0x514953,roughness:.43,metalness:.54}),
   dark:new T.MeshStandardMaterial({color:0x191825,roughness:.48}),glow,
   band:new T.MeshStandardMaterial({color:0xb03423,emissive:0x540b02})})
 const drones=Array.from({length:9},(_,i)=>{
   const back=i>4,x=back?i-6.5:i-2,g=new T.Object3D()
   g.scale.setScalar(1.55)
   return {g,alive:false,hp:0,home:V(x*5,back?6.3:1.65,-22-(back?9:0)-Math.abs(x)),phase:i*2}
 })
 function instances(geometry,mat,n){
   const m=new T.InstancedMesh(geometry,mat,n)
   m.count=0;m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage)
   scene.add(m);return m
 }
 const hulls=k.geometries().map(([g,m])=>instances(g,m,drones.length))
 const shots=Array.from({length:40},()=>({pos:V(),dir:V(),life:0}))
 const tracers=instances(new T.OctahedronGeometry(1).scale(.077,.077,.9),new T.MeshBasicMaterial({color:new T.Color(4,.38,.06)}),shots.length)
 const bullet=new T.Object3D(),eye=new T.Color(),up=V(0,1,0),zAxis=V(0,0,1)
 const dest=V(),aim=V(),path=V(),vec=V(),body=V()
 let wave=0,remaining=0,cooldown=2.4,guardYaw=0,index=0
 function clear(){
   wave=remaining=index=0;cooldown=2.4
   for(const d of drones)d.alive=false
   for(const s of shots)s.life=0
   for(const m of [...hulls,tracers])m.count=0
 }
 function clearPath(from,to){
   path.subVectors(to,from)
   const len=path.length()
   return len<.4||!actions.aimTrace(from,path.normalize(),len-.32,.12)
 }
 function spawn(yaw){
   guardYaw=yaw;wave++;remaining=drones.length
   for(const d of drones){
     d.alive=true;d.hp=1;d.heave=d.roll=d.recoil=0
     d.wait=range(4.3,8.6);d.phase=range(0,6.28)
     d.g.position.copy(d.home).add(vec.set(0,14,-35)).applyAxisAngle(up,yaw).add(player.pos)
   }
 }
 function damage(d,amount){
   if(!d?.alive)return
   d.hp=Math.max(0,d.hp-amount)
   if(d.hp<=0){
     d.alive=false;remaining--;explode(d.g.position);actions.restore?.(5)
     if(!remaining)cooldown=2.3
   }
 }
 function area(p,r,damageScale,except){
   for(const d of drones){
     if(!d.alive||d===except||d.g.position.distanceToSquared(p)>r*r)continue
     if(clearPath(p,d.g.position))damage(d,damageScale)
   }
 }
 // The crosshair gets a small angular tolerance. A projectile still has
 // to intersect a hull on its swept path before it can deal damage.
 function ray(o,dir,len,r=0,assist=false){
   let target=null,best=len
   for(const d of drones){
     if(!d.alive)continue
     vec.subVectors(d.g.position,o)
     const along=vec.dot(dir),off=vec.lengthSq()-along*along
     const radius=1.35+r+(assist?Math.min(2.5,along*.07):0)
     if(along<=0||off>radius*radius)continue
     const t=Math.max(.01,along-Math.sqrt(Math.max(0,1.35**2-off)))
     if(t<best){target=d;best=t}
   }
   if(!target)return null
   return {drone:target,distance:best,point:assist?target.g.position.clone():o.clone().addScaledVector(dir,best)}
 }
 function update(dt,yaw){
   if(!remaining){cooldown-=dt;if(cooldown<=0)spawn(yaw)}
   guardYaw+=Math.atan2(Math.sin(yaw-guardYaw),Math.cos(yaw-guardYaw))*(1-Math.exp(-1.38*dt))
   body.copy(player.pos);body.y+=1.13
   let count=0
   for(const d of drones){
     if(!d.alive)continue
     const g=d.g,t=d.phase+=dt
     dest.copy(d.home)
     dest.x+=1.5*Math.sin(.7*t);dest.y+=.95*Math.sin(t*1.6);dest.z+=1.75*Math.cos(t*.55)
     dest.applyAxisAngle(up,guardYaw).add(player.pos)
     // Lift the formation over intervening rooftops and let it descend after the pass.
     if(!clearPath(body,dest))dest.y+=12
     vec.subVectors(dest,g.position)
     d.roll=damp(d.roll,T.MathUtils.clamp(-.09*(vec.x*Math.cos(guardYaw)-vec.z*Math.sin(guardYaw)),-.39,.39),5,dt)
     g.position.lerp(dest,1-Math.exp(-2.35*dt))
     g.lookAt(body);g.rotateZ(d.roll)
     d.wait-=dt;d.heave*=Math.exp(-3*dt);d.recoil*=Math.exp(-8*dt)
     const charge=T.MathUtils.clamp(1-d.wait/.64,0,1)
     g.rotateX(-.16*charge+.38*d.recoil-.88*d.heave);g.updateMatrix()
     eye.setRGB(3+charge*5,.07+charge*2,.025+charge)
     for(const m of hulls){
       m.setMatrixAt(count,g.matrix)
       if(m.material===glow)m.setColorAt(count,eye)
     }
     count++
     if(d.wait<=0){
       if(g.position.distanceToSquared(body)>65*65||!clearPath(g.position,body)){d.wait=.65;continue}
       d.wait=range(4.1,6.8)*Math.max(.75,1-wave*.018);d.recoil=1
       const s=shots[index++%shots.length]
       s.pos.copy(g.position);s.life=2
       aim.copy(body).addScaledVector(player.vel,.14)
       aim.x+=range(-.9,.9);aim.y+=range(-.8,.8)
       s.dir.subVectors(aim,s.pos).normalize()
     }
   }
   for(const m of hulls){
     m.count=count;m.instanceMatrix.needsUpdate=true
     if(m.instanceColor)m.instanceColor.needsUpdate=true
   }
   count=0
   for(const s of shots){
     if(s.life<=0)continue
     s.life-=dt
     const step=dt*42
     vec.subVectors(body,s.pos)
     const dist=T.MathUtils.clamp(vec.dot(s.dir),0,step)
     const hit=vec.addScaledVector(s.dir,-dist).lengthSq()<1.1
     if(actions.aimTrace(s.pos,s.dir,hit?dist:step,.065)){s.life=0;continue}
     if(hit){actions.hurt(3,s.dir);s.life=0;continue}
     s.pos.addScaledVector(s.dir,step)
     bullet.position.copy(s.pos);bullet.quaternion.setFromUnitVectors(zAxis,s.dir)
     bullet.updateMatrix();tracers.setMatrixAt(count++,bullet.matrix)
   }
   tracers.count=count;tracers.instanceMatrix.needsUpdate=true
 }
 return {drones,ray,damage,area,clear,update,clearPath,get wave(){return wave},get remaining(){return remaining}}
}
