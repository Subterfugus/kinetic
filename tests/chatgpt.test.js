import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import * as session from '../dist/chatgpt-session.js';
import * as gpt from '../dist/chatgpt.js';
import * as ai from '../dist/ai.js';
import {issuer,client,models,digest,sse,stream} from './chatgpt-fake.js';
import {SCHEMA,schemaFor} from '../dist/meal-estimate.js';
import {createVault,encryptState,decryptWithVault} from '../dist/vault.js';

const host='urn:uuid:'+crypto.randomUUID(), redirect='http://127.0.0.1:1455/auth/callback';
const auth=issuer();
const fresh=()=>({client,subject:'member',key:randomBytes(32).toString('base64url'),id:crypto.randomUUID(),models:gpt.catalog(models)});
const setup=account=>ai.connection({...ai.defaults(),chatgpt:{host,active:client,accounts:[account]}},'chatgpt');

function fake(t){
  const state={files:new Map(),grants:[],revoked:[],responses:[],issue:()=>auth.grant(),respond:()=>new Response(stream('Hello'))};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    if(url==='/chatgpt/keys')return Response.json({keys:auth.keys});
    if(url==='/chatgpt/file'){
      const {op,id,data}=JSON.parse(options.body);
      if(op==='write')state.files.set(id,data);
      if(op==='delete')state.files.delete(id);
      return Response.json({data:state.files.get(id)});
    }
    if(url==='https://auth.openai.com/api/accounts/oauth/token'){
      assert.ok(options.body instanceof URLSearchParams);
      state.grants.push(Object.fromEntries(options.body));
      const value=state.issue();
      return value instanceof Response?value:Response.json(value);
    }
    if(url==='https://auth.openai.com/api/accounts/oauth/revoke'){
      state.revoked.push(Object.fromEntries(options.body));
      return new Response('');
    }
    if(url==='https://api.openai.com/v1/responses'){
      state.responses.push(JSON.parse(options.body));
      return state.respond(options);
    }
    assert.fail('Unexpected destination');
  });
  return state;
}
const initial=(a,more={})=>session.writeTokens(a,{...auth.grant(),client,subject:a.subject,
  scopes:['chatgpt.tokens.use.direct','resource.invoke'],expires:Date.now()+3600000,earliest:0,...more});

test('new registration and reauthorization bind state, PKCE, nonce, issued ID and exact redirect', async t=>{
  const server=fake(t), a=await session.authorization(host,redirect,'state');
  const q=new URL(a.url).searchParams;
  assert.equal(q.get('client_id'),'dynamic_agent_client');
  assert.equal(q.get('ext_agent_host_id'),host);
  assert.equal(q.get('agent_name_hint'),'Kinetic');
  assert.equal(q.get('code_challenge_method'),'S256');
  assert.equal(q.get('code_challenge'),digest(a.verifier));
  assert.equal(q.get('scope'),'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct');
  const cb={state:a.state,code:'returned',client_id:client};
  const account=fresh();
  for(const bad of [{state:'other'},{error:'access_denied'},{client_id:null},{client_id:'dynamic_agent_client'}])
    await assert.rejects(session.exchange(a,{...cb,...bad}));
  await assert.rejects(session.exchange(a,cb,{...account,client:'different'}));
  assert.equal(server.grants.length,0);
  server.issue=()=>auth.grant({nonce:a.nonce});
  const first=await session.exchange(a,cb);
  assert.equal(first.enabled,true);
  assert.deepEqual(server.grants[0],{client_id:client,grant_type:'authorization_code',code:cb.code,code_verifier:a.verifier,redirect_uri:redirect,resource:session.resource});
  const b=await session.authorization(host,redirect,'second',account,first.tokens.id_token), next=new URL(b.url).searchParams;
  assert.notEqual(b.verifier,a.verifier);
  assert.notEqual(b.nonce,a.nonce);
  assert.equal(next.get('client_id'),client);
  assert.equal(next.has('agent_name_hint'),false);
  assert.equal(next.get('id_token_hint'),first.tokens.id_token);
  server.issue=()=>auth.grant({nonce:b.nonce},{scope:'openid'});
  assert.equal((await session.exchange(b,{code:'again',state:b.state},account)).enabled,false);
  for(const bad of [{nonce:'bad'},{iss:'other'},{sub:'other'},{aud:'other'},{exp:1}]){
    server.issue=()=>auth.grant({nonce:a.nonce,...bad});
    await assert.rejects(session.exchange(a,cb,account),{code:'identity'});
  }
  server.issue=()=>({...auth.grant(),id_token:first.tokens.id_token.slice(0,-8)+'corrupt'});
  await assert.rejects(session.exchange(a,cb,account),{code:'identity'});
});

