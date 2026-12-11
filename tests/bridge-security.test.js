// The development bridge (npm run dev:ai) refuses requests that arrive under another host name (DNS rebinding), and
// answers an oversized request with a 413 instead of cutting the connection. Its own port, so it can run beside bridge.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.KINETIC_DEV_CLAUDE='1';
process.env.PORT='4291';
const {server}=await import('../server.mjs');

// node:http, because fetch won't send a Host header other than the URL's.
const request=(path,{method='GET',headers={},body=''}={})=>new Promise((resolve,reject)=>{
 const req=http.request({host:'127.0.0.1',port:4291,path,method,headers,agent:false},res=>{let data='';res.on('data',c=>{data+=c});res.on('end',()=>resolve({status:res.statusCode,body:data}))});
 req.on('error',reject);req.end(body);
});

test('a page reaching the bridge through another host name is refused, even with a matching Origin',async()=>{
 await new Promise(r=>{server.listen(4291,'127.0.0.1',r)});
 try{
  // A DNS-rebinding page is same-origin with itself; its requests carry its own name as Host.
  const evil=await request('/dev-claude/v1/messages',{method:'POST',headers:{host:'attacker.example:4291',origin:'http://127.0.0.1:4291','content-type':'application/json'},body:'{}'});
  assert.equal(evil.status,403);assert.match(JSON.parse(evil.body).error.message,/127\.0\.0\.1 or localhost/);
  assert.equal((await request('/dev-claude/status',{headers:{host:'attacker.example:4291'}})).status,403);
  // The app's own pages still work, under either name.
  assert.equal((await request('/dev-claude/status',{headers:{host:'127.0.0.1:4291'}})).status,200);
  assert.equal((await request('/dev-claude/status',{headers:{host:'localhost:4291'}})).status,200);
  // The rest of the app is unaffected.
  assert.equal((await request('/index.html',{headers:{host:'127.0.0.1:4291'}})).status,200);
 }finally{await new Promise(r=>{server.close(r)})}
});

test('an oversized request gets a 413 the app can explain, not a dropped connection',async()=>{
 await new Promise(r=>{server.listen(4291,'127.0.0.1',r)});
 try{
  const body=JSON.stringify({model:'claude-opus-5-5',messages:[{role:'user',content:'x'.repeat(31e6)}]});
  const res=await request('/dev-claude/v1/messages',{method:'POST',headers:{host:'127.0.0.1:4291',origin:'http://127.0.0.1:4291','content-type':'application/json'},body});
  assert.equal(res.status,413);assert.equal(JSON.parse(res.body).error.type,'request_too_large');
 }finally{await new Promise(r=>{server.close(r)})}
});
