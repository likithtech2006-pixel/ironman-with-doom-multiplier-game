import {Vector3 as V,MathUtils} from 'three'
import {wardSeconds} from './ward.js'

export const bossHP=12000
export const powers=['Ward','Arc beam','Blink','Cinder storm','Rush','Hex nova','Doomfall']
const combos=[
 ['Arc beam','Blink','Hex nova','Cinder storm','Rush','Doomfall'],
 ['Blink','Doomfall','Arc beam','Rush','Hex nova','Cinder storm'],
 ['Cinder storm','Rush','Arc beam','Blink','Hex nova','Doomfall']
]
const durations={'Arc beam':2.05,'Cinder storm':1.46,'Hex nova':.92,Blink:.58,Rush:.74,Doomfall:1.08}
export const beamDuration=1.55
const {sin,cos,PI}=Math
const Y=new V(0,1,0)

function aimAhead(out,pilot,seconds){
  return out.copy(pilot.p).addScaledVector(pilot.velocity,seconds)
}

// Seek a clear line of fire around the pilot. Preserve a way out by
// marking the impact point before a rush, nova or dive commits.
function flank(u,goal,groundAt,blocked){
  const dest=new V()
  for(let i=0;i<8;i++){
    const a=u.angle+i*PI/4
    dest.set(goal.x+sin(a)*11,goal.y+3,goal.z+cos(a)*11)
    dest.y=Math.max(dest.y,groundAt(dest.x,dest.z)+2)
    if(!blocked(dest,goal)){u.p.copy(dest);u.angle=a+2.4;return}
  }
  u.p.copy(goal).addScaledVector(Y,5)
}

export function rivalStep(u,targets,dt,age,groundAt,blocked,strike){
  const rage=u.hp<=u.max*.5
  u.ward=Math.max(0,u.ward-dt)
  u.defend=Math.max(0,u.defend-dt)
  u.evadeWait=Math.max(0,u.evadeWait-dt)
  u.flash=Math.max(0,u.flash-dt)
  if(u.ward<1e-6)u.ward=0
  if(!u.defend){
    u.ward=wardSeconds
    u.defend=rage?12:15
  }
  let enemy=targets.find(t=>t.slot===u.target)
  if(!enemy||!u.mode&&u.reload<=dt){
    // Rotate pressure through the squad instead of chasing the closest pilot forever.
    enemy=targets[u.cycle%targets.length]
    u.target=enemy.slot
  }
  const goal=enemy.p,dir=goal.clone().sub(u.p),dist=dir.length()
  dir.normalize()
  if(dist>210){
    flank(u,goal,groundAt,blocked)
    u.mode='';u.reload=.15;u.dodge=0
    return
  }
  u.yaw=Math.atan2(-dir.x,-dir.z)
  if(u.dodge>0){
    const side=u.cycle%2?1:-1
    const long=Math.min(dt,u.dodge)*32*side
    const next=u.p.clone().add(new V(dir.z*long,0,-dir.x*long))
    if(!blocked(u.p,next))u.p.copy(next)
    u.dodge=Math.max(0,u.dodge-dt)
    return
  }
  if(!u.mode){
    u.reload-=dt
    if(u.reload<=0){
      const seq=combos[Math.floor(u.cycle/6)%combos.length]
      u.mode=seq[u.cycle++%6]
      if(dist>37&&['Hex nova','Doomfall','Rush'].includes(u.mode))u.mode='Blink'
      if(blocked(u.p,goal))u.mode='Blink'
      u.time=durations[u.mode];u.burst=0;u.aim.copy(goal)
    }
  }
  const move=u.mode
  if(!move||move==='Arc beam'||move==='Cinder storm'||move==='Hex nova'){
    const close=move==='Hex nova'
    const speed=rage?88:72
    const travel=MathUtils.clamp(dist-(close?6:16),-14*dt,speed*dt)
    const side=sin(age*2.2)*(rage?14:10)*dt
    const next=u.p.clone().addScaledVector(dir,travel).add(new V(dir.z*side,0,-dir.x*side))
    next.y=Math.max(next.y,groundAt(next.x,next.z)+1.5)
    if(!blocked(u.p,next))u.p.copy(next)
    else if(!move)flank(u,goal,groundAt,blocked)
  }
  if(!move)return
  u.time=Math.max(0,u.time-dt)
  const left=u.time
  const force=n=>Math.round(n*(rage?1.22:1))
  if(move==='Arc beam'){
    // Wind up for half a second, then track continuously. The beam
    // lags a fast sidestep. One damage pulse per armor recovery window.
    const lead=aimAhead(new V(),enemy,.06)
    u.aim.lerp(lead,1-Math.exp(-(rage?12:9)*dt))
    if(left<=beamDuration-u.burst*.275&&u.burst<6){
      strike(u,targets,move,force(12),2.45,u.aim,true)
      u.burst++
    }
  }else if(move==='Cinder storm'){
    if(left<=1.08-u.burst*.21&&u.burst<6){
      const mark=targets[(targets.indexOf(enemy)+Math.floor(u.burst/3))%targets.length]
      aimAhead(u.aim,mark,.14)
      u.aim.x+=((u.burst%3)-1)*2.6
      strike(u,targets,move,force(17),4.6)
      u.burst++
    }
  }else if(move==='Blink'&&left<.33&&!u.burst){
    flank(u,goal,groundAt,blocked);u.burst=1;u.aim.copy(goal)
  }else if(move==='Rush'||move==='Doomfall'){
    const dive=move==='Doomfall',commit=dive?.39:.32
    if(left>commit){
      aimAhead(u.aim,enemy,.19)
      if(dive)u.p.y+=dt*23
    }else{
      u.p.lerp(u.aim,Math.min(1,dt/(dt+left)))
      u.p.y=Math.max(groundAt(u.p.x,u.p.z)+.1,u.p.y)
    }
  }
  if(left>1e-6)return
  if(move==='Hex nova')strike(u,targets,move,force(32),21,u.p)
  if(move==='Doomfall')strike(u,targets,move,force(32),15)
  if(move==='Rush')strike(u,targets,move,force(25),6)
  if(move==='Blink')strike(u,targets,move,force(15),4)
  u.mode=''
  u.reload=rage?.15:.29
}
