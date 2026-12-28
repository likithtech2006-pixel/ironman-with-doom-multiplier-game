import {ivory} from './ivory.js'
import {wardSeconds} from './ward.js'
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {doomMotion,levitation} from './doom-motion.js'
import {sorcery} from './doom-effects.js'
import {createBeam} from './cinder-beam.js'
import {createMagic} from './cinder.js'

const V=T.Vector3,{smoothstep,lerp}=T.MathUtils
export const doomKit=()=>({title:'Doom',color:0x21ff91,damage:2.25,doom:true})

// Return true for either chord, including auto-repeat and an already equipped form.
export function formShortcut(e,active,transform){
 if(!e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||!['KeyD','KeyI'].includes(e.code))return false
 e.preventDefault()
 if(!e.repeat&&active!==(e.code==='KeyD'))transform()
 return true
}

// Retain the uploaded bind matrices and the shared nano reveal plane.
export function mountDoom(model,hero,boss=false,previewOnly=false){
 const root=new T.Group(),bones={},cut={value:-10},space={value:new T.Matrix4()}
 // Move the same reveal boundary through both suits. Iron Man's helmet
 // stays in place until Doom's mask reaches it, even during a bank.
 const plates=new Set()
 if(!previewOnly)hero.pivot.traverse(o=>{
   if(!o.isMesh)return
   for(const m of Array.isArray(o.material)?o.material:[o.material]){
     if(!m?.isMeshStandardMaterial||plates.has(m))continue
     plates.add(m)
     const original=m.onBeforeCompile,key=m.customProgramCacheKey()
     m.customProgramCacheKey=()=>key+'|nano-retract'
     m.onBeforeCompile=function(shader,renderer){
       original.call(this,shader,renderer)
       if(!shader.vertexShader.includes('#include <project_vertex>'))return
       shader.uniforms.nanoCut=cut;shader.uniforms.nanoSpace=space
       shader.vertexShader='uniform mat4 nanoSpace; varying float plateY;\n'+shader.vertexShader.replace('#include <project_vertex>',
         '#include <project_vertex>\n plateY=(nanoSpace*modelMatrix*vec4(transformed,1.)).y;')
       shader.fragmentShader='uniform float nanoCut; varying float plateY;\n'+shader.fragmentShader.replace('void main() {',
         'void main() { if(nanoCut > -2. && plateY < nanoCut - .029) discard;')
     }
     m.needsUpdate=true
   }
 })
 root.visible=false;hero.root.add(root)
 model.rotation.y=Math.PI;model.scale.setScalar(.367);model.position.set(-.012,-1.013,0)
 root.add(model)
 model.traverse(o=>{
   if(o.isBone&&!o.name.includes("_end"))bones[o.name.split('_')[0].replace('mixamorig','')]=o
   if(!o.isMesh)return
   o.frustumCulled=false
   const finish=boss&&ivory[o.material.name]
   if(finish){
     o.material.metalness=finish[0];o.material.roughness=finish[1]
     o.material.customProgramCacheKey=()=>'ivory-'+finish[2]
   }
   o.material.onBeforeCompile=shader=>{
     if(finish&&finish[2]!==0){
       // Keep the sculpted folds, seams and engraving from the shared atlas.
       shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
         #include <map_fragment>
         vec3 texel=diffuseColor.rgb;
         float brightness=dot(texel,vec3(.21,.72,.07));
         float cloth=${finish[2]===3?'1.0':'smoothstep(.002,.027,texel.g-max(texel.r,texel.b))'};
         vec3 porcelain=vec3(.93,.96,1.)*clamp(.21+pow(brightness,.36)*1.56,.2,1.);
         vec3 steel=vec3(.82,.92,1.)*clamp(.025+pow(brightness,.65)*1.52,.04,.94);
         diffuseColor.rgb=mix(steel,porcelain,cloth);`)
         .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n metalnessFactor=mix(metalnessFactor,.045,cloth);')
     }
     shader.uniforms.nanoCut=cut;shader.uniforms.nanoSpace=space
     shader.vertexShader='uniform mat4 nanoSpace; varying vec3 nanoPos;\n'+shader.vertexShader.replace('#include <project_vertex>',
       '#include <project_vertex>\n nanoPos=(nanoSpace*modelMatrix*vec4(transformed,1.)).xyz;')
     shader.fragmentShader='uniform float nanoCut; varying vec3 nanoPos;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
       vec3 cell=floor(nanoPos*37.);
       float h=nanoCut-nanoPos.y+.055*(fract(sin(dot(cell,vec3(57.1,117.3,29.2)))*43758.5)-.5);
       if(h<0.)discard;
       outgoingLight+=vec3(.08,1.5,.68)*(1.-smoothstep(.0,.047,h));
       outgoingLight+=vec3(.025,.32,.17)*pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
       #include <opaque_fragment>`)
   }
 })
 return doomMotion(bones,root,hero,cut,space)
}

