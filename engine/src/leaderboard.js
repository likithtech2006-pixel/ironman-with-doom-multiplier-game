import {codes} from './rank-countries.js'
import {qualifies} from './score-rules.js'
import {pilotName} from './flight-link.js'

const regions=new Intl.DisplayNames(['en'],{type:'region'})
const flag=code=>Array.from(code,c=>String.fromCodePoint(127397+c.charCodeAt(0))).join('')
const countryList=codes.map(code=>({code,name:regions.of(code)})).sort((a,b)=>a.name.localeCompare(b.name,'en'))
export function findCountry(value){
 const q=value.trim().toLowerCase()
 const alias={usa:'US',uk:'GB',uae:'AE',england:'GB',america:'US'}
 return countryList.find(c=>c.name.toLowerCase()===q||c.code.toLowerCase()===q||c.code===alias[q])?.code
}
const number=n=>n.toLocaleString('en-US')
function node(tag,text,cls){
 const el=document.createElement(tag)
 el.textContent=text
 if(cls)el.className=cls
 return el
}
function members(rows){
 return rows.map(m=>{
   const row=node('div','','pilotScore')
   row.append(node('span',m.name),node('strong',number(m.score)+' pts'))
   return row
 })
}
async function request(mode,data){
 const response=await fetch('/api/iron-ranks?mode='+mode,{method:data?'POST':'GET',cache:'no-store',
   headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(12000)})
 if(!response.ok)throw Error('The global leaderboard is unavailable. Refresh to try again.')
 const result=await response.json()
 if(!Array.isArray(result.rows))throw Error('Invalid response')
 return result
}
export function leaderboard(){
 const by=id=>document.getElementById(id),dialog=by('flightRanks'),list=by('rankList'),form=by('rankForm')
 const name=by('rankName'),country=by('rankCountry'),notice=by('runNotice'),message=by('rankMessage')
 let mode,run,score,version=0,saving=false,posted
 const option=c=>{const el=node('option',flag(c.code)+' '+c.code);el.value=c.name;return el}
 by('rankCountries').replaceChildren(...countryList.map(option))
 function render(rows){
   const items=rows.map((row,i)=>{
     const line=node(row.members?'summary':'div','','rankRow')
     line.append(node('b','#'+(i+1)),node('strong',(row.members?'▸ ':'')+row.name),
       node('span',flag(row.code)+' '+regions.of(row.code)),node('b',number(row.score)))
     if(row.id===posted)line.classList.add('myScore')
     if(!row.members)return line
     const details=node('details','')
     details.append(line,...members(row.members))
     return details
   })
   list.replaceChildren(...items)
   list.scrollTop=0
   message.textContent=rows.length?(mode==='group'?'Select a group to see each pilot’s points.':'Highest scores first.'):'No scores yet. Be the first to enter.'
   if(posted)list.querySelector('.myScore')?.scrollIntoView({block:'nearest'})
 }
 function check(rows){
   if(!run||posted||mode!==run.mode||!run.submit)return
   const ok=qualifies(rows,score)
   form.hidden=!ok
   notice.textContent=ok?'Top 500 · Submit to publish your result.':'Cutoff · '+number(rows[499].score)+' pts. Beat this score to qualify.'
 }
 async function load(next){
   if(saving)return
   const id=++version
   mode=next
   by('rankWho').textContent=mode==='group'?'Group':'Pilot'
   by('soloRanks').setAttribute('aria-pressed',String(mode==='solo'))
   by('groupRanks').setAttribute('aria-pressed',String(mode==='group'))
   list.replaceChildren()
   message.textContent='Loading worldwide scores…'
   if(run&&mode===run.mode&&run.submit&&!posted){form.hidden=true;notice.textContent='Checking your rank…'}
   try{
     const {rows}=await request(mode)
     if(id!==version)return
     render(rows);check(rows)
   }catch{
     if(id!==version)return
     message.textContent='Global scores unavailable. Tap ↻ to retry.'
     if(run&&mode===run.mode&&run.submit&&!posted)notice.textContent='Refresh to check your qualification.'
   }
 }
 function show(result){
   run=result;posted=null;saving=false
   by('rankSubmit').disabled=false;by('runResult').hidden=!run
   form.hidden=true;name.value=country.value=''
   if(run){
     const group=run.mode==='group'
     score=run.members.reduce((sum,m)=>sum+m.score,0)
     by('runTitle').textContent=(group?run.name:'Single player')+' · '+number(score)+' pts'
     by('runRoster').replaceChildren(...(group?members(run.members):[]))
     by('pilotField').hidden=group
     name.required=!group
     notice.textContent=run.submit?'Checking your rank…':'Only the host can submit the final team score.'
   }
   dialog.showModal()
   load(run?.mode??'solo')
 }
 form.onsubmit=async e=>{
   e.preventDefault()
   if(!run?.submit||posted||saving||form.hidden)return
   let display=run.name
   if(run.mode==='solo'){
     try{display=pilotName(name.value)}catch(err){notice.textContent=err.message;return}
   }
   const code=findCountry(country.value)
   if(!code){notice.textContent='Choose a country from the list.';country.focus();return}
   const id=++version
   saving=true;by('rankSubmit').disabled=true;notice.textContent='Saving score…'
   try{
     const data={id:run.id,name:display,code,members:run.members.map(m=>({name:run.mode==='solo'?display:m.name,counts:m.counts}))}
     const {rows,id:entry}=await request(run.mode,data)
     if(id!==version)return
     saving=false;form.hidden=true;posted=entry
     const index=rows.findIndex(r=>r.id===posted)
     notice.textContent=index<0?'The cutoff changed. This run no longer qualifies.':'Published · Rank #'+(index+1)
     if(mode===run.mode)render(rows)
     else load(run.mode)
   }catch{
     if(id===version){saving=false;by('rankSubmit').disabled=false;notice.textContent='Could not save. Please retry.'}
   }
 }
 dialog.onkeydown=e=>e.stopPropagation()
 dialog.onclose=()=>{version++}
 by('soloRanks').onclick=()=>load('solo')
 by('groupRanks').onclick=()=>load('group')
 by('reloadRanks').onclick=()=>load(mode)
 by('closeRanks').onclick=()=>dialog.close()
 by('rankButton').onclick=()=>show()
 return {show,get open(){return dialog.open}}
}