test('file and settings are independently sealed, refresh is single flight and revocation uses the replacement',async t=>{
  const server=fake(t), a=fresh();
  await initial(a,{expires:0,refresh_token:'old'});
  const vault=await createVault('a long test phrase'),saved=await encryptState(setup(a),vault);
  assert.ok(!JSON.stringify(saved).includes(a.key));
  const account=gpt.active(await decryptWithVault(saved,vault));
  assert.equal(account.key,a.key);
  assert.ok(!server.files.get(a.id).includes('fake-'));
  await assert.rejects(session.access({...a,key:fresh().key}));
  const tokens=await Promise.all(Array.from({length:10},()=>session.access({...account})));
  assert.equal(new Set(tokens).size,1);
  assert.deepEqual(server.grants,[{grant_type:'refresh_token',refresh_token:'old',client_id:client,resource:session.resource}]);
  assert.equal(await session.access({...account}),tokens[0]);
  assert.ok(await session.signOut(a));
  assert.deepEqual(server.revoked,[{token:tokens[0].replace('access','refresh'),token_type_hint:'refresh_token',client_id:client}]);
  assert.equal(server.files.size,0);
  await assert.rejects(session.access(account),{code:'expired'});
});

test('recoverable refresh errors keep the file, terminal errors forget it and need sign-in',async t=>{
  const server=fake(t),a=fresh();
  for(const code of ['invalid_client','temporarily_unavailable','invalid_grant','invalid_refresh_token','token_expired','refresh_token_expired','refresh_token_invalidated','refresh_token_reused']){
    await initial(a,{expires:0});
    server.issue=()=>Response.json({error:code},{status:400});
    const temporary=['invalid_client','temporarily_unavailable'].includes(code);
    await assert.rejects(session.access(a),{code:temporary?code:'expired'});
    assert.equal(server.files.has(a.id),temporary);
  }
  await initial(a,{scopes:['openid']});
  await assert.rejects(session.access(a),{code:'disabled'});
});

test('Responses only receives supported fields, visible history and images. Search fallback preserves schema and High',async t=>{
  const server=fake(t),a=fresh(),s=setup(a);
  await initial(a);
  assert.equal(s.mealModel,'gpt-test-mini');
  assert.equal(s.mealEffort,'high');
  assert.deepEqual(a.models.map(x=>x.name),['GPT Test','GPT Test mini']);
  const messages=[{role:'assistant',content:[{type:'thinking',signature:'hidden'},{type:'text',text:'visible'}]},
    {role:'user',content:[{type:'image',source:{type:'base64',data:'AA==',media_type:'image/jpeg'}}]},
    {role:'system',content:'journal'}];
  const result=await ai.streamReply(s,{system:'fixed',messages});
  assert.equal(result.content[0].text,'Hello');
  assert.equal(ai.cost(s.model,result.usage),null);
  assert.deepEqual(server.responses[0],{model:'gpt-test',instructions:'fixed',store:false,stream:true,reasoning:{effort:'high'},input:[
    {role:'assistant',content:'visible'},{role:'user',content:[{type:'input_image',image_url:'data:image/jpeg;base64,AA=='}]},
    {role:'developer',content:[{type:'input_text',text:'journal'}]}]});
  server.respond=()=>server.responses.length===2?Response.json({error:{code:'subscription_sharing_unsupported_capability',param:'tools[0]'}},{status:400}):new Response(stream('{}'));
  await ai.structuredReply(s,{messages:messages.slice(1,2),system:'no search',model:s.mealModel,effort:'high',schema:SCHEMA,search:{system:'search',schema:schemaFor(false,true)}});
  assert.equal(server.responses.length,3);
  assert.deepEqual(server.responses[1].tools,[{type:'web_search'}]);
  assert.deepEqual(server.responses[2].text.format.schema,SCHEMA);
  assert.equal(server.responses[2].instructions,'no search');
  assert.equal(server.responses[2].reasoning.effort,'high');
  assert.equal(server.responses[2].tools,undefined);
  server.respond=()=>Response.json({error:{code:session.limitCode}},{status:429,headers:{'x-request-id':'r1'}});
  await assert.rejects(ai.streamReply(s,{messages}),{code:session.limitCode,requestId:'r1',status:429});
  await assert.rejects(ai.streamReply(s,{messages}),{code:session.limitCode});
  assert.equal(server.responses.length,4);
});

