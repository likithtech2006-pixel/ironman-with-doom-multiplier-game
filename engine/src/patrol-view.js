import * as T from 'three'
import {fighter,animate} from './incidents.js'
import {fleet33} from './fleet33.js'
import {levitation} from './doom-motion.js'
import {ward} from './ward.js'
import {radius,elevation,stages} from './private-patrol.js'

const V=T.Vector3, street=new Set(['raider','wing','warden'])
export function patrolView({scene,camera,pos,makeDoom,fx,hurt,notify}){
 const by=id=>document.getElementById(id)
 const stage=by('patrolStage'),life=by('bossLife'),label=by('stageLabel'),info=by('stageInfo')
 const units=new Map(),pool=[],pending=new Map(),focus=new V(),delta=new V()
 const tag=document.createElement('span')
 tag.className='wingTag threat';tag.hidden=true;by('wingLabels').append(tag)
 let fleet,boss,level=-1,seq=0,score=0
 function buildBoss(){
   const root=new T.Group(),pivot=new T.Group(),bubble=ward(root)
   root.add(pivot);scene.add(root);bubble.shell.position.y=1.25
   root.name='Doctor Doom · Ivory'
   const body=new T.Mesh(new T.IcosahedronGeometry(.74,1),new T.MeshStandardMaterial({color:0xdfedff,emissive:0x1a5547}))
   body.position.y=1.25;pivot.add(body)
   const b={root,pivot,bubble,state:levitation().state,face:new V()}
   makeDoom(b,true).then(rig=>{b.rig=rig;pivot.visible=false})
      .catch(()=>notify('Boss model unavailable · Target the floating core',3))
   return b
 }
 function drawBoss(u,dt,t){
   boss??=buildBoss()
   const {root,rig,face,state,bubble}=boss,m=u.mode
   root.visible=true;root.position.copy(u.pos);root.rotation.y=u.yaw
   const guarded=m==='Ward'
   bubble.draw(t,+guarded)
   if(!rig)return
   face.set(0,0,-1).applyQuaternion(root.quaternion)
   state.phase+=dt*u.speed
   state.bank=T.MathUtils.damp(state.bank,m==='Dodge'?.57:0,11,dt)
   state.blink=m==='Blink'?.085:0;state.plunge=m==='Doomfall'?Math.min(.97,u.left):0
   state.nova=m==='Hex nova'?Math.min(1,u.left):0
   rig.pose(dt,t,1,face,m==='Arc beam',m==='Cinder storm',guarded,u.vel,true,state,
     {castT:m==='Cinder storm'?(1.06-u.left)%.29:2,castHand:u.left>.45?1:-1})
 }
 function recruit(u){
   let e=pool.find(e=>!e.taken&&e.role===u.kind)
   if(!e){
     const rig=fighter(u.kind,pool.length)
     scene.add(rig.root)
     e={rig,role:u.kind,duration:1,wallAge:10,gait:0,pitch:0,stride:1.4,flank:1,fallYaw:0,swing:1}
     pool.push(e)
   }
   e.taken=true;e.seed=u.seed;e.p=u.pos
   return e
 }
 function release(u){
   if(u.soldier){u.soldier.rig.root.visible=false;u.soldier.taken=false}
   if(u.kind==='doom'&&boss)boss.root.visible=false
 }
 function clear(){
   for(const u of units.values())release(u)
   units.clear();pending.clear();fleet?.reset()
   stage.hidden=tag.hidden=true;level=-1;seq=score=0
 }
 function receive(s,slot){
   if(s.level<0)return
   if(s.level!==level){
     level=s.level
     notify(['Invasion · Defend the city','Hard · Reinforcements incoming','Doctor Doom · Avoid the arc beam','Doom defeated · Endless waves'][level],3)
   }
   const mine=s.scores.find(p=>p.slot===slot)?.score??0
   if(mine>score)notify('+'+(mine-score)+' points',1)
   score=mine
   const group=s.scores.reduce((n,p)=>n+p.score,0)
   by('patrolPoints').textContent=mine.toLocaleString()+' pts'+(s.scores.length>1?'    ·    Team '+group.toLocaleString():'')
   const ids=new Set(s.units.map(a=>a[0]))
   for(const [id,u] of units)if(!ids.has(id)){
     fx.flash(u.pos,0x72ffb1,u.kind==='doom'?12:2,.28)
     release(u);units.delete(id)
   }
   for(const a of s.units){
     const [id,kind]=a
     let u=units.get(id)
     if(!u){
       u={kind,seed:id,pos:new V().fromArray(a,2),goal:new V(),vel:new V(),yaw:a[5]}
       units.set(id,u)
     }
     u.goal.fromArray(a,2);u.angle=a[5];u.hp=a[6];u.max=a[7]
     u.mode=a[8];u.left=a[9];u.flash=a[10];u.attack=u.mode?.5:0
     if(u.mode==='Blink')u.pos.copy(u.goal)
   }
   for(const [n,type,a,b,victims,force] of s.events){
     if(n<=seq)continue
     seq=n
     const start=new V().fromArray(a),end=new V().fromArray(b)
     if(type==='Hex nova'||type==='Doomfall')fx.wave(end,type==='Hex nova'?17:11)
     else if(type!=='Strike')fx.shot(start,end,type==='Arc beam',level===2?0x31ff97:0xff663c)
     fx.flash(end,level===2?0x43ff98:0xff5d32,level===2?4:1,.18)
     if(victims.includes(slot))hurt(force,delta.subVectors(end,start).normalize().clone())
   }
   stage.hidden=false;life.hidden=level!==2
   if(level===2&&s.units.length){
     const a=s.units[0]
     life.firstElementChild.style.transform='scaleX('+a[6]/a[7]+')'
     label.textContent='Doctor Doom · '+a[6]+' / '+a[7]
     info.textContent=a[8]==='Ward'?'Shielded · '+a[9].toFixed(1)+'s':a[8]?(a[11]===slot?'Targeting you · ':'')+a[8]:'Exposed'
   }else{
     label.textContent=stages[level]+(level===3?' · Wave '+s.wave:'')
     info.textContent=level===3?units.size+' hostiles · '+s.kills+' defeated':units.size+' hostiles · Next up: '+stages[level+1]
   }
 }
 function draw(dt,t){
   if(level<0)return
   const ships=[]
   let closest=Infinity,marked
   for(const u of units.values()){
     const k=1-Math.exp(-16*dt)
     u.vel.subVectors(u.goal,u.pos).multiplyScalar(k/Math.max(dt,.001))
     u.speed=u.vel.length();u.pos.lerp(u.goal,k)
     u.yaw+=k*Math.atan2(Math.sin(u.angle-u.yaw),Math.cos(u.angle-u.yaw))
     const distance=pos.distanceTo(u.pos)
     if(distance<closest){closest=distance;marked=u}
     if(u.kind==='doom')drawBoss(u,dt,t)
     else if(street.has(u.kind)){
       const e=u.soldier??=recruit(u)
       e.rig.root.visible=distance<300
       if(!e.rig.root.visible)continue
       e.face=u.yaw+Math.PI;e.flash=u.flash;e.floor=u.pos.y-(u.kind==='wing'?3:0)
       e.run=Math.min(1,u.speed/4);e.gait+=dt*e.run*10
       e.age=u.mode==='Strike'&&u.left<.22?1-u.left/.22:Math.max(0,1-u.left)
       e.state=u.mode==='Bolt'?'charge':u.mode==='Strike'?u.left<.22?'strike':'draw':'idle'
       animate(e,t,dt)
     }else ships.push(u)
   }
   if(ships.length)fleet??=fleet33(scene)
   fleet?.update(dt,ships,pos,'medium')
   tag.hidden=!marked
   if(marked){
     focus.copy(marked.pos);focus.y+=2.9
     focus.applyMatrix4(camera.matrixWorldInverse)
     const behind=focus.z>=0
     focus.z=-Math.max(.1,Math.abs(focus.z));focus.applyMatrix4(camera.projectionMatrix)
     if(behind){focus.x=Math.sign(focus.x||1)*2;focus.y=0}
     const r=Math.max(1,Math.abs(focus.x)/.8,Math.abs(focus.y)/.66)
     tag.style.left=(50+50*focus.x/r)+'%';tag.style.top=(50-50*focus.y/r)+'%'
     tag.textContent=(marked.kind==='doom'?'Dr Doom':marked.kind)+' · '+Math.round(closest)+' m · '+marked.hp+' HP'
   }
 }
 function center(u){focus.copy(u.pos);focus.y+=elevation(u.kind);return focus}
 function target(o,d,len,cone=.52){
   let best=cone,result=null
   for(const u of units.values()){
     delta.subVectors(center(u),o)
     const dist=delta.length(),dot=delta.normalize().dot(d)
     if(dist<len&&dot>best){best=dot;result=focus.clone()}
   }
   return result
 }
 function ray(o,d,len,r=0){
   let hit=null
   for(const [id,u] of units){
     delta.subVectors(center(u),o)
     const along=delta.dot(d),rr=radius(u.kind)+r
     const disc=rr*rr-delta.lengthSq()+along*along
     if(disc<0||along<0)continue
     const distance=Math.max(.001,along-Math.sqrt(disc))
     if(distance>=len)continue
     const point=o.clone().addScaledVector(d,distance)
     hit={squad:id,distance,point,normal:point.clone().sub(focus).normalize()};len=distance
   }
   return hit
 }
 function damage(p,r,continuous,direct,dark){
   let count=0
   for(const [id,u] of units){
     const gap=Math.max(0,p.distanceTo(center(u))-radius(u.kind))
     if(id!==direct&&gap>r)continue
     count++
     if(u.mode==='Ward'){
       if(boss)boss.bubble.hit(boss.bubble.shell.worldToLocal(p.clone()))
       continue
     }
     const power=continuous?(dark?53:14):dark?Math.min(220,r*12):Math.min(115,r*8)
     const scale=id===direct?1:1-.6*gap/Math.max(.01,r)
     pending.set(id,Math.min(240,(pending.get(id)||0)+Math.max(1,Math.round(power*scale))))
   }
   return count
 }
 function claims(){const hits=[...pending];pending.clear();return hits}
 return {draw,clear,receive,claims,damage,ray,target}
}
