// Snap or describe a meal against a mocked Anthropic API: the request (fast model, structured output, no journal), the
// review screen (rescaling, removing and adding items, totals), logging, the refine turn and every error path.
import {test,expect,openApp,go,storedJournal,sampleJournal,today,daysAgo} from './fixtures.js';
import {MODELS,defaults} from '../../dist/ai.js';

const KEY='sk-ant-api03-'+'m'.repeat(40);
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
const ESTIMATE={is_food:true,name:'Eggs on toast with a flat white',note:'',confidence:'medium',assumptions:['Whole milk in the flat white'],questions:['Was the toast buttered?'],items:[
 {name:'Fried egg',portion:'2 large (100 g)',grams:100,kcal:180,kcal_low:150,kcal_high:220,protein:12.6,carbs:.8,fat:14,fiber:0,confidence:'medium'},
 {name:'Toast',portion:'2 slices (70 g)',grams:70,kcal:190,kcal_low:170,kcal_high:210,protein:6.5,carbs:34,fat:2.3,fiber:2.8,confidence:'medium'},
 {name:'Flat white',portion:'1 cup (200 ml)',grams:200,kcal:110,kcal_low:90,kcal_high:130,protein:6,carbs:9,fat:6,fiber:0,confidence:'medium'}]};
// The Messages API's streamed events for one text block holding `text` (with a thinking block first, as adaptive thinking sends).
function sse(text,{stop='end_turn',model='claude-sonnet-5-5'}={}){
 const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`;
 let body=ev('message_start',{message:{id:'msg_meal',type:'message',role:'assistant',model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:2400,output_tokens:0,cache_creation_input_tokens:0,cache_read_input_tokens:0}}});
 body+=ev('content_block_start',{index:0,content_block:{type:'thinking',thinking:'',signature:''}})+ev('content_block_delta',{index:0,delta:{type:'signature_delta',signature:'sig'}})+ev('content_block_stop',{index:0});
 body+=ev('content_block_start',{index:1,content_block:{type:'text',text:''}});
 for(let i=0;i<text.length;i+=50)body+=ev('content_block_delta',{index:1,delta:{type:'text_delta',text:text.slice(i,i+50)}});
 return body+ev('content_block_stop',{index:1})+ev('message_delta',{delta:{stop_reason:stop,stop_sequence:null},usage:{output_tokens:700}})+ev('message_stop',{});
}
// Answers api.anthropic.com. `replies` are used in order (the last one repeats): an object (sent as JSON text), a string, or
// {status, error} for an API error, {stop, text} for a refusal or an answer cut off partway. Records each request body.
async function mockAnthropic(page,replies=[ESTIMATE],{delay=0}={}){
 const requests=[];
 await page.route('https://api.anthropic.com/**',async route=>{
  const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  const body=JSON.parse(req.postData()||'{}');requests.push(body);
  const r=replies[Math.min(requests.length-1,replies.length-1)];
  if(delay)await new Promise(res=>{setTimeout(res,delay)});
  if(r?.status)return route.fulfill({status:r.status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:r.error,message:r.message||'mock error'}})}).catch(()=>{});
  const text=r?.stop?r.text||'':typeof r==='string'?r:JSON.stringify(r);
  return route.fulfill({status:200,headers:{...cors,'content-type':'text/event-stream'},body:sse(text,{stop:r?.stop||'end_turn',model:body.model})}).catch(()=>{});
 });
 return requests;
}
async function withSettings(page,extra={}){await page.evaluate(async([key,extra])=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high',...extra},null)},[KEY,extra]);await page.reload();await expect(page.locator('#main h1').first()).toBeVisible()}
const storedSettings=page=>page.evaluate(async()=>(await import('/store.js')).getRecord('state','ai-settings'));
const jpeg=page=>page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=48;const g=c.getContext('2d');g.fillStyle='#c84';g.fillRect(0,0,64,48);return c.toDataURL('image/jpeg').split(',')[1]});
const dialog=page=>page.locator('#modal');
async function openFromCalories(page){
 await go(page,'calories');
 await page.locator('#main').getByRole('button',{name:'Estimate a meal'}).click();
 await expect(dialog(page).getByRole('heading',{name:'Snap or describe a meal'})).toBeVisible();
}

test('a description becomes an itemised estimate, edited and logged as one entry',async({page})=>{
 const requests=await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal(),hash:'#calories'});
 await expect(page.getByRole('button',{name:'Estimate a meal'})).toHaveCount(0);
 await withSettings(page,{mealModel:'claude-sonnet-5-5',mealEffort:'medium'});
 await openFromCalories(page);
 const d=dialog(page);
 await d.getByLabel('What did you eat?').fill('2 eggs, toast with butter, flat white');
 await d.getByLabel('Meal',{exact:true}).selectOption('breakfast');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-kcal')).toContainText('480');
 await expect(d.locator('.meal-ai-range')).toContainText('Likely 313–720 kcal');
 await expect(d.locator('.meal-ai-range')).toContainText('Medium confidence');
 await expect(d.locator('.meal-ai-item')).toHaveCount(3);
 await expect(d.getByText('Whole milk in the flat white')).toBeVisible();
 await expect(d.locator('.meal-ai-cost')).toContainText('Claude Sonnet 5.5 · $0.012');
 await expect(d.getByRole('button',{name:'Log 480 kcal'})).toBeVisible();

 // One request: the chosen model and effort, room to think, structured output, the description and units, and nothing from the journal.
 expect(requests).toHaveLength(1);
 const body=requests[0];
 expect(body.model).toBe('claude-sonnet-5-5');
 expect(body.output_config.effort).toBe('medium');
 expect(body.max_tokens).toBe(128000);
 expect(body.output_config.format.type).toBe('json_schema');
 expect(body.output_config.format.schema.required).toContain('items');
 expect(body.fallbacks).toBe('default');
 expect(body.stream).toBe(true);
 expect(body.messages).toHaveLength(1);
 const sent=JSON.stringify(body);
 expect(sent).toContain('2 eggs, toast with butter, flat white');
 expect(sent).toContain('Units: metric');
 expect(sent).not.toContain('Chicken rice bowl');
 expect(sent).not.toContain('Seeded push day');
 expect(sent).not.toContain('Journal summary');

 // Double the eggs with the slider: their numbers, the grams and the total follow.
 const egg=d.locator('.meal-ai-item').first();
 await egg.getByRole('slider',{name:'Amount'}).fill('1');
 await expect(egg.locator('output')).toHaveText('×2');
 await expect(egg.getByRole('slider',{name:'Amount'})).toHaveAttribute('aria-valuetext','×2 · 200 g');
 await expect(egg.getByLabel(/Weight of Fried egg/)).toHaveValue('200');
 await expect(egg.locator('.meal-ai-numbers')).toContainText('360 kcal');
 await expect(d.locator('.meal-ai-kcal')).toContainText('660');
 // Typed grams rescale too.
 await egg.getByLabel(/Weight of Fried egg/).fill('150');
 await expect(egg.locator('.meal-ai-numbers')).toContainText('270 kcal');
 // Remove the coffee, add butter by hand.
 await d.getByRole('button',{name:'Remove Flat white'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(2);
 await d.getByRole('button',{name:'Add an item'}).click();
 const added=d.locator('.meal-ai-item').last();
 await expect(added.getByLabel('Item 3 name')).toBeFocused();
 await added.getByLabel('Item 3 name').fill('Butter');
 await added.getByLabel('kcal').fill('70');
 await added.getByLabel('Fat (g)').fill('8');
 await expect(d.locator('.meal-ai-kcal')).toContainText('530');
 await d.getByLabel('Description').fill('Eggs on toast');
 await d.getByRole('button',{name:'Log 530 kcal'}).click();
 await expect(d).not.toBeVisible();
 await expect(page.locator('#toast')).toContainText('Logged 530 kcal for breakfast today');

 const journal=await storedJournal(page);
 const e=journal.calories.find(c=>c.description==='Eggs on toast');
 expect(e).toMatchObject({date:today(),kcal:530,meal:'breakfast',protein:25.4,carbs:35.2,fat:31.3,fiber:2.8});
 expect(journal.calories).toHaveLength(2);
 expect(JSON.stringify(journal)).not.toContain('data:image');
});

test('photos from Quick log, a refine turn, then separate entries and a saved food',async({page})=>{
 const revised={...ESTIMATE,questions:[],items:[ESTIMATE.items[0],{...ESTIMATE.items[1],portion:'1 slice (35 g)',grams:35,kcal:95,kcal_low:85,kcal_high:105,protein:3.3,carbs:17,fat:1.2,fiber:1.4}]};
 const requests=await mockAnthropic(page,[ESTIMATE,revised]);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await page.getByRole('button',{name:'Quick log'}).first().click();
 await dialog(page).getByRole('button',{name:'Estimate a meal'}).click();
 const d=dialog(page);
 await d.locator('#meal-ai-files').setInputFiles([{name:'a.jpg',mimeType:'image/jpeg',buffer:Buffer.from(await jpeg(page),'base64')},{name:'b.jpg',mimeType:'image/jpeg',buffer:Buffer.from(await jpeg(page),'base64')}]);
 await expect(d.locator('.meal-ai-thumb')).toHaveCount(2);
 await d.getByRole('button',{name:'Remove photo 2'}).click();
 await expect(d.locator('.meal-ai-thumb')).toHaveCount(1);
 await expect(d.getByLabel('What did you eat? · optional')).toBeVisible();
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(3);
 const first=requests[0].messages[0].content;
 expect(first.map(b=>b.type)).toEqual(['image','text']);
 expect(first[0].source.media_type).toBe('image/jpeg');
 expect(first[1].text).toContain('estimate from the photo');

 // Tapping the question puts it in the box; the re-estimate sends the photo again with the edited estimate and the answer.
 await d.getByRole('button',{name:'Was the toast buttered?'}).click();
 await expect(d.getByLabel('Correct or answer')).toBeFocused();
 await d.getByLabel('Correct or answer').pressSequentially('No, and only 1 slice');
 await d.getByRole('button',{name:'Remove Flat white'}).click();
 await d.getByRole('button',{name:'Re-estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(2);
 await expect(d.locator('.meal-ai-kcal')).toContainText('275');
 await expect(d.getByText('You said: “Was the toast buttered? No, and only 1 slice”')).toBeVisible();
 await expect(d.locator('.meal-ai-cost')).toContainText('in all');
 const second=requests[1].messages[0].content;
 expect(requests[1].messages).toHaveLength(1);
 expect(second[0].type).toBe('image');
 expect(second.at(-1).text).toContain('Previous estimate');
 expect(second.at(-1).text).not.toContain('Flat white');
 expect(second.at(-1).text).toContain('No, and only 1 slice');

 await d.getByLabel('Meal',{exact:true}).selectOption('lunch');
 await d.getByLabel('Log each item as its own entry').check();
 await d.getByLabel('Save to My foods as one meal').check();
 await d.getByRole('button',{name:'Log 275 kcal'}).click();
 await expect(d).not.toBeVisible();
 const journal=await storedJournal(page);
 const added=journal.calories.filter(c=>c.meal==='lunch');
 expect(added.map(c=>[c.description,c.kcal])).toEqual([['Fried egg · 2 large (100 g)',180],['Toast · 1 slice (35 g)',95]]);
 expect(journal.foods).toEqual([expect.objectContaining({name:'Eggs on toast with a flat white',kcal:275,serving:'1 meal',protein:15.9})]);
});

test('the calorie dialog opens it for its date, and Model, effort and privacy saves both choices',async({page})=>{
 const requests=await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await go(page,'calories');
 await page.locator('#main').getByRole('button',{name:'Add calories'}).first().click();
 const d=dialog(page);
 await d.getByLabel('Date').fill(daysAgo(1));
 await d.getByLabel('Description · optional').fill('Pasta bake');
 await d.getByRole('button',{name:'Estimate a meal'}).click();
 await expect(d.getByRole('heading',{name:'Snap or describe a meal'})).toBeVisible();
 await expect(d.getByLabel('Date')).toHaveValue(daysAgo(1));
 await expect(d.getByLabel('What did you eat?')).toHaveValue('Pasta bake');
 await d.getByText('Model, effort and privacy').click();
 await expect(d.getByText('Photos aren’t kept')).toBeVisible();
 await d.getByLabel('Model for estimates').selectOption('claude-haiku-5-5');
 await d.getByLabel('Effort for estimates').selectOption('max');
 await expect(d.locator('.meal-ai-uses')).toContainText('Uses Claude Haiku 5.5 at Max effort.');
 await expect.poll(()=>storedSettings(page)).toMatchObject({mealModel:'claude-haiku-5-5',mealEffort:'max',effort:'high'});
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(3);
 expect(requests[0].model).toBe('claude-haiku-5-5');
 expect(requests[0].output_config.effort).toBe('max');
 expect(requests[0].max_tokens).toBe(128000);
 expect(requests[0].fallbacks).toBeUndefined();
 await d.getByRole('button',{name:'Log 480 kcal'}).click();
 const journal=await storedJournal(page);
 expect(journal.calories.find(c=>c.kcal===480).date).toBe(daysAgo(1));
});

test('settings saved before meal effort existed use the default, and Coach settings saves and reloads a choice',async({page,isMobile})=>{
 const requests=await mockAnthropic(page),usual=defaults();
 await openApp(page,{journal:sampleJournal()});
 // Written as an older version did: no mealEffort.
 await page.evaluate(async key=>(await import('/store.js')).putRecord('state','ai-settings',{provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'low'}),KEY);
 await page.reload();
 await openFromCalories(page);
 const d=dialog(page);
 await d.getByLabel('What did you eat?').fill('soup');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(3);
 expect(requests[0].model).toBe(usual.mealModel);
 expect(requests[0].output_config.effort).toBe(usual.mealEffort);
 await page.keyboard.press('Escape');

 await go(page,'coach');
 const openSettings=()=>page.locator('#main').getByRole('button',{name:'Settings'}).click(),form=page.locator('#coach-settings-form');
 await openSettings();
 const effort=form.getByLabel('Effort',{exact:true}),mealModel=form.getByLabel('Meal estimate model'),mealEffort=form.getByLabel('Meal estimate effort');
 for(const s of [effort,mealEffort])await expect(s.locator('option')).toHaveText(['Low','Medium','High','xHigh','Max']);
 await expect(effort).toHaveValue('low');
 await expect(mealEffort).toHaveValue(usual.mealEffort);
 await mealEffort.selectOption('xhigh');
 // The coach's own model and effort: the control is off and follows the coach's level, and the choice made here is kept.
 await mealModel.selectOption('coach');
 await expect(mealEffort).toBeDisabled();
 await expect(mealEffort).toHaveValue('low');
 await expect(form.getByText('Same as the coach.')).toBeVisible();
 await effort.selectOption('max');
 await expect(mealEffort).toHaveValue('max');
 await form.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toContainText('Coach settings saved');
 expect(await storedSettings(page)).toMatchObject({effort:'max',mealModel:'coach',mealEffort:'xhigh'});
 await page.reload();
 await openSettings();
 await expect(mealEffort).toBeDisabled();
 await expect(mealEffort).toHaveValue('max');
 await mealModel.selectOption(MODELS[1].id);
 await expect(mealEffort).toBeEnabled();
 await expect(mealEffort).toHaveValue('xhigh');
 await expect(form.getByText('Same as the coach.')).toHaveCount(0);

 // The dialog (on desktop over this form, from the sidebar): its labels reach its own controls, and coach mode sends the coach's model and effort.
 await mealModel.selectOption('coach');
 await form.getByRole('button',{name:'Save'}).click();
 await openSettings();
 if(isMobile)await openFromCalories(page);
 else{await page.getByRole('button',{name:'Quick log'}).first().click();await d.getByRole('button',{name:'Estimate a meal'}).click()}
 await d.getByText('Model, effort and privacy').click();
 await expect(d.getByLabel('Effort for estimates')).toBeDisabled();
 await expect(d.locator('.meal-ai-uses')).toContainText('Uses Claude Opus 5.5 at Max effort, from Coach settings.');
 await d.getByLabel('What did you eat?').fill('soup');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(3);
 expect(requests.at(-1)).toMatchObject({model:'claude-opus-5-5',output_config:{effort:'max'}});
});

test('a long think keeps the clock running and says it is waiting, and Stop still works',async({page})=>{
 const requests=await mockAnthropic(page,[ESTIMATE],{delay:15000});
 await page.clock.install();
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page,{mealEffort:'max'});
 await openFromCalories(page);
 const d=dialog(page);
 await d.getByLabel('What did you eat?').fill('A big burrito');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.getByText('Reading your description…')).toBeVisible();
 await expect(d.locator('.meal-ai-wait')).toBeHidden();
 await page.clock.runFor(185000);
 await expect(d.locator('.meal-ai-secs')).toHaveText(/^3 min \d+ s$/);
 await expect(d.locator('.meal-ai-wait')).toContainText('Still waiting for Claude.');
 // Three minutes without an answer isn't a timeout: no retry was sent.
 expect(requests).toHaveLength(1);
 await d.getByRole('button',{name:'Stop'}).click();
 await expect(d.getByLabel('What did you eat?')).toHaveValue('A big burrito');
 await expect(d.locator('.meal-ai-alert')).toHaveCount(0);
});

test('an estimate cut off at the length limit says so, whether or not it had started',async({page})=>{
 const requests=await mockAnthropic(page,[{stop:'max_tokens'},{stop:'max_tokens',text:JSON.stringify(ESTIMATE).slice(0,300)},ESTIMATE]);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await openFromCalories(page);
 const d=dialog(page);
 await d.getByLabel('What did you eat?').fill('soup');
 for(const n of [1,2]){
  await d.getByRole('button',{name:'Estimate'}).click();
  await expect.poll(()=>requests.length).toBe(n);
  await expect(d.locator('.meal-ai-alert')).toContainText('Claude ran out of room before it finished the estimate.');
  await expect(d.getByLabel('What did you eat?')).toHaveValue('soup');
 }
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(3);
});

test('the meal effort control fits a 360 px phone and is as tall as its neighbours',async({page})=>{
 await page.setViewportSize({width:360,height:740});
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 const check=async(scope,names)=>{
  const boxes=[];for(const n of names){const b=await scope.getByLabel(n,{exact:true}).boundingBox();expect(b.x).toBeGreaterThanOrEqual(0);expect(b.x+b.width).toBeLessThanOrEqual(360);boxes.push(Math.round(b.height))}
  expect(new Set(boxes).size).toBe(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 };
 await openFromCalories(page);
 await dialog(page).getByText('Model, effort and privacy').click();
 await check(dialog(page),['Model for estimates','Effort for estimates','Meal']);
 await dialog(page).getByRole('button',{name:'Cancel'}).click();
 await go(page,'coach');
 await page.locator('#main').getByRole('button',{name:'Settings'}).click();
 await check(page.locator('#coach-settings-form'),['Model','Effort','Meal estimate model','Meal estimate effort']);
});

test('Stop cancels an estimate and keeps what was typed; closing and reopening keeps the draft',async({page})=>{
 await mockAnthropic(page,[ESTIMATE],{delay:4000});
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await openFromCalories(page);
 const d=dialog(page);
 await d.getByLabel('What did you eat?').fill('A big burrito');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.getByText('Reading your description…')).toBeVisible();
 await d.getByRole('button',{name:'Stop'}).click();
 await expect(d.getByLabel('What did you eat?')).toHaveValue('A big burrito');
 await expect(d.locator('.meal-ai-alert')).toHaveCount(0);
 await d.getByRole('button',{name:'Cancel'}).click();
 await page.locator('#main').getByRole('button',{name:'Estimate a meal'}).click();
 await expect(d.getByLabel('What did you eat?')).toHaveValue('A big burrito');
 expect((await storedJournal(page)).calories).toHaveLength(1);
});

test('an empty request, a photo without food and a refusal explain themselves and log nothing',async({page})=>{
 const requests=await mockAnthropic(page,[{is_food:false,name:'',note:'That looks like a dog, not a meal.',confidence:'low',items:[],assumptions:[],questions:[]},{stop:'refusal'},'not json at all']);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await openFromCalories(page);
 const d=dialog(page);
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-alert')).toContainText('Add a photo or describe what you ate.');
 expect(requests).toHaveLength(0);
 await d.getByLabel('What did you eat?').fill('my dog');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-alert')).toContainText('That looks like a dog, not a meal.');
 await expect(d.getByRole('button',{name:'Enter it by hand'})).toBeVisible();
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-alert')).toContainText('Claude declined to estimate this.');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-alert')).toContainText('can’t read');
 // Enter it by hand opens the calorie dialog with the description.
 await d.getByRole('button',{name:'Enter it by hand'}).click();
 await expect(d.getByRole('heading',{name:'Add calories'})).toBeVisible();
 await expect(d.getByLabel('Description · optional')).toHaveValue('my dog');
 expect((await storedJournal(page)).calories).toHaveLength(1);
});

test('the model output is clamped before it is shown',async({page})=>{
 await mockAnthropic(page,[{...ESTIMATE,items:[{name:'<img src=x onerror=alert(1)>',portion:'a lot',grams:-4,kcal:99999,kcal_low:-5,kcal_high:'x',protein:5000,carbs:10,fat:10,fiber:0,confidence:'sure'},{name:'',kcal:100}]}]);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await openFromCalories(page);
 const d=dialog(page);
 await d.getByLabel('What did you eat?').fill('cake');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(1);
 await expect(d.locator('.meal-ai-item img')).toHaveCount(0);
 await expect(d.locator('.meal-ai-name')).toHaveValue('<img src=x onerror=alert(1)>');
 await expect(d.locator('.meal-ai-numbers')).toContainText('5,000 kcal');
 await expect(d.locator('.meal-ai-warn')).toContainText('capped');
 await expect(d.locator('.meal-ai-range')).toContainText('Low confidence');
});

test.describe('errors',()=>{
 test.use({allowedConsoleErrors:[/status of (429|529)/]});
 test('rate limits and overload get plain messages; offline offers entry by hand',async({page,context})=>{
  const requests=await mockAnthropic(page,[{status:429,error:'rate_limit_error'},{status:529,error:'overloaded_error'}]);
  await openApp(page,{journal:sampleJournal()});
  await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);
  // The SDK retries 429 and 529 itself; mocked headers ask for no wait.
  await page.reload();
  await openFromCalories(page);
  const d=dialog(page);
  await d.getByLabel('What did you eat?').fill('soup');
  await d.getByRole('button',{name:'Estimate'}).click();
  await expect(d.locator('.meal-ai-alert')).toContainText(/Too many requests|busy/,{timeout:20000});
  expect(requests.length).toBeGreaterThan(0);
  await context.setOffline(true);
  await d.getByRole('button',{name:'Estimate'}).click();
  await expect(d.locator('.meal-ai-alert')).toContainText('You’re offline.');
  await expect(d.getByRole('button',{name:'Enter it by hand'})).toBeVisible();
  await context.setOffline(false);
  expect((await storedJournal(page)).calories).toHaveLength(1);
 });
});

test('locking the journal drops the draft and its photos',async({page})=>{
 await mockAnthropic(page);
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await openFromCalories(page);
 const d=dialog(page);
 await d.locator('#meal-ai-files').setInputFiles({name:'a.jpg',mimeType:'image/jpeg',buffer:Buffer.from(await jpeg(page),'base64')});
 await expect(d.locator('.meal-ai-thumb')).toHaveCount(1);
 await d.getByRole('button',{name:'Cancel'}).click();
 // What app.js does on lock (renderLocked calls resetCoach); the coach then loads its settings again.
 await page.evaluate(async()=>{(await import('/coach.js')).resetCoach()});
 await go(page,'overview');await go(page,'calories');
 await page.locator('#main').getByRole('button',{name:'Estimate a meal'}).click();
 await expect(d.locator('.meal-ai-thumb')).toHaveCount(0);
});

// Web search. The stream is fed from the test, one event at a time, so the screen can be checked while a search is running.
const BAR={is_food:true,name:'Oat bar',note:'',confidence:'high',assumptions:[],questions:[],sources:['https://www.maker.example/oat-bar','https://made-up.example/'],items:[{name:'Oat bar',portion:'1 bar (60 g)',grams:60,kcal:240,kcal_low:235,kcal_high:245,protein:10,carbs:28,fat:9,fiber:4,confidence:'high'}]};
const HITS=[{type:'web_search_result',url:'https://www.maker.example/oat-bar',title:'Oat bar',encrypted_content:'x',page_age:null},{type:'web_search_result',url:'https://shop.example/1',title:'Shop',encrypted_content:'x',page_age:null}];
async function streamed(page){
 await page.evaluate(()=>{const real=window.fetch;window.sent=[];window.fetch=async(url,init)=>{
  if(!String(url?.url||url).includes('api.anthropic.com'))return real(url,init);
  window.sent.push(JSON.parse(init.body));const enc=new TextEncoder();
  return new Response(new ReadableStream({start(c){window.feed=(list,end)=>{for(const e of list)c.enqueue(enc.encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`));if(end)c.close()}}}),{status:200,headers:{'content-type':'text/event-stream'}});
 }});
 const feed=(list,end=false)=>page.evaluate(([l,e])=>window.feed(l,e),[list,end]),sent=()=>page.evaluate(()=>window.sent);
 const start={type:'message_start',message:{id:'msg_1',type:'message',role:'assistant',model:'claude-haiku-5-5',content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:2000,output_tokens:0}}};
 const stop=(stop_reason,usage)=>[{type:'message_delta',delta:{stop_reason,stop_sequence:null},usage},{type:'message_stop'}];
 const text=(index,t)=>[{type:'content_block_start',index,content_block:{type:'text',text:''}},{type:'content_block_delta',index,delta:{type:'text_delta',text:t}},{type:'content_block_stop',index}];
 const query=(index,q)=>[{type:'content_block_start',index,content_block:{type:'server_tool_use',id:'srv_'+index,name:'web_search',input:{}}},{type:'content_block_delta',index,delta:{type:'input_json_delta',partial_json:JSON.stringify({query:q})}},{type:'content_block_stop',index}];
 const results=(index,content)=>[{type:'content_block_start',index,content_block:{type:'web_search_tool_result',tool_use_id:'srv_'+(index-1),content}},{type:'content_block_stop',index}];
 return {feed,sent,start,stop,text,query,results};
}

