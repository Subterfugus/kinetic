// Extended nutrients: references by age, body and calorie target; honest statuses for partial totals; complete-day averages;
// backward-compatible validation and repair; the food database's second file; Open Food Facts units; recipes, meal estimates,
// My foods, CSV columns and the coach digest.
import test from 'node:test';
import assert from 'node:assert/strict';
import {NUTRIENTS,nutrientReference,nutrientStatus,dayNutrients,periodNutrients,nutrientContext,nutrientHeader,nutrientCells,copyNutrients,nutrientValue,nutrientText,ageBand} from '../dist/nutrients.js';
import {validateState,repairState} from '../dist/validation.js';
import {initialState} from '../dist/store.js';
import {extendedPer100,productFromOFF,scaleProduct} from '../dist/barcode.js';
import {buildIndex,attachNutrients,foodEntry,portionUnits} from '../dist/foods-db.js';
import {recipeTotals,perServing,recipeToEntry,cleanIngredient,recipeRows} from '../dist/recipes.js';
import {schemaFor,SCHEMA,buildMessages,cleanItem,totals,toEntries,toFood,setValue} from '../dist/meal-estimate.js';
import {cleanEntry,cleanFood,foodToEntry,entryToFood,saveFood} from '../dist/nutrition.js';
import {journalContext} from '../dist/coach-context.js';

const T='2026-12-09',D1='2026-12-08',D2='2026-12-07';
const ref=(profile,k)=>nutrientReference(profile,k);

test('Micronutrient references follow the age band and body in Settings',()=>{
 assert.equal(ref({sex:'female',age:30},'iron').value,18);assert.equal(ref({sex:'male',age:30},'iron').value,8);
 assert.equal(ref({sex:'female',age:55},'iron').value,8);assert.equal(ref({sex:'female',age:55},'calcium').value,1200);assert.equal(ref({sex:'male',age:55},'calcium').value,1000);
 assert.equal(ref({sex:'male',age:75},'calcium').value,1200);assert.equal(ref({sex:'male',age:75},'vitD').value,20);assert.equal(ref({sex:'male',age:40},'vitD').value,15);
 assert.equal(ref({sex:'female',age:16},'calcium').value,1300);assert.equal(ref({sex:'female',age:16},'iron').value,15);assert.equal(ref({sex:'male',age:16},'potassium').value,3000);
 assert.equal(ref({sex:'male',age:30},'potassium').value,3400);assert.equal(ref({sex:'female',age:30},'potassium').value,2600);assert.equal(ref({sex:'male',age:30},'potassium').label,'AI');
 assert.equal(ref({sex:'male',age:30},'vitC').value,90);assert.equal(ref({sex:'female',age:30},'vitC').value,75);assert.match(ref({sex:'male',age:30},'vitC').why,/Smokers need 35 mg more/);
 assert.equal(ref({sex:'female',age:30},'b12').value,2.4);assert.equal(ref({sex:'female',age:30},'b12').label,'RDA');assert.deepEqual(ref({sex:'female',age:30},'iron').sources,['iom2001']);
 // No age: the 19–50 band, said so. No body: a value that differs by sex is not picked, both are named instead.
 assert.equal(ageBand(undefined),1);assert.match(ref({sex:'female'},'iron').why,/Add your age in Settings/);
 const none=ref({age:30},'iron');assert.equal(none.value,null);assert.match(none.why,/8 mg for a male body and 18 mg for a female body/);
 assert.equal(ref({age:30},'calcium').value,1000);assert.equal(ref({age:30},'b12').value,2.4);
});

