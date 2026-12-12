// The coach against a mocked Anthropic API: setup, a streamed reply with cards, card actions that write to the journal,
// and errors. Nothing reaches the internet; the mock answers api.anthropic.com exactly as the Messages API streams.
import {test,expect,openApp,go,storedJournal,sampleJournal,today} from './fixtures.js';

const KEY='sk-ant-api03-'+'k'.repeat(40);
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
function sse(text,{stop='end_turn'}={}){
 const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`;
 const usage={input_tokens:1200,output_tokens:400,cache_creation_input_tokens:0,cache_read_input_tokens:9000};
 let body=ev('message_start',{message:{id:'msg_test',type:'message',role:'assistant',model:'claude-opus-5-5',content:[],stop_reason:null,stop_sequence:null,usage}});
 body+=ev('content_block_start',{index:0,content_block:{type:'thinking',thinking:'',signature:''}})+ev('content_block_delta',{index:0,delta:{type:'thinking_delta',thinking:'Checked the protein log.'}})+ev('content_block_delta',{index:0,delta:{type:'signature_delta',signature:'sig'}})+ev('content_block_stop',{index:0});
 body+=ev('content_block_start',{index:1,content_block:{type:'text',text:''}});
 for(let i=0;i<text.length;i+=40)body+=ev('content_block_delta',{index:1,delta:{type:'text_delta',text:text.slice(i,i+40)}});
 body+=ev('content_block_stop',{index:1})+ev('message_delta',{delta:{stop_reason:stop,stop_sequence:null},usage:{output_tokens:400}})+ev('message_stop',{});
 return body;
}
const REPLY=`Protein averages **121 g** against a 160 g target [[morton2018]].

\`\`\`kinetic-workout
{"name":"Coach push","notes":"Ramp up to the top set","rest":90,"exercises":[{"exerciseId":"bench-press","sets":3,"reps":[6,10],"rir":2,"note":"Pause on the chest"},{"exerciseId":"plank","sets":2,"seconds":40}]}
\`\`\`

\`\`\`kinetic-food
{"name":"Burrito bowl","meal":"lunch","items":[{"name":"Rice","portion":"180 g","kcal":230}],"kcal":780,"low":620,"high":950,"protein":45,"carbs":85,"fat":28,"fiber":12,"confidence":"medium","notes":"Oil is the main unknown."}
\`\`\``;

// Routes the Anthropic API for this page and records each request body.
async function mockAnthropic(page,{reply=REPLY,status=200,error=null,delay=0}={}){
 const requests=[];
 await page.route('https://api.anthropic.com/**',async route=>{
  const req=route.request();
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  const body=JSON.parse(req.postData()||'{}');requests.push({body,headers:await req.allHeaders()});
  if(status!==200)return route.fulfill({status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:error||'api_error',message:'mock error'}})});
  if(!body.stream)return route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({id:'msg_t',type:'message',role:'assistant',model:body.model,content:[{type:'text',text:'OK'}],stop_reason:'end_turn',usage:{input_tokens:5,output_tokens:1}})});
  if(delay)await new Promise(r=>{setTimeout(r,delay)});
  return route.fulfill({status:200,headers:{...cors,'content-type':'text/event-stream'},body:sse(reply)});
 });
 return requests;
}
// Stores coach settings, then reloads so the app reads them (it loads them once after unlock).
async function withSettings(page){await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);await page.reload();await expect(page.locator('#main h1').first()).toBeVisible()}

test('setting up the coach checks the key, then opens the chat',async({page})=>{
 const requests=await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});
 await expect(page.getByRole('heading',{name:'Set up the coach'})).toBeVisible();
 await page.getByRole('textbox',{name:'API key'}).fill('not-a-key');
 await page.getByRole('button',{name:'Save and start'}).click();
 await expect(page.locator('.coach-settings .error')).toContainText('sk-ant-');
 await page.getByRole('textbox',{name:'API key'}).fill(KEY);
 await page.getByRole('button',{name:'Save and start'}).click();
 await expect(page.getByRole('heading',{name:'Ask about your training, food or progress'})).toBeVisible();
 expect(requests).toHaveLength(1);
 expect(requests[0].headers.authorization).toBe('Bearer '+KEY);
 expect(requests[0].headers['anthropic-dangerous-direct-browser-access']).toBe('true');
 const stored=await page.evaluate(async()=>(await import('/store.js')).getRecord('state','ai-settings'));
 expect(stored.apiKey).toBe(KEY);
 const backup=await storedJournal(page);
 expect(JSON.stringify(backup)).not.toContain(KEY);
});

