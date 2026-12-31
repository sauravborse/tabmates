import {DB} from './local.mjs'
import worker from './dist/server/index.js'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const balances=Function('return '+fs.readFileSync('index.html','utf8').match(/function balances[\s\S]*?\n}(?=\nlet token)/)[0])()
let id,rev
async function call(user,op,data={},status=200){
 const headers={'content-type':'application/json'}
 if(user)Object.assign(headers,{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@example.com'})
 const r=await worker.fetch(new Request('https://example.org/api',{method:'POST',headers,body:JSON.stringify({id,op,rev,...data})}),{DB})
 const result=await r.json()
 assert.equal(r.status,status,op+JSON.stringify(result))
 if(result.rev!=null)rev=result.rev
 return result
}
await call('','list',{},401)
id=(await call('a','create',{title:'Trip',name:'A'})).id
assert.equal((await call('a','list')).groups.length,1)
await call('b','read',{},403)
await call('a','read')
const token=(await call('a','invite')).invite
for(const name of ['b','c']){
 assert((await call(name,'read',{token})).join)
 assert((await call(name,'join',{token,name})).pending)
 assert(!(await call(name,'read')).items)
 const q=(await call('a','read')).requests[0]
 await call('a','approve',{key:q.key})
}
await call('b','invite',{},403)
const data={payer:0,split:[0,1,2],amount:1000,label:'Trip'}
let g=await call('b','expense',data),key=g.items[0].key
assert.deepEqual(balances(g).net,[666,-333,-333])
await call('b','expense',{...data,rev:rev-1},409)
await call('c','edit',{...data,key},403)
await call('c','void',{key},403)
await call('b','edit',{...data,key,shares:[1,1,1]},400)
await call('b','edit',{...data,key,shares:[334,333,333]})
await call('a','edit',{...data,key,shares:[334,333,333]})
await call('b','pay',{amount:334,to:0},400)
g=await call('b','pay',{amount:100,to:0})
assert.deepEqual(balances(g).net,[666,-333,-333])
const p={key:g.items[0].key}
await call('b','confirm',p,403)
await call('c','confirm',p,403)
g=await call('a','confirm',p)
assert.deepEqual(balances(g).net,[566,-233,-333])
assert.equal(balances(g).total,1000)
await call('a','confirm',p,403)
await call('a','remove',{person:1},400)
await call('a','revoke')
await call('z','read',{token},403)
assert.equal((await call('b','void',{key})).items[1].status,'void')
await DB.prepare('INSERT INTO tabs VALUES(?,?,0)').bind('old',JSON.stringify({names:['A'],items:[]})).run()
assert((await call('a','read',{id:'old'})).legacy)
await call('a','expense',{id:'old',...data},403)
console.log('passed')
async function guest(n,op,data={},status=200){
 const r=await worker.fetch(new Request('https://example.org/api',{method:'POST',headers:{'content-type':'application/json','x-tabmates-device':n.repeat(64)},body:JSON.stringify({op,...data})}),{DB})
 assert.equal(r.status,status);return r.json()
}
const group=await guest('1','create',{title:'Weekend',name:'Pat'})
assert.equal((await guest('1','list')).groups.length,1)
await guest('2','read',group,403)
const inv=await guest('1','invite',{...group,rev:0})
const req=await guest('2','join',{...group,token:inv.invite,name:'Sam'})
const pending=await guest('1','read',group)
assert.equal(req.code,pending.requests[0].key.slice(0,8))
await guest('1','approve',{...group,key:pending.requests[0].key,rev:pending.rev})
assert.equal((await guest('2','read',group)).me,1)
await guest('3','read',group,403)
console.log('browser keys passed')
const apiSource=fs.readFileSync('index.html','utf8').split('async function api')[1].split('function submit')[0]
const browserApi=Function('fetch','localStorage','let id,token,d;return async function api'+apiSource)((path,opts)=>worker.fetch(new Request('https://example.org'+path,opts),{DB}),{})
assert.deepEqual((await browserApi('list')).groups,[])
