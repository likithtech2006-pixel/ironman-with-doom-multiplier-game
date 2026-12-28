import {privatePatrol,validBattle} from './private-patrol.js'
// The host owns the roster and launch state. Guests may only update their own pose.
export const capacity=4
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const roomCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>alphabet[n%32]).join('')
export function pilotName(value){
  const name=typeof value==='string'?value.trim().normalize('NFC'):''
  if(!name||name.length>18||/[\p{Cc}\p{Cf}]/u.test(name))throw Error('Enter a pilot name of up to 18 characters.')
  return name
}
export function normalizeCode(value){
  const code=value.trim().toUpperCase()
  if(code.length!==6||[...code].some(c=>!alphabet.includes(c)))throw Error('Enter the six-character room code.')
  return code
}
// x,y,z, yaw,pitch,bank, velocity x/y/z, boost, suit, flying, Doom, paused, down, ward, weapon
const limits=[20000,20000,20000,1e6,4,8,500,500,500,1.1,26,1,1,1,1,1,2]
export function validPose(p){
  return Array.isArray(p)&&p.length===limits.length&&p.every((n,i)=>Number.isFinite(n)&&Math.abs(n)<=limits[i]&&(i<10||n>=0&&Number.isInteger(n)))
}

let loading
export function peerLibrary(){
  if(window.Peer)return Promise.resolve(window.Peer)
  if(!loading)loading=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    const fail=()=>{clearTimeout(timer);script.remove();loading=null;reject(Error('Could not load multiplayer. Check your connection and retry.'))}
    const timer=setTimeout(fail,12000)
    script.referrerPolicy='no-referrer'
    script.src='https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js'
    script.onload=()=>{clearTimeout(timer);if(window.Peer)resolve(window.Peer);else fail()}
    script.onerror=fail
    document.head.appendChild(script)
  })
  return loading
}

export function flightLink({Peer,code,name,host,pose,receive,disconnected,team,world,claims=()=>[]}){
  name=pilotName(name);code=normalizeCode(code)
  if(host)team=pilotName(team)
  let finished=false
  const address='ironflight-v3-'+code
  const peer=new Peer(host?address:'pilot-'+crypto.randomUUID(),{secure:true,debug:0})
  const fight=host?privatePatrol(world):null
  let last=performance.now()
  const peers=new Map(),pending=new Map()
  let active=false,closed=false,ready=false,server=null,slot=0,interval
  const owner={slot:0,name,pose:null}
  const timer=setTimeout(()=>end('Connection timed out. Check the code or try the same Wi-Fi.'),20000)
  function end(message){
    if(closed)return
    closed=true;clearTimeout(timer);clearInterval(interval)
    for(const timeout of pending.values())clearTimeout(timeout)
    pending.clear();peers.clear()
    peer.destroy()
    if(message)disconnected(message)
  }
  function send(conn,data){
    if(!conn?.open||!data.finished&&conn.dataChannel?.bufferedAmount>32768)return
    try{conn.send(data)}catch{conn.close()}
  }
  function tick(){
    if(closed||!ready||finished)return
    const p=active?pose():null
    if(host){
      owner.pose=validPose(p)?p:null
      const players=[owner,...peers.values()]
      const now=performance.now()
      if(active&&fight)fight.submit(0,claims())
      const battle=active&&fight?fight.update(players,Math.min(.18,(now-last)/1000)):null
      last=now
      if(active&&owner.pose&&players.every(p=>p.pose?.[14]))finished=true
      for(const [c,guest] of peers)send(c,{active,slot:guest.slot,players,team,finished,battle})
      receive({active,slot:0,players,team,finished,battle})
    }else if(validPose(p))send(server,{pose:p,hits:claims()})
  }
  function admit(c){
    if(!host||closed||pending.size>=6){c.close();return}
    const cancel=()=>{clearTimeout(pending.get(c));pending.delete(c)}
    pending.set(c,setTimeout(()=>{cancel();c.close()},9000))
    const remove=()=>{cancel();if(peers.delete(c))tick()}
    c.on('close',remove);c.on('error',remove)
    c.on('data',data=>{
      if(closed)return
      const member=peers.get(c)
      if(member){if(active&&validPose(data?.pose)){member.pose=data.pose;fight?.submit(member.slot,data.hits)}return}
      if(!pending.has(c))return
      cancel()
      try{
        if(active)throw Error('This team has already launched. Join their next run.')
        const name=pilotName(data?.name)
        const users=[owner,...peers.values()]
        if(users.length>=capacity)throw Error('Room full. Four pilots are already connected.')
        if(users.some(p=>p.name.toLowerCase()===name.toLowerCase()))throw Error('That pilot name is taken.')
        const seat=[1,2,3].find(n=>!users.some(p=>p.slot===n))
        peers.set(c,{slot:seat,name,pose:null});tick()
      }catch(e){send(c,{error:e.message});setTimeout(()=>c.close(),300)}
    })
  }
  peer.on('connection',admit)
  peer.on('open',()=>{
    if(closed||ready)return
    interval=setInterval(tick,1000/15)
    if(host){ready=true;clearTimeout(timer);tick();return}
    server=peer.connect(address,{serialization:'json',reliable:true})
    server.on('open',()=>send(server,{name}))
    server.on('close',()=>end('The host closed the room.'))
    server.on('error',()=>end('Lost connection to the host.'))
    server.on('data',data=>{
      if(closed)return
      if(typeof data?.error==='string')return end(data.error.slice(0,90))
      const users=data?.players
      if(!Array.isArray(users)||users.length>capacity||typeof data.active!=='boolean')return
      try{
        if(users.some(p=>!Number.isInteger(p.slot)||p.slot<0||p.slot>=capacity||pilotName(p.name)!==p.name||p.pose!==null&&!validPose(p.pose)))return
      }catch{return}
      if(!users.some(p=>p.slot===data.slot&&p.name===name)||new Set(users.map(u=>u.slot)).size!==users.length)return
      if(typeof data.team!=='string'||data.team.length>18||typeof data.finished!=='boolean'||(data.active&&!validBattle(data.battle)))return
      if(!ready){ready=true;clearTimeout(timer)}
      team=data.team;finished=data.finished
      slot=data.slot;active=data.active
      receive({slot,active,players:users,team,finished,battle:data.battle})
    })
  })
  peer.on('error',e=>{
    if(closed)return
    if(e.type==='peer-unavailable')return end('Room not found. Check the code and try again.')
    if(e.type==='unavailable-id')return end('Code already in use. Create a new room.')
    if(!ready||peer.destroyed)end('Could not reach the room service. Try again.')
  })
  peer.on('disconnected',()=>{if(!closed&&!peer.destroyed&&ready)peer.reconnect()})
  peer.on('close',()=>end('Room closed.'))
  return {
    start(){if(host&&ready&&!closed&&peers.size>0&&!active){active=true;tick()}},
    finish(){
      if(!host||!active||finished||closed)return
      finished=true
      const players=[owner,...peers.values()],battle=fight.update(players,0)
      for(const [c,guest] of peers)send(c,{active,slot:guest.slot,players,team,finished,battle})
      receive({active,slot:0,players,team,finished,battle})
    },
    close(){if(host&&finished){clearInterval(interval);setTimeout(()=>end(),750)}else end()},
    tick
  }
}
