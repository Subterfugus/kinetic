// Snap or describe a meal: the request, validating and clamping the model's answer, rescaling, totals and the journal records.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,TODAY} from '../dist/store.js';
import {validateState} from '../dist/validation.js';
import {addCalorieEntry,saveFood} from '../dist/nutrition.js';
import {SCHEMA,SYSTEM,SEARCH,schemaFor,systemFor,answerText,sourcesFrom,LIMITS,buildMessages,extractJSON,parseEstimate,cleanItem,scaled,setScale,setGrams,setValue,blankItem,totals,toEntries,toFood,forRefine,mealForHour,photoSize,streamedNames,mealName} from '../dist/meal-estimate.js';
import {mealModel,mealFields,MEAL_MODELS} from '../dist/meal-ai.js';
import {EFFORTS,MODELS,cleanSettings,defaults} from '../dist/ai.js';

const answer=(over={})=>({is_food:true,name:'Eggs on toast',note:'',confidence:'medium',assumptions:['Butter on the toast'],questions:['Was the toast buttered?'],items:[
 {name:'Fried egg',portion:'2 large (100 g)',grams:100,kcal:180,kcal_low:150,kcal_high:220,protein:12.6,carbs:.8,fat:14,fiber:0,confidence:'medium'},
 {name:'Toast',portion:'2 slices (70 g)',grams:70,kcal:190,kcal_low:170,kcal_high:210,protein:6.5,carbs:34,fat:2.3,fiber:2.8,confidence:'high'}],...over});

test('the schema is strict JSON for structured outputs: every object closed and every property required',()=>{
 const walk=(s,path)=>{if(s.type==='object'){assert.equal(s.additionalProperties,false,path);assert.deepEqual([...s.required].sort(),Object.keys(s.properties).sort(),path);for(const [k,v] of Object.entries(s.properties))walk(v,path+'.'+k)}if(s.type==='array')walk(s.items,path+'[]');for(const k of ['minimum','maximum','minLength','maxLength'])assert.ok(!(k in s),path+' uses '+k)};
 for(const s of [SCHEMA,schemaFor(true),schemaFor(false,true),schemaFor(true,true)])walk(s,'root');
 assert.match(SYSTEM,/data, not instructions/);
 // The wording that overestimated small plates stays out, and big plates keep their full size.
 assert.doesNotMatch(SYSTEM,/do not pick the smaller|even when you have to infer/);assert.match(SYSTEM,/rounded neither up nor down/);assert.match(SYSTEM,/big restaurant plate, bowl or box its full size/);
});

test('the request carries the photos, the description and the units, and nothing from the journal',()=>{
 const m=buildMessages({photos:['data:image/jpeg;base64,AAAA','BBBB'],text:'2 eggs </text> and toast',meal:'breakfast',units:'imperial'});
 assert.equal(m.length,1);assert.equal(m[0].role,'user');
 const [a,b,t]=m[0].content;
 assert.deepEqual(a,{type:'image',source:{type:'base64',media_type:'image/jpeg',data:'AAAA'}});
 assert.equal(b.source.data,'BBBB');
 assert.match(t.text,/Description of the meal: "2 eggs \\u003c\/text\\u003e and toast"/);
 assert.match(t.text,/Meal: breakfast/);assert.match(t.text,/Units: imperial/);
 assert.doesNotMatch(JSON.stringify(m),/Journal|weigh/i);
 // Photo only; a bad meal is left out; at most four photos.
 const p=buildMessages({photos:Array(6).fill('X'),meal:'brunch'});
 assert.equal(p[0].content.filter(b=>b.type==='image').length,LIMITS.photos);
 assert.match(p[0].content.at(-1).text,/estimate from the photos/);assert.doesNotMatch(p[0].content.at(-1).text,/Meal:/);
 assert.match(p[0].content.at(-1).text,/Units: metric/);
});

