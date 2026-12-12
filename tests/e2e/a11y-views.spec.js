// Accessibility fixes from the browser-driven UI check: focus mode, Plan schedule, range toggles, chart tables,
// water and fasting focus, photos, goals and repeated row buttons.
import {test,expect,openApp,storedJournal,sampleJournal,today,daysAgo,go,stopClock} from './fixtures.js';

const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const live=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[set('a',80,8),set('b',80,8)],targetReps:8,range:[6,10],targetRir:2,rest:90,targetLoad:80,targetDuration:null,superset:'',notes:''}]});
const addDays=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return x.toLocaleDateString('en-CA')};
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

test.describe('focus mode',()=>{
 test('Tab never leaves focus mode, and closing restores the page',async({page})=>{
  await openApp(page,{journal:{draft:live()},hash:'#training'});
  await page.locator('[data-action="focus-open"]').click();
  await expect(page.locator('.focus [data-f="done"]')).toBeFocused();
  await expect(page.locator('body > a.skip')).toHaveJSProperty('inert',true);
  await expect(page.locator('#app')).toHaveJSProperty('inert',true);
  await expect(page.locator('#modal')).toHaveJSProperty('inert',false);
  for(let i=0;i<25;i++){
   await page.keyboard.press('Tab');
   // Tab wraps inside focus mode: never the body, the skip link or the page.
   expect(await page.evaluate(()=>!!document.activeElement?.closest('.focus'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.focus')).toHaveCount(0);
  await expect(page.locator('body > a.skip')).toHaveJSProperty('inert',false);
  await expect(page.locator('#app')).toHaveJSProperty('inert',false);
 });

 test('a RIR chip keeps focus, sits in a labelled group, and rest is announced',async({page})=>{
  await openApp(page,{journal:{draft:live()},hash:'#training'});
  await page.locator('[data-action="focus-open"]').click();
  await page.locator('.focus [data-f="done"]').click();
  const liveRegion=page.locator('.focus [data-focus-live]');
  await expect(liveRegion).toHaveAttribute('aria-live','polite');
  await expect(liveRegion).toContainText(/Rest started/);
  const group=page.getByRole('group',{name:'How many more could you have done?'});
  await expect(group).toBeVisible();
  const chip=group.getByRole('button',{name:'2 reps in reserve'});
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].rir).toBe(2);
  await expect(page.locator('.focus [data-rir="2"]')).toBeFocused();
  await expect(page.locator('.focus [data-rir="2"]')).toHaveAttribute('aria-pressed','true');
 });

 test('the end of rest is announced',async({page})=>{
  await page.clock.install();
  await openApp(page,{journal:{draft:live()},hash:'#training'});
  await stopClock(page);
  await page.locator('[data-action="focus-open"]').click();
  await page.locator('.focus [data-f="done"]').click();
  await expect(page.locator('.focus-ring')).toBeVisible();
  await page.clock.runFor(200);
  await expect(page.locator('.focus [data-focus-live]')).toContainText('Rest started: 1:30');
  await page.clock.runFor(92*1000);
  await expect(page.locator('.focus [data-focus-live]')).toHaveText(/^Rest over\. Next: .+ · set 2 of 2/);
 });

 test('the bar-weight button keeps focus after a press',async({page})=>{
  await openApp(page,{journal:{draft:live()},hash:'#training'});
  await page.locator('[data-action="focus-open"]').click();
  const bar=page.locator('.focus [data-f="bar"]');
  await bar.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.focus [data-f="bar"]')).toContainText('15 kg bar');
  await expect(page.locator('.focus [data-f="bar"]')).toBeFocused();
 });
});

test.describe('Plan',()=>{
 const routines=[{id:'r1',name:'Push day',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:3,reps:8,duration:null}]},{id:'r2',name:'Pull day',restSeconds:120,exercises:[{exerciseId:'pull-up',sets:3,reps:8,duration:null}]}];
 test('each day select names its weekday and date',async({page})=>{
  await openApp(page,{journal:{routines},hash:'#plan'});
  const d=today(),label=await page.evaluate(d=>'Routine for '+new Date(d+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'}),d);
  await expect(page.getByLabel(label,{exact:true})).toHaveCount(1);
  await expect(page.locator('#schedule-form label',{hasText:/^Routine$/})).toHaveCount(0);
 });
 test('saving over scheduled days asks first; Cancel keeps them, Confirm replaces them',async({page})=>{
  const d1=addDays(today(),1);
  await openApp(page,{journal:{routines,schedule:[{id:'sc1',date:d1,routineId:'r1'},{id:'sc2',date:addDays(today(),10),routineId:'r1'}]},hash:'#plan'});
  await page.locator(`#schedule-form [name="day-${d1}"]`).selectOption('r2');
  await page.locator('#schedule-form [type=submit]').click();
  const m=page.locator('#modal');
  await expect(m).toContainText('Replace a scheduled day?');
  await expect(m).toContainText('Push day on');
  await m.getByRole('button',{name:'Cancel'}).click();
  expect((await storedJournal(page)).schedule.find(x=>x.date===d1).routineId).toBe('r1');
  // The 4-week repeat would clear the day 10 days out too.
  await page.locator('#schedule-form [name="repeat"]').check();
  await page.locator('#schedule-form [type=submit]').click();
  await expect(m).toContainText('Replace 2 scheduled days?');
  await m.getByRole('button',{name:'Confirm'}).click();
  await expect(page.locator('#toast')).toHaveText('Schedule saved');
  const s=(await storedJournal(page)).schedule;
  expect(s.find(x=>x.date===d1).routineId).toBe('r2');
  expect(s.some(x=>x.id==='sc2')).toBe(false);
  // The focus goes back to Save schedule, not the page.
  await expect(page.locator('#schedule-form [type=submit]')).toBeFocused();
 });
 test('a save that replaces nothing does not ask',async({page})=>{
  await openApp(page,{journal:{routines},hash:'#plan'});
  await page.locator(`#schedule-form [name="day-${today()}"]`).selectOption('r1');
  await page.locator('#schedule-form [type=submit]').click();
  await expect(page.locator('#toast')).toHaveText('Schedule saved');
 });
 test('Upcoming rows name their buttons',async({page})=>{
  await openApp(page,{journal:{routines,schedule:[{id:'sc1',date:addDays(today(),1),routineId:'r1'},{id:'sc2',date:addDays(today(),2),routineId:'r2'}]},hash:'#plan'});
  await expect(page.getByRole('button',{name:/^Remove Push day on /})).toHaveCount(1);
  await expect(page.getByRole('button',{name:/^Start Pull day, scheduled /})).toHaveCount(1);
 });
});

test('range toggles on Progress report which one is pressed',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#progress'});
 const group=page.getByRole('group',{name:'Time range'});
 await expect(group.getByRole('button',{name:'3 months'})).toHaveAttribute('aria-pressed','true');
 await expect(group.getByRole('button',{name:'1 year'})).toHaveAttribute('aria-pressed','false');
 await group.getByRole('button',{name:'1 year'}).click();
 await expect(page.getByRole('group',{name:'Time range'}).getByRole('button',{name:'1 year'})).toHaveAttribute('aria-pressed','true');
 // Chart tables show readable dates, never ISO.
 const cells=await page.locator('.pchart .data-table tbody td:first-child').allTextContents();
 expect(cells.length).toBeGreaterThan(0);
 for(const c of cells)expect(c).not.toMatch(/^\d{4}-\d\d-\d\d$/);
});

test('Recovery week toggle reports its state',async({page})=>{
 await openApp(page,{journal:{profile:{equipment:['bodyweight','dumbbell','barbell','bench','rack','cable','machine','pullup'],experience:'intermediate'},program:{templateId:'fb3',startedAt:today(),next:0,completed:0,deloadUntil:null}},hash:'#plan'});
 const b=page.locator('[data-action="program-deload"]');
 await expect(b).toHaveAttribute('aria-pressed','false');
 await b.click();
 await expect(page.locator('[data-action="program-deload"]')).toHaveAttribute('aria-pressed','true');
});

test.describe('water and fasting',()=>{
 test('focus follows the card after logging water and starting or ending a fast',async({page})=>{
  await openApp(page,{journal:{profile:{trackWater:true,trackFasting:true}}});
  const glass=page.locator('.water-card [data-action="water-add:glass"]');
  await glass.focus();await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('Water added');
  await expect(page.locator('.water-card [data-action="water-add:glass"]')).toBeFocused();
  await page.locator('.fast-card [data-action="fast-start"]').focus();await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('Fast started');
  await expect(page.locator('.fast-card [data-action="fast-end"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('Fast removed: it was under a minute');
  await expect(page.locator('.fast-card [data-action="fast-start"]')).toBeFocused();
  expect((await storedJournal(page)).fasting).toHaveLength(0);
  // The deleted fast comes back with Undo, still running.
  await page.locator('#toast .toast-action').click();
  await expect(page.locator('#toast')).toHaveText('Fast restored');
  const f=(await storedJournal(page)).fasting;
  expect(f).toHaveLength(1);expect(f[0].end==null).toBe(true);
  await expect(page.locator('.fast-card [data-action="fast-end"]')).toBeVisible();
 });
});

test.describe('photos',()=>{
 const photos=[{id:'p1',date:daysAgo(20),caption:'Start',data:PNG,pose:'front'},{id:'p2',date:daysAgo(10),caption:'',data:PNG,pose:'front'},{id:'p3',date:daysAgo(1),caption:'',data:PNG,pose:'side'}];
 test('alt text keeps the view and date with a caption, and the time-lapse starts paused with formatted dates',async({page})=>{
  await openApp(page,{journal:{photos},hash:'#body'});
  await page.locator('[data-action="body-tab:photos"]').first().click();
  const date=await page.evaluate(d=>new Date(d+'T12:00:00').toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}),daysAgo(20));
  await expect(page.locator('.photo-grid img').last()).toHaveAttribute('alt','Front photo, '+date+', Start');
  await page.locator('[data-action="photo-lapse"]').click();
  const m=page.locator('#modal');
  await expect(m.locator('[data-lapse="play"]')).toHaveText('Play');
  await expect(m.locator('.studio-img')).toHaveAttribute('alt','Front photo, '+date+', Start');
  await page.waitForTimeout(1600);
  await expect(m.locator('.studio-r')).toHaveText('1 of 3');
  await m.locator('[data-lapse="play"]').click();
  await expect(m.locator('[data-lapse="play"]')).toHaveText('Pause');
  expect(await m.locator('.studio-img').getAttribute('alt')).not.toMatch(/\d{4}-\d\d-\d\d/);
 });
});

test.describe('goals',()=>{
 const g=(id,o)=>({id,date:daysAgo(30),type:'habit',target:3,start:null,deadline:null,achieved:null,note:'',...o});
 test('sorted by deadline, a met run goal shows Reached at once, and buttons name their goal',async({page})=>{
  const goals=[g('none',{target:2}),g('late',{target:4,deadline:addDays(today(),60)}),g('soon',{target:5,deadline:addDays(today(),5)}),g('run',{type:'run',target:30,activity:'Running',distance:5})];
  await openApp(page,{journal:{goals,cardio:[{id:'c1',date:today(),type:'Running',duration:25,distance:5,intensity:'vigorous',hr:null,met:null,note:''}]},hash:'#goals'});
  const titles=await page.locator('.goal-card h2').allTextContents();
  expect(titles).toEqual(['Train 5 times a week','Train 4 times a week','Train 2 times a week',expect.stringMatching(/^Running/)]);
  const run=page.locator('.goal-card').last();
  await expect(run.locator('.goal-badge')).toHaveText('Reached');
  await expect(page.getByRole('button',{name:'Edit Train 5 times a week'})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Delete Train 4 times a week'})).toHaveCount(1);
 });
});

test.describe('leftovers',()=>{
 test('Today’s metric cards open their pages, and the whole card is the target',async({page})=>{
  await openApp(page,{journal:sampleJournal()});
  for(const [name,hash] of [['Calories today','#calories'],['Latest weight','#body']])
   await expect(page.getByRole('link',{name,exact:true})).toHaveAttribute('href',hash);
  // A click on the card's number, not the title, still opens the page.
  await page.locator('.metric.has-link').first().locator('.metric-value').click({force:true});
  await expect(page).toHaveURL(/#calories$/);
 });
 test('set labels count working sets and warm-ups the way the legends do',async({page})=>{
  const d=live();d.exercises[0].sets=[set('w',40,10,{warmup:true}),set('a',80,8),set('b',80,8)];
  await openApp(page,{journal:{draft:d},hash:'#training'});
  await expect(page.getByLabel('Complete Barbell bench press warm-up set 1')).toHaveCount(1);
  await expect(page.getByLabel('Complete Barbell bench press set 1',{exact:true})).toHaveCount(1);
  await expect(page.getByLabel('Complete Barbell bench press set 2',{exact:true})).toHaveCount(1);
  await expect(page.getByLabel('Complete Barbell bench press set 3',{exact:true})).toHaveCount(0);
 });
 test('food logged without a meal has a sensible Save as meal name',async({page})=>{
  await openApp(page,{journal:{calories:[{id:'c1',date:today(),description:'Apple',kcal:80}]},hash:'#calories'});
  await expect(page.getByRole('button',{name:'Save the entries without a meal as a meal'})).toHaveCount(1);
  await expect(page.getByRole('button',{name:/Save no meal/})).toHaveCount(0);
 });
 test('an uploaded progress photo gets the focus once saved',async({page})=>{
  await openApp(page,{journal:{},hash:'#body'});
  await page.locator('#main [data-action="body-tab:photos"]').first().click();
  await page.locator('#main [data-action="add-photo"]').first().click();
  const m=page.locator('#modal');
  await m.getByLabel('Photo').setInputFiles({name:'p.png',mimeType:'image/png',buffer:Buffer.from(PNG.split(',')[1],'base64')});
  await m.getByRole('button',{name:'Save'}).click();
  await expect(page.locator('#toast')).toHaveText('Photo saved locally');
  const id=(await storedJournal(page)).photos[0].id;
  await expect(page.locator(`#main [data-photo="${id}"]`)).toBeFocused();
 });
 for(const theme of ['light','dark'])test(`a destructive dialog button is filled and readable (${theme})`,async({page})=>{
  await openApp(page,{journal:{...sampleJournal(),profile:{name:'Sam',theme}},hash:'#settings'});
  await page.locator('[data-action="reset-journal"]').click();
  const b=page.locator('#modal').getByRole('button',{name:'Delete everything'});
  await expect(b).toHaveClass(/danger/);
  const ratio=await b.evaluate(el=>{const s=getComputedStyle(el),rgb=c=>c.match(/[\d.]+/g).slice(0,3).map(Number),lum=c=>{const [r,g,bl]=rgb(c).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*bl},a=lum(s.color),b2=lum(s.backgroundColor);return (Math.max(a,b2)+.05)/(Math.min(a,b2)+.05)});
  expect(ratio).toBeGreaterThanOrEqual(4.5);
 });
});

const recipe={id:'r-1',date:daysAgo(3),name:'Chili',servings:4,cooked:1200,ingredients:[{name:'Beef',grams:500,kcal:1000,protein:100,fat:60}]};

const oats={id:'f-1',date:daysAgo(3),name:'Oats',kcal:150,protein:5};

test('repeated row buttons name the item they act on',async({page})=>{
 await openApp(page,{journal:{...sampleJournal(),foods:[oats],recipes:[recipe]},hash:'#calories'});
 await expect(page.getByRole('button',{name:'Log Oats',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Delete Oats',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Edit Chili',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Edit Chicken rice bowl',exact:true})).toBeVisible();
 await go(page,'body');
 await expect(page.locator('#main').getByRole('button',{name:/^Delete weight, /})).toHaveCount(1);
});