test('a named product is looked up: the screen says so, and the review links the page the figures came from',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await openFromCalories(page);
 const d=dialog(page),{feed,sent,start,stop,text,query,results}=await streamed(page);
 await d.getByText('Model, effort and privacy').click();
 await expect(d.getByText('can add a web search')).toBeVisible();
 await d.getByLabel('What did you eat?').fill('1 Maker oat bar');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect.poll(async()=>(await sent()).length).toBe(1);
 await feed([start,...text(0,'I\'ll look that up. {"items":[{"name":"Not yet"}]}')]);
 await feed(query(1,'Maker <b>oat</b> bar calories'));
 await expect(d.locator('.meal-ai-doing')).toHaveText('Searching the web…');
 await expect(d.locator('.meal-ai-query')).toHaveText('“Maker <b>oat</b> bar calories”');
 await expect(d.locator('.meal-ai-found li')).toHaveCount(0);
 await feed(results(2,HITS));
 await expect(d.locator('.meal-ai-doing')).toHaveText('Working out the numbers…');
 await expect(d.locator('.meal-ai-query')).toBeHidden();
 // The API can pause a turn after a search; it is asked to go on, and both parts are paid for.
 await feed(stop('pause_turn',{output_tokens:1000,server_tool_use:{web_search_requests:1,web_fetch_requests:0}}),true);
 await expect.poll(async()=>(await sent()).length).toBe(2);
 await feed([start,...text(0,JSON.stringify(BAR)),...stop('end_turn',{output_tokens:1000})],true);
 await expect(d.locator('.meal-ai-kcal')).toContainText('240');
 // Only a page the search returned is linked, and it opens outside the app.
 const links=d.locator('.meal-ai-sources a');
 await expect(d.locator('.meal-ai-sources')).toHaveText('Figures from maker.example');
 await expect(links).toHaveCount(1);
 await expect(links).toHaveAttribute('href','https://www.maker.example/oat-bar');
 await expect(links).toHaveAttribute('target','_blank');
 await expect(links).toHaveAttribute('rel','noopener noreferrer');
 await expect(d.locator('.meal-ai-cost')).toContainText('Claude Haiku 5.5 · $0.011 with 1 web search');

 const [first,second]=await sent();
 expect(first.tools).toEqual([{type:'web_search_20260318',name:'web_search',max_uses:3,allowed_callers:['direct']}]);
 expect(first.output_config.format.schema.required).toContain('sources');
 expect(JSON.stringify(first)).not.toContain('Chicken rice bowl');
 expect(second.tools).toEqual(first.tools);
 expect(second.messages).toHaveLength(2);
 expect(second.messages[1].content.map(b=>b.type)).toEqual(['text','server_tool_use','web_search_tool_result']);
 // The sources stay off the log.
 await d.getByRole('button',{name:'Log 240 kcal'}).click();
 expect(JSON.stringify(await storedJournal(page))).not.toContain('maker.example');
});