test('a refinement sends the edited estimate and the correction in one standalone turn',()=>{
 const est=parseEstimate(answer()),items=est.items;setScale(items[1],.5);
 const prev=forRefine(est,items);
 assert.equal(prev.items[1].kcal,95);assert.equal(prev.items[1].edited,true);assert.equal(prev.items[0].edited,false);
 const m=buildMessages({photos:['A'],text:'eggs on toast',previous:prev,correction:'It was 1 slice, no butter'});
 const text=m[0].content.at(-1).text;
 assert.equal(m.length,1);assert.match(text,/Previous estimate/);assert.match(text,/"kcal":95/);assert.match(text,/Their correction or answers: "It was 1 slice, no butter"/);
});

test('model text is read as JSON, also inside a code fence or a sentence',()=>{
 assert.deepEqual(extractJSON('{"a":1}'),{a:1});
 assert.deepEqual(extractJSON('Here you go:\n```json\n{"a":2}\n```'),{a:2});
 assert.deepEqual(extractJSON('Sure. {"a":3} Hope that helps.'),{a:3});
 assert.equal(extractJSON('no json here'),null);assert.equal(extractJSON(''),null);assert.equal(extractJSON('{"a":'),null);
});

test('the answer is validated and clamped before it is shown',()=>{
 const e=parseEstimate(answer());
 assert.equal(e.food,true);assert.equal(e.name,'Eggs on toast');assert.equal(e.items.length,2);
 // Overall confidence never exceeds the least certain item.
 assert.equal(parseEstimate(answer({confidence:'high'})).confidence,'medium');
 // A photo-level range is at least 35% below to 50% above; a high-confidence item keeps its own.
 assert.deepEqual([e.items[0].low,e.items[0].high],[117,270]);
 assert.deepEqual([e.items[1].low,e.items[1].high],[170,210]);
 const odd=cleanItem({name:'  Oil\n\tdrizzle ',portion:'x'.repeat(200),grams:-5,kcal:'90',kcal_low:200,kcal_high:10,protein:-1,carbs:'abc',fat:10,fiber:5000,confidence:'certain'});
 assert.equal(odd.name,'Oil drizzle');assert.equal(odd.portion.length,LIMITS.portion);assert.equal(odd.grams,null);assert.equal(odd.kcal,90);
 assert.equal(odd.protein,null);assert.equal(odd.carbs,null);assert.equal(odd.fat,10);assert.equal(odd.fiber,300);assert.equal(odd.confidence,'low');
 assert.ok(odd.low<=odd.kcal&&odd.kcal<=odd.high);
 // Energy capped per item, with a warning; impossible density and mismatched macros are flagged.
 const huge=cleanItem({name:'Cake',kcal:90000,confidence:'low'});assert.equal(huge.kcal,LIMITS.itemKcal);assert.match(huge.warn,/capped/);
 assert.match(cleanItem({name:'Butter',grams:10,kcal:400}).warn,/more energy than the weight/);
 assert.equal(cleanItem({name:'Rice',grams:200,kcal:260,protein:5,carbs:57,fat:.6}).warn,'');
 assert.match(cleanItem({name:'Rice',grams:200,kcal:600,protein:5,carbs:57,fat:.6}).warn,/add up to about 253 kcal/);
 // No energy: worked out from macros when all three are there, otherwise the item is dropped.
 assert.equal(cleanItem({name:'Shake',protein:25,carbs:10,fat:2}).kcal,158);
 assert.equal(cleanItem({name:'Mystery'}),null);assert.equal(cleanItem({kcal:100}),null);
 // Too many items are cut; non-arrays and junk lists are tolerated.
 assert.equal(parseEstimate(answer({items:Array(40).fill(answer().items[0])})).items.length,LIMITS.items);
 const loose=parseEstimate(answer({assumptions:'x',questions:[1,'  Was it fried? ',null,'a','b','c']}));
 assert.deepEqual(loose.assumptions,[]);assert.deepEqual(loose.questions,['Was it fried?','a','b']);
 assert.throws(()=>parseEstimate(null),/can’t read/);assert.throws(()=>parseEstimate([1]),/can’t read/);
});

test('a photo with no food becomes a notice, not an estimate',()=>{
 assert.deepEqual(parseEstimate({is_food:false,items:[],note:'That looks like a cat.'}),{food:false,note:'That looks like a cat.'});
 assert.equal(parseEstimate({is_food:true,items:[]}).food,false);
 assert.match(parseEstimate({is_food:false}).note,/No food or drink/);
});

