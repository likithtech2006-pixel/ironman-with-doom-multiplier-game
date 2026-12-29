import {points} from './score-rules.js'
import {CAPITAL_HP} from './altitude36.js'
import {bossHP,rivalStep} from './doom-rival.js'
export {bossHP,powers} from './doom-rival.js'
// Authoritative room simulation. Only the host advances opponents.
// Coordinates are in the same world space as the single-player city.
import {Vector3 as V,MathUtils} from 'three'
const {cos,sin,PI}=Math
export const stages=['Invasion','Hard','Doom','Endless']
const formations=[
  {raider:4,wing:2,archer:4,blade:4,bike:6,fighter:2,capital:1},
  {warden:4,wing:4,archer:5,spear:5,bike:8,fighter:4,capital:2},
  {doom:1}
]
const health={raider:45,warden:110,wing:60,archer:35,blade:35,spear:45,bike:80,fighter:155,capital:CAPITAL_HP,doom:bossHP}
const ground=new Set(['raider','warden','archer','blade','spear'])
export const radius=kind=>kind==='capital'?42:kind==='fighter'?4.7:kind==='bike'?2.1:kind==='doom'?1.45:1.04
export const elevation=kind=>kind==='capital'||kind==='fighter'||kind==='bike'?0:1.12
const quant=n=>Math.round(n*100)/100
const pack=v=>v.toArray().map(quant)
export function privatePatrol({groundAt=()=>0,blocked=()=>false,solo=false}={}){
 // Bind difficulty to the selected mode. A squad with one surviving pilot
 // still plays by the multiplayer rules.
 const soloScale=solo ? .9 : 1
 const extraWarning=solo ? .15 : 0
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
       const giant=kind==='capital',side=i===0?1:-1
       if(giant)p.set(center.x+(i?-62:12),center.y+55+i*18,center.z-103-i*18)
       const allies=scores.size-1
       const scale=level===0?1:level===1?1.85:1.85+Math.min(1,wave*.075)
       const baseHP=boss?bossHP+5500*allies:health[kind]*scale*(1+allies*.21)
       const max=Math.round(baseHP*(boss||giant?soloScale:1))
       units.push({id:++id,kind,p,hp:max,max,angle,air,boss,target:0,yaw:0,mode:'',time:0,flash:0,cycle:0,
         reload:boss?.3:giant?1.9+i*1.6:level===0?1.4+index*.15:.65+index*.078,
         defend:3.4,ward:0,giant,side,aim:new V(),dodge:0,evadeWait:0})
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
     if(!u||!source||u.hp<=0||u.ward>0||u.dodge>0||u.p.distanceTo(source.p)>690)continue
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
     if(u.boss&&u.evadeWait<=0&&!['Rush','Doomfall','Blink'].includes(u.mode)){
       u.dodge=.32;u.evadeWait=u.hp<=u.max*.5?1.18:1.85
       u.angle+=PI*.5
     }
   }
   hits=[];units=units.filter(u=>u.hp>0)
 }
 function strike(u,targets,type,force,reach,center=u.aim,beam=false){
   const origin=u.p.clone();origin.y+=elevation(u.kind)
   const victims=[]
   const line=beam?center.clone().sub(origin):null
   for(const a of targets){
     let closest=center
     if(beam){
       const along=a.p.clone().sub(origin).dot(line)/Math.max(.01,line.lengthSq())
       closest=origin.clone().addScaledVector(line,MathUtils.clamp(along,0,1))
     }
     if(a.p.distanceToSquared(closest)>reach*reach||blocked(origin,a.p))continue
     victims.push(a.slot)
   }
   events.push([++sequence,type,pack(origin),pack(center),victims,Math.round(force*soloScale)])
 }
 function giantStep(u,enemy,targets,dt,hard){
   // Broadside passes above the squad. Offset the second ship's orbit
   // and fire times so the two hulls do not overlap on the approach.
   const a=age*(hard?.24:.17)*u.side+(u.side<0?-.62:.12)
   const goal=enemy.p.clone().add(new V(sin(a)*104,56+(u.side<0?20:0)+7*sin(a*2),-cos(a)*104))
   const delta=goal.sub(u.p)
   u.p.add(delta.clampLength(0,dt*(hard?53:38)))
   u.yaw=Math.atan2(-u.side*cos(a),-u.side*sin(a))
   if(!u.mode){
     u.reload-=dt
     if(u.reload>0||u.p.distanceTo(enemy.p)>350)return
     u.mode='Barrage';u.time=hard?1.92:2.44;u.burst=0
     u.aim.copy(enemy.p).addScaledVector(enemy.velocity,.26)
   }
   const count=hard?5:3
   if(u.burst<count&&u.time<=(count-1-u.burst)*.25+.08){
     const at=u.aim.clone()
     if(u.burst){
       const side=u.burst%2?1:-1
       at.copy(enemy.p).addScaledVector(enemy.velocity,.25)
       at.x+=side*(hard?4:5)
     }
     strike(u,targets,u.mode,hard?18:12,hard?7:5.75,at)
     u.burst++
   }
   if(u.burst===count){u.mode='';u.reload=hard?3.15:6.6}
 }
 function step(u,targets,dt){
   if(u.boss)return rivalStep(u,targets,dt,age,groundAt,blocked,strike)
   const hard=level!==0
   let enemy=targets.find(p=>p.slot===u.target)
   if(!enemy||!u.mode){
     enemy=targets.reduce((a,b)=>u.p.distanceToSquared(a.p)<u.p.distanceToSquared(b.p)?a:b)
     if(hard&&u.air)enemy=targets[(u.id+u.cycle)%targets.length]
     u.target=enemy.slot
   }
   const goal=enemy.p
   const dir=goal.clone().sub(u.p),dist=dir.length()
   u.yaw=Math.atan2(-dir.x,-dir.z)
   u.flash=Math.max(0,u.flash-dt)
   u.time=Math.max(0,u.time-dt)
   if(u.giant)return giantStep(u,enemy,targets,dt,hard)
   const melee=['blade','spear','raider','warden'].includes(u.kind)
   if(!u.mode){
     const gap=melee?1.85:u.kind==='fighter'?43:19
     const speed=u.air?(hard?38:19):(hard?8.6:4.6)
     if(!u.air)dir.y=0
     const travel=MathUtils.clamp(dir.length()-gap,-speed*.45*dt,speed*dt)
     u.p.addScaledVector(dir.normalize(),travel)
     if(u.air){
       const drift=hard?10:4
       u.p.x+=cos(age*.72+u.angle)*dt*drift
       u.p.z+=sin(age*.72+u.angle)*dt*drift
       u.p.y=Math.max(groundAt(u.p.x,u.p.z)+2,u.p.y)
     }else u.p.y=groundAt(u.p.x,u.p.z)+.05
     u.reload-=dt
     if(u.reload>0||dist>(melee?3.6:hard?215:155))return
     u.aim.copy(goal);u.mode=melee?'Strike':'Bolt'
     u.time=(hard?.53:.88)+extraWarning
     u.cycle++
   }
   if(hard&&u.time>.19+extraWarning)u.aim.copy(goal).addScaledVector(enemy.velocity,.15)
   if(u.time>0)return
   strike(u,targets,u.mode,hard?(melee?17:12):5,melee?3.6:hard?3.35:2.7)
   u.mode='';u.reload=hard?1.28+(u.id%7)*.096:3.4
 }
 function update(roster,dt){
   for(const {slot,name} of roster){
     if(!scores.has(slot))scores.set(slot,{slot,name,score:0,counts:{}})
   }
   const targets=roster.filter(p=>p.pose&&!p.pose[13]&&!p.pose[14]).map(p=>({slot:p.slot,velocity:new V().fromArray(p.pose,6).clampLength(0,110),p:new V().fromArray(p.pose).add(new V(0,1,0))}))
   events=[]
   if(targets.length){
     if(level<0)start(targets[0].p)
     age+=dt
     damage(targets,dt)
     // Do not strand a squad behind unreachable ground units. Sustained
     // combat also advances the encounter on a timed reinforcement cycle.
     const clearSky=!units.some(u=>u.giant)
     if(!units.length||level===0&&age>=60||level===1&&age>=85&&clearSky||level===3&&age>=85)start(targets[0].p)
     for(const u of units)step(u,targets,dt)
   }
   hits=[]
   return {level,kills,wave,scores:Array.from(scores.values(),r=>({...r,counts:{...r.counts}})),events,units:units.map(u=>[u.id,u.kind,...pack(u.p),quant(u.yaw),Math.ceil(u.hp),u.max,
     u.dodge>0?'Dodge':u.mode,quant(Math.max(0,u.time)),quant(u.flash),u.target,quant(u.ward),...pack(u.aim)])}
 }
 return {submit,update}
}
export function validBattle(s){
 return s&&Number.isInteger(s.level)&&s.level>=-1&&s.level<=3&&Number.isInteger(s.kills)&&
 Number.isSafeInteger(s.wave)&&s.wave>=0&&Array.isArray(s.scores)&&s.scores.length<=4&&
 s.scores.every(r=>r&&Number.isInteger(r.slot)&&r.slot>=0&&r.slot<4&&typeof r.name==='string'&&r.name.length<=18&&Number.isSafeInteger(r.score)&&r.score>=0)&&
 Array.isArray(s.units)&&s.units.length<=32&&s.units.every(a=>Array.isArray(a)&&a.length===16&&
 Number.isInteger(a[0])&&typeof a[1]==='string'&&Object.hasOwn(health,a[1])&&typeof a[8]==='string'&&a[8].length<20&&
 a.every((v,i)=>i===1||i===8||Number.isFinite(v)&&Math.abs(v)<30000))&&
 Array.isArray(s.events)&&s.events.length<=64&&s.events.every(e=>Array.isArray(e)&&e.length===6&&Number.isInteger(e[0])&&
 typeof e[1]==='string'&&[e[2],e[3]].every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))&&
 Array.isArray(e[4])&&Number.isFinite(e[5])&&e[5]>=0&&e[5]<=40)
}