test('Limits: WHO sodium, 10% of the calorie target, no reference for total sugars, and own numbers first',()=>{
 const s=ref({},'sodium');assert.deepEqual([s.kind,s.value,s.label],['limit',2000,'WHO limit']);assert.deepEqual(s.sources,['who2012sodium','nasem2019','dga2025']);
 assert.equal(ref({calorieTarget:2000},'satFat').value,22);assert.equal(ref({calorieTarget:2000},'addedSugars').value,50);assert.equal(ref({calorieTarget:2500},'satFat').value,28);
 assert.equal(ref({},'satFat').value,null);assert.match(ref({},'satFat').why,/calorie target/);
 assert.equal(ref({},'sugars').value,null);assert.equal(ref({},'sugars').label,'no reference');
 const own=ref({nutrientTargets:{sodium:1500,iron:27},sex:'female',age:30},'sodium');assert.deepEqual([own.value,own.custom,own.label],[1500,true,'your limit']);
 assert.equal(ref({nutrientTargets:{iron:27}},'iron').label,'your target');assert.equal(ref({nutrientTargets:{iron:null},sex:'female',age:30},'iron').value,18);
});

test('A partial total is never called under a limit or short of a target',()=>{
 const lim={kind:'limit',value:2000},reach={kind:'reach',value:18};
 assert.equal(nutrientStatus(1900,1,2,lim,true),'so-far');assert.equal(nutrientStatus(2100,1,2,lim,false),'over');
 assert.equal(nutrientStatus(1900,2,2,lim,true),'within');assert.equal(nutrientStatus(1900,2,2,lim,false),'so-far');
 assert.equal(nutrientStatus(20,1,3,reach,false),'reached');assert.equal(nutrientStatus(10,3,3,reach,true),'below');assert.equal(nutrientStatus(10,2,3,reach,true),'so-far');
 assert.equal(nutrientStatus(null,0,2,lim),null);assert.equal(nutrientStatus(5,1,1,{kind:'limit',value:null}),null);
});

const journal=()=>{const s=initialState();s.profile.trackNutrients=true;s.calorieDays=[D1,D2];s.calories=[
 {id:'a',date:D1,kcal:600,description:'Soup',sodium:1500,iron:4},{id:'b',date:D1,kcal:400,description:'Bread',sodium:800,iron:2},
 {id:'c',date:D2,kcal:900,description:'Pizza',sodium:1800},{id:'d',date:D2,kcal:200,description:'Apple'},
 {id:'e',date:T,kcal:300,description:'Ramen',sodium:1900,satFat:6}];return s};

test('Day totals count the entries that recorded a nutrient; averages use complete days with it on every entry',()=>{
 const s=journal(),d=dayNutrients(s,D2);
 assert.deepEqual([d.entries,d.complete,d.sodium,d.recorded.sodium,d.iron,d.recorded.iron],[2,true,1800,1,null,0]);
 const w=periodNutrients(s,D1,7);assert.equal(w.complete,2);
 assert.deepEqual(w.sodium,{days:1,missing:1,average:2300});assert.deepEqual(w.iron,{days:1,missing:1,average:6});assert.deepEqual(w.potassium,{days:0,missing:2,average:null});
 // A day not marked complete never counts, whatever it recorded.
 assert.equal(periodNutrients(s,T,7).sodium.days,1);s.calorieDays=[];assert.equal(periodNutrients(s,D1,7).complete,0);
});