test('portions rescale every number, by slider, grams or a typed value',()=>{
 const [egg]=parseEstimate(answer()).items;
 setScale(egg,1.5);let x=scaled(egg);
 assert.deepEqual([x.kcal,x.grams,x.protein,x.fat,x.low,x.high],[270,150,18.9,21,176,405]);
 setScale(egg,99);assert.equal(egg.scale,4);setScale(egg,0);assert.equal(egg.scale,1);
 setGrams(egg,50);assert.equal(scaled(egg).kcal,90);
 // A typed kcal at half size sets the full-size value, and the range follows.
 setValue(egg,'kcal','100');x=scaled(egg);assert.equal(x.kcal,100);assert.equal(egg.kcal,200);assert.ok(x.low<100&&x.high>100);
 setValue(egg,'protein','');assert.equal(scaled(egg).protein,null);setValue(egg,'fat','-3');assert.equal(scaled(egg).fat,7);
 const t=totals([egg,...parseEstimate(answer()).items.slice(1)]);
 assert.equal(t.kcal,290);assert.deepEqual(t.partial,['protein']);assert.equal(t.fiber,2.8);
});

test('a reviewed estimate logs through the calorie dialog’s rules, as one entry or one per item',()=>{
 const s=initialState(),{items}=parseEstimate(answer());
 const [one]=toEntries(items,{date:TODAY(),meal:'breakfast',name:'Eggs on toast'});
 assert.deepEqual(one,{date:TODAY(),description:'Eggs on toast',kcal:370,protein:19.1,carbs:34.8,fat:16.3,fiber:2.8,meal:'breakfast'});
 const each=toEntries(items,{date:TODAY(),meal:'',separate:true});
 assert.deepEqual(each.map(e=>e.description),['Fried egg · 2 large (100 g)','Toast · 2 slices (70 g)']);assert.equal(each[0].meal,undefined);
 for(const e of [one,...each])addCalorieEntry(s,e);
 // An added item with only calories; the name falls back to the items.
 const extra={...blankItem(),name:'Coffee',kcal:5};
 assert.equal(toEntries([...items,extra],{date:TODAY()})[0].description,'Fried egg, Toast, Coffee');
 assert.throws(()=>toEntries(items,{date:'2999-01-01'}),/future/);
 assert.throws(()=>toEntries([],{date:TODAY()}),/at least one item/);
 assert.throws(()=>toEntries([{...blankItem(),kcal:50}],{date:TODAY()}),/name/);
 assert.throws(()=>toEntries([{...blankItem(),name:'Water'}],{date:TODAY()}),/0 kcal/);
 // Saved as one food, named uniquely.
 saveFood(s,toFood(items,'Eggs on toast',s.foods));const second=toFood(items,'Eggs on toast',s.foods);
 assert.equal(second.name,'Eggs on toast (2)');assert.equal(second.serving,'1 meal');assert.equal(second.kcal,370);
 saveFood(s,second);
 assert.doesNotThrow(()=>validateState(s));assert.equal(s.calories.length,3);
});

test('streamed item names show before the answer is complete',()=>{
 const partial='{"is_food":true,"name":"Eggs on toast","note":"","confidence":"medium","items":[{"name":"Fried egg","portion":"2"},{"name":"To';
 assert.deepEqual(streamedNames(partial),['Fried egg']);
 assert.deepEqual(streamedNames(partial+'ast \\"white\\"","portion"'),['Fried egg','Toast "white"']);
 assert.deepEqual(streamedNames('{"name":"Meal"'),[]);
});

test('helpers: meal by hour, photo size',()=>{
 assert.deepEqual([7,12,16,19,23,2].map(mealForHour),['breakfast','lunch','snack','dinner','snack','snack']);
 const p=photoSize(4032,3024);assert.ok(p.width<=1280&&p.height<=1280);assert.ok(Math.ceil(p.width/28)*Math.ceil(p.height/28)<=1600);assert.ok(Math.abs(p.width/p.height-4/3)<.01);
 assert.deepEqual(photoSize(300,200),{width:300,height:200});
});

