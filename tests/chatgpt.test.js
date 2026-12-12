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
});

const question=[{role:'user',content:'x'}];
test('a refresh answer may leave out everything except its two tokens',async t=>{
  const server=fake(t),a=fresh();
  for(const omit of [['id_token'],['scope'],['id_token','scope','token_type','expires_in']]){
    await initial(a,{expires:0,refresh_token:'old',id_token:'first'});
    server.issue=()=>auth.refresh(...omit);
    const token=await session.access(a);
    assert.equal(await session.access(a),token,'the new token was saved and is used until it expires');
    server.issue=()=>auth.refresh();
    await session.access(a,{rejected:token});
    assert.equal(server.grants.at(-1).refresh_token,token.replace('access','refresh'),'the replacement refresh token was saved');
  }
  await initial(a,{expires:0,refresh_token:'old'});
  server.issue=()=>auth.refresh('id_token','refresh_token');
  const token=await session.access(a);
  await session.access(a,{rejected:token});
  assert.equal(server.grants.at(-1).refresh_token,'old','without a replacement the same refresh token stays in use');
  await initial(a,{expires:0});
  server.issue=()=>auth.refresh('access_token');
  await assert.rejects(session.access(a),{code:'garbled'});
  server.issue=()=>auth.refresh();
  await session.access(a);
  assert.match(server.grants.at(-1).refresh_token,/^fake-refresh-/);
  assert.notEqual(server.grants.at(-1).refresh_token,server.grants.at(-2).refresh_token);
  await initial(a,{expires:0});
  server.issue=()=>auth.grant({sub:'other'});
  await assert.rejects(session.access(a),{code:'identity'},'an id_token that does come back is still checked');
});

test('a reached usage limit never stops the next message, and a reply clears it',async t=>{
  const server=fake(t),a=fresh(),s=setup(a);
  await initial(a,{limited:true});
  await ai.streamReply(s,{messages:question});
  server.respond=()=>Response.json({error:{code:session.limitCode}},{status:429});
  for(let i=0;i<2;i++)await assert.rejects(ai.streamReply(s,{messages:question}),{code:session.limitCode});
  assert.equal(server.responses.length,3,'every message was sent');
  assert.equal(a.limited,true);
  server.respond=()=>new Response(sse([{type:'response.failed',response:{error:{code:session.limitCode}}}]));
  await assert.rejects(ai.streamReply(s,{messages:question}),{code:session.limitCode});
  server.respond=()=>new Response(stream('Hello'));
  await ai.streamReply(s,{messages:question});
  assert.equal(a.limited,false);
});

test('a refused request keeps the sign-in and says what to quote; only a failed refresh ends it',async t=>{
  const server=fake(t),a=fresh(),s=setup(a);
  await initial(a);
  server.respond=()=>Response.json({error:{code:'subscription_sharing_invalid_user'}},{status:401,headers:{'x-request-id':'req_1'}});
  const error=await ai.streamReply(s,{messages:question}).catch(e=>e);
  assert.match(gpt.describe(error).message,/subscription_sharing_invalid_user.*req_1/);
  assert.ok(!a.expired);
  assert.ok(ai.ready(s));
  server.issue=()=>Response.json({error:'invalid_grant'},{status:400});
  await assert.rejects(ai.streamReply(s,{messages:question}),{code:'expired'});
  assert.equal(a.expired,true);
});

test('a 503 is retried twice, then reported',async t=>{
  const server=fake(t),a=fresh(),s=setup(a);
  await initial(a);
  server.respond=()=>server.responses.length<3?new Response('',{status:503}):new Response(stream('Hello'));
  assert.equal((await ai.streamReply(s,{messages:question})).content[0].text,'Hello');
  assert.equal(server.responses.length,3);
  server.respond=()=>new Response('',{status:503});
  await assert.rejects(ai.streamReply(s,{messages:question}),{status:503});
  assert.equal(server.responses.length,6);
  const stop=new AbortController();
  server.respond=()=>{setTimeout(()=>stop.abort(),20);return new Response('',{status:503});};
  await assert.rejects(ai.streamReply(s,{messages:question,signal:stop.signal}),{name:'AbortError'});
  assert.equal(server.responses.length,7,'Stop ends the wait');
});

