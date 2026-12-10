// The local static server (npm start): no request can stop it or read outside dist/, and every file carries the security headers.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// Raw paths, sent exactly as written (fetch would normalise some of them first).
const get=(port,p)=>new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path:p,method:'GET'},res=>{let body='';res.on('data',c=>{body+=c});res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}))});req.on('error',reject);req.setTimeout(5000,()=>req.destroy(Error('timeout')));req.end()});

test('static server: NUL bytes, traversal and Windows path tricks are refused, and the server keeps running',async()=>{
 const {server}=await import('../server.mjs');
 await new Promise(r=>{server.listen(0,'127.0.0.1',r)});const port=server.address().port;
 try{
  // Before the fix a %00 threw inside the request handler and the whole server process exited.
  for(const p of ['/a%00b','/index.html%00.js','/%00'])assert.equal((await get(port,p)).status,400,p);
  for(const p of ['/..%5cserver.mjs','/..%5c..%5cpackage.json','/%2e%2e%2fpackage.json','/..%2f..%2fpackage.json','/%2e%2e%5cserver.mjs','/C:%5cWindows%5cwin.ini','/%5c%5clocalhost%5cc$%5cWindows%5cwin.ini','/%5c%5c%3f%5cC:%5cWindows%5cwin.ini','/index.html::$DATA','/index.html:Zone.Identifier','/C:/Windows/win.ini','/..%c0%afpackage.json']){
   const r=await get(port,p);assert.ok([400,403,404].includes(r.status),p+' answered '+r.status);assert.doesNotMatch(r.body,/"name"\s*:\s*"kinetic|createServer|\[fonts\]/,p)}
  const home=await get(port,'/');
  assert.equal(home.status,200);assert.match(home.headers['content-type'],/^text\/html/);
  for(const [k,v] of Object.entries({'x-content-type-options':'nosniff','x-frame-options':'DENY','content-security-policy':"frame-ancestors 'none'",'referrer-policy':'no-referrer','cross-origin-opener-policy':'same-origin','cross-origin-resource-policy':'same-origin'}))assert.equal(home.headers[k],v,k);
  // The extension decides the type whatever its case, so a module is never sent as a download.
  assert.match((await get(port,'/APP.JS')).headers['content-type']||'',/^(text\/javascript|$)/);
  assert.equal((await get(port,'/app.js')).headers['content-type'],'text/javascript; charset=utf-8');
  assert.equal((await get(port,'/sw.js')).status,200);
 }finally{await new Promise(r=>{server.close(r)})}
});