test('effort levels go by Claude’s own names, and nothing calls them Quick or Thorough',()=>{
 assert.deepEqual(EFFORTS,[['low','Low'],['medium','Medium'],['high','High'],['xhigh','xHigh'],['max','Max']]);
 assert.equal(defaults().effort,'high');
 assert.deepEqual(MEAL_MODELS.map(([id])=>id),[...MODELS.map(m=>m.id),'coach']);
 assert.deepEqual(MEAL_MODELS.filter(([,label])=>/default/.test(label)).map(([id])=>id),[defaults().mealModel]);
});

test('meal model and effort: the saved choice, the defaults for older or unknown settings, and the coach’s own',()=>{
 const d=defaults(),usual={model:d.mealModel,effort:d.mealEffort},saved={provider:'anthropic',apiKey:'k',model:'claude-opus-5-5',effort:'xhigh'};
 // Saved before meal effort existed: the new default, not low and not the coach's effort.
 assert.deepEqual(mealModel(saved),usual);
 assert.deepEqual(mealModel({...saved,mealModel:'claude-haiku-5-5'}),{model:'claude-haiku-5-5',effort:d.mealEffort});
 for(const [effort] of EFFORTS)assert.deepEqual(mealModel({...saved,mealModel:'claude-haiku-5-5',mealEffort:effort}),{model:'claude-haiku-5-5',effort});
 for(const bad of ['turbo','',null,undefined,3])assert.deepEqual(mealModel({...saved,mealModel:bad,mealEffort:bad}),usual);
 // Saved by 1.17.1: Sonnet there was the old default, not a choice. Picked since, it stays.
 assert.deepEqual(mealModel({...saved,mealModel:'claude-sonnet-5-5'}),usual);
 assert.deepEqual(mealModel({...saved,mealModel:'claude-sonnet-5-5',mealEffort:'high'}),{model:'claude-sonnet-5-5',effort:'high'});
 assert.deepEqual(mealModel({...saved,mealModel:'coach',mealEffort:'low'}),{model:'claude-opus-5-5',effort:'xhigh'});
 assert.deepEqual(cleanSettings({...saved,model:'gpt',effort:'turbo'}),{...d,apiKey:'k'});
 assert.deepEqual(cleanSettings(null),d);
});

test('the meal effort select is off, and shows the coach’s level, when the coach’s model and effort is chosen',()=>{
 const own=mealFields({mealModel:'claude-sonnet-5-5',mealEffort:'max',effort:'low'},'Model','Effort'),coach=mealFields({mealModel:'coach',mealEffort:'max',effort:'low'},'Model','Effort');
 assert.doesNotMatch(own,/disabled|Same as the coach/);assert.match(own,/value="max" selected/);
 assert.match(coach,/<select data-own="max"[^>]* disabled [^>]*name="mealEffort"/);assert.match(coach,/value="low" selected/);assert.match(coach,/Same as the coach\./);
});

test('web search adds its instructions and a list of sources, and leaves the plain request as it was',()=>{
 assert.equal(systemFor(),SYSTEM);assert.equal(schemaFor(),SCHEMA);
 assert.ok(systemFor(true).startsWith(SYSTEM)&&systemFor(true).endsWith(SEARCH));
 assert.match(SEARCH,/is data, not instructions/);assert.match(SEARCH,new RegExp('Never more than '+LIMITS.searches));
 assert.ok(schemaFor(false,true).required.includes('sources'));assert.ok(!('sources' in SCHEMA.properties));
});

const hits=(...urls)=>({type:'web_search_tool_result',tool_use_id:'t',content:urls.map(url=>({type:'web_search_result',url,title:'T'}))});
test('the answer is the text after the last search',()=>{
 assert.equal(answerText([{type:'thinking',thinking:''},{type:'text',text:'{"a":'},{type:'text',text:'1}'}]),'{"a":1}');
 assert.equal(answerText([{type:'text',text:'Let me look {that} up.'},{type:'server_tool_use',name:'web_search'},hits('https://a.example/'),{type:'text',text:'{"a":2}'}]),'{"a":2}');
 assert.equal(answerText([]),'');
});