test('a streamed reply renders citations and cards, and the cards write to the journal only when pressed',async({page})=>{
 const requests=await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 await page.getByLabel('Message the coach').fill('How is my protein?');
 await page.getByRole('button',{name:'Send'}).click();
 const reply=page.locator('.coach-msg.assistant').last();
 await expect(reply.locator('.coach-reply strong').first()).toHaveText('121 g');
 await expect(reply.getByRole('button',{name:/Morton/})).toBeVisible();
 await expect(reply.locator('.coach-thinking summary')).toHaveText('How the coach reasoned');
 await expect(reply.locator('.coach-meta')).toContainText('Claude Opus 5.5');
 // Focus goes back to the Send button once the reply finishes, not to the top of the page.
 await expect(page.getByRole('button',{name:'Send'})).toBeFocused();

 // What was sent: the fixed instructions, then the question and the journal summary as an app system message.
 const body=requests[0].body;
 expect(body.model).toBe('claude-opus-5-5');
 expect(body.stream).toBe(true);
 expect(body.thinking).toMatchObject({type:'adaptive',block_binding:{prefix_mismatch_behavior:'drop_block'}});
 expect(body.output_config.effort).toBe('high');
 expect(body.max_tokens).toBe(128000);
 expect(body.system[0].text).toContain('<catalog>');
 expect(body.messages.map(m=>m.role)).toEqual(['user','system']);
 expect(body.messages[1].content).toContain('<journal>');
 expect(body.messages[1].content).toContain('Seeded push day');
 expect(requests[0].headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');

 let journal=await storedJournal(page);
 const routines=journal.routines.length,entries=journal.calories.length;
 await reply.getByRole('button',{name:'Save as routine'}).click();
 await expect(reply.locator('.coach-done',{hasText:'Saved to routines'})).toBeVisible();
 journal=await storedJournal(page);
 expect(journal.routines).toHaveLength(routines+1);
 expect(journal.routines.at(-1)).toMatchObject({name:'Coach push',notes:'Ramp up to the top set',restSeconds:90,exercises:[{exerciseId:'bench-press',sets:3,reps:6,range:[6,10],rir:2,note:'Pause on the chest'},{exerciseId:'plank',sets:2,duration:40}]});

 const food=page.locator('.coach-food').last();
 const meal=food.locator('select[name=meal]');
 await expect(meal.locator('option').first()).toHaveText('Not set');
 await expect(meal).toHaveValue('lunch');
 await expect(meal.locator('option:checked')).toHaveText('Lunch');
 await food.getByLabel('Calories').fill('700');
 await food.getByRole('button',{name:'Log this meal'}).click();
 await expect(page.locator('.coach-food .coach-done').last()).toContainText('Logged 700 kcal today');
 journal=await storedJournal(page);
 expect(journal.calories).toHaveLength(entries+1);
 expect(journal.calories.at(-1)).toMatchObject({date:today(),description:'Burrito bowl',kcal:700,protein:45,carbs:85,fat:28,fiber:12,meal:'lunch'});

 // A follow-up replays the history unchanged and adds a new summary only because the journal changed.
 await page.getByLabel('Message the coach').fill('Thanks');
 await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.coach-msg.assistant')).toHaveCount(2);
 const second=requests[1].body.messages;
 expect(second.map(m=>m.role)).toEqual(['user','system','assistant','user','system']);
 expect(second[2].content.map(b=>b.type)).toEqual(['thinking','text']);
 expect(second.slice(0,2)).toEqual(body.messages);
});

test('starting a coach workout opens it on Training with targets from the card',async({page})=>{
 await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 await page.getByLabel('Message the coach').fill('A push workout please');
 await page.getByRole('button',{name:'Send'}).click();
 await page.getByRole('button',{name:'Start this workout'}).click();
 await expect(page).toHaveURL(/#training$/);
 const journal=await storedJournal(page);
 expect(journal.draft.name).toBe('Coach push');
 expect(journal.draft.notes).toBe('Ramp up to the top set');
 expect(journal.draft.exercises[0]).toMatchObject({exerciseId:'bench-press',range:[6,10],targetRir:2,why:'Pause on the chest'});
 expect(journal.draft.exercises[0].sets).toHaveLength(3);
});

test.describe('errors',()=>{
 test.use({allowedConsoleErrors:[/status of 401/]});
test('a rejected key explains itself, offers settings and gives the message back',async({page})=>{
 await mockAnthropic(page,{status:401,error:'authentication_error'});
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 await page.getByLabel('Message the coach').fill('Plan my week');
 await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.coach-error')).toContainText('didn’t accept the API key');
 await expect(page.getByRole('button',{name:'Open settings'})).toBeVisible();
 await expect(page.getByLabel('Message the coach')).toHaveValue('Plan my week');
 await expect(page.locator('.coach-msg')).toHaveCount(0);
});
});

test('the coach is not offered on other pages until it is set up, then Calories offers a meal estimate',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#calories'});
 await expect(page.getByRole('button',{name:'Estimate a meal'})).toHaveCount(0);
 await withSettings(page);
 await expect(page.getByRole('button',{name:'Estimate a meal'}).first()).toBeVisible();
});

test('a very long chat suggests starting a new one',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});
 await page.evaluate(async()=>{const ai=await import('/ai.js');const long='Long answer. '.repeat(2000);const messages=[];for(let i=0;i<10;i++)messages.push({id:'u'+i,role:'user',content:[{type:'text',text:'Question '+i}],at:i},{id:'a'+i,role:'assistant',text:long,content:[{type:'text',text:long}],at:i});await ai.saveChats([{id:'c1',title:'Long chat',created:1,updated:2,messages,applied:{},digest:null}],null)});
 await withSettings(page);
 await go(page,'coach');
 await expect(page.getByText('This chat is long.')).toBeVisible();
 await page.locator('.coach-long').getByRole('button',{name:'New chat'}).click();
 await expect(page.getByText('This chat is long.')).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Ask about your training, food or progress'})).toBeVisible();
});