export function doomForm({hero,scene,camera,pos,vel,actions,sound,change,notify,shake,renderer,load=async()=>{
 const res=await fetch('./doom.glb',{signal:AbortSignal.timeout(25000)})
 if(!res.ok)throw new Error('Doom armor HTTP '+res.status)
 return new GLTFLoader().parseAsync(await res.arrayBuffer(),'./')
}}) {
 const field=new T.Group(),face=new V(),aim=new V(),direction=new V(),hitPoint=new V()
 scene.add(field);field.visible=false
 const drive=levitation(),spells=sorcery(field)
 const player={castHand:1,pos,vel,castT:2,shieldW:0,magicW:0,holdW:0}
 const up=new V(0,1,0),origin=new V(),shotDir=new V()
 let template,rig,magic,beam,preparing,revision=0,waiting=false,goal=0,progress=0,active=false,reload=0,reloadSound=0,queue=0,shout,beamHold=0
 function trace(p,d,len,r){
   return actions.aimTrace(p,d,len,r)
 }
 const context={scene:field,camera,player,aim,time:5,shake,
   sound(id){if(id==='bolt'){queue=0;sound.combat('orb');shake(.085)}if(id==='boom')sound.combat('absorb');if(id==='shield')sound.combat('guard')},
   contact(p,v,dt){return trace(p,shotDir.copy(v).normalize(),v.length()*dt,.36)},
   wreck(point,r,force,dir,enemy,wing){
     actions.hit({point:point.clone(),dir:dir.clone(),enemy,radius:wing?3.4:6.2,damage:wing?62:140,type:'cinder'})
   },
   cut(dt,dir){
     const h=context.contactPoint
     if(reload<=0){
       reload=.075
       actions.hit({...h,dir:dir.clone(),radius:4.4,damage:53,type:'sweep'})
     }
   }}
 function blast(size,damage){
   const point=pos.clone();point.y+=.68
   spells.pulse(point,size)
   actions.hit({point,dir:up.clone(),radius:size/1.17,damage,type:'hex'})
   sound.combat('parry');shake(.44)
 }
 function ability(key,...args){
   if(!active||!drive.ability(key,...args))return false
   if(key==='KeyE')blast(17,168)
   else sound.combat('orb')
   return true
 }
 function impact(){
   if(!active||!drive.impact())return false
   vel.setScalar(0);blast(21,220);return true
 }
 let wardLeft=0,recharge=0,held=false
 function clear(){
   wardLeft=recharge=0;held=false
   drive.clear();spells.clear();magic?.clear()
   beam?.clear()
   player.beam=false;context.aimTarget=context.contactPoint=null
   player.beamW=player.magicW=player.shieldW=queue=reload=beamHold=reloadSound=0
   scene.userData.beamShade=0
   player.shield=player.magic=false;player.castHand=1;player.castT=2
 }
 function speak(){
   notify('I am Doom',2.1)
   if(document.getElementById('sound').getAttribute('aria-pressed')==='false'||!window.speechSynthesis||!window.SpeechSynthesisUtterance)return
   shout=new SpeechSynthesisUtterance('I am Doom.')
   shout.lang='en-US';shout.pitch=.62;shout.rate=.78;shout.volume=.8
   speechSynthesis.speak(shout)
 }
 function silence(){if(shout){window.speechSynthesis?.cancel();shout=null}}
 // Share one decode between background preparation and a first click.
 // Reset cancels the request to equip, never a subsequent request.
 function prepare(){
   if(preparing)return preparing
   preparing=load().then(({scene:model})=>{
     template=cloneRig(model)
     rig=mountDoom(model,hero)
     context.hero={sockets:{handR:rig.right,handL:rig.left},materials:{}}
     magic=createMagic(context)
     beam=createBeam(context)
     if(renderer?.compileAsync){
       renderer.compileAsync(rig.root,camera,scene).catch(e=>console.warn('Doom shader warmup',e))
     }
   }).catch(e=>{preparing=null;throw e})
   return preparing
 }
 async function companion(other,boss=false){
   await prepare()
   const copy=cloneRig(template)
   copy.traverse(o=>{if(o.isMesh)o.material=o.material.clone()})
   return mountDoom(copy,other,boss,true)
 }
 async function toggle(){
   if(waiting||progress!==goal)return
   const request=++revision
   waiting=true
   try{
     await prepare()
     if(revision!==request)return
     goal=1-goal;silence();sound.combat('orb')
   }catch(e){
     console.warn(e)
     if(request===revision)notify('Doom could not load. Try again.',3)
   }finally{if(request===revision)waiting=false}
 }
 function switchKit(on){
   active=on;field.visible=on
   clear()
   change(on)
 }
 function reset(){
   revision++;waiting=false;goal=progress=scene.userData.doomShade=0;silence()
   if(rig){rig.root.visible=false;rig.cut.value=-10;hero.pivot.visible=true}
   if(active)switchKit(false)
 }
 function update(dt,{time,yaw=0,pitch=0,flying=false,guard=false,primary=false,secondary=false,canFire=false,showcase=false}){
   if(!rig||(!goal&&!progress))return
   if(progress!==goal){
     progress=T.MathUtils.clamp(progress+(goal?1:-1)*dt/1.18,0,1)
     if((progress>=.53)!==active)switchKit(!active)
     if(progress===1){try{speak()}catch(e){console.warn(e)}}
     else if(progress===0)notify('Iron Man',1.4)
   }
   hero.pivot.visible=progress<1
   scene.userData.doomShade=smoothstep(progress,.24,1)
   context.time+=dt
   camera.getWorldDirection(face)
   wardLeft=Math.max(0,wardLeft-dt);recharge=Math.max(0,recharge-dt)
   if(guard&&!held&&active&&!showcase&&!recharge&&canFire){
     wardLeft=wardSeconds;recharge=wardSeconds+4;sound.combat('guard')
   }
   held=!!guard
   guard=wardLeft>1e-6
   const firing=active&&canFire&&!guard&&!drive.state.plunge&&drive.state.nova<.75
   if(primary&&firing&&!secondary)beamHold=.21
   if(!firing||secondary)beamHold=0
   const ray=firing&&beamHold>0&&queue<=0
   beamHold=Math.max(0,beamHold-dt)
   queue=Math.max(0,queue-dt)
   const bolt=firing&&!ray&&(secondary||queue>0)
   if(bolt&&player.castT>.24)player.castHand=magic.nextHand
   rig.pose(dt,time,progress,face,ray,bolt,guard,vel,flying,drive.state,player)
   if(!active||showcase)return
   player.face=yaw+Math.PI;player.yaw=yaw;player.pitch=pitch;player.castT+=dt
   player.magic=bolt;player.shield=guard
   player.beam=ray;player.beamW=lerp(player.beamW,+ray,1-Math.exp(-dt*32))
   player.magicW=lerp(player.magicW,+bolt,1-Math.exp(-dt*21))
   player.shieldW=lerp(player.shieldW,+guard,1-Math.exp(-dt*15))
   context.contactPoint=context.aimTarget=null
   if(ray||bolt){
     const world=actions.sight(camera.position,face,680)
     if(world)aim.copy(world.point)
     else aim.copy(camera.position).addScaledVector(face,680)
   }
   magic.update(dt)
   reload-=dt;reloadSound-=dt
   if(ray){
     rig.left.getWorldPosition(origin)
     direction.subVectors(aim,origin)
     const max=direction.length()
     const h=context.contactPoint=trace(origin,direction.normalize(),max+.5,.16)
     if(h)aim.copy(h.point)
     if(reloadSound<=0){sound.combat('orb');reloadSound=.31}
   }
   beam.update(dt)
   scene.userData.beamShade=1-beam.dim
   spells.draw(dt,time,drive.state,pos,vel)
 }
 function block(dir){
   if(!active||!player.shield)return false
   return magic.block(hitPoint.copy(magic.shield.position).addScaledVector(dir??face,dir?-2.13:2.13))
 }
 return {get guarding(){return !!player.shield},get weapon(){return player.shield?0:player.beam?1:player.magic?2:0},get shieldTime(){return wardLeft},get recharge(){return recharge},companion,drive,ability,impact,clear,toggle,reset,update,block,silence,cast(){queue=.39},prepare,get beamPower(){return player.beamW||0},get active(){return active},get busy(){return waiting||progress!==goal}}
}
