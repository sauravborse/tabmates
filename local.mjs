import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import http from 'node:http'
import worker from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync('drizzle/0000_tabs.sql','utf8'))
export const DB={prepare(sql){return {bind(...args){const stmt=db.prepare(sql);return { all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})}}}}}
if(process.argv[1]?.endsWith('local.mjs'))http.createServer(async(req,res)=>{
let body='';for await(const c of req)body+=c
const r=await worker.fetch(new Request('http://localhost/',{method:req.method,headers:req.headers,body:body||undefined}),{DB})
res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text())
}).listen(Number(process.env.PORT||4173),'0.0.0.0')