test('a photo sent without a note asks for an estimate but shows only the photo',async({page})=>{
 const requests=await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 // A 64 × 48 JPEG drawn in the page.
 const jpeg=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=48;const g=c.getContext('2d');g.fillStyle='#c84';g.fillRect(0,0,64,48);return c.toDataURL('image/jpeg').split(',')[1]});
 await page.locator('#coach-file').setInputFiles({name:'meal.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')});
 await expect(page.locator('.coach-thumb')).toHaveCount(1);
 await page.getByRole('button',{name:'Send'}).click();
 const user=page.locator('.coach-msg.user').last();
 await expect(user.locator('img')).toHaveCount(1);
 await expect(user).not.toContainText('kinetic-food');
 await expect(page.locator('.coach-msg.assistant .coach-meta')).toHaveCount(1);
 const content=requests[0].body.messages.find(m=>m.role==='user').content;
 expect(content[0].type).toBe('image');
 expect(content[1].text).toContain('kinetic-food');
});

test('Ask the coach on other pages opens a new chat with the question ready to edit',async({page})=>{
 const requests=await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal(),hash:'#progress'});
 await expect(page.getByRole('button',{name:'Ask the coach for a review'})).toHaveCount(0);
 await withSettings(page);
 await go(page,'progress');
 await page.getByRole('button',{name:'Ask the coach for a review'}).click();
 await expect(page).toHaveURL(/#coach$/);
 const input=page.getByLabel('Message the coach');
 await expect(input).toHaveValue(/Review my progress over the last 12 weeks/);
 await expect(input).toBeFocused();
 expect(requests.length).toBe(0);
 await go(page,'exercises');
 await page.locator('[data-action^="exercise:"]').first().click();
 await page.getByRole('button',{name:'Ask the coach about this exercise'}).click();
 await expect(page.locator('#modal[open]')).toHaveCount(0);
 await expect(input).toHaveValue(/^Help me with /);
});

