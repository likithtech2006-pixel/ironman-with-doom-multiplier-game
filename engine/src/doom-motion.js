import {Vector3 as V,Quaternion as Q,MathUtils} from 'three'
const {lerp,damp,clamp,smoothstep}=MathUtils,{sin,cos,PI,abs}=Math

// Levitation controls velocity. The shared swept capsule still handles walls,
// ceilings, moving decks and the harbour, including during a phase step.
export function levitation(){
 const wish=new V(),dash=new V()
 const state={rush:0,blink:0,wait:0,plunge:0,recover:0,nova:0,cast:0,bank:0,phase:0}
 function clear(){for(const k in state)state[k]=0}
 function ability(key,air,forward,right,x,z){
   if(state.plunge||state.blink||state.nova>.75)return false
   if(key==='KeyV'&&!state.wait){
     dash.copy(forward).multiplyScalar(x||z?z:1).addScaledVector(right,x).normalize()
     state.blink=.165;state.wait=1.25;return true
   }
   if(key==='KeyQ'&&!state.recover&&air){state.plunge=.97;return true}
   if(key==='KeyE'&&!state.cast){state.cast=4.5;state.nova=1;return true}
   return false
 }
 function move(dt,vel,forward,right,x,z,climb,fast,air){
   for(const key of ['blink','wait','recover','cast','nova'])state[key]=Math.max(0,state[key]-dt)
   const sprint=fast&&(abs(x)+abs(z)>.1)&&!state.plunge
   state.rush=damp(state.rush,+sprint,sprint?5:9,dt)
   state.bank=damp(state.bank,-x*.31,7,dt)
   if(state.blink>0){vel.copy(dash).multiplyScalar(92);return true}
   if(state.plunge){
     state.plunge=Math.max(.001,state.plunge-dt)
     if(state.plunge>.74){vel.multiplyScalar(Math.exp(-dt*11));vel.y=4.6}
     else{
       vel.copy(forward);vel.y=0;vel.normalize().multiplyScalar(28)
       vel.y=-78
     }
     return true
   }
   wish.copy(forward);wish.y=0;wish.normalize().multiplyScalar(z).addScaledVector(right,x).clampLength(0,1)
   const rise=!air&&(climb>0||sprint)
   air=air||rise
   wish.multiplyScalar(air?26+51*state.rush:5.8)
   if(air){
     // Keep level with the default over-shoulder camera pitch.
     const slope=Math.sign(forward.y)*Math.max(0,abs(forward.y)-.11)/.89
     wish.y=rise?14:climb*(16+11*state.rush)+slope*z*(9+43*state.rush)
     vel.lerp(wish,1-Math.exp(-dt*(sprint?5.5:8.5)))
     if(rise)vel.y=Math.max(vel.y,9)
   }else{
     vel.x=damp(vel.x,wish.x,16,dt);vel.z=damp(vel.z,wish.z,16,dt)
     vel.y=Math.max(-52,vel.y-32*dt)
   }
   if(!air)state.phase+=Math.hypot(vel.x,vel.z)*dt*2*PI/2.95*(z<0?-1:1)
   return air
 }
 function impact(){
   if(!state.plunge)return false
   state.plunge=0;state.recover=1.6;return true
 }
 return {state,ability,move,impact,clear}
}