test('SSE handles split UTF-8, search citations, refusals, failed and interrupted replies',async()=>{
  const chunks=[],search=[];
  const data=new TextEncoder().encode(sse([{type:'response.web_search_call.in_progress'},{type:'response.web_search_call.completed'},
    {type:'response.output_text.delta',delta:'🥗'},{type:'response.completed',response:{output:[
      {type:'web_search_call',action:{sources:[{url:'https://example.org/a'}]}},{type:'message',content:[{type:'output_text',text:'🥗'}]}]}}]));
  const r=new Response(new ReadableStream({start(c){for(const b of data)c.enqueue(Uint8Array.of(b));c.close();}}));
  const result=await gpt.readStream(r,{onText:x=>chunks.push(x),onSearch:x=>search.push(x)});
  assert.deepEqual(chunks,['🥗']);
  assert.deepEqual(search,['',null]);
  assert.equal(result.content[0].content[0].url,'https://example.org/a');
  for(const [frame,code] of [['data: [DONE]\n\n','dropped'],['data: {\n\n','garbled'],[sse([{type:'response.incomplete'}]),'incomplete'],
    [sse([{type:'response.failed',response:{error:{code:'failed'}}}]),'failed'],[sse([{type:'error',code:'oops'}]),'oops']])
    await assert.rejects(gpt.readStream(new Response(frame),{}),{code});
  assert.equal((await gpt.readStream(new Response(sse([{type:'response.refusal.delta'},{type:'response.completed'}])),{})).stop_reason,'refusal');
});

test('documented admission, scope, usage and routing failures have distinct, safe guidance',()=>{
  const expected={subscription_sharing_user_not_eligible:/eligible Plus/,subscription_sharing_usage_limit_exceeded:/limit reached/,
    subscription_sharing_usage_unavailable:/check usage/,subscription_sharing_user_unavailable:/couldn’t check your account/,
    subscription_sharing_unsupported_capability:/another model/,subscription_sharing_route_not_supported:/operation/,
    subscription_sharing_invalid_user:/verify this account/,chatpass_v2_scope_not_authorized:/permission/,
    chatpass_v2_invalid_authorization_context:/plan permission/,invalid_client:/registration/,invalid_grant:/code expired/,
    expired:/Sign in again/,disabled:/plan use is off/,access_denied:/declined/,identity:/verify/,state:/didn’t match/,
    popup:/window/,cancelled:/ended/,local:/server/,models:/No models/,garbled:/unreadable/,dropped:/dropped/,incomplete:/finish/};
  for(const [code,pattern] of Object.entries(expected))assert.match(gpt.describe({code}).message,pattern);
  for(const [status,pattern] of [[400,/accept/],[401,/Sign in again/],[403,/region/],[404,/model/],[413,/photos/],[429,/Wait/],[503,/temporarily/]])
    assert.match(gpt.describe({status,body:{detail:'private'}}).message,pattern);
  assert.equal(gpt.describe({name:'AbortError'}).stopped,true);
});