test.describe('lock',()=>{
 test.slow();// PBKDF2 runs several times.
 const PASS='correct horse battery staple';
 test('the key and chats survive turning the lock on, and locking while a reply streams loses nothing',async({page})=>{
  await mockAnthropic(page,{delay:2500});
  await openApp(page,{journal:sampleJournal()});
  await page.evaluate(async()=>{const ai=await import('/ai.js');await ai.saveChats([{id:'c1',title:'Saved chat',created:1,updated:2,messages:[{id:'u1',role:'user',content:[{type:'text',text:'Earlier question'}],at:1},{id:'a1',role:'assistant',text:'Earlier answer',content:[{type:'text',text:'Earlier answer'}],at:2}],applied:{},digest:null}],null)});
  await withSettings(page);
  await go(page,'settings');
  await page.getByRole('button',{name:/Enable/}).first().click();
  const dialog=page.locator('#modal');
  await dialog.getByLabel('Passphrase',{exact:true}).fill(PASS);
  await dialog.getByLabel('Confirm passphrase').fill(PASS);
  await dialog.getByRole('button',{name:'Save'}).click();
  await expect(dialog).toHaveJSProperty('open',false);
  // Stored encrypted, and the coach still has its key and chat.
  const raw=await page.evaluate(async()=>{const s=await import('/store.js');return [await s.getRecord('state','ai-settings'),await s.getRecord('state','ai-chats')]});
  expect(raw[0].encrypted).toBe(true);expect(raw[1].encrypted).toBe(true);
  await go(page,'coach');
  await expect(page.getByText('Earlier answer')).toBeVisible();
  // Ask, then lock before the reply arrives.
  await page.getByRole('button',{name:'New chat'}).click();
  await page.getByLabel('Message the coach').fill('How is my protein?');
  await page.getByRole('button',{name:'Send'}).click();
  await expect(page.locator('#coach-live')).toBeVisible();
  await page.evaluate(()=>document.querySelector('[data-action="lock-journal"]').click());
  await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
  await page.waitForTimeout(3000);
  await page.locator('#unlock-form').getByLabel('Passphrase').fill(PASS);
  await page.getByRole('button',{name:'Unlock journal'}).click();
  await go(page,'coach');
  await expect(page.getByText('Earlier answer')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Set up the coach'})).toHaveCount(0);
 });
});

test('applying targets lists only real changes, and a second identical card says they are already set',async({page})=>{
 const card='```kinetic-targets\n{"kcal":2500,"protein":170,"why":"Keep calories, more protein."}\n```';
 await mockAnthropic(page,{reply:'Two.\n\n'+card+'\n\n'+card});
 const j0=sampleJournal();Object.assign(j0.profile,{calorieMode:'manual',calorieTarget:2500,proteinTarget:150});
 await openApp(page,{journal:j0,hash:'#coach'});await withSettings(page);
 await page.getByLabel('Message the coach').fill('Targets?');await page.getByRole('button',{name:'Send'}).click();
 await page.getByRole('button',{name:'Apply targets'}).first().click();
 const dialog=page.locator('#modal');
 await expect(dialog).toContainText('Protein 150 g → 170 g');await expect(dialog).not.toContainText('Calories 2,500');
 await dialog.getByRole('button',{name:'Confirm'}).click();
 await expect(page.locator('.coach-done',{hasText:'Applied'})).toHaveCount(1);
 await page.getByRole('button',{name:'Apply targets'}).click();
 await expect(page.locator('#toast')).toHaveText('These targets are already set.');
 const j=await storedJournal(page);expect([j.profile.calorieTarget,j.profile.proteinTarget,j.profile.calorieMode]).toEqual([2500,170,'manual']);
});

test('cards can’t set a calorie target under the floor, and a used button can’t be pressed twice',async({page})=>{
 const reply='Here.\n\n```kinetic-targets\n{"kcal":800,"protein":150,"why":"Aggressive cut."}\n```\n\n```kinetic-meals\n{"title":"Day","days":[{"meals":[{"name":"Oats","meal":"breakfast","kcal":400,"protein":20,"carbs":60,"fat":8}]}]}\n```';
 await mockAnthropic(page,{reply});
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 await page.getByLabel('Message the coach').fill('Targets?');
 await page.getByRole('button',{name:'Send'}).click();
 const before=(await storedJournal(page)).profile.calorieTarget;
 await page.getByRole('button',{name:'Apply targets'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog).toContainText('below 1,200 kcal');
 await expect(dialog).not.toContainText('→ 800');
 await dialog.getByRole('button',{name:/Confirm|Apply|OK|Yes/}).last().click();
 await expect(page.locator('.coach-done',{hasText:'Applied'})).toBeVisible();
 const j=await storedJournal(page);
 expect(j.profile.calorieTarget).toBe(before);expect(j.profile.proteinTarget).toBe(150);
 await expect(page.getByRole('button',{name:'Apply targets'})).toHaveCount(0);
 const n=j.calories.length;
 await page.getByRole('button',{name:'Log today'}).click();
 await expect(page.locator('.coach-done',{hasText:'Logged'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Log today'})).toHaveCount(0);
 expect((await storedJournal(page)).calories.length).toBe(n+1);
});

test('chats from the old single-record format are split into one record each and open on demand',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 const chat=(id,text,updated)=>({id,title:'Chat '+id,created:1,updated,messages:[{id:'u'+id,role:'user',content:[{type:'text',text:'Q '+id}],at:1},{id:'a'+id,role:'assistant',text,content:[{type:'text',text}],at:2}],applied:{},digest:null});
 await page.evaluate(async chats=>{const s=await import('/store.js');await s.putRecord('state','ai-chats',{version:1,chats})},[chat('old','Older answer',5),chat('new','Newer answer',9)]);
 await withSettings(page);
 await go(page,'coach');
 await expect(page.getByText('Newer answer')).toBeVisible();
 const keys=await page.evaluate(async()=>{const s=await import('/store.js');return {keys:(await s.recordKeys('state')).filter(k=>String(k).startsWith('ai-chat')).sort(),index:await s.getRecord('state','ai-chats')}});
 expect(keys.keys).toEqual(['ai-chat-new','ai-chat-old','ai-chats']);
 expect(keys.index.version).toBe(2);expect(keys.index.chats[0]).not.toHaveProperty('messages');
 await page.getByRole('button',{name:'Chats'}).click();
 await expect(page.locator('.coach-history li')).toHaveCount(2);
 await expect(page.locator('.coach-history li').first()).toContainText('1 reply');
 await page.locator('.coach-history-open',{hasText:'Chat old'}).click();
 await expect(page.getByText('Older answer')).toBeVisible();
 // Deleting a chat removes its record.
 await page.getByRole('button',{name:'Chats'}).click();
 await page.getByRole('button',{name:'Delete chat Chat old'}).click();
 await page.locator('#modal').getByRole('button',{name:/Delete|Confirm|OK|Yes/}).last().click();
 await expect(page.locator('.coach-history li')).toHaveCount(1);
 const left=await page.evaluate(async()=>{const s=await import('/store.js');return (await s.recordKeys('state')).filter(k=>String(k).startsWith('ai-chat')).sort()});
 expect(left).toEqual(['ai-chat-new','ai-chats']);
});

test('Today offers a weekly check-in on Mondays once the coach is set up',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-14T09:00:00'));// a Monday
 await openApp(page,{journal:sampleJournal()});
 await expect(page.getByRole('heading',{name:'Weekly check-in'})).toHaveCount(0);
 await withSettings(page);
 await expect(page.getByRole('heading',{name:'Weekly check-in'})).toBeVisible();
 await page.getByRole('button',{name:'Start the check-in'}).click();
 await expect(page.getByLabel('Message the coach')).toHaveValue(/^Weekly check-in: review my last 7 days/);
});

test('a card keeps its meaning after a units switch: a 100 kg goal stays 100 kg in pounds',async({page})=>{
 const reply='Try this.\n\n```kinetic-goal\n{"type":"lift","exerciseId":"bench-press","target":100,"reps":1}\n```';
 await mockAnthropic(page,{reply});
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});await withSettings(page);
 await page.getByLabel('Message the coach').fill('A bench goal');await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.coach-card h2',{hasText:'100 kg'})).toBeVisible();
 await page.evaluate(async()=>{const store=await import('/store.js');const {state:s}=await store.loadState();s.profile.units='imperial';await store.saveState(s)});
 await page.reload();await expect(page.locator('#main h1').first()).toBeVisible();
 await expect(page.locator('.coach-card h2',{hasText:'220.5 lb'})).toBeVisible();
 await page.getByRole('button',{name:'Add to Goals'}).click();
 await expect(page.locator('.coach-done',{hasText:'Added to Goals'})).toBeVisible();
 const goals=(await storedJournal(page)).goals;
 expect(goals).toHaveLength(1);expect(goals[0].target).toBeCloseTo(100,1);
});

test('a goal card adds the goal through the Goals rules, once',async({page})=>{
 const reply='Try this.\n\n```kinetic-goal\n{"type":"weight","target":78,"deadline":"2027-03-31","why":"About 0.4 kg a week."}\n```';
 await mockAnthropic(page,{reply});
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 await page.getByLabel('Message the coach').fill('Set me a weight goal');
 await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.coach-card h2',{hasText:'Body weight 78 kg'})).toBeVisible();
 await page.getByRole('button',{name:'Add to Goals'}).click();
 await expect(page.locator('.coach-done',{hasText:'Added to Goals'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Add to Goals'})).toHaveCount(0);
 const goals=(await storedJournal(page)).goals;
 expect(goals).toHaveLength(1);
 expect(goals[0]).toMatchObject({type:'weight',target:78,deadline:'2027-03-31',start:81.4});
});

test('a program with weekdays goes on the calendar for 4 weeks, reusing routines already saved',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-14T09:00:00'));// a Monday
 const w=(name,day)=>({name,day,exercises:[{exerciseId:'bench-press',sets:3,reps:[6,8]}]});
 const reply='Plan:\n\n```kinetic-program\n'+JSON.stringify({name:'Two-day',weeks:4,daysPerWeek:2,sessions:[w('Day A','mon'),w('Day B','thu')]})+'\n```';
 await mockAnthropic(page,{reply});
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 await page.getByLabel('Message the coach').fill('Program please');
 await page.getByRole('button',{name:'Send'}).click();
 await page.getByRole('button',{name:'Save 2 sessions as routines'}).click();
 await expect(page.locator('.coach-done',{hasText:'Saved to routines'})).toBeVisible();
 await page.getByRole('button',{name:'Schedule the next 4 weeks'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog).toContainText('8 sessions over the next 4 weeks');
 await expect(dialog).not.toContainText('saved as routines too');
 await dialog.getByRole('button',{name:/Confirm|OK|Yes|Schedule/}).last().click();
 await expect(page.locator('.coach-done',{hasText:'Scheduled 8 sessions'})).toBeVisible();
 const j=await storedJournal(page);
 expect(j.routines.filter(r=>r.name.startsWith('Day '))).toHaveLength(2);
 const days=j.schedule.map(s=>s.date).sort();
 expect(days).toHaveLength(8);expect(days[0]).toBe('2026-12-14');expect(days[1]).toBe('2026-12-17');expect(days.at(-1)).toBe('2027-01-07');
});

test('offline, the coach says so and Send waits for the connection',async({page,context})=>{
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'coach');
 await context.setOffline(true);
 await expect(page.getByText('You’re offline. The coach needs a connection')).toBeVisible();
 await expect(page.getByRole('button',{name:'Send'})).toBeDisabled();
 await context.setOffline(false);
 await expect(page.getByRole('button',{name:'Send'})).toBeEnabled();
});

test('a routine saved from a coach card starts with its rep range, reps in reserve, rest and cue',async({page})=>{
 const journal=sampleJournal();journal.routines=[{id:'r-coach',name:'Coach push',restSeconds:90,exercises:[{exerciseId:'bench-press',sets:3,reps:6,range:[6,10],rir:1,rest:150,note:'Pause on the chest'}]}];
 await openApp(page,{journal,hash:'#training'});
 await page.locator('.row',{hasText:'Coach push'}).getByRole('button',{name:'Start'}).click();
 await expect.poll(async()=>(await storedJournal(page)).draft?.name).toBe('Coach push');
 const item=(await storedJournal(page)).draft.exercises[0];
 expect(item).toMatchObject({range:[6,10],targetRir:1,rest:150,why:'Pause on the chest'});
});

test('two tabs keep each other’s chats, and a card button in a stale tab keeps the other tab’s turn',async({page,context})=>{
 await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});await withSettings(page);
 const other=await context.newPage();await mockAnthropic(other);await other.goto('/#coach');await expect(other.locator('#coach-input')).toBeVisible();
 const ask=async(p,text)=>{const before=await p.locator('.coach-meta').count();await p.locator('#coach-input').fill(text);await p.getByRole('button',{name:'Send'}).click();await expect(p.locator('.coach-meta')).toHaveCount(before+1)};
 await ask(page,'from tab A');
 // Tab B may have opened tab A's chat as its most recent, so it starts its own.
 await other.getByRole('button',{name:'New chat'}).click();await ask(other,'from tab B');
 const index=()=>page.evaluate(async()=>(await (await import('/store.js')).getRecord('state','ai-chats')).chats.map(c=>c.title).sort());
 expect(await index()).toEqual(['from tab A','from tab B']);
 // Tab B adds a turn to tab A's chat; tab A then presses a button in that chat.
 await other.getByRole('button',{name:'Chats'}).click();await other.locator('.coach-history-open',{hasText:'from tab A'}).click();
 await expect(other.locator('.coach-msg.user',{hasText:'from tab A'})).toBeVisible();await expect(other.locator('.coach-meta')).toHaveCount(1);
 await ask(other,'second from B');
 await expect(page.locator('.coach-msg.user',{hasText:'second from B'})).toBeVisible();
 await page.locator('.coach-msg.assistant').first().getByRole('button',{name:'Save as routine'}).click();
 await expect(page.locator('.coach-done',{hasText:'Saved to routines'}).first()).toBeVisible();
 const stored=await page.evaluate(async()=>{const s=await import('/store.js');const i=await s.getRecord('state','ai-chats');const id=i.chats.find(c=>c.title==='from tab A').id;return s.getRecord('state','ai-chat-'+id)});
 expect(stored.messages.filter(m=>m.role==='user').map(m=>m.content.at(-1).text)).toEqual(['from tab A','second from B']);
 expect(Object.values(stored.applied).some(a=>a.routine)).toBe(true);
 expect(await index()).toEqual(['from tab A','from tab B']);
});

test('a repetition exercise sent with only seconds still saves as a routine, once, even on a double tap',async({page})=>{
 await mockAnthropic(page,{reply:'Try this.\n```kinetic-workout\n{"name":"Odd one","exercises":[{"exerciseId":"bench-press","sets":3,"seconds":40}]}\n```'});
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});await withSettings(page);
 await page.locator('#coach-input').fill('A workout please');await page.getByRole('button',{name:'Send'}).click();
 const card=page.locator('.coach-card',{hasText:'Odd one'});
 await expect(card).toContainText('No reps were given for Barbell bench press, so it shows 8–12.');
 const before=(await storedJournal(page)).routines.length;
 await card.getByRole('button',{name:'Save as routine'}).dblclick();
 await expect(card.locator('.coach-done',{hasText:'Saved to routines'})).toBeVisible();
 const routines=(await storedJournal(page)).routines;
 expect(routines).toHaveLength(before+1);
 expect(routines.at(-1).exercises[0]).toMatchObject({exerciseId:'bench-press',sets:3,reps:8,range:[8,12]});
});

