import {get,put} from '@vercel/blob'
import {rankings} from '../lib/rankings.js'
const file=mode=>'invasion/v1/'+mode+'.json'
const store={
 async read(mode){
   const prev=await get(file(mode),{access:'private',useCache:false})
   if(!prev)return {rows:[]}
   return {rows:await new Response(prev.stream).json(),etag:prev.blob.etag}
 },
 async write(mode,rows,etag){
   await put(file(mode),JSON.stringify(rows),{access:'private',addRandomSuffix:false,contentType:'application/json',
     ...(etag?{ifMatch:etag}:{allowOverwrite:false})})
 }
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const post=req.method==='POST'
 if(!post&&req.method!=='GET')return res.status(405).end()
 if(post){
   if(req.headers.origin!=='https://'+req.headers.host||req.headers['content-type']?.split(';')[0]!=='application/json')return res.status(403).end()
   if(Number(req.headers['content-length'])>4096||JSON.stringify(req.body??null).length>4096)return res.status(413).end()
 }
 try{return res.json(await rankings(store,req.query.mode,post?req.body??null:undefined))}
 catch(error){
   if(error instanceof RangeError)return res.status(400).json({error:error.message})
   return res.status(503).json({error:'Rankings unavailable. Try again.'})
 }
}