test('Old journals load unchanged; bad amounts and targets are refused; repair drops only the bad setting',()=>{
 const old=JSON.parse(JSON.stringify(initialState()));delete old.profile.trackNutrients;delete old.profile.nutrientTargets;
 old.calories=[{id:'x',date:D1,kcal:500,description:'Old'}];const back=validateState(old);
 assert.equal(back.profile.trackNutrients,false);assert.deepEqual(back.profile.nutrientTargets,{});assert.deepEqual(back.calories[0],{id:'x',date:D1,kcal:500,description:'Old'});
 const s=journal(),good=JSON.parse(JSON.stringify(s));assert.deepEqual(validateState(good).calories,s.calories);
 assert.throws(()=>validateState({...good,calories:[{...s.calories[0],sodium:-1}]}),/Sodium is outside/);
 assert.throws(()=>validateState({...good,calories:[{...s.calories[0],sodium:'1500'}]}),/Sodium is outside/);
 assert.throws(()=>validateState({...good,calories:[{...s.calories[0],b12:20000}]}),/Vitamin B12 is outside/);
 const food=saveFood(initialState(),{name:'Salt',kcal:1,sodium:38000});assert.equal(validateState({...good,foods:[food]}).foods[0].sodium,38000);
 assert.throws(()=>validateState({...good,foods:[{...food,sodium:60000}]}),/Sodium is outside/);
 assert.throws(()=>validateState({...good,profile:{...good.profile,trackNutrients:'yes'}}),/tracking preference/);
 assert.throws(()=>validateState({...good,profile:{...good.profile,nutrientTargets:{zinc:10}}}),/Unknown nutrient target/);
 assert.throws(()=>validateState({...good,profile:{...good.profile,nutrientTargets:{sodium:50}}}),/Sodium target/);
 assert.equal(validateState({...good,profile:{...good.profile,nutrientTargets:{sodium:null,iron:27}}}).profile.nutrientTargets.iron,27);
 const plan=repairState({...good,profile:{...good.profile,nutrientTargets:[1]},calories:[...good.calories,{...good.calories[0],id:'bad',iron:-2}]});
 assert.equal(plan.state.profile.trackNutrients,true);assert.deepEqual(plan.state.profile.nutrientTargets,{});
 assert.deepEqual(plan.state.calories.map(c=>c.id),['a','b','c','d','e']);assert.ok(plan.dropped.includes('1 profile setting'));
});

test('Form values are cleaned and rounded to each nutrient’s precision; blanks stay unknown',()=>{
 assert.equal(nutrientValue('',  'sodium'),undefined);assert.equal(nutrientValue('1234.6','sodium'),1235);assert.equal(nutrientValue('2.456','b12'),2.46);
 assert.throws(()=>nutrientValue('-1','iron'),/Enter iron from 0 to 1,000 mg, or leave it blank/);assert.throws(()=>nutrientValue('abc','vitC'),/vitamin c/);
 assert.deepEqual(copyNutrients({},{sodium:'400',sugars:'',vitD:2.5},2),{sodium:800,vitD:5});
 assert.equal(nutrientText('sodium',1840),'1,840 mg');assert.equal(nutrientText('b12',2.4),'2.4 µg');assert.equal(nutrientText('iron',null),'—');
 const e=cleanEntry({date:T,kcal:'300',description:'Ramen',sodium:'1900',satFat:'6',potassium:''});
 assert.deepEqual([e.sodium,e.satFat,'potassium' in e],[1900,6,false]);
 assert.throws(()=>cleanEntry({date:T,kcal:300,sodium:'99999'}),/sodium from 0 to 50,000 mg/);
 // My foods keep them, scale them by servings, and an entry saved as a food keeps them too.
 const f=cleanFood({name:'Miso soup',kcal:80,sodium:900,calcium:40});assert.deepEqual([f.sodium,f.calcium],[900,40]);
 const twice=foodToEntry(f,T,2);assert.deepEqual([twice.sodium,twice.calcium],[1800,80]);
 assert.deepEqual(entryToFood({description:'Ramen',kcal:300,sodium:1900,iron:null}),{name:'Ramen',kcal:300,sodium:1900});
});

