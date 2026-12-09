// The development bridge (npm run dev:ai) answers a real request without crashing the server. With no `claude`
// command on PATH it must return the plain "not found" error; a crash here once took the whole dev server down.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.KINETIC_DEV_CLAUDE='1';
process.env.PORT='4198';

test('the bridge turns a missing claude command into an API error, and the server keeps running',async()=>{
 const {server}=await import('../server.mjs');
 await new Promise(r=>{server.listen(4198,'127.0.0.1',r)});
 const path=process.env.PATH;process.env.PATH='';
 try{
  const ask=()=>fetch('http://127.0.0.1:4198/dev-claude/v1/messages',{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:4198'},body:JSON.stringify({model:'claude-opus-5-5',max_tokens:10,stream:true,messages:[{role:'user',content:'hi'}]}),signal:AbortSignal.timeout(10000)});
  for(let i=0;i<2;i++){
   const res=await ask(),body=await res.json();
   assert.equal(res.status,502);assert.match(body.error.message,/claude command was not found/);
  }
  assert.equal((await fetch('http://127.0.0.1:4198/dev-claude/status')).status,200);
 }finally{process.env.PATH=path;await new Promise(r=>{server.close(r)})}
});