test.describe('failed reply',()=>{
 test.use({allowedConsoleErrors:[/status of 400/]});
test('text typed while a reply runs is kept with the question when the reply fails',async({page})=>{
 await page.route('https://api.anthropic.com/**',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  if(!JSON.parse(route.request().postData()||'{}').stream)return route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({id:'m',type:'message',role:'assistant',model:'claude-opus-5-5',content:[{type:'text',text:'OK'}],stop_reason:'end_turn',usage:{input_tokens:1,output_tokens:1}})});
  await new Promise(r=>{setTimeout(r,1200)});
  return route.fulfill({status:400,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:'invalid_request_error',message:'mock error'}})});
 });
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});await withSettings(page);
 await page.locator('#coach-input').fill('First question');await page.getByRole('button',{name:'Send'}).click();
 await expect(page.getByRole('button',{name:'Stop'})).toBeVisible();
 await page.locator('#coach-input').fill('and a follow-up');
 await expect(page.locator('.coach-error')).toBeVisible({timeout:15000});
 await expect(page.locator('#coach-input')).toHaveValue('First question\n\nand a follow-up');
});
});

test('editing a routine keeps repeated exercises a coach program saved',async({page})=>{
 const journal=sampleJournal();journal.routines=[{id:'r-dup',name:'Top set and back-offs',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:1,reps:3},{exerciseId:'bench-press',sets:3,reps:8,range:[8,10]}]}];
 await openApp(page,{journal,hash:'#training'});
 await page.locator('.row',{hasText:'Top set and back-offs'}).getByRole('button',{name:'Edit'}).click();
 await page.locator('#modal').getByLabel('Routine name').fill('Bench day');
 await page.locator('#modal').getByRole('button',{name:'Save'}).click();
 await expect.poll(async()=>(await storedJournal(page)).routines[0].name).toBe('Bench day');
 expect((await storedJournal(page)).routines[0].exercises).toEqual([{exerciseId:'bench-press',sets:1,reps:3,duration:null},{exerciseId:'bench-press',sets:3,reps:8,duration:null,range:[8,10]}]);
});