test('Open Food Facts gives grams per 100 g: sodium and minerals become mg, vitamins D and B12 µg, salt ÷ 2.5 when no sodium',()=>{
 const x=extendedPer100({salt_100g:1.25,sugars_100g:4.1,'saturated-fat_100g':0.5,calcium_100g:0.12,iron_100g:0.0021,'vitamin-d_100g':0.00000125,'vitamin-c_100g':0.006,'vitamin-b12_100g':0.0000004,potassium_100g:''});
 assert.equal(x.sodium,500);assert.equal(x.sugars,4.1);assert.equal(x.satFat,0.5);assert.equal(x.calcium,120);assert.ok(Math.abs(x.iron-2.1)<1e-9);
 assert.ok(Math.abs(x.vitD-1.25)<1e-9);assert.ok(Math.abs(x.vitC-6)<1e-9);assert.ok(Math.abs(x.b12-0.4)<1e-9);assert.equal(x.potassium,null);assert.equal(x.addedSugars,null);
 assert.equal(extendedPer100({sodium_100g:0.3,salt_100g:2}).sodium,300);
 const p=productFromOFF({status:1,product:{product_name:'Soy drink',nutriments:{'energy-kcal_100g':40,proteins_100g:3,carbohydrates_100g:2.5,fat_100g:1.8,salt_100g:0.1,calcium_100g:0.12,'vitamin-d_100g':0.00000075}}});
 assert.deepEqual([p.per100.sodium,p.per100.calcium,'iron' in p.per100],[40,120,false]);assert.deepEqual(p.warnings,[]);
 const v=scaleProduct(p,250);assert.deepEqual([v.sodium,v.calcium,v.vitD,'iron' in v],[100,300,1.9,false]);
 // Parts that outweigh their whole are flagged; macros-only products are unchanged.
 const bad=productFromOFF({status:1,product:{product_name:'Typo',nutriments:{'energy-kcal_100g':100,proteins_100g:1,carbohydrates_100g:20,fat_100g:2,sugars_100g:45,'saturated-fat_100g':3}}});
 assert.match(bad.warnings.join(' '),/more sugars than carbohydrate, more saturated fat than fat/);
 const plain=productFromOFF({status:1,product:{product_name:'Oats',nutriments:{'energy-kcal_100g':380,proteins_100g:13,carbohydrates_100g:60,fat_100g:7,fiber_100g:10}}});
 assert.deepEqual(Object.keys(plain.per100),['kcal','protein','carbs','fat','fiber']);
});

test('The database’s nutrient file attaches only to the food list it was built for',()=>{
 const data={id:'abc',foods:[['Banana, raw',89,1.1,22.8,0.3,2.6,0,1,[['1 medium',118]]],['Salt, table',0,0,0,0,0,0,2,[]]]};
 const file={foods:'abc',fields:['sodium','sugars','satFat','potassium','calcium','iron','vitD','vitC','b12'],rows:[[1,12.2,0.1,358,5,0.3,0,8.7,0],[38758]]};
 assert.equal(attachNutrients(buildIndex(data),{...file,foods:'other'}),0);assert.equal(attachNutrients(buildIndex(data),{...file,rows:[file.rows[0]]}),0);
 assert.equal(attachNutrients(buildIndex({...data,id:undefined}),file),0);
 const i=buildIndex(data);assert.equal(attachNutrients(i,file),2);assert.equal(i.foods[0].potassium,358);assert.equal(i.foods[1].sodium,38758);assert.equal('sugars' in i.foods[1],false);
 const banana=i.foods[0],{entry}=foodEntry(banana,portionUnits(banana)[0],2);
 assert.deepEqual([entry.potassium,entry.vitC,entry.sodium,entry.vitD],[845,20.5,2,0]);
 const {entry:noExtra}=foodEntry(buildIndex(data).foods[0],portionUnits(banana)[0],1);assert.equal(NUTRIENTS.some(k=>k in noExtra),false);
});

test('Recipes add nutrients like macros: blank when no ingredient has one, with how many did',()=>{
 const r={name:'Soup',servings:4,ingredients:[{name:'Stock',kcal:40,sodium:1600},{name:'Lentils',kcal:700,iron:13,potassium:1300},{name:'Carrot',kcal:40,potassium:320}]};
 const t=recipeTotals(r);assert.deepEqual([t.sodium,t.recorded.sodium,t.potassium,t.recorded.potassium,'calcium' in t],[1600,1,1620,2,false]);
 const one=perServing(r);assert.deepEqual([one.sodium,one.potassium,one.iron,'vitC' in one],[400,405,3.3,false]);
 // Logged entries carry a nutrient only when every ingredient recorded it (a partial subtotal would read as the full amount).
 const e=recipeToEntry(r,{servings:2},T);assert.deepEqual([e.sodium,e.iron,e.potassium],[undefined,undefined,undefined]);
 assert.equal(cleanIngredient({name:'Feta',kcal:80,sodium:'320',calcium:''}).sodium,320);
 const [head,row]=recipeRows({recipes:[r]});assert.ok(head.includes('sodium_mg')&&head.includes('vitamin_b12_ug'));assert.equal(row[head.indexOf('sodium_mg')],1600);
});

