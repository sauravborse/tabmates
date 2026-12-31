function net(d){
 const n=d.names.map(()=>0)
 for(const x of d.items){
 if(x.status!=='active')continue
 n[x.payer]+=x.amount
 x.split.forEach((p,i)=>n[p]-=x.shares[i])
 }
 return n
}
export default {async fetch(request,{DB}){
 const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"}
 if(request.method==='GET')return new Response(html,{headers:{...headers,'content-type':'text/html;charset=utf-8'}})
 const out=(x,status=200)=>Response.json(x,{headers,status}),fail=(msg='Access denied',code=403)=>out({error:msg},code)
 const prior=request.headers.get('oai-authenticated-user-id')
 const device=request.headers.get('x-tabmates-device')
 let uid=prior
 if(device&&/^[a-f0-9]{64}$/.test(device)){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(device))
 uid='device:'+Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
 }
 const email=uid===prior?request.headers.get('oai-authenticated-user-email'):null
 if(!uid)return fail('Sign in required',401)
 if(request.method!=='POST'||request.headers.get('content-type')!=='application/json'||request.headers.get('sec-fetch-site')==='cross-site')return fail()
 let b;try{b=await request.json()}catch{return fail()}
 if(!b)return fail()
 const {op,id,key}=b,now=Date.now(),uuid=()=>crypto.randomUUID()
 const valid=(s,n)=>typeof s==='string'&&s.trim()===s&&s.length&&s.length<=n&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s)
 const bad=(msg='Check the amounts and participants.')=>fail(msg,400),conflict=()=>fail('Group updated. Please review and try again.',409)
 if(op==='list'){
 const r=await DB.prepare("SELECT id,json_extract(data,'$.title') title FROM tabs WHERE EXISTS (SELECT 1 FROM json_each(data,'$.users') WHERE value IN (?,?))").bind(uid,prior).all()
 return out({email,groups:r.results})
 }
 if(op==='create'){
 if(!valid(b.title,60)||!valid(b.name,30))return bad('Enter a group name and your name.')
 const g={title:b.title,names:[b.name],users:[uid],items:[],requests:[],history:[],turn:0}
 const gid=uuid()
 await DB.prepare('INSERT INTO tabs VALUES(?,?,0)').bind(gid,JSON.stringify(g)).run()
 return out({id:gid})
 }
 if(!valid(id,36))return fail()
 const row=await DB.prepare('SELECT * FROM tabs WHERE id=?').bind(id).first()
 if(!row)return fail()
 const d=JSON.parse(row.data)
 if(!d.users)return prior&&op==='read'?out({...d,legacy:true,rev:row.rev}):fail()
 if(prior&&d.users.includes(prior)&&!d.users.includes(uid))uid=prior
 const me=d.users.indexOf(uid),admin=me===0
 const view=rev=>out({title:d.title,names:d.names,items:d.items,history:d.history,me,rev,active:d.users.map(Boolean),...(admin?{requests:d.requests.map(({name,email,key})=>({name,email,key})),invite:d.until>now?d.invite:null,until:d.until}:{})})
 const persist=async()=>{
 const data=JSON.stringify(d)
 if(data.length>450000)return fail('Group storage full. Export the ledger.',413)
 const r=await DB.prepare('UPDATE tabs SET data=?,rev=rev+1 WHERE id=? AND rev=?').bind(data,id,row.rev).run()
 return !r.meta.changes?conflict():me<0?out({pending:true,code:d.requests.find(q=>q.uid===uid).key.slice(0,8)}):view(row.rev+1)
 }
 if(me<0){
 if(d.requests.some(q=>q.uid===uid))return out({pending:true,code:d.requests.find(q=>q.uid===uid).key.slice(0,8)})
 if(!d.invite||b.token!==d.invite||!(d.until>now))return fail('Ask the admin for a new invitation.')
 if(op==='read')return out({join:true,email})
 if(op!=='join'||!valid(b.name,30)||d.requests.length>=40)return bad('Check your name or contact the admin.')
 if([...d.names,...d.requests.map(q=>q.name)].some(n=>n.toLowerCase()===b.name.toLowerCase()))return bad('Choose a different display name.')
 d.requests.push({uid,email,name:b.name,key:uuid()})
 return persist()
 }
 if(op==='read')return view(row.rev)
 if(b.rev!==row.rev)return conflict()
 const idx=i=>Number.isInteger(i)&&!!d.users[i],amountOK=v=>Number.isSafeInteger(v)&&v>0&&v<=99999999
 const x=d.items.find(i=>i.key===key),{label,amount,split,payer}=b
 const log=(action,detail)=>d.history.unshift({actor:me,time:now,action,detail})
 if(['invite','revoke','approve','deny','remove'].includes(op)){
 if(!admin)return fail()
 if(op==='invite'||op==='revoke'){
 d.invite=op==='invite'?uuid():null;d.until=d.invite?now+172800000:0
 if(!d.invite)d.requests=[]
 log(op,'')
 }else if(op==='remove'){
 if(!idx(b.person)||b.person===0||net(d)[b.person]||d.items.some(i=>i.status==='pending'))return bad('Settle balances and finish pending payments first.')
 d.users[b.person]=null;d.invite=null;d.until=0;log(op,d.names[b.person])
 }else{
 const q=d.requests.find(q=>q.key===key)
 if(!q)return fail()
 if(op==='approve'){
 if(d.names.length>=40)return bad('Group is full.')
 d.names.push(q.name);d.users.push(q.uid)
 }
 d.requests=d.requests.filter(t=>t!==q);log(op,q.name)
 }
 }else if(['expense','edit','void'].includes(op)){
 if(op!=='expense'&&(!x||x.op!=='expense'||x.status!=='active'||(!admin&&x.author!==me)))return fail()
 if(op==='void'){log(op,{...x});x.status='void'}
 else{
 if(!valid(label,60)||!amountOK(amount)||!idx(payer)||!Array.isArray(split)||!split.length||!split.every(idx)||new Set(split).size!==split.length)return bad()
 let shares=b.shares,n=split.length
 const exact=shares!=null
 if(exact){
 if(!Array.isArray(shares)||shares.length!==n||!shares.every(amountOK)||shares.reduce((a,c)=>a+c,0)!==amount)return bad('Shares must add up to the total.')
 }else if(op==='edit'&&!x.exact&&amount===x.amount&&String(split)===String(x.split))shares=x.shares
 else{
 shares=split.map((_,i)=>Math.floor(amount/n)+Number((i+n-d.turn%n)%n<amount%n))
 d.turn+=amount%n
 }
 const fields={label,amount,payer,split,shares,exact}
 if(op==='edit'){log(op,{...x});Object.assign(x,fields)}
 else d.items.unshift({...fields,op,key:uuid(),author:me,time:now,status:'active'})
 }
 if(net(d).some((v,i)=>v&&!d.users[i]))return bad('This would change a former member’s balance.')
 }else if(op==='pay'){
 const to=b.to,n=net(d)
 if(!idx(to)||!amountOK(amount)||amount>Math.min(-n[me],n[to]))return bad()
 if(d.items.some(i=>i.status==='pending'&&(i.payer===me||i.split[0]===to)))return bad('Finish the pending payment first.')
 d.items.unshift({op,label:'Payment',amount,payer:me,author:me,split:[to],shares:[amount],status:'pending',key:uuid(),time:now})
 }else if(['confirm','reject','cancel'].includes(op)){
 if(!x||x.status!=='pending'||me!==(op==='cancel'?x.payer:x.split[0]))return fail()
 const n=net(d)
 if(op==='confirm'&&x.amount>Math.min(-n[x.payer],n[me]))return bad('Balances changed. Reject this request and reconcile the payment.')
 x.status=op==='confirm'?'active':op==='cancel'?'cancelled':'rejected';log(op,{...x})
 }else return fail()
 return persist()
}}