test('new tokens survive a failed file write',async t=>{
  const server=fake(t),a=fresh(),files=globalThis.fetch;
  let failures=1,tries=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url==='/chatgpt/file'&&JSON.parse(options.body).op==='write'){
      tries++;
      if(failures-->0)return new Response('',{status:500});
    }
    return files(url,options);
  });
  failures=0;
  await initial(a,{expires:0,refresh_token:'old'});
  const old=server.files.get(a.id);
  failures=1;
  await session.access(a);
  assert.notEqual(server.files.get(a.id),old,'the write was tried again');
  failures=0;
  await initial(a,{expires:0,refresh_token:'old'});
  const spent=server.files.get(a.id),grants=server.grants.length;
  failures=Infinity;
  tries=0;
  const token=await session.access(a);
  assert.ok(tries>1&&tries<6);
  assert.equal(await session.access(a),token);
  assert.equal(server.grants.length,grants+1,'the used refresh token is not sent again');
  assert.equal(server.files.get(a.id),spent);
  failures=0;
  assert.equal(await session.access(a),token);
  assert.notEqual(server.files.get(a.id),spent,'saved as soon as a write works');
  failures=Infinity;
  await session.access(a,{rejected:token});
  server.files.delete(a.id);
  await assert.rejects(session.access(a),{code:'expired'},'a sign-out in another tab still counts');
});

test('a damaged token file doesn’t stop signing in again',async t=>{
  const server=fake(t),a=fresh(),sent=globalThis.fetch;
  await initial(a);
  server.files.set(a.id,'A'.repeat(80));
  await session.syncAccount(a);
  assert.equal(a.expired,true);
  let state,nonce;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url==='/chatgpt/start'){
      ({state}=JSON.parse(options.body));
      return Response.json({redirect,ticket:'ticket'});
    }
    if(url==='/chatgpt/wait')return Response.json({state,code:'code',client_id:client});
    return sent(url,options);
  });
  server.issue=()=>auth.grant({nonce});
  const popup={close(){},location:{replace(url){nonce=new URL(url).searchParams.get('nonce');}}};
  const next=await session.signIn(host,a,popup,()=>true);
  assert.equal(next.expired,false);
  assert.ok(await session.access(next));
});

test('signing out deletes the tokens here before OpenAI answers',async t=>{
  const server=fake(t),a=fresh(),sent=globalThis.fetch;
  await initial(a,{refresh_token:'mine'});
  let revoked;
  t.mock.method(globalThis,'fetch',(url,options)=>{
    if(!url.endsWith('/revoke'))return sent(url,options);
    revoked=options.body.get('token');
    return new Promise(()=>{});
  });
  await session.signOut(a,{wait:false});
  assert.equal(server.files.size,0);
  assert.equal(revoked,'mine');
});

test('meal estimates start on the smallest model that supports High',()=>{
  const list=(...slugs)=>gpt.catalog({models:slugs.map(slug=>({slug,display_name:slug,visibility:'list'}))});
  assert.equal(gpt.lightest(list('gpt-6.3-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna')),'gpt-6-luna');
  assert.equal(gpt.lightest(list('gpt-6.3-astra','gpt-6.2-sol','gpt-6.1-terra')),'gpt-6.1-terra');
  assert.equal(gpt.lightest(list('gpt-6-luna','gpt-6-mini')),'gpt-6-mini');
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
  const cut=await gpt.readStream(new Response(sse([{type:'response.output_text.delta',delta:'A useful start'},
    {type:'response.incomplete',response:{incomplete_details:{reason:'max_output_tokens'}}}])),{});
  assert.equal(cut.content[0].text,'A useful start');
  assert.equal(cut.stop_reason,'max_tokens');
  for(const [error,pattern] of [[{code:'server_error'},/had a problem/],[{code:'rate_limit_exceeded'},/Too many requests/],
    [{code:'context_length_exceeded'},/too long/],[{code:'new_problem'},/returned an error.*new_problem.*req_2/],[null,/returned an error.*req_2/]]){
    const failed=new Response(sse([{type:'response.failed',response:{error}}]),{headers:{'x-request-id':'req_2'}});
    assert.match(gpt.describe(await gpt.readStream(failed,{}).catch(e=>e),true).message,pattern);
  }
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
  for(const [status,pattern] of [[400,/accept/],[401,/sign out and back in/],[403,/region/],[404,/model/],[413,/photos/],[429,/Wait/],[503,/temporarily/]])
    assert.match(gpt.describe({status,body:{detail:'private'}}).message,pattern);
  assert.equal(gpt.describe({name:'AbortError'}).stopped,true);
});