test('Meal estimates ask for sodium, sugars and saturated fat only when tracking is on',()=>{
 assert.equal(schemaFor(false),SCHEMA);const s=schemaFor(true).properties.items.items;
 assert.ok(['sodium_mg','sugars_g','sat_fat_g'].every(f=>s.required.includes(f)&&s.properties[f]));assert.equal(SCHEMA.properties.items.items.properties.sodium_mg,undefined);
 const text=m=>m[0].content.at(-1).text;assert.match(text(buildMessages({text:'ramen',nutrients:true})),/sodium_mg/);assert.doesNotMatch(text(buildMessages({text:'ramen'})),/sodium/);
 const i=cleanItem({name:'Ramen',portion:'1 bowl',grams:550,kcal:520,protein:20,carbs:70,fat:18,fiber:3,confidence:'medium',sodium_mg:2200.4,sugars_g:null,sat_fat_g:6.25});
 assert.deepEqual([i.sodium,i.sugars,i.satFat],[2200,null,6.3]);assert.equal('sodium' in cleanItem({name:'Rice',kcal:200}),false);
 assert.match(cleanItem({name:'Odd',kcal:100,fat:2,sat_fat_g:9}).warn,/Saturated fat or sugars/);
 const b=cleanItem({name:'Egg',kcal:70,sodium_mg:70,sugars_g:null,sat_fat_g:1.6});setValue(b,'sodium','140');assert.equal(b.sodium,140);
 const t=totals([i,b]);assert.deepEqual([t.sodium,t.counted.sodium,t.sugars,t.counted.sugars],[2340,2,null,0]);
 const [entry]=toEntries([i,b],{date:T});assert.deepEqual([entry.sodium,entry.satFat,'sugars' in entry],[2340,7.9,false]);
 assert.equal(toFood([i,b],'Lunch').sodium,2340);assert.equal(totals([cleanItem({name:'Rice',kcal:200})]).counted,undefined);
});

test('CSV columns and the coach digest carry nutrients compactly, saying what they cover',()=>{
 assert.deepEqual(nutrientHeader(),['sodium_mg','sugars_g','added_sugars_g','sat_fat_g','potassium_mg','calcium_mg','iron_mg','vitamin_d_ug','vitamin_c_mg','vitamin_b12_ug']);
 assert.deepEqual(nutrientCells({sodium:1200,potassium:400}),[1200,undefined,undefined,undefined,400,undefined,undefined,undefined,undefined,undefined]);
 const s=journal();s.profile.sex='female';s.profile.age=30;s.profile.calorieTarget=2000;s.calories.push({id:'f',date:T,kcal:200,description:'Toast'});
 const c=nutrientContext(s,T);
 assert.match(c,/Extended nutrient tracking is on/);assert.match(c,/sodium under 2,000 mg \(WHO limit\)/);assert.match(c,/iron at least 18 mg \(RDA\)/);assert.match(c,/saturated fat under 22 g \(10% of energy\)/);
 assert.match(c,/complete days only: sodium 2,300 mg \(1 d\); iron 6 mg \(1 d\)/);assert.match(c,/Today so far: sodium 1,900 mg \(on 1 of 2 entries\); saturated fat 6 g \(on 1 of 2 entries\)/);
 assert.ok(c.length<700,c.length);assert.match(journalContext(s,T),/<nutrients>\nExtended nutrient tracking is on/);
 // Off and never used: nothing. Off but entries carry values (an import): still described, saying it is off.
 const plain=initialState();assert.equal(nutrientContext(plain,T),'');assert.doesNotMatch(journalContext(plain,T),/<nutrients>/);
 s.profile.trackNutrients=false;assert.match(nutrientContext(s,T),/tracking is off/);
});
