// Coach bug hunt (after 1.15.11): cost after a fallback, plain error messages for mid-stream and connection failures,
// cards that can't be pressed while a reply streams, the digest's routine list, and links in the Markdown renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ai from '../dist/ai.js';
import {markdown,renderReply} from '../dist/coach-blocks.js';
import {journalContext} from '../dist/coach-context.js';
import {initialState} from '../dist/store.js';

const today='2026-12-09';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);

test('a reply a fallback model finished is priced per attempt, from usage.iterations',()=>{
 // Top-level usage covers only the attempt that answered; the declined Opus 5.5 attempt was billed too.
 const usage={input_tokens:1000,output_tokens:1000,cache_creation_input_tokens:0,cache_read_input_tokens:0,iterations:[
  {type:'message',model:'claude-opus-5-5',input_tokens:1e6,output_tokens:1e5,cache_creation_input_tokens:0,cache_read_input_tokens:0},
  {type:'fallback_message',model:'claude-opus-5',input_tokens:1000,output_tokens:1000,cache_creation_input_tokens:0,cache_read_input_tokens:0}]};
 near(ai.cost('claude-opus-5',usage,'claude-opus-5-5'),4+2+(1000*5+1000*25)/1e6);
 // An entry without a model is the requested model's.
 usage.iterations[0].model=null;near(ai.cost('claude-opus-5',usage,'claude-opus-5-5'),4+2+(1000*5+1000*25)/1e6);
 // Without a fallback, top-level usage is the whole reply.
 near(ai.cost('claude-opus-5-5',{input_tokens:1e6,output_tokens:0}),4);
});

test('Haiku 5.5 prompts over 100K tokens use its second rate card',()=>{
 near(ai.cost('claude-haiku-5-5',{input_tokens:1e5,output_tokens:1e6}),.01+.5);
 near(ai.cost('claude-haiku-5-5',{input_tokens:1e4,cache_read_input_tokens:2e5,output_tokens:1e6}),(1e4*.5+2e5*.05+1e6*2.5)/1e6);
});

test('the reply’s model is named, a fallback model included',()=>{
 assert.equal(ai.modelName('claude-opus-5-5'),'Claude Opus 5.5');
 assert.equal(ai.modelName('claude-opus-4-8'),'Claude Opus 4.8');
 assert.equal(ai.modelName('claude-new-9'),'claude-new-9');
});

test('errors that arrive mid-stream or as a dropped connection get plain sentences',async()=>{
 const A=await ai.loadSdk(),s={provider:'anthropic',model:'claude-opus-5-5'},say=async e=>(await ai.describeError(e,s)).message;
 // An error event inside the stream has no HTTP status, only the API's error type.
 const midStream=type=>new A.APIError(undefined,{type:'error',error:{type,message:'Overloaded'}},undefined,new Headers(),type);
 assert.match(await say(midStream('overloaded_error')),/busy/);
 assert.match(await say(midStream('api_error')),/busy or having trouble/);
 assert.match(await say(midStream('rate_limit_error')),/Too many requests/);
 // A connection that drops while the reply streams: an APIConnectionError once the reply had started (in the browser),
 // or a plain AnthropicError wrapping the TypeError. Before anything arrived it couldn't connect at all.
 const conn=new A.APIConnectionError({message:'Connection error.'});
 assert.match((await ai.describeError(conn,s,{started:true})).message,/connection dropped/i);
 assert.match(await say(conn),/Couldn’t reach Anthropic/);
 const dropped=new A.AnthropicError('network error');dropped.cause=new TypeError('network error');
 assert.match(await say(dropped),/connection dropped/i);
 assert.match(await say(new TypeError('Failed to fetch')),/connection dropped/i);
 const headers=new Headers({'retry-after':'30'}),limited=A.APIError.generate(429,{type:'error',error:{type:'rate_limit_error',message:'slow down'}},'',headers);
 assert.match(await say(limited),/Try again in 30 seconds/);
 const long=A.APIError.generate(400,{type:'error',error:{type:'invalid_request_error',message:'prompt is too long: 1200000 tokens > 1000000 maximum'}},'',new Headers());
 assert.match(await say(long),/too long.*new chat/i);
 const big=A.APIError.generate(413,{type:'error',error:{type:'request_too_large',message:'Request exceeds the maximum size'}},'',new Headers());
 assert.match(await say(big),/too large.*new chat/i);
 const pay=A.APIError.generate(402,{type:'error',error:{type:'billing_error',message:'payment required'}},'',new Headers());
 assert.match(await say(pay),/credit|billing/i);
});

test('cards in a reply that is still streaming can’t be pressed or typed into',()=>{
 const state=initialState(),text='Try this:\n```kinetic-workout\n{"name":"A","exercises":[{"exerciseId":"bench-press","sets":3,"reps":[6,10]}]}\n```\nAnd log:\n```kinetic-food\n{"name":"Bowl","kcal":600}\n```\nMore';
 const live=renderReply(text,{messageId:'m1',state,today,streaming:true}),done=renderReply(text,{messageId:'m1',state,today});
 assert.equal((live.match(/<div inert class="coach-card/g)||[]).length,2);
 assert.ok(!done.includes(' inert'));
 assert.ok(done.includes('data-action="coach-card:m1:0:start"'));
});

test('the digest lists the 30 newest routines, not every one ever saved',()=>{
 const s=initialState();for(let i=0;i<80;i++)s.routines.push({id:'r'+i,name:'Routine '+i,restSeconds:90,exercises:[{exerciseId:'bench-press',sets:3,reps:8}]});
 const out=journalContext(s,today);
 assert.ok(out.includes('"Routine 79"')&&out.includes('"Routine 50"'));
 assert.ok(!out.includes('"Routine 49"'));
 assert.match(out,/30 newest of 80/);
});

test('links keep their address when it holds **, and code shows links as typed',()=>{
 const cite=id=>`<a class="cite" href="#${id}">1</a>`;
 assert.match(markdown('[x](https://x.com/a**b**)',cite),/href="https:\/\/x\.com\/a\*\*b\*\*"/);
 assert.equal(markdown('`[x](https://a.com/)`',cite),'<p><code>[x](https://a.com/)</code></p>');
 // Emphasis can't start inside a link and end outside it.
 assert.equal(markdown('[a *b](https://c.com/) d*',cite),'<p><a href="https://c.com/" target="_blank" rel="noopener noreferrer">a *b</a> d*</p>');
 assert.equal(markdown('**see [x](https://a.com/)** and `c` [[s1]]',cite),'<p><strong>see <a href="https://a.com/" target="_blank" rel="noopener noreferrer">x</a></strong> and <code>c</code> <a class="cite" href="#s1">1</a></p>');
 // The renderer's own placeholder characters in model text are dropped, not turned into markup.
 assert.equal(markdown('a0b0',cite),'<p>a0b0</p>');
});
