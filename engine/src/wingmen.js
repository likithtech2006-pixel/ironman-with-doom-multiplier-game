import {ward} from './ward.js'
import {Vector3,MathUtils} from 'three'
import {createHero} from './hero.js'
import {levitation} from './doom-motion.js'

// Keep at most three extra rigs. Reuse the same seats across joins and
// departures, since meshes and textures are shared with the local hero.
export function wingmen(scene,camera,pos,labels,makeDoom,fx){
  const pool=[],point=new Vector3(),target=new Vector3(),look=new Vector3()
  function make(){
    const hero=createHero(scene)
    hero.quality('low')
    const label=document.createElement('span')
    label.className='wingTag';labels.append(label)
    const pilot={hero,label,vel:new Vector3(),drive:levitation(),guest:null,visible:false}
    return pilot
  }
  function hide(p){
    p.hero.root.visible=p.visible=false
    p.label.hidden=true
  }
  function clear(){for(const p of pool)hide(p)}
  function draw(dt,t,roster){
    let i=0
    for(const guest of roster){
      const a=guest.pose
      if(!a)continue
      const p=pool[i]??(pool[i]=make());i++
      const {hero,label,vel}=p,root=hero.root
      const fresh=!p.visible||p.guest!==guest.name
      p.guest=guest.name;p.visible=true
      if(p.last!==a){p.last=a;p.at=t}
      const paused=a[13]===1
      vel.fromArray(a,6)
      if(paused)vel.setScalar(0)
      target.fromArray(a).addScaledVector(vel,MathUtils.clamp(t-p.at,0,.12))
      const blend=fresh||target.distanceToSquared(root.position)>3600?1:1-Math.exp(-dt*18)
      root.position.lerp(target,blend)
      const turn=a[3]-root.rotation.y
      root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*blend
      const distance=pos.distanceTo(root.position)
      root.visible=distance<260&&distance>.65
      const transformed=a[12]===1
      if(root.visible){
        const speed=vel.length(),fly=a[11],pitch=a[4],bank=a[5]
        if(transformed&&!p.doom&&!p.loading&&!p.failed){
          p.loading=true
          makeDoom(hero).then(rig=>{p.doom=rig}).catch(()=>{p.loading=false;p.failed=true})
        }
        const dark=!!(transformed&&p.doom)
        hero.pivot.visible=!dark
        if(p.doom){p.doom.root.visible=dark;if(!dark)p.doom.cut.value=-10}
        if(dark&&a[15]&&!p.ward){
          p.ward=ward(root);p.ward.shell.position.y=1.2
        }
        p.ward?.draw(t,+(dark&&a[15]))
        const fire=a[16]
        look.set(0,Math.sin(pitch),-Math.cos(pitch)).applyQuaternion(root.quaternion)
        if(dark){
          const state=p.drive.state
          state.phase+=dt*speed*1.4;state.bank=bank
          p.doom.pose(dt,t,1,look,fire===1,fire===2,!!a[15],vel,!!fly,state,{castT:3,castHand:1})
        }else{
          hero.update(dt,{time:t,suit:a[10],fly,grounded:!fly,run:fly?0:Math.min(speed/6,1),
            action:fire===1?'pulse':fire===2?'beam':'idle',phase:fire?.4:0,
            sprint:fly?0:MathUtils.smoothstep(speed,6,12),speed,boost:a[9],bank,pitch,vy:vel.y,
            vertical:MathUtils.clamp(vel.y/20,-1,1)})
        }
        if(fire&&fx&&(fresh||t>=(p.nextShot||0))){
          const beam=dark?fire===1:fire===2
          p.nextShot=t+(beam?.08:.24)
          const wrist=dark?(beam?p.doom.left:p.doom.right):hero.palms[0]
          wrist.getWorldPosition(point)
          target.copy(point).addScaledVector(look,26)
          fx.shot(point,target,beam,dark?0x40ff97:0xffc46c)
        }
      }
      point.copy(root.position);point.y+=2.5
      point.applyMatrix4(camera.matrixWorldInverse)
      const behind=point.z>=0
      point.z=Math.min(-.01,-Math.abs(point.z))
      point.applyMatrix4(camera.projectionMatrix)
      let x=point.x,y=-point.y
      if(behind){x=Math.sign(x||1)*Math.max(1.4,Math.abs(x));y=0}
      const ratio=Math.max(1,Math.abs(x)/.84,Math.abs(y)/.7)
      label.style.left=(50+50*x/ratio)+'%'
      label.style.top=(50+50*y/ratio)+'%'
      const arrow=ratio===1?'':Math.abs(x)>Math.abs(y)?x>0?'→ ':'← ':y>0?'↓ ':'↑ '
      const text=arrow+guest.name+(transformed?' · Doom':'')+' · '+Math.round(distance)+' m'+(a[14]?' · Down':paused?' · Paused':'')
      if(text!==label.textContent)label.textContent=text
      label.hidden=false
    }
    for(;i<pool.length;i++)hide(pool[i])
  }
  return {draw,clear}
}
