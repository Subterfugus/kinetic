// The coach while a reply is still streaming: the Anthropic API is replaced by a fetch whose stream the test writes to
// event by event, so the page can be checked between events, and a connection can be dropped halfway.
import {test,expect,openApp,go,sampleJournal} from './fixtures.js';

const KEY='sk-ant-api03-'+'k'.repeat(40);
const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`;
const START=ev('message_start',{message:{id:'msg_live',type:'message',role:'assistant',model:'claude-opus-5-5',content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:100,output_tokens:1,cache_creation_input_tokens:0,cache_read_input_tokens:0}}});
const thinking=(i,t)=>ev('content_block_delta',{index:i,delta:{type:'thinking_delta',thinking:t}});
const text=(i,t)=>ev('content_block_delta',{index:i,delta:{type:'text_delta',text:t}});
const END=(i,stop='end_turn')=>ev('content_block_stop',{index:i})+ev('message_delta',{delta:{stop_reason:stop,stop_sequence:null},usage:{output_tokens:50}})+ev('message_stop',{});
const CARD='Here is a session.\n\n```kinetic-workout\n{"name":"Coach push","rest":90,"exercises":[{"exerciseId":"bench-press","sets":3,"reps":[6,10]}]}\n```\n\n';

// Every streamed request gets a stream the test controls with push(), fail() and end().
async function liveAnthropic(page){
 await page.addInitScript(()=>{
  const real=window.fetch.bind(window),enc=new TextEncoder();let ctrl=null;
  window.__coach={requests:0,push:t=>ctrl.enqueue(enc.encode(t)),fail:()=>ctrl.error(new TypeError('network error')),end:()=>ctrl.close()};
  window.fetch=async(input,init={})=>{
   const url=typeof input==='string'?input:input.url;if(!String(url).startsWith('https://api.anthropic.com/'))return real(input,init);
   const body=JSON.parse(init.body||'{}');
   if(!body.stream)return new Response(JSON.stringify({id:'m',type:'message',role:'assistant',model:body.model,content:[{type:'text',text:'OK'}],stop_reason:'end_turn',usage:{input_tokens:1,output_tokens:1}}),{headers:{'content-type':'application/json'}});
   window.__coach.requests++;
   const stream=new ReadableStream({start(c){ctrl=c}});
   init.signal?.addEventListener('abort',()=>{try{ctrl.error(new DOMException('Aborted','AbortError'))}catch{/* Already closed. */}});
   return new Response(stream,{headers:{'content-type':'text/event-stream','request-id':'req_live'}});
  };
 });
}
const push=(page,t)=>page.evaluate(t=>window.__coach.push(t),t);
async function ask(page,question){
 await openApp(page,{journal:sampleJournal()});
 await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);
 await page.reload();await expect(page.locator('#main h1').first()).toBeVisible();
 await go(page,'coach');
 await page.getByLabel('Message the coach').fill(question);
 await page.getByRole('button',{name:'Send'}).click();
 await expect.poll(()=>page.evaluate(()=>window.__coach.requests)).toBe(1);
}

test('a card that arrives while the reply streams is shown but can’t be pressed until the reply is saved',async({page})=>{
 await liveAnthropic(page);
 await ask(page,'Give me a push session');
 await push(page,START+ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+text(0,CARD));
 const live=page.locator('#coach-live');
 await expect(live.locator('.coach-card')).toHaveAttribute('inert','');
 await push(page,text(0,'Rest 90 s between sets.')+END(0));
 await page.evaluate(()=>window.__coach.end());
 await expect(live).toHaveCount(0);
 const card=page.locator('.coach-msg.assistant .coach-card');
 await expect(card).not.toHaveAttribute('inert');
 await card.getByRole('button',{name:'Save as routine'}).click();
 await expect(card.getByText('Saved to routines')).toBeVisible();
});

test('the thinking panel stays closed once closed, while thinking keeps streaming',async({page})=>{
 await liveAnthropic(page);
 await ask(page,'Plan my week');
 await push(page,START+ev('content_block_start',{index:0,content_block:{type:'thinking',thinking:'',signature:''}})+thinking(0,'Looking at the last four weeks. '));
 const panel=page.locator('#coach-live .coach-thinking');
 await expect(panel).toHaveAttribute('open','');
 await panel.locator('summary').click();
 for(let i=0;i<5;i++){await push(page,thinking(0,`Step ${i}. `));await page.waitForTimeout(60)}
 await expect(panel).toContainText('Step 4.');
 await expect(panel).not.toHaveAttribute('open');
 await page.getByRole('button',{name:'Stop the reply'}).click();
});

test('a reply that spends all its room on thinking says so and gives the question back',async({page})=>{
 await liveAnthropic(page);
 await ask(page,'Plan my year');
 await push(page,START+ev('content_block_start',{index:0,content_block:{type:'thinking',thinking:'',signature:''}})+thinking(0,'Weighing every option. ')+END(0,'max_tokens'));
 await page.evaluate(()=>window.__coach.end());
 await expect(page.locator('.coach-error')).toContainText('The coach ran out of room before it could answer.');
 await expect(page.locator('.coach-msg')).toHaveCount(0);
 await expect(page.getByLabel('Message the coach')).toHaveValue('Plan my year');
});

test('a connection that drops halfway through a reply says so and gives the question back',async({page})=>{
 await liveAnthropic(page);
 await ask(page,'How is my bench going?');
 await push(page,START+ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+text(0,'Your bench press is up'));
 await expect(page.locator('#coach-live')).toContainText('Your bench press is up');
 await page.evaluate(()=>window.__coach.fail());
 await expect(page.locator('.coach-error')).toContainText('The connection dropped before the reply finished');
 await expect(page.getByRole('button',{name:'Try again'})).toBeVisible();
 await expect(page.getByLabel('Message the coach')).toHaveValue('How is my bench going?');
});

test('Anthropic overloaded in the middle of a reply reads as busy, not as a raw error',async({page})=>{
 await liveAnthropic(page);
 await ask(page,'Review my week');
 await push(page,START+ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+text(0,'Looking at')+`event: error\ndata: ${JSON.stringify({type:'error',error:{type:'overloaded_error',message:'Overloaded'}})}\n\n`);
 await expect(page.locator('.coach-error')).toContainText('Anthropic is busy or having trouble');
 await expect(page.getByLabel('Message the coach')).toHaveValue('Review my week');
});