test('a search that fails still ends in an estimate, with no sources and nothing charged for it',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 await withSettings(page);
 await openFromCalories(page);
 const d=dialog(page),{feed,sent,start,stop,text,query,results}=await streamed(page);
 await d.getByLabel('What did you eat?').fill('1 Maker oat bar');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect.poll(async()=>(await sent()).length).toBe(1);
 await feed([start,...query(0,'Maker oat bar'),...results(1,{type:'web_search_tool_result_error',error_code:'unavailable'}),...text(2,JSON.stringify({...BAR,sources:[]})),...stop('end_turn',{output_tokens:1000,server_tool_use:{web_search_requests:0}})],true);
 await expect(d.locator('.meal-ai-kcal')).toContainText('240');
 await expect(d.locator('.meal-ai-sources')).toHaveCount(0);
 await expect(d.locator('.meal-ai-cost')).not.toContainText('web search');
});

test.describe('web search turned off for the key',()=>{
 test.use({allowedConsoleErrors:[/status of 400/]});
 test('the request is sent again without it',async({page})=>{
  const requests=await mockAnthropic(page,[{status:400,error:'invalid_request_error',message:'web_search is not enabled for this organization'},{status:400,error:'invalid_request_error',message:'web_search is not enabled for this organization'},ESTIMATE]);
  await openApp(page,{journal:sampleJournal()});
  await withSettings(page);
  await openFromCalories(page);
  const d=dialog(page);
  await d.getByLabel('What did you eat?').fill('soup');
  await d.getByRole('button',{name:'Estimate'}).click();
  await expect(d.locator('.meal-ai-kcal')).toContainText('480');
  expect(requests.map(r=>[!!r.tools,!!r.output_config.format])).toEqual([[true,true],[true,false],[false,true]]);
  expect(requests[2].output_config.format.schema.required).not.toContain('sources');
  expect(requests[2].system[0].text).not.toContain('search the web');
 });
});