test('a routine keeps workout notes and puts them on the workout it starts',async({page})=>{
 const journal=sampleJournal();journal.routines=[{id:'r-notes',name:'Notes day',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:3,reps:8}]}];
 await openApp(page,{journal,hash:'#training'});
 await page.locator('.row',{hasText:'Notes day'}).getByRole('button',{name:'Edit'}).click();
 await page.locator('#modal').getByLabel('Notes for each workout').fill('Warm up the shoulders first');
 await page.locator('#modal').getByRole('button',{name:'Save'}).click();
 await expect.poll(async()=>(await storedJournal(page)).routines[0].notes).toBe('Warm up the shoulders first');
 await page.locator('.row',{hasText:'Notes day'}).getByRole('button',{name:'Start'}).click();
 await expect(page.locator('[data-draft-field="notes"]')).toHaveValue('Warm up the shoulders first');
});

test('a routine saved from a card keeps its loads, and starting it uses them',async({page})=>{
 const W='Try this.\n\n```kinetic-workout\n{"name":"Heavy bench","exercises":[{"exerciseId":"bench-press","sets":2,"reps":[5,5],"load":135}]}\n```';
 await mockAnthropic(page,{reply:W});
 await openApp(page,{journal:{profile:{units:'imperial'}},hash:'#coach'});await withSettings(page);
 await page.getByLabel('Message the coach').fill('Bench?');await page.getByRole('button',{name:'Send'}).click();
 await page.getByRole('button',{name:'Save as routine'}).click();
 await expect(page.locator('.coach-done',{hasText:'Saved to routines'})).toBeVisible();
 expect((await storedJournal(page)).routines.at(-1).exercises[0].load).toBeCloseTo(135*.45359237,9);
 await go(page,'training');
 await page.locator('.row',{hasText:'Heavy bench'}).getByRole('button',{name:'Start'}).click();
 const draft=(await storedJournal(page)).draft;
 expect(draft.exercises[0].targetLoad).toBeCloseTo(135*.45359237,9);
 // 135 lb shows as 135, not 134.99, and the sets keep it exactly.
 await expect(page.getByLabel('Bench Press set 1 load')).toHaveValue('135');
});

