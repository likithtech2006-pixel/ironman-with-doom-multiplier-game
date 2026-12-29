import {alignHull,hullHit,makeHull} from './invasion33.js'
import {createBeam} from './cinder-beam.js'
import {beamDuration} from './doom-rival.js'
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
 const giantTags=[0,1].map(()=>{
   const el=document.createElement('span')
   el.className='wingTag threat capitalTag';el.hidden=true;by('wingLabels').append(el)
   return el
 })
 let fleet,boss,level=-1,seq=0,score=0
 function buildBoss(){
   const root=new T.Group(),pivot=new T.Group(),bubble=ward(root)
   root.add(pivot);scene.add(root);bubble.shell.position.y=1.25
   root.name='Doctor Doom · Ivory'
   const body=new T.Mesh(new T.IcosahedronGeometry(.74,1),new T.MeshStandardMaterial({color:0xdfedff,emissive:0x1a5547}))
   body.position.y=1.25;pivot.add(body)
   const b={root,pivot,bubble,state:levitation().state,face:new V()}
   // Beam vertices are in world coordinates. Only the socket is attached
   // to the rig. The room simulation applies damage once for every pilot.
   b.field=new T.Group();b.field.visible=false;b.field.name='Doom · Arc beam';scene.add(b.field)
   makeDoom(b,true).then(rig=>{
     b.rig=rig;pivot.visible=false
     b.ctx={scene:b.field,hero:{sockets:{handL:rig.left}},time:0,player:{beam:false,beamW:0},
       aim:new V(),shake(){},cut(){},contactPoint:true}
     b.beam=createBeam(b.ctx)
   })
      .catch(()=>notify('Boss model unavailable · Target the floating core',3))
   return b
 }
 function drawBoss(u,dt,t){
   boss??=buildBoss()
   const {root,rig,face,state,bubble}=boss,m=u.mode
   root.visible=true;root.position.copy(u.pos);root.rotation.y=u.yaw
   const guarded=u.ward>0
   bubble.draw(t,+guarded)
   if(!rig)return
   face.set(0,0,-1).applyQuaternion(root.quaternion)
   const casting=m==='Arc beam'
   if(casting)face.subVectors(u.aim,u.pos).normalize()
   state.rush=+(m==='Rush')
   state.phase+=dt*u.speed
   state.bank=T.MathUtils.damp(state.bank,m==='Dodge'?.57:0,11,dt)
   state.blink=m==='Blink'?.085:0;state.plunge=m==='Doomfall'?Math.min(.97,u.left):0
   state.nova=m==='Hex nova'?Math.min(1,u.left):0
   rig.pose(dt,t,1,face,m==='Arc beam',m==='Cinder storm',guarded,u.vel,true,state,
     {castT:m==='Cinder storm'?Math.max(0,1.46-u.left)%.21:2,castHand:u.left>.68?1:-1})
   const {beam,ctx,field}=boss
   if(!beam)return
   const active=casting&&u.left<=beamDuration
   if(casting&&!active&&(!boss.lastGlow||t-boss.lastGlow>.08)){
     boss.lastGlow=t;fx.flash(rig.left.getWorldPosition(new V()),0x47ffaa,1.4,.13)
   }
   if(active||field.visible){
     if(active){field.visible=true;boss.lastBeam=t}
     ctx.time=t;ctx.player.beam=active;ctx.player.beamW=+active
     ctx.aim.copy(u.aim)
     beam.update(dt)
     if(!active&&t-boss.lastBeam>1.4){beam.clear();field.visible=false}
   }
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
   if(u.kind==='doom'&&boss){
     boss.root.visible=boss.field.visible=false;boss.beam?.clear()
   }
 }
 function clear(){
   for(const u of units.values())release(u)
   units.clear();pending.clear();fleet?.reset()
   for(const el of giantTags)el.hidden=true
   stage.hidden=tag.hidden=true;level=-1;seq=score=0
 }
 function receive(s,slot){
   if(s.level<0)return
   if(s.level!==level){
     level=s.level
     notify(['Invasion · Capital ship incoming','Hard · Destroy both capital ships','Doctor Doom · Dodge or shield the beam','Doom defeated · Endless waves'][level],3)
   }
   const mine=s.scores.find(p=>p.slot===slot)?.score??0
   if(mine>score)notify('+'+(mine-score)+' points',1)
   score=mine
   const group=s.scores.reduce((n,p)=>n+p.score,0)
   by('patrolPoints').textContent=mine.toLocaleString()+' pts'+(s.scores.length>1?'    ·    Team '+group.toLocaleString():'')
   const ids=new Set(s.units.map(a=>a[0]))
   for(const [id,u] of units)if(!ids.has(id)){
     if(u.hull){
       for(let i=0;i<12;i+=2)fx.flash(u.hull.lobes[i].p,0xff6d32,14,.52)
       fx.wave(u.pos,35)
     }else fx.flash(u.pos,0x72ffb1,u.kind==='doom'?12:2,.28)
     release(u);units.delete(id)
   }
   for(const a of s.units){
     const [id,kind]=a
     let u=units.get(id)
     if(!u){
       u={kind,seed:id,pos:new V().fromArray(a,2),goal:new V(),vel:new V(),aim:new V(),yaw:a[5],pitch:0,roll:0}
       if(kind==='capital'){u.hull=makeHull(true);alignHull(u)}
       units.set(id,u)
     }
     u.goal.fromArray(a,2);u.angle=a[5];u.hp=a[6];u.max=a[7]
     u.mode=a[8];u.left=a[9];u.flash=a[10];u.attack=u.mode?.5:0
     u.ward=a[12];u.aim.fromArray(a,13)
     if(u.hull)u.damage=1-u.hp/u.max
     if(u.mode==='Blink')u.pos.copy(u.goal)
   }
   for(const [n,type,a,b,victims,force] of s.events){
     if(n<=seq)continue
     seq=n
     const start=new V().fromArray(a),end=new V().fromArray(b)
     if(type==='Barrage'){
       fx.shot(start,end,true,0xff49ae);fx.wave(end,7)
     }else if(type==='Hex nova'||type==='Doomfall')fx.wave(end,type==='Hex nova'?21:15)
     else if(type!=='Strike'&&!(type==='Arc beam'&&boss?.beam))fx.shot(start,end,type==='Arc beam',level===2?0x31ff97:0xff663c)
     fx.flash(end,level===2?0x43ff98:0xff5d32,level===2?4:1,.18)
     if(victims.includes(slot))hurt(force,delta.subVectors(end,start).normalize().clone())
   }
   stage.hidden=false;life.hidden=level!==2
   if(level===2&&s.units.length){
     const a=s.units[0]
     life.firstElementChild.style.transform='scaleX('+a[6]/a[7]+')'
     const enraged=a[6]<=a[7]*.5
     label.textContent=(enraged?'Doom · Enraged':'Doctor Doom')+' · '+a[6]+' / '+a[7]
     const attack=a[8]==='Arc beam'&&a[9]>beamDuration?'Charging beam':a[8]
     info.textContent=(a[12]>0?'Shield '+a[12].toFixed(1)+'s · ':'')+(attack?(a[11]===slot?'On you · ':'')+attack:'Pursuing')
   }else{
     label.textContent=stages[level]+(level===3?' · Wave '+s.wave:'')
     const giants=s.units.filter(a=>a[1]==='capital').length
     info.textContent=level===1&&giants?'Destroy capital ships · '+(2-giants)+' / 2':level===3?units.size+' hostiles · '+s.kills+' defeated':units.size+' hostiles · Next up: '+stages[level+1]
   }
 }
 function draw(dt,t){
   if(level<0)return
   const ships=[]
   let closest=Infinity,marked,giants=0
   for(const u of units.values()){
     const k=1-Math.exp(-16*dt)
     u.vel.subVectors(u.goal,u.pos).multiplyScalar(k/Math.max(dt,.001))
     u.speed=u.vel.length();u.pos.lerp(u.goal,k)
     u.yaw+=k*Math.atan2(Math.sin(u.angle-u.yaw),Math.cos(u.angle-u.yaw))
     const distance=pos.distanceTo(u.pos)
     if(u.hull){
       const badge=giantTags[giants++]
       if(badge)pin(badge,u,14,(u.mode?'Barrage':'Capital ship')+' · '+Math.round(distance)+' m · '+u.hp+' HP')
     }else if(distance<closest){closest=distance;marked=u}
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
   for(const u of ships)if(u.hull)alignHull(u)
   for(let i=giants;i<giantTags.length;i++)giantTags[i].hidden=true
   tag.hidden=!marked
   if(marked)pin(tag,marked,2.9,(marked.kind==='doom'?'Dr Doom':marked.kind)+' · '+Math.round(closest)+' m · '+marked.hp+' HP')
 }
 function pin(el,u,height,text){
     el.hidden=false
     focus.copy(u.pos);focus.y+=height
     focus.applyMatrix4(camera.matrixWorldInverse)
     const behind=focus.z>=0
     focus.z=-Math.max(.1,Math.abs(focus.z));focus.applyMatrix4(camera.projectionMatrix)
     if(behind){focus.x=Math.sign(focus.x||1)*2;focus.y=0}
     const r=Math.max(1,Math.abs(focus.x)/.8,Math.abs(focus.y)/.66)
     const edge=u.hull?'min(25vw, 140px)':'min(21vw, 108px)'
     el.style.left='clamp('+edge+', '+(50+50*focus.x/r)+'%, 100% - '+edge+')'
     el.style.top=(50-50*focus.y/r)+'%'
     if(r>1)text=(Math.abs(focus.x)>Math.abs(focus.y)?focus.x>0?'▶ ':'◀ ':focus.y>0?'▲ ':'▼ ')+text
     if(el.textContent!==text)el.textContent=text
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
     if(u.hull){
       const h=hullHit(u,o,d,len,r)
       if(h){hit={point:h.point,normal:h.normal,distance:h.distance,squad:id};len=h.distance}
       continue
     }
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
     if(u.hull&&id!==direct&&!hullHit(u,p,null,0,r))continue
     const gap=u.hull?0:Math.max(0,p.distanceTo(center(u))-radius(u.kind))
     if(id!==direct&&gap>r)continue
     count++
     if(u.ward>0){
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