// The development bridge ignores the schema; in the live check the model then left out the meal's name.
const UNNAMED={is_food:true,note:'',confidence:'medium',assumptions:[],questions:[],items:[
 {name:'Fried egg',portion:'2 large (100 g)',grams:100,kcal:180,kcal_low:150,kcal_high:220,protein:12.6,carbs:.8,fat:14,fiber:0,confidence:'medium'},
 {name:'Toast',portion:'2 slices (70 g)',grams:70,kcal:190,kcal_low:170,kcal_high:210,protein:6.5,carbs:34,fat:2.3,fiber:2.8,confidence:'medium'},
 {name:'Flat white',portion:'1 cup (200 ml)',grams:200,kcal:110,kcal_low:90,kcal_high:130,protein:6,carbs:9,fat:6,fiber:0,confidence:'medium'}]};

function sse2(text,model){
 const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`;
 return ev('message_start',{message:{id:'msg_x',type:'message',role:'assistant',model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:2400,output_tokens:0,cache_creation_input_tokens:0,cache_read_input_tokens:0}}})+
  ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+ev('content_block_delta',{index:0,delta:{type:'text_delta',text}})+ev('content_block_stop',{index:0})+
  ev('message_delta',{delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:700}})+ev('message_stop',{});
}

test('an estimate without a meal name is described by its items, follows removals, and keeps a typed description',async({page})=>{
 await page.route('https://api.anthropic.com/**',async route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});const body=JSON.parse(req.postData()||'{}');return route.fulfill({status:200,headers:{...cors,'content-type':'text/event-stream'},body:sse2(JSON.stringify(UNNAMED),body.model)})});
 await openApp(page,{journal:sampleJournal(),hash:'#calories'});
 await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);
 await page.reload();await expect(page.locator('#main h1').first()).toBeVisible();
 await go(page,'calories');
 await page.locator('#main').getByRole('button',{name:'Estimate a meal'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('What did you eat?').fill('2 eggs, toast, flat white');
 await d.getByRole('button',{name:'Estimate'}).click();
 const desc=d.getByLabel('Description');
 await expect(desc).toHaveValue('Fried egg, Toast, Flat white');
 await d.getByRole('button',{name:'Remove Flat white'}).click();
 // Before the fix the description still named the removed item.
 await expect(desc).toHaveValue('Fried egg, Toast');
 await d.locator('.meal-ai-item').nth(1).getByLabel('Item 2 name').fill('Sourdough toast');
 await expect(desc).toHaveValue('Fried egg, Sourdough toast');
 // Once the person types a description, it is theirs.
 await desc.fill('Breakfast at home');
 await d.getByRole('button',{name:'Remove Fried egg'}).click();
 await expect(desc).toHaveValue('Breakfast at home');
 await d.getByRole('button',{name:/^Log 190 kcal/}).click();
 await expect(d).not.toBeVisible();
 const j=await storedJournal(page);
 expect(j.calories.at(-1)).toMatchObject({description:'Breakfast at home',kcal:190});
});