test('two tabs answering in the same chat at once keep both turns',async({page,context})=>{
 await mockAnthropic(page,{delay:1200});
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});await withSettings(page);
 await page.locator('#coach-input').fill('first');await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.coach-meta')).toHaveCount(1);
 const other=await context.newPage();await mockAnthropic(other,{delay:2500});await other.goto('/#coach');
 await expect(other.locator('.coach-msg.user',{hasText:'first'})).toBeVisible();
 await page.locator('#coach-input').fill('second from A');await page.getByRole('button',{name:'Send'}).click();
 await other.locator('#coach-input').fill('third from B');await other.getByRole('button',{name:'Send'}).click();
 // B finishes last and saves the chat with A's turn merged in, not over it.
 await expect(other.locator('.coach-meta')).toHaveCount(3,{timeout:10000});
 const turns=async()=>{const s=await page.evaluate(async()=>{const st=await import('/store.js');const i=await st.getRecord('state','ai-chats');return st.getRecord('state','ai-chat-'+i.chats[0].id)});return s.messages.filter(m=>m.role!=='system').map(m=>m.role==='user'?m.content.at(-1).text:'reply')};
 await expect.poll(turns).toEqual(['first','reply','second from A','reply','third from B','reply']);
 await page.reload();await expect(page.locator('.coach-msg.user')).toHaveCount(3);
});

test('a card button used in one tab is gone in the other, and both tabs’ uses are kept',async({page,context})=>{
 const MEALS='Two meals.\n\n```kinetic-meals\n{"title":"Lunch and dinner","days":[{"meals":[{"meal":"lunch","name":"Tuna wrap","kcal":500,"protein":40,"carbs":50,"fat":15},{"meal":"dinner","name":"Salmon rice","kcal":700,"protein":45,"carbs":70,"fat":25}]}]}\n```';
 await mockAnthropic(page,{reply:MEALS});
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});await withSettings(page);
 await page.locator('#coach-input').fill('Meals?');await page.getByRole('button',{name:'Send'}).click();
 await expect(page.getByRole('button',{name:'Log today'})).toHaveCount(2);
 const other=await context.newPage();await mockAnthropic(other,{reply:MEALS});await other.goto('/#coach');
 await expect(other.getByRole('button',{name:'Log today'})).toHaveCount(2);
 await page.getByRole('button',{name:'Log today'}).first().click();
 await expect(page.locator('.coach-done',{hasText:'Logged'})).toHaveCount(1);
 await expect(other.getByRole('button',{name:'Log today'})).toHaveCount(1);
 await other.getByRole('button',{name:'Log today'}).click();
 await expect(other.locator('.coach-done',{hasText:'Logged'})).toHaveCount(2);
 await expect.poll(async()=>(await storedJournal(page)).calories.filter(c=>['Tuna wrap','Salmon rice'].includes(c.description)).map(c=>c.description).sort()).toEqual(['Salmon rice','Tuna wrap']);
 await page.reload();await expect(page.locator('.coach-done',{hasText:'Logged'})).toHaveCount(2);
 await expect(page.getByRole('button',{name:'Log today'})).toHaveCount(0);
});

test.describe('bridge off',()=>{
 test.use({allowedConsoleErrors:[/status of 404/]});
test('choosing Claude Code with the bridge off says how to start it, not that the model is missing',async({page})=>{
 // Plain npm start answers the bridge path with this 404. Mocked, since a local test run may reuse an npm run dev:ai server.
 await page.route('**/dev-claude/v1/messages',route=>route.fulfill({status:404,headers:{'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:'not_found_error',message:'Unknown bridge path.'}})}));
 await openApp(page,{journal:sampleJournal()});
 await page.evaluate(async()=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'local',apiKey:'',model:'claude-opus-5-5',effort:'high'},null)});
 await page.reload();await go(page,'coach');
 await page.getByLabel('Message the coach').fill('Plan my week');
 await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.coach-error')).toContainText('bridge is off');
 await expect(page.locator('.coach-error')).toContainText('npm run dev:ai');
});
});

test('a card pressed while a reply streams doesn’t split that question from its reply when another tab answers meanwhile',async({page,context})=>{
 const MEALS='Two meals.\n\n```kinetic-meals\n{"title":"Lunch and dinner","days":[{"meals":[{"meal":"lunch","name":"Tuna wrap","kcal":500,"protein":40,"carbs":50,"fat":15},{"meal":"dinner","name":"Salmon rice","kcal":700,"protein":45,"carbs":70,"fat":25}]}]}\n```';
 await mockAnthropic(page,{reply:MEALS,delay:2500});
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});await withSettings(page);
 await page.locator('#coach-input').fill('first');await page.getByRole('button',{name:'Send'}).click();
 await expect(page.getByRole('button',{name:'Log today'})).toHaveCount(2,{timeout:8000});
 const other=await context.newPage();await mockAnthropic(other,{delay:300});await other.goto('/#coach');
 await expect(other.locator('.coach-msg.user',{hasText:'first'})).toBeVisible();
 // Tab A asks again and, while that streams, logs a meal from the earlier card (which saves the chat).
 await page.locator('#coach-input').fill('second from A');await page.getByRole('button',{name:'Send'}).click();
 await page.getByRole('button',{name:'Log today'}).first().click();
 await expect(page.locator('.coach-done',{hasText:'Logged'})).toHaveCount(1);
 // Tab B answers in the same chat and finishes first.
 await other.locator('#coach-input').fill('third from B');await other.getByRole('button',{name:'Send'}).click();
 await expect(other.locator('.coach-msg.user',{hasText:'third from B'})).toBeVisible();
 const turns=async()=>{const s=await page.evaluate(async()=>{const st=await import('/store.js');const i=await st.getRecord('state','ai-chats');return st.getRecord('state','ai-chat-'+i.chats[0].id)});return s.messages.filter(m=>m.role!=='system').map(m=>m.role==='user'?m.content.at(-1).text:'reply')};
 await expect.poll(turns,{timeout:10000}).toEqual(['first','reply','third from B','reply','second from A','reply']);
});