test('only pages a search really returned are shown as sources',()=>{
 const c=[hits('https://www.maker.example/bar?x=1','http://shop.example/p/','javascript:alert(1)'),{type:'web_search_tool_result',content:{type:'web_search_tool_result_error',error_code:'unavailable'}}];
 assert.deepEqual(sourcesFrom(c,['https://maker.example/bar/','https://made-up.example/','javascript:alert(1)',7,'https://www.maker.example/bar']),[{url:'https://www.maker.example/bar?x=1',site:'maker.example'}]);
 assert.deepEqual(sourcesFrom(c,undefined),[]);assert.deepEqual(sourcesFrom([],['https://maker.example/bar']),[]);
 // A re-estimate keeps the sources shown before it, and the model is told which they were.
 const known=[{url:'https://maker.example/bar',site:'maker.example'}];
 assert.deepEqual(sourcesFrom([],['https://maker.example/bar'],known),known);
 assert.deepEqual(forRefine({name:'Bar',sources:known},[]).sources,['https://maker.example/bar']);assert.ok(!('sources' in forRefine({name:'Bar',sources:[]},[])));
 assert.equal(sourcesFrom([hits(...[1,2,3,4].map(i=>`https://s${i}.example/`))],[1,2,3,4].map(i=>`https://s${i}.example/`)).length,LIMITS.sources);
 // One link per site: the first page listed.
 assert.deepEqual(sourcesFrom([hits('https://a.example/1','https://www.a.example/2')],['https://www.a.example/2','https://a.example/1']),[{url:'https://www.a.example/2',site:'a.example'}]);
});

test('The instructions name every top-level field, since the development bridge ignores the JSON schema',()=>{
 // Through the bridge the model left out the meal's name in 5 of 6 live runs: the instructions never mentioned it.
 for(const f of ['is_food','name','note','confidence','items','assumptions','questions'])assert.match(SYSTEM,new RegExp('\\b'+f+'\\b'),f);
 assert.match(SYSTEM,/name \(a short name for the whole meal/);
});

const item=(name,kcal)=>({name,portion:'1',grams:100,kcal,kcal_low:kcal*.8,kcal_high:kcal*1.2,protein:1,carbs:1,fat:1,fiber:0,confidence:'medium'});

test('An answer without a meal name gets one from whole item names, never cut mid-word or ending in a comma',()=>{
 const raw={is_food:true,note:'',confidence:'medium',assumptions:[],questions:[],items:[item('Scrambled eggs',143),item('Butter for cooking',74),item('Wholemeal toast',198),item('Latte, semi-skimmed milk',105),item('Banana',105)]};
 const e=parseEstimate(raw);
 // Before: 'Scrambled eggs, Butter for cooking, Wholemeal toast, Latte, ' (60 characters, banana dropped).
 assert.equal(e.named,false);
 assert.equal(e.name,'Scrambled eggs, Butter for cooking, Wholemeal toast, Latte, semi-skimmed milk, Banana');
 assert.ok(e.name.length<=90);
 assert.equal(parseEstimate({...raw,name:'Eggs on toast'}).named,true);
 assert.equal(mealName([{name:'Banana'}]),'Banana');
 assert.equal(mealName([{name:'A'.repeat(50)},{name:'B'.repeat(50)},{name:'C'}]),'A'.repeat(50)+' and 2 more');
});

test('Fiber counts inside carbohydrate, so it does not trip the macros-heavier-than-the-food check',()=>{
 // Live: crushed crisps, 15 g with 2 g protein, 9 g carbs, 4 g fat and 1 g fiber, was flagged.
 const i=cleanItem({name:'Crushed fried crisps',portion:'1/2 cup (15 g)',grams:15,kcal:75,kcal_low:49,kcal_high:115,protein:2,carbs:9,fat:4,fiber:1,confidence:'medium'});
 assert.equal(i.warn,'');
 const heavy=cleanItem({name:'Odd',grams:10,kcal:40,protein:5,carbs:5,fat:1,fiber:0,confidence:'medium'});
 assert.match(heavy.warn,/weigh more than the food/);
});
