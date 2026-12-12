// The development bridge (npm run dev:ai) refuses requests that arrive under another host name (DNS rebinding), and
// answers an oversized request with a 413 instead of cutting the connection. Its own port, so it can run beside bridge.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.KINETIC_DEV_CLAUDE='1';
process.env.PORT='4291';
const {server,toolArgs,wantsSearch,searchResult,streamRelay}=await import('../server.mjs');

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

const SEARCH={type:'web_search_20260318',name:'web_search',max_uses:3,allowed_callers:['direct']};
test('the only Claude Code tool a request can turn on is web search, and only by asking for Anthropic’s web search tool',()=>{
 const none=['--tools',''],search=['--tools','WebSearch','--allowedTools','WebSearch'];
 for(const body of [undefined,null,{},{tools:null},{tools:[]},{tools:'WebSearch'},{tools:{0:SEARCH}},{search:true}])assert.deepEqual(toolArgs(body),none,JSON.stringify(body));
 // Any other tool, by any route, stays off: Claude Code's own names, other server tools, look-alikes.
 for(const t of ['WebSearch','Bash',{name:'Bash'},{name:'WebSearch'},{name:'web_search'},{type:'custom',name:'web_search',input_schema:{type:'object'}},{type:'web_search_20260318',name:'Bash'},{type:'web_search_20260318,Bash',name:'web_search'},{type:'bash_20250124',name:'bash'},{type:'web_fetch_20260318',name:'web_fetch'},{type:'code_execution_20260120',name:'code_execution'},null,7])assert.deepEqual(toolArgs({tools:[t]}),none,JSON.stringify(t));
 assert.equal(wantsSearch({tools:[SEARCH]}),true);
 assert.deepEqual(toolArgs({tools:[SEARCH]}),search);
 // Asking for more beside it turns on nothing more, and nothing from the request reaches the command line.
 assert.deepEqual(toolArgs({tools:[{name:'Bash'},{...SEARCH,allowed_tools:['Bash'],allowed_domains:['--dangerously-skip-permissions']},{type:'bash_20250124',name:'bash'}],allowedTools:'Bash'}),search);
});

const use=(id,name)=>[{type:'message_start',message:{id:'m1',role:'assistant',content:[],usage:{input_tokens:10}}},{type:'content_block_start',index:0,content_block:{type:'tool_use',id,name,input:{}}},{type:'content_block_delta',index:0,delta:{type:'input_json_delta',partial_json:'{"query":"oat bar calories"}'}},{type:'content_block_stop',index:0},{type:'message_delta',delta:{stop_reason:'tool_use'},usage:{input_tokens:1000,output_tokens:50}},{type:'message_stop'}];
const say=text=>[{type:'message_start',message:{id:'m2',role:'assistant',content:[]}},{type:'content_block_start',index:0,content_block:{type:'text',text:''}},{type:'content_block_delta',index:0,delta:{type:'text_delta',text}},{type:'content_block_stop',index:0},{type:'message_delta',delta:{stop_reason:'end_turn'},usage:{input_tokens:3000,output_tokens:400}},{type:'message_stop'}];
const found=id=>({type:'tool_result',tool_use_id:id,content:'Web search results for query: "oat bar calories"\n\nLinks: [{"title":"Oat bar [60 g]","url":"https://maker.example/oat-bar"},{"title":"Shop","url":"https://shop.example/1"}]\n\nThe bar has 240 kcal.'});
test('a search turn reaches the app as one message in the API’s own shape, and its usage covers both halves',()=>{
 const out=[],{relay,result,flush}=streamRelay(e=>out.push(e));
 use('t1','WebSearch').forEach(relay);result(found('t1'));say('{"is_food":true}').forEach(relay);flush();
 assert.deepEqual(out.map(e=>e.type+(e.index??'')),['message_start','content_block_start0','content_block_delta0','content_block_stop0','content_block_start1','content_block_stop1','content_block_start2','content_block_delta2','content_block_stop2','message_delta','message_stop']);
 assert.deepEqual(out[1].content_block,{type:'server_tool_use',id:'t1',name:'web_search',input:{}});
 const r=out[4].content_block;assert.equal(r.type,'web_search_tool_result');assert.equal(r.tool_use_id,'t1');
 assert.deepEqual(r.content.map(l=>[l.type,l.url,l.title]),[['web_search_result','https://maker.example/oat-bar','Oat bar [60 g]'],['web_search_result','https://shop.example/1','Shop']]);
 const end=out.at(-2);assert.equal(end.delta.stop_reason,'end_turn');
 assert.deepEqual(end.usage,{input_tokens:4000,output_tokens:450,server_tool_use:{web_search_requests:1}});
});

test('a failed search is passed on as the API’s error, and a result nobody searched for is dropped',()=>{
 const out=[],{relay,result,flush}=streamRelay(e=>out.push(e));
 use('t1','WebSearch').forEach(relay);result({...found('t1'),is_error:true});result(found('other'));result({type:'text',text:'hi'});say('{}').forEach(relay);flush();
 const results=out.filter(e=>e.content_block?.type==='web_search_tool_result');
 assert.equal(results.length,1);assert.deepEqual(results[0].content_block.content,{type:'web_search_tool_result_error',error_code:'unavailable'});
 assert.equal(out.at(-2).usage.server_tool_use.web_search_requests,0);
 assert.deepEqual(searchResult({tool_use_id:'x',content:'No links here'}).content,[]);
});
