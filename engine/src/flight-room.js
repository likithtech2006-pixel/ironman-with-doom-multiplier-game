import {patrolView} from './patrol-view.js'
import {privatePatrol} from './private-patrol.js'
import {flightLink,normalizeCode,roomCode,pilotName,peerLibrary,capacity} from './flight-link.js'
import {wingmen} from './wingmen.js'
import {leaderboard} from './leaderboard.js'

export function flightRoom({scene,camera,pos,pose,launch,home,notify,makeDoom,world,fx,hurt}){
  const by=id=>document.getElementById(id)
  const dialog=by('flightRoom'),entry=by('roomEntry'),lobby=by('roomLobby'),status=by('roomNotice')
  const name=by('pilotName'),code=by('flightCode'),launchButton=by('roomLaunch')
  const marker=by('roomStatus'),button=by('multiplayer'),leave=by('leaveRoom')
  const pilots=wingmen(scene,camera,pos,by('wingLabels'),makeDoom,fx)
  const combat=patrolView({scene,camera,pos,makeDoom,fx,hurt,notify})
  const board=leaderboard()
  let revision=0,connection,localSlot=0,host=false,inFlight=false,last='',friends=[]
  let solo=null,elapsed=0,team='',step,latest,closing=false
  function busy(on){
    entry.setAttribute('aria-busy',String(on))
    for(const el of entry.elements)if(el.id!=='roomCancel')el.disabled=on
    by('roomCancel').textContent=on?'Cancel':'Back'
  }
  function page(next){
    step=next;status.textContent=''
    by('roomStart').hidden=next!=='start';by('roomChoice').hidden=next!=='choice'
    by('roomDetails').hidden=!['create','join'].includes(next)
    by('teamField').hidden=next!=='create';by('codeField').hidden=next!=='join'
    by('enterFlight').textContent=next==='join'?'Join room':'Create room'
    by('flightRoomTitle').textContent={start:'Multiplayer',choice:'Private room',create:'Create group',join:'Join group'}[next]
    if(!by('roomDetails').hidden)name.focus()
  }
  function reset(){
    revision++;connection?.close();connection=null;pilots.clear();combat.clear()
    friends=[];last='';inFlight=host=closing=false;solo=latest=null;elapsed=localSlot=0;team=''
    marker.hidden=leave.hidden=lobby.hidden=true;entry.hidden=false
    busy(false);page('start')
    document.body.classList.remove('squadron')
  }
  function begin(){
    inFlight=true;dialog.close();leave.hidden=marker.hidden=false
    leave.textContent=host?'Finish run':'Leave group'
    document.body.classList.add('squadron')
    launch(localSlot,true)
  }
  function results(submit){
    if(closing||!inFlight)return
    closing=true
    const mode=solo?'solo':'group'
    const run={mode,name:team,members:latest?.scores??[],submit:submit&&host,id:crypto.randomUUID()}
    const id=revision
    queueMicrotask(()=>{
      if(id!==revision)return
      home()
      board.show(run)
    })
  }
  function finish(){
    if(!inFlight||closing)return
    if(solo)results(true)
    else if(host)connection.finish()
    else results(false)
  }
  function receive({slot,active,players,team:group,battle,finished}){
    localSlot=slot;team=group
    friends=players.filter(p=>p.slot!==slot)
    if(active&&!inFlight)begin()
    if(active&&battle){
      latest=battle
      if(finished){results(true);return}
      combat.receive(battle,slot)
    }
    const key=JSON.stringify([active,players.map(p=>[p.slot,p.name])])
    if(last===key)return
    last=key
    const count=players.length+' / '+capacity
    marker.textContent=team+' · '+count
    by('roomMode').textContent=team+' · Invasion with Doom'
    by('pilotCount').textContent=count
    by('pilotList').replaceChildren(...players.map(p=>{
      const li=document.createElement('li'),role=document.createElement('span')
      li.textContent=p.name
      role.textContent=[p.slot===slot?'You':'',p.slot===0?'Host':''].filter(Boolean).join(' · ')
      li.append(role);return li
    }))
    lobby.hidden=false;entry.hidden=true
    launchButton.disabled=!host||players.length<2
    launchButton.textContent=host?'Start invasion':'Waiting for host'
    status.textContent=host?'Share the code. The roster locks when you launch.':'You will launch when the host starts.'
  }
  async function enter(){
    if(entry.getAttribute('aria-busy')==='true')return
    let user,key
    host=step==='create'
    try{
      user=pilotName(name.value)
      if(host){
        try{team=pilotName(by('teamName').value)}catch{throw Error('Enter a group name of up to 18 characters.')}
      }
      key=host?roomCode():normalizeCode(code.value)
    }catch(e){status.textContent=e.message;return}
    const id=++revision
    busy(true)
    status.textContent=host?'Creating room…':'Contacting host…'
    by('yourCode').textContent=key
    function failed(message){
      if(id!==revision||closing)return
      if(inFlight){results(false);return}
      const previous=step;reset();page(previous);status.textContent=message
    }
    try{
      if(!window.RTCPeerConnection)throw Error('Multiplayer needs a browser with WebRTC.')
      const Peer=await peerLibrary()
      if(id!==revision)return
      connection=flightLink({Peer,host,team,world,claims:combat.claims,name:user,code:key,receive,disconnected:failed,pose:()=>inFlight?pose():null})
    }catch(e){failed(e.message)}
  }
  button.onclick=()=>{if(!dialog.open){page('start');dialog.showModal()}}
  dialog.oncancel=()=>reset()
  dialog.onkeydown=e=>{
    e.stopPropagation()
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();enter()}
  }
  code.oninput=()=>{code.value=code.value.toUpperCase()}
  by('createFlight').onclick=()=>page('choice')
  by('groupFlight').onclick=()=>page('create')
  by('joinFlight').onclick=()=>page('join')
  by('soloFlight').onclick=()=>{
    host=true;solo=privatePatrol({...world,solo:true})
    marker.textContent='Single player'
    latest=solo.update([{slot:0,name:'Pilot',pose:null}],0)
    begin()
  }
  by('enterFlight').onclick=enter
  by('copyCode').onclick=async()=>{
    const key=by('yourCode').textContent
    try{await navigator.clipboard.writeText(key);status.textContent='Room code copied.'}
    catch{status.textContent='Share this room code with your friends · '+key}
  }
  by('roomCancel').onclick=()=>{
    if(entry.getAttribute('aria-busy')==='true')return reset()
    if(step!=='start')return page(step==='create'?'choice':'start')
    reset();dialog.close()
  }
  by('seeRanks').onclick=()=>{reset();dialog.close();board.show()}
  by('quitLobby').onclick=()=>{reset();dialog.close()}
  launchButton.onclick=()=>{
    if(!connection||launchButton.disabled||inFlight)return
    connection.start();connection.tick()
  }
  leave.onclick=finish
  window.addEventListener('pagehide',reset)
  return {reset,finish,ray:combat.ray,target:combat.target,damage:combat.damage,
    get connected(){return inFlight},get slot(){return localSlot},get patrol(){return inFlight},get open(){return dialog.open||board.open},
    draw(dt,t){
      if(!inFlight||closing)return
      if(solo){
        elapsed+=dt
        const a=pose()
        if(elapsed>=1/20||a[14]){
          solo.submit(0,combat.claims())
          latest=solo.update([{slot:0,name:'Pilot',pose:a}],elapsed);elapsed=0
          combat.receive(latest,0)
          if(a[14]){results(true);return}
        }
      }
      combat.draw(dt,t);pilots.draw(dt,t,friends)
    }
  }
}
