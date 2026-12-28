import {points,total,qualifies} from './score-rules.js'
import {codes} from './rank-countries.js'

function clean(s){
 if(typeof s!=='string')throw new RangeError('Invalid name')
 s=s.normalize('NFC').trim()
 if(!s||s.length>18||/[\p{Cc}\p{Cf}]/u.test(s))throw new RangeError('Enter a name of up to 18 characters.')
 return s
}
function member(m){
 if(!m||!m.counts||typeof m.counts!=='object'||Array.isArray(m.counts))throw new RangeError('Invalid eliminations')
 for(const [k,n] of Object.entries(m.counts)){
   if(!Object.hasOwn(points,k)||!Number.isSafeInteger(n)||n<0||n>100000)throw new RangeError('Invalid count')
 }
 return {name:clean(m.name),score:total(m.counts)}
}
export function result(mode,data){
 const {id,name,code,members}=data||{}
 if(!['solo','group'].includes(mode)||!codes.includes(code)||typeof id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))throw new RangeError('Invalid run')
 if(!Array.isArray(members)||(mode==='solo'?members.length!==1:members.length<2||members.length>4))throw new RangeError('Invalid team size')
 const rows=members.map(member)
 if(new Set(rows.map(m=>m.name.toLowerCase())).size!==rows.length||members.reduce((n,m)=>n+(m.counts.doom??0),0)>1)throw new RangeError('Invalid team result')
 const score=rows.reduce((n,m)=>n+m.score,0)
 return {id,name:clean(name),code,score,...(mode==='group'?{members:rows.sort((a,b)=>b.score-a.score)}:{})}
}
// Re-check the cutoff on every retry. The first submission wins ties.
export async function rankings(store,mode,data){
 if(!['solo','group'].includes(mode))throw new RangeError('Invalid board')
 const row=data===undefined?null:result(mode,data)
 for(let i=0;i<5;i++){
   const {rows,etag}=await store.read(mode)
   if(!row)return {rows}
   if(rows.some(r=>r.id===row.id))return {rows,id:row.id}
   if(!qualifies(rows,row.score))return {rows,id:null}
   const next=[...rows,row].sort((a,b)=>b.score-a.score).slice(0,500)
   try{await store.write(mode,next,etag);return {rows:next,id:row.id}}
   catch(err){if(i===4||etag&&err.name!=='BlobPreconditionFailedError')throw err}
 }
}