// Angular corrections are evaluated in the pilot's local frame, never the
// imported FBX axes. Every frame starts from the original joint rotations.
export function doomMotion(bones,root,hero,cut,space){
 const rest=new Map(),sides=[],cloth=[]
 for(const [name,b] of Object.entries(bones)){
   if(/^Cloak\d*$/.test(name)){
     const i=Number(name.slice(5))
     cloth.push({b,row:i%7,lane:Math.floor(i/7)-1.5})
   }
   if(/Cloak|Spine|Neck|Head|Arm|Hand|Leg|Foot|Shoulder/.test(name))rest.set(b,b.quaternion.clone())
 }
 for(const [side,sign] of [['Left',-1],['Right',1]]){
   const [arm,fore,hand,hip,knee,foot,toe]=['Arm','ForeArm','Hand','UpLeg','Leg','Foot','ToeBase'].map(k=>bones[side+k])
   if(!toe||!arm||!hand)throw Error('Doom joint missing')
   sides.push({sign,arm,fore,hand,hip,knee,foot,toe,cast:0})
 }
 const p=new V(),v=new V(),q=new Q(),parent=new Q(),base=new Q(),inv=new Q(),target=new V(),local=new V()
 function turn(b,x,y,z){
   if(!b)return
   b.parent.getWorldQuaternion(parent).invert()
   v.set(x,y,z)
   const angle=v.length()
   if(angle>.00001)b.quaternion.premultiply(q.setFromAxisAngle(v.normalize().applyQuaternion(base).applyQuaternion(parent),angle))
 }
 function point(b,end,x,y,z,w=1){
   b.getWorldPosition(p);end.getWorldPosition(v).sub(p).normalize()
   target.set(x,y,z).normalize().applyQuaternion(base)
   b.parent.getWorldQuaternion(parent)
   q.setFromUnitVectors(v,target).multiply(parent).premultiply(parent.invert()).multiply(b.quaternion)
   b.quaternion.slerp(q,w)
 }
 let float=0,stride=0,flow=0,land=0,guardWeight=0,thrust=0
 function pose(dt,t,progress,face,beam,bolt,guard,vel,air,state,player){
   root.visible=progress>0
   if(!root.visible){cut.value=-10;return}
   hero.root.getWorldQuaternion(base);inv.copy(base).invert()
   const speed=Math.hypot(vel.x,vel.z),pace=clamp(speed/6,0,1)
   const dive=state.plunge?smoothstep(.96-state.plunge,.08,.33):0
   const coil=state.plunge?smoothstep(state.plunge,.72,.93):0
   const blast=sin(PI*state.nova),blink=sin(PI*state.blink/.165)
   float=damp(float,+air,9,dt)
   flow=damp(flow,clamp(speed/66,0,1),6,dt)
   land=damp(land,Math.max(0,state.recover-1.22)*2.6,19,dt)
   stride=damp(stride,air?0:pace,11,dt)
   thrust=damp(thrust,clamp(-local.copy(vel).applyQuaternion(inv).z/60,-.42,1),8,dt)
   const walk=sin(state.phase)*stride,breathe=sin(t*2.55)
   const transition=smoothstep(progress,.55,1)
   // The original Cinderglass glide banks the whole body. The leg targets
   // below are in pilot space, so extend them along the same flight path.
   const fast=float*smoothstep(thrust,.28,.94)*(1-dive)
   const glide=float*(.09+.44*thrust+.64*fast)*(1-dive)
   const slope=Math.atan2(vel.y,Math.max(speed,1))
   const lean=clamp(glide-fast*slope,-.19,1.5)
   const hips=lean*transition
   root.position.copy(hero.pivot.position).lerp(p.set(0,1.034+float*(.07+.052*breathe+.17*fast)-.165*land-.053*stride*abs(walk),0),transition)
   root.quaternion.copy(hero.pivot.quaternion).slerp(q.identity(),transition)
   root.rotateZ(state.bank*.9*float*transition);root.rotateX(-hips)
   root.updateWorldMatrix(true,false);space.value.copy(root.matrixWorld).invert()
   cut.value=lerp(-1.25,1.26,progress)
   for(const [bone,rotation] of rest)bone.quaternion.copy(rotation)
   const kick=Math.exp(-player.castT*10),lead=player.castHand||1
   const bow=-.12*thrust-.11*stride-.38*land-.16*blink+.09*dive+.03*breathe
   turn(bones.Spine,bow,.16*walk-.28*lead*kick,state.bank*(1-.85*float))
   turn(bones.Spine2,-.06*float+.18*kick,-.15*guardWeight,.04*sin(t*2.1))
   turn(bones.Neck,.43*hips-.69*bow+face.y*.31,.04*sin(t*1.3),-state.bank*.61)
   turn(bones.Head,.27*hips+.035*breathe+.12*kick,0,0)
   local.copy(face).applyQuaternion(inv)
   // Keep the sphere up independently of the arm pose.
   const braced=guard&&!state.plunge&&!state.blink&&!state.nova
   guardWeight=damp(guardWeight,braced?1-fast:0,15,dt)
   for(const s of sides){
     const {arm,fore,hand,hip,knee,foot,toe,sign}=s
     const step=sign*walk,bend=Math.max(0,sign*cos(state.phase))*stride
     const high=sign<0,extend=high?dive:0
     const tuck=land*.67+coil*.84+(high?.37:.05)*float*(1-.8*fast)+(high?0:dive*.64)
     const swing=step*.69-hips+flow*(high?.15:-.065)+tuck+.35*bend
     point(hip,knee,sign*(.115+.12*float),-cos(swing),-sin(swing)-extend*.94)
     const shin=step*.53-bend*1.28-.22*float-hips-tuck*(1-.73*fast)
     point(knee,foot,sign*.04,-cos(shin),-sin(shin)-extend*1.5)
     point(foot,toe,sign*.12,-.62-.98*float+1.19*fast,-1+.48*flow+1.48*fast)
     const casting=bolt&&sign===lead,release=kick*(sign===lead?1:0)
     s.cast=damp(s.cast,casting||beam&&high?1:0,17,dt)
     const brace=guardWeight*(1-Math.max(s.cast,release))
     const w=Math.max(s.cast,release,brace*.81)
     const spread=.22+float*.34+.72*blast+.39*blink
     const trail=.15+flow*.92+fast*.58+step*.65+.13*sin(t*2+sign)
     point(arm,fore,sign*spread,-1+blast+.86*fast,trail)
     point(fore,hand,sign*.23,-.76+.61*blast+.59*fast,-.36+flow*1.45+step*.48)
     if(w>.001){
       const split=brace*.42
       point(arm,fore,local.x+sign*(.23+split),local.y-.29-.57*release,local.z+.31*release,w)
       point(fore,hand,local.x-sign*split,local.y+.14+.19*release+.7*brace,local.z,w)
     }
     turn(hand,-.24*float+.49*w,sign*.26*w,sign*(.26*float-.44*w))
   }
   for(const {b,row,lane} of cloth){
     const ripple=sin(t*(3.6+flow*5)-row*.94+lane*.62)
     turn(b,-(row===1?.27:.062)*flow*(1-fast)-.032*float+.048*ripple*(.42+flow)+.046*land,
       .015*lane*ripple,.018*lane*(float+blast)+state.bank*.18)
   }
   root.updateMatrixWorld(true)
 }
 return {root,pose,cut,right:bones.RightHand,left:bones.LeftHand}
}