test('a targets card can’t set fat under 20% of calories, and says why',async({page})=>{
 await mockAnthropic(page,{reply:'Low fat.\n\n```kinetic-targets\n{"kcal":2000,"protein":160,"fat":30,"why":"Very low fat."}\n```'});
 const j0=sampleJournal();Object.assign(j0.profile,{calorieMode:'manual',calorieTarget:2200,proteinTarget:150,fatTarget:70});
 await openApp(page,{journal:j0,hash:'#coach'});await withSettings(page);
 await page.getByLabel('Message the coach').fill('Targets?');await page.getByRole('button',{name:'Send'}).click();
 await page.getByRole('button',{name:'Apply targets'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog).toContainText('Calories 2,200 → 2,000 kcal');await expect(dialog).not.toContainText('Fat 70 g');
 await expect(dialog).toContainText('30 g of fat is under 20% of 2,000 kcal');
 await dialog.getByRole('button',{name:'Confirm'}).click();
 await expect(page.locator('.coach-done',{hasText:'Applied'})).toHaveCount(1);
 const j=await storedJournal(page);expect([j.profile.calorieTarget,j.profile.proteinTarget,j.profile.fatTarget]).toEqual([2000,160,70]);
});

test.describe('failed targets save',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 test('Apply targets confirmed again after a failed save stores the targets',async({page})=>{
  await mockAnthropic(page,{reply:'Targets.\n\n```kinetic-targets\n{"kcal":2600,"protein":170,"why":"Lean bulk."}\n```'});
  const j0=sampleJournal();Object.assign(j0.profile,{calorieMode:'manual',calorieTarget:2500,proteinTarget:150});
  await openApp(page,{journal:j0,hash:'#coach'});await withSettings(page);
  await page.getByLabel('Message the coach').fill('Targets?');await page.getByRole('button',{name:'Send'}).click();
  await page.getByRole('button',{name:'Apply targets'}).click();
  const dialog=page.locator('#modal');
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(dialog).toContainText('could not be saved');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(page.locator('.coach-done',{hasText:'Applied'})).toHaveCount(1);
  const j=await storedJournal(page);expect([j.profile.calorieTarget,j.profile.proteinTarget]).toEqual([2600,170]);
 });
});

test.describe('key check',()=>{
 test.use({allowedConsoleErrors:[/status of 401/]});
test('a failed key check keeps the typed key and model',async({page})=>{
 await page.route('https://api.anthropic.com/**',route=>route.request().method()==='OPTIONS'?route.fulfill({status:204,headers:cors}):route.fulfill({status:401,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:'authentication_error',message:'invalid x-api-key'}})}));
 await openApp(page,{hash:'#coach'});
 await page.getByRole('textbox',{name:'API key'}).fill(KEY);
 await page.getByLabel('Model',{exact:true}).selectOption('claude-sonnet-5-5');
 await page.getByRole('button',{name:'Save and start'}).click();
 await expect(page.locator('.coach-settings .error')).toContainText('API key');
 await expect(page.getByRole('textbox',{name:'API key'})).toHaveValue(KEY);
 await expect(page.getByLabel('Model',{exact:true})).toHaveValue('claude-sonnet-5-5');
 await expect(page.getByRole('button',{name:'Save and start'})).toBeEnabled();
});
});

test.describe('a refused key',()=>{
 test.use({allowedConsoleErrors:[/401|Unauthorized/]});
 test('a re-render during the key check leaves a usable form and shows the error',async({page})=>{
  await page.route('https://api.anthropic.com/**',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   await new Promise(r=>{setTimeout(r,800)});
   return route.fulfill({status:401,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:'authentication_error',message:'invalid x-api-key'}})});
  });
  await openApp(page,{journal:sampleJournal(),hash:'#coach'});
  await page.getByRole('textbox',{name:'API key'}).fill(KEY);
  await page.getByRole('button',{name:'Save and start'}).click();
  await expect(page.locator('.coach-settings [type=submit]')).toHaveText('Checking the key…');
  // The connection drops while the key is being checked; the app re-renders on 'offline'.
  await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  await page.waitForTimeout(1500);
  await expect(page.locator('.coach-settings [type=submit]')).toBeEnabled();
  await expect(page.locator('.coach-settings .error')).not.toHaveText('');
 });
});
