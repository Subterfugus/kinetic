import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {stat} from 'node:fs/promises';

process.env.PORT='4325';
const {server}=await import('../server.mjs');
const host='127.0.0.1:4325', origin='http://'+host;
const request=(route,body,headers={})=>new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port:4325,path:route,method:body?'POST':'GET',
    headers:{host,origin,'content-type':'application/json',...headers}},res=>{
    let data='';
    res.on('data',c=>{data+=c;});
    res.on('end',()=>resolve({status:res.statusCode,data,headers:res.headers}));
  });
  req.on('error',reject);
  req.end(body?JSON.stringify(body):undefined);
});
test('only the right host, origin, state, and separate single-use ticket complete a callback',async t=>{
  await new Promise(resolve=>{server.listen(4325,'127.0.0.1',resolve);});
  t.after(()=>server.close());
  for(const route of ['/chatgpt/start','/chatgpt/keys','/chatgpt/file','/chatgpt/wait']){
    for(const headers of [{host:'bad.example:4325'},{origin:'https://other.test'},{origin:'http://localhost:4325'},{'content-type':'text/plain'}])
      assert.equal((await request(route,{},headers)).status,403);
    assert.equal((await request(route)).status,403);
  }
  assert.equal((await request('/chatgpt/status',null,{host:'bad.example:4325'})).status,403);
  assert.equal((await request('/chatgpt/keys',{url:'https://example.org'})).status,404);
  assert.equal((await request('/chatgpt/token',{})).status,404);
  assert.equal((await request('/chatgpt/file',{id:'../../file',op:'read'})).status,400);
  assert.equal((await request('/chatgpt/file',{data:'x'.repeat(70000)})).status,413);
  const id=crypto.randomUUID(),data=randomBytes(64).toString('base64url');
  try{
    assert.equal((await request('/chatgpt/file',{id,data,op:'write'})).status,200);
    if(process.platform!=='win32')assert.equal((await stat(path.join(os.homedir(),'.kinetic','chatgpt',id))).mode&0o777,0o600);
    assert.deepEqual(JSON.parse((await request('/chatgpt/file',{id,op:'read'})).data),{data});
  }finally{await request('/chatgpt/file',{id,op:'delete'});}
  const state=randomBytes(32).toString('base64url');
  const {redirect,ticket}=JSON.parse((await request('/chatgpt/start',{state})).data);
  assert.equal(redirect,origin+'/auth/callback');
  const pathName='/auth/callback?state='+state+'&code=private&client_id=issued';
  for(const p of [pathName+'&state='+state,pathName.replace(state,'wrong'),pathName+'&code=other'])
    assert.equal((await request(p)).status,400);
  assert.equal((await request(pathName,null,{host:'localhost:4325'})).status,400);
  assert.equal((await request('/chatgpt/wait',{state,ticket:'wrong'})).status,400);
  const cb=await request(pathName);
  assert.equal(cb.status,200);
  assert.equal(cb.headers['cache-control'],'no-store');
  assert.ok(!cb.data.includes('private'));
  assert.equal((await request(pathName)).status,400);
  const result=await request('/chatgpt/wait',{state,ticket});
  assert.deepEqual(JSON.parse(result.data),{code:'private',state,client_id:'issued',error:null});
  assert.equal((await request('/chatgpt/wait',{state,ticket})).status,400);
});
