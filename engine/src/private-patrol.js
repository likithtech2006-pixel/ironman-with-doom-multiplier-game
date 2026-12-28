import {points} from './score-rules.js'
import {wardSeconds} from './ward.js'
// Authoritative room simulation. Only the host advances opponents.
// Coordinates are in the same world space as the single-player city.
import {Vector3 as V,MathUtils} from 'three'
const {cos,sin,PI}=Math
export const bossHP=100*10
export const stages=['Invasion','Hard','Doom','Endless']
export const powers=['Ward','Arc beam','Blink','Cinder storm','Rush','Hex nova','Doomfall']
const formations=[
  {raider:4,wing:2,archer:4,blade:4,bike:6,fighter:2},
  {warden:4,wing:4,archer:5,spear:5,bike:8,fighter:4},
  {doom:1}
]
const health={raider:45,warden:110,wing:60,archer:35,blade:35,spear:45,bike:80,fighter:155,doom:bossHP}
const ground=new Set(['raider','warden','archer','blade','spear'])
export const radius=kind=>kind==='fighter'?4.7:kind==='bike'?2.1:kind==='doom'?1.45:1.04
export const elevation=kind=>kind==='fighter'||kind==='bike'?0:1.12
const quant=n=>Math.round(n*100)/100
const pack=v=>v.toArray().map(quant)
export function privatePatrol({groundAt=()=>0,blocked=()=>false}={}){
 let id=0,level=-1,age=0,sequence=0,units=[],kills=0,hits=[],events=[]
 const limits=new Map(),scores=new Map()
 let wave=0
 function start(center){
   level=Math.min(3,level+1);age=0;units=[];hits=[];limits.clear()
   if(level===3)wave++
   let index=0
   for(const [kind,count] of Object.entries(formations[level===3?wave%2:level])){
     for(let i=0;i<count;i++){
       const angle=index++*2.39996+PI,air=!ground.has(kind),boss=kind==='doom'
       const spread=boss?24:kind==='fighter'?54:air?33:14+i*2
       const p=center.clone().add(new V(sin(angle)*spread,0,cos(angle)*spread))
       p.y=air?Math.max(center.y+6+i*1.8,groundAt(p.x,p.z)+7):groundAt(p.x,p.z)+.05
       if(boss)p.set(center.x,center.y+4,center.z-24)
       const max=boss?bossHP:Math.round(health[kind]*(level===3?1.3+Math.min(1,wave*.07):level===1?1.3:1))
       units.push({id:++id,kind,p,hp:max,max,angle,air,boss,target:0,yaw:0,mode:'',time:0,flash:0,cycle:0,
         reload:boss?.3:1.4+index*.15,defend:0,aim:new V(),dodge:0,evadeWait:0})
     }
   }
 }
 function submit(slot,claims){
   if(!Array.isArray(claims)||claims.length>32||hits.length>128)return
   for(const pair of claims){
     if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||!Number.isFinite(pair[1])||pair[1]<=0)continue
     hits.push({slot,id:pair[0],amount:Math.min(240,pair[1])})
   }
 }
 function damage(players,dt){
   for(const user of players)limits.set(user.slot,Math.min(440,(limits.get(user.slot)??440)+dt*480))
   for(const h of hits){
     const u=units.find(o=>o.id===h.id)
     const source=players.find(p=>p.slot===h.slot)
     if(!u||!source||u.hp<=0||u.mode==='Ward'||u.dodge>0||u.p.distanceTo(source.p)>690)continue
     const amount=Math.min(h.amount,limits.get(h.slot))
     if(amount<=0)continue
     limits.set(h.slot,limits.get(h.slot)-amount)
     u.hp=Math.max(0,u.hp-amount);u.flash=.24
     if(!u.hp){
       const row=scores.get(h.slot)
       row.counts[u.kind]=(row.counts[u.kind]||0)+1
       row.score+=points[u.kind]
       kills++;continue
     }
     if(u.boss&&u.evadeWait<=0){
       u.dodge=.36;u.evadeWait=2.75
       u.angle+=PI*.5
     }
   }
   hits=[];units=units.filter(u=>u.hp>0)
 }
 function strike(u,targets,type,force,reach,center=u.aim){
   const origin=u.p.clone();origin.y+=elevation(u.kind)
   const victims=[]
   for(const a of targets){
     if(a.p.distanceTo(center)>reach||blocked(origin,a.p))continue
     victims.push(a.slot)
   }
   events.push([++sequence,type,pack(origin),pack(center),victims,force])
 }
 function step(u,targets,dt){
   let enemy=targets.find(p=>p.slot===u.target)
   if(!enemy||!u.mode){
     enemy=targets.reduce((a,b)=>u.p.distanceToSquared(a.p)<u.p.distanceToSquared(b.p)?a:b)
     u.target=enemy.slot
   }
   const goal=enemy.p
   const dir=goal.clone().sub(u.p),dist=dir.length()
   // Bring an isolated boss back into range after a pilot fast-travels.
   if(u.boss&&dist>260){
     u.p.copy(goal).add(new V(0,7,-24));u.mode='Blink';u.time=.96;u.burst=1
     u.aim.copy(goal);return
   }
   dir.normalize();u.yaw=Math.atan2(-dir.x,-dir.z)
   u.flash=Math.max(0,u.flash-dt);u.evadeWait=Math.max(0,u.evadeWait-dt)
   u.dodge=Math.max(0,u.dodge-dt);u.time=Math.max(0,u.time-dt);if(u.time<1e-6)u.time=0
   if(u.dodge>0){
     const side=u.cycle%2?1:-1
     u.p.x+=dir.z*dt*24*side;u.p.z-=dir.x*dt*24*side
     return
   }
   const melee=['blade','spear','raider','warden'].includes(u.kind)
   if(!u.mode){
     const gap=melee?1.85:u.kind==='fighter'?43:u.boss?13:19
     const speed=u.boss?43:u.air?17:4.6
     const delta=goal.clone().sub(u.p)
     if(!u.air)delta.y=0
     const travel=MathUtils.clamp(delta.length()-gap,-speed*.45*dt,speed*dt)
     u.p.addScaledVector(delta.normalize(),travel)
     if(u.air){
       u.p.x+=cos(age*.72+u.angle)*dt*4
       u.p.z+=sin(age*.72+u.angle)*dt*4
       u.p.y=Math.max(groundAt(u.p.x,u.p.z)+2,u.p.y)
     }else u.p.y=groundAt(u.p.x,u.p.z)+.05
     u.reload-=dt
     if(u.reload>0||dist>(melee?3.6:155))return
     u.aim.copy(goal);u.mode=u.boss?powers[u.cycle++%powers.length]:melee?'Strike':'Bolt'
     u.time=u.mode==='Ward'?wardSeconds:u.boss?1.05:level===0?.88:.64
     u.burst=0
   }
   if(u.mode==='Doomfall'&&u.time>.36)u.p.y+=dt*17
   if(u.mode==='Blink'&&u.time<.6&&!u.burst){
     u.p.copy(goal).add(new V(sin(u.angle)*10,4,cos(u.angle)*10));u.burst=1
   }
   if(u.mode==='Rush'||u.mode==='Doomfall'&&u.time<.36){
     u.p.lerp(u.aim,Math.min(1,dt/Math.max(.01,u.time+dt)))
   }
   if(u.mode==='Arc beam'&&u.time<.48&&u.burst<3&&u.time<.46-u.burst*.17){
     strike(u,targets,u.mode,9,3.1);u.burst++
   }
   if(u.mode==='Cinder storm'&&u.burst<3&&u.time<.66-u.burst*.29){
     const at=u.aim.clone();at.x+=(u.burst-1)*3.25
     strike(u,targets,u.mode,14,4.2,at);u.burst++
   }
   if(u.time>0)return
   switch(u.mode){
     case 'Ward':case 'Arc beam':case 'Cinder storm':break
     case 'Hex nova':strike(u,targets,u.mode,27,17,u.p);break
     case 'Doomfall':strike(u,targets,u.mode,32,11);break
     case 'Rush':strike(u,targets,u.mode,21,5);break
     case 'Blink':strike(u,targets,u.mode,12,3.5);break
     default:strike(u,targets,u.mode,level===0?5:8,melee?3.6:2.7)
   }
   u.mode='';u.reload=u.boss?.51:level===0?3.4:2.2
 }
 function update(roster,dt){
   for(const {slot,name} of roster){
     if(!scores.has(slot))scores.set(slot,{slot,name,score:0,counts:{}})
   }
   const targets=roster.filter(p=>p.pose&&!p.pose[13]&&!p.pose[14]).map(p=>({slot:p.slot,p:new V().fromArray(p.pose).add(new V(0,1,0))}))
   events=[]
   if(targets.length){
     if(level<0)start(targets[0].p)
     age+=dt
     damage(targets,dt)
     // Do not strand a squad behind unreachable ground units. Sustained
     // combat also advances the encounter on a timed reinforcement cycle.
     if(!units.length||level!==2&&age>=(level?85:60))start(targets[0].p)
     for(const u of units)step(u,targets,dt)
   }
   hits=[]
   return {level,kills,wave,scores:Array.from(scores.values(),r=>({...r,counts:{...r.counts}})),events,units:units.map(u=>[u.id,u.kind,...pack(u.p),quant(u.yaw),Math.ceil(u.hp),u.max,
     u.dodge>0?'Dodge':u.mode,quant(Math.max(0,u.time)),quant(u.flash),u.target])}
 }
 return {submit,update}
}
export function validBattle(s){
 return s&&Number.isInteger(s.level)&&s.level>=-1&&s.level<=3&&Number.isInteger(s.kills)&&
 Number.isSafeInteger(s.wave)&&s.wave>=0&&Array.isArray(s.scores)&&s.scores.length<=4&&
 s.scores.every(r=>r&&Number.isInteger(r.slot)&&r.slot>=0&&r.slot<4&&typeof r.name==='string'&&r.name.length<=18&&Number.isSafeInteger(r.score)&&r.score>=0)&&
 Array.isArray(s.units)&&s.units.length<=32&&s.units.every(a=>Array.isArray(a)&&a.length===12&&
 Number.isInteger(a[0])&&typeof a[1]==='string'&&Object.hasOwn(health,a[1])&&typeof a[8]==='string'&&a[8].length<20&&
 a.every((v,i)=>i===1||i===8||Number.isFinite(v)&&Math.abs(v)<30000))&&
 Array.isArray(s.events)&&s.events.length<=64&&s.events.every(e=>Array.isArray(e)&&e.length===6&&Number.isInteger(e[0])&&
 typeof e[1]==='string'&&[e[2],e[3]].every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))&&
 Array.isArray(e[4])&&Number.isFinite(e[5])&&e[5]>=0&&e[5]<=40)
}
