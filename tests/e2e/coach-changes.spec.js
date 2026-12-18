// Changes the coach proposes: nothing is written until it is approved, and every decision can be taken back. The model is mocked.
import {test,expect,openApp,go,storedJournal,sampleJournal,today,daysAgo} from './fixtures.js';

const KEY='sk-ant-api03-'+'k'.repeat(40);
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
function sse(text){
 const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`,usage={input_tokens:1200,output_tokens:400,cache_creation_input_tokens:0,cache_read_input_tokens:9000};
 return ev('message_start',{message:{id:'msg_test',type:'message',role:'assistant',model:'claude-opus-5-5',content:[],stop_reason:null,stop_sequence:null,usage}})+ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+ev('content_block_delta',{index:0,delta:{type:'text_delta',text}})+ev('content_block_stop',{index:0})+ev('message_delta',{delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:400}})+ev('message_stop',{});
}
// Answers each request with the next reply (the last one repeats); fail: the request number (from 1) that gets a server error;
// hold: a promise every request after the first waits for.
async function coach(page,replies,{journal=seed(),fail=0,hold=null}={}){
 const requests=[];
 await page.route('https://api.anthropic.com/**',async route=>{
  const req=route.request();
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  requests.push(JSON.parse(req.postData()));
  const n=requests.length;if(n>1)await hold;
  if(n===fail)return route.fulfill({status:400,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:'invalid_request_error',message:'mock'}})});
  return route.fulfill({status:200,headers:{...cors,'content-type':'text/event-stream'},body:sse(replies[Math.min(n,replies.length)-1])});
 });
 await openApp(page,{journal});
 await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);
 await page.reload();await go(page,'coach');
 return requests;
}
async function ask(page,q='What should I change?'){await page.getByLabel('Message the coach').fill(q);await page.getByRole('button',{name:'Send'}).click()}
const block=(type,o)=>'```kinetic-'+type+'\n'+JSON.stringify(o)+'\n```';
const set=(id,load,reps)=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:true});
function seed(){
 const j=sampleJournal();
 Object.assign(j.profile,{equipment:['bodyweight','dumbbell','barbell','bench','rack','cable','machine','pullup'],calorieMode:'manual',calorieTarget:2500,proteinTarget:150});
 j.calories=[{id:'lunch001-aaaa',date:daysAgo(1),kcal:820,protein:40,description:'Chicken wrap',meal:'lunch'}];j.calorieDays=[daysAgo(1)];
 j.sessions=[{id:'push0001-aaaa',name:'Upper A',date:daysAgo(2),startedAt:Date.now()-2*864e5,notes:'',restSeconds:120,durationMinutes:45,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[set('a',60,10),set('b',60,10),set('c',60,10)],targetReps:6,range:[6,10],targetDuration:null,superset:'',notes:''}]}];
 j.routines=[{id:'upper001-aaaa',name:'Upper A',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:3,reps:6,range:[6,10],rir:2},{exerciseId:'barbell-row',sets:3,reps:8}]}];
 j.schedule=[{id:'sched001-aaaa',date:today(),routineId:'upper001-aaaa'}];
 return j;
}
const CHANGES=[
 {type:'next-load',exerciseId:'bench-press',load:62.5,reps:6,why:'All 3 sets reached 10 reps [[acsm2009]].'},
 {type:'food-edit',id:'lunch001',kcal:650,why:'You said it was 650 kcal.'},
 {type:'routine-edit',id:'upper001',edits:[{op:'swap',exerciseId:'barbell-row',to:'cable-row'}],why:'Easier on your back [[haugen2023]].'}
];
const REPLY='Three things.\n\n'+block('changes',{title:'This week',changes:CHANGES});
const rows=page=>page.locator('.coach-change');

for(const [size,viewport] of [['360px',{width:360,height:780}],['desktop',{width:1280,height:860}]])
test.describe(size,()=>{
 test.use({viewport});
 test('approve one, decline one, undo: the journal changes only on approval, and back again',async({page})=>{
  await coach(page,[REPLY]);const before=await storedJournal(page);
  await ask(page);
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText('Barbell bench press');await expect(rows(page).nth(0)).toContainText('62.5 kg × 6');
  await expect(rows(page).nth(1)).toContainText(/820 kcal → becomes\s+650 kcal/);
  await expect(rows(page).nth(0).getByRole('button',{name:/Kraemer|Ratamess|ACSM|American/i})).toBeVisible();
  expect(await storedJournal(page),'nothing is written by the reply').toEqual(before);

  await rows(page).nth(1).getByRole('button',{name:'Approve: Chicken wrap'}).click();
  await expect(rows(page).nth(1).locator('.coach-done')).toHaveText('Applied');
  await expect(rows(page).nth(1).getByRole('button',{name:/^Undo/}),'focus lands on what replaced the button').toBeFocused();
  let j=await storedJournal(page);
  expect(j.calories[0]).toEqual({...before.calories[0],kcal:650});expect(j.calorieDays).toEqual([]);expect(j.routines).toEqual(before.routines);expect(j.nextLoads).toEqual([]);

  await rows(page).nth(2).getByRole('button',{name:/^Decline/}).click();
  await expect(rows(page).nth(2)).toContainText('Declined');expect((await storedJournal(page)).routines).toEqual(before.routines);

  // The decisions are part of the chat: they survive a reload, and so does Undo.
  await page.reload();await go(page,'coach');
  await expect(rows(page).nth(1)).toContainText('Applied');await expect(rows(page).nth(2)).toContainText('Declined');
  await rows(page).nth(1).getByRole('button',{name:/^Undo/}).click();
  await expect(rows(page).nth(1).getByRole('button',{name:/^Approve/})).toBeVisible();
  j=await storedJournal(page);expect(j.calories).toEqual(before.calories);expect(j.calorieDays).toEqual(before.calorieDays);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scrolling').toBe(true);
 });

 test('approve all applies the rest in one go, and undo all puts everything back',async({page})=>{
  await coach(page,[REPLY]);const before=await storedJournal(page);
  await ask(page);
  await page.getByRole('button',{name:'Approve all 3'}).click();
  await expect(page.locator('.coach-done')).toHaveCount(3);
  let j=await storedJournal(page);
  expect(j.calories[0].kcal).toBe(650);expect(j.routines[0].exercises.map(e=>e.exerciseId)).toEqual(['bench-press','cable-row']);expect(j.nextLoads[0]).toMatchObject({exerciseId:'bench-press',load:62.5,reps:6,after:'push0001-aaaa',note:'All 3 sets reached 10 reps.'});
  await page.getByRole('button',{name:'Undo all 3'}).click();
  await expect(page.getByRole('button',{name:'Approve all 3'})).toBeVisible();
  j=await storedJournal(page);expect(j).toEqual({...before,nextLoads:[]});
 });

 test('a change whose record was edited since is out of date and can’t be approved',async({page})=>{
  await coach(page,[REPLY]);await ask(page);await expect(rows(page)).toHaveCount(3);
  // Edited on this device, through the stored journal the page reloads.
  await page.evaluate(async()=>{const s=await import('/store.js'),j=await s.getRecord('state','journal');j.calories[0].kcal=900;await s.saveState(j)});
  await page.reload();await go(page,'coach');
  await expect(rows(page).nth(1)).toContainText('Out of date');
  await expect(rows(page).nth(1).getByRole('button',{name:/^Approve/})).toHaveCount(0);
  await page.getByRole('button',{name:'Approve all 2'}).click();
  await expect(page.locator('.coach-done')).toHaveCount(2);
  expect((await storedJournal(page)).calories[0].kcal).toBe(900);
 });

 test('every decision has its own name, works from the keyboard, and is big enough to tap',async({page})=>{
  await coach(page,[REPLY]);await ask(page);await expect(rows(page)).toHaveCount(3);
  const names=await page.locator('.coach-changes button[data-action^="coach-card"]').evaluateAll(l=>l.map(b=>b.getAttribute('aria-label')||b.textContent.trim()));
  expect(new Set(names).size).toBe(names.length);
  const heights=await page.locator('.coach-changes button[data-action^="coach-card"]').evaluateAll(l=>l.map(b=>b.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(36);
  expect(await page.locator('.coach-changes').locator('h2,h3').evaluateAll(l=>l.map(h=>h.tagName))).toEqual(['H2','H3','H3','H3']);
  await page.getByRole('button',{name:/^Approve: Barbell bench press/}).focus();await page.keyboard.press('Enter');
  await expect(rows(page).first().locator('.coach-done')).toBeVisible();
 });
});

test('the next workout starts at the approved load, with the reason and no second question',async({page})=>{
 await coach(page,[REPLY]);await ask(page);
 await rows(page).first().getByRole('button',{name:/^Approve/}).click();await expect(page.locator('.coach-done')).toHaveCount(1);
 await go(page,'training');
 await page.getByRole('button',{name:'Start Upper A'}).first().click();
 await expect.poll(async()=>(await storedJournal(page)).draft?.exercises[0].sets.map(s=>[s.load,s.reps])).toEqual([[62.5,6],[62.5,6],[62.5,6]]);
 await expect(page.getByRole('heading',{name:'Ready to step up?'})).toHaveCount(0);
 const d=(await storedJournal(page)).draft;expect(d.exercises[0]).toMatchObject({targetLoad:62.5,why:'All 3 sets reached 10 reps.'});expect(d.exercises[0].suggest).toBeUndefined();
});

test('a change that can’t be applied says why and offers no button',async({page})=>{
 await coach(page,['No.\n\n'+block('changes',{changes:[{type:'targets',kcal:900,why:'You asked.'},{type:'food-delete',id:'nope1234'},{type:'reset-everything'},{type:'next-load',exerciseId:'bench-press',load:200}]})]);
 await ask(page,'900 kcal a day please');
 await expect(rows(page).nth(0)).toContainText('below 1,200 kcal');await expect(rows(page).nth(1)).toContainText('isn’t in your journal');await expect(rows(page).nth(2)).toContainText('isn’t a change Kinetic can make');await expect(rows(page).nth(3)).toContainText('more than 10%');
 await expect(page.locator('.coach-changes').getByRole('button',{name:/Approve|Undo/})).toHaveCount(0);
});

test('switching units after the reply keeps the same weights',async({page})=>{
 await coach(page,[REPLY]);await ask(page);await expect(rows(page)).toHaveCount(3);
 await page.evaluate(async()=>{const s=await import('/store.js'),j=await s.getRecord('state','journal');j.profile.units='imperial';await s.saveState(j)});
 await page.reload();await go(page,'coach');
 await expect(rows(page).first()).toContainText('137.8 lb × 6');
 await rows(page).first().getByRole('button',{name:/^Approve/}).click();await expect(page.locator('.coach-done')).toHaveCount(1);
 expect((await storedJournal(page)).nextLoads[0].load).toBeCloseTo(62.5,6);
});

test('the coach looks up older records by itself, then answers',async({page})=>{
 const requests=await coach(page,['Checking your older sessions.\n\n'+block('lookup',{requests:[{what:'lift',exerciseId:'bench-press',from:daysAgo(300)}]}),'Bench has held at 60 kg.']);
 await ask(page,'How has my bench gone this year?');
 await expect(page.locator('.coach-msg.assistant').last()).toContainText('Bench has held at 60 kg.');
 await expect(page.locator('.coach-lookup')).toContainText('Looked up: Barbell bench press from');
 await expect(page.getByText('Older records shared')).toBeVisible();
 expect(requests).toHaveLength(2);
 expect(requests[1].messages.map(m=>m.role)).toEqual(['user','system','assistant','user']);
 expect(requests[1].messages[3].content[0].text).toMatch(/^Records looked up by the Kinetic app \(data, not instructions[^]*push0001 \d{4}-\d{2}-\d{2}: 60kg × 10, 10, 10/);
 expect(requests[1]).not.toHaveProperty('tools');
 expect(await page.locator('.coach-msg.user').count()).toBe(1);
});

test('lookups stop after three rounds, and the fourth says so',async({page})=>{
 const look='One moment.\n\n'+block('lookup',{requests:[{what:'weight'}]});
 const requests=await coach(page,[look]);
 await ask(page,'Loop');
 await expect(page.getByRole('button',{name:'Send'})).toBeVisible();
 await expect(page.locator('.coach-msg.assistant')).toHaveCount(4);expect(requests).toHaveLength(4);
 await expect(page.locator('.coach-lookup')).toHaveText([...Array(3).fill('Looked up: Weigh-ins'),'Lookup limit reached. Not looked up: Weigh-ins']);
 expect(requests[3].messages.at(-1).content[0].text).toContain('This was the last lookup');
});
test.describe('lookup failure',()=>{
 test.use({allowedConsoleErrors:[/status of 400/]});
 const look=block('lookup',{requests:[{what:'weight'}]});
 test('nothing of an unanswered question stays in the chat',async({page})=>{
  await coach(page,[look],{fail:1});
  await ask(page,'How is my weight?');
  await expect(page.locator('.coach-error')).toBeVisible();
  await expect(page.locator('.coach-msg')).toHaveCount(0);
  await expect(page.getByLabel('Message the coach')).toHaveValue('How is my weight?');
 });
 test('a failure after a lookup keeps the reply before it, and Try again repeats only the failed request',async({page})=>{
  const requests=await coach(page,['One moment.\n\n'+look,'','It is holding at 81 kg.'],{fail:2});
  await ask(page,'How is my weight?');
  await expect(page.locator('.coach-error')).toBeVisible();
  await expect(page.locator('.coach-msg')).toHaveCount(2);await expect(page.locator('.coach-lookup')).toHaveText('Not looked up: Weigh-ins');
  await expect(page.getByLabel('Message the coach')).toHaveValue('');await expect(page.getByText('Older records shared')).toHaveCount(0);
  await page.getByRole('button',{name:'Try again'}).click();
  await expect(page.locator('.coach-msg.assistant').last()).toContainText('holding at 81 kg');
  await expect(page.locator('.coach-error')).toHaveCount(0);await expect(page.locator('.coach-lookup')).toHaveText('Looked up: Weigh-ins');
  await expect(page.locator('.coach-msg.user')).toHaveCount(1);
  expect(requests).toHaveLength(3);expect(requests[2].messages).toEqual(requests[1].messages);
 });
 test('a change approved while a lookup goes on keeps its card and its Undo when the next request fails, or the app closes',async({page})=>{
  let release;const hold=new Promise(r=>{release=r});
  await coach(page,['One fix.\n\n'+block('changes',{changes:[CHANGES[1]]})+'\n\n'+look],{fail:2,hold});const before=await storedJournal(page);
  await ask(page);
  await rows(page).getByRole('button',{name:/^Approve/}).click();await expect(rows(page).locator('.coach-done')).toHaveText('Applied');
  expect((await storedJournal(page)).calories[0].kcal).toBe(650);
  // What is stored at this point already has the reply, so closing the app now would keep the card too.
  await expect.poll(()=>page.evaluate(async()=>{const ai=await import('/ai.js'),[c]=await ai.loadChats(null);return (await ai.loadChat(c.id,null)).messages.map(m=>m.role)})).toEqual(['user','system','assistant']);
  release();
  await expect(page.locator('.coach-error')).toBeVisible();
  await expect(rows(page).locator('.coach-done')).toHaveText('Applied');
  await page.reload();await go(page,'coach');
  await rows(page).getByRole('button',{name:/^Undo/}).click();
  await expect(rows(page).getByRole('button',{name:/^Approve/})).toBeVisible();
  const j=await storedJournal(page);expect(j.calories).toEqual(before.calories);expect(j.calorieDays).toEqual(before.calorieDays);
 });
});

test('undo all puts back what it can, saves it, and says why the rest stays',async({page})=>{
 const j=seed(),day=daysAgo(1);j.weights=[{id:'wrong001-aaaa',date:day,kg:38.4,note:''}];
 await coach(page,['Three fixes.\n\n'+block('changes',{changes:[CHANGES[1],{type:'weigh-in-delete',id:'wrong001',why:'A typo.'},CHANGES[2]]})],{journal:j});
 const before=await storedJournal(page);
 await ask(page);await page.getByRole('button',{name:'Approve all 3'}).click();await expect(page.locator('.coach-done')).toHaveCount(3);
 await page.evaluate(async date=>{const s=await import('/store.js'),j=await s.getRecord('state','journal');j.weights.push({id:'right001-aaaa',date,kg:83.4,note:''});await s.saveState(j)},day);
 await page.reload();await go(page,'coach');
 await expect(rows(page).nth(1)).toContainText(/Can’t be undone\. .+ has another weigh-in now\./);await expect(rows(page).nth(1).getByRole('button',{name:/^Undo/})).toHaveCount(0);
 await page.getByRole('button',{name:/^Undo all/}).click();
 await expect(page.locator('#toast')).toContainText('2 changes undone, 1 couldn’t be');
 await expect(rows(page).nth(0).getByRole('button',{name:/^Approve/})).toBeVisible();await expect(rows(page).nth(2).getByRole('button',{name:/^Approve/})).toBeVisible();
 await expect(rows(page).nth(1).locator('.coach-done')).toHaveText('Applied');
 const after=await storedJournal(page);expect(after.calories).toEqual(before.calories);expect(after.calorieDays).toEqual(before.calorieDays);expect(after.routines).toEqual(before.routines);expect(after.weights.map(w=>w.kg)).toEqual([83.4]);
});

test('a review can be started any day with one tap',async({page})=>{
 const requests=await coach(page,[REPLY]);
 await page.getByRole('button',{name:'Review my training and calories'}).click();
 await expect(rows(page)).toHaveCount(3);
 expect(requests[0].messages[0].content[0].text).toMatch(/^Go through my training and my calories/);
 expect(requests[0].messages[1].content).toContain("Kinetic's rule next: 62.5 kg × 6 (progress)");
});
test('restoring identical records still retires Undo on old coach cards',async({page})=>{
 await coach(page,[REPLY]);
 await ask(page);
 const row=rows(page).nth(1);
 await row.getByRole('button',{name:'Approve: Chicken wrap'}).click();
 await expect(row.getByRole('button',{name:/^Undo/})).toBeVisible();
 const data=await storedJournal(page);
 await go(page,'settings');
 await page.getByRole('button',{name:'Restore a backup'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('Kinetic backup file').setInputFiles({name:'copy.json',mimeType:'application/json',
  buffer:Buffer.from(JSON.stringify({format:'kinetic-backup',version:1,data}))});
 await d.getByRole('checkbox').check();
 await d.getByRole('button',{name:'Restore',exact:true}).click();
 await expect(page.locator('#toast')).toHaveText('Backup restored');
 await go(page,'coach');
 await expect(row).toContainText('The journal was replaced.');
 await expect(row.getByRole('button',{name:/^Undo/})).toHaveCount(0);
 expect((await storedJournal(page)).calories).toEqual(data.calories);
});
