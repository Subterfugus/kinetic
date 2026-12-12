import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initialState,TODAY} from '../dist/store.js';
import {validateState,repairState} from '../dist/validation.js';
import {addDays} from '../dist/science.js';
import {dayMacros,periodMacros,macroSuggestion,addCalorieEntry,foodToEntry,saveFood,cleanFood,entryToFood,foodsByUse,MACROS} from '../dist/nutrition.js';

const evidence=JSON.parse(fs.readFileSync(new URL('../dist/assets/evidence.json',import.meta.url)));
const day='2026-11-02';
const journal=(extra={})=>Object.assign(initialState(),extra);
const food=(over={})=>({id:'f1',date:day,name:'Oat porridge',kcal:350,protein:12,carbs:58,fat:7,fiber:8,serving:'1 bowl',...over});

test('entries with macros and a meal validate; old backups without them still restore',()=>{
 const s=validateState(journal({calories:[{id:'a',date:day,description:'Lunch',kcal:640,protein:42,carbs:60,fat:20,fiber:8,meal:'lunch'},{id:'b',date:day,description:'',kcal:200}]}));
 assert.equal(s.calories[0].fiber,8);
 const old=initialState();delete old.foods;for(const k of ['carbTarget','fatTarget','fiberTarget'])delete old.profile[k];old.calories=[{id:'c',date:day,description:'Old',kcal:500,protein:30}];
 const restored=validateState(structuredClone(old));
 assert.deepEqual(restored.foods,[]);assert.equal(restored.profile.carbTarget,null);assert.equal(restored.calories[0].kcal,500);
});

test('macro ranges, meals and targets are enforced',()=>{
 const bad=[{carbs:2001},{fat:-1},{fiber:301},{protein:1001},{carbs:'40'},{meal:'brunch'}];
 for(const b of bad)assert.throws(()=>validateState(journal({calories:[{id:'a',date:day,description:'',kcal:100,...b}]})),JSON.stringify(b));
 for(const meal of ['breakfast','lunch','dinner','snack','',null])validateState(journal({calories:[{id:'a',date:day,description:'',kcal:100,meal}]}));
 for(const [k,v] of [['carbTarget',5],['fatTarget',501],['fiberTarget',2.5],['carbTarget',1600]])assert.throws(()=>validateState(journal({profile:{...initialState().profile,[k]:v}})),k);
 assert.equal(validateState(journal({profile:{...initialState().profile,carbTarget:250,fatTarget:70,fiberTarget:30}})).profile.fatTarget,70);
});

test('saved foods validate, are capped at 500, and repair drops only the bad ones',()=>{
 validateState(journal({foods:[food()]}));
 for(const over of [{name:''},{name:'x'.repeat(101)},{serving:'x'.repeat(61)},{kcal:0},{kcal:12.5},{fat:1001},{date:'2026-13-01'}])assert.throws(()=>validateState(journal({foods:[food(over)]})),JSON.stringify(over));
 const many=Array.from({length:501},(_,i)=>food({id:'f'+i}));
 assert.throws(()=>validateState(journal({foods:many})),/500/);
 const {state,dropped}=repairState(journal({foods:[...many,food({id:'bad',kcal:-5})]}));
 assert.equal(state.foods.length,500);assert.match(dropped.join(' '),/2 saved food records/);
});

test('dayMacros: a macro no entry recorded is null, not zero',()=>{
 const s=journal({calories:[{id:'a',date:day,description:'',kcal:400,protein:30,carbs:40.25},{id:'b',date:day,description:'',kcal:250,protein:10.5},{id:'c',date:addDays(day,-1),description:'',kcal:900,fat:30}]});
 const m=dayMacros(s,day);
 assert.deepEqual({kcal:m.kcal,protein:m.protein,carbs:m.carbs,fat:m.fat,fiber:m.fiber,entries:m.entries},{kcal:650,protein:40.5,carbs:40.3,fat:null,fiber:null,entries:2});
 assert.deepEqual(m.recorded,{protein:2,carbs:1,fat:0,fiber:0});
 const none=dayMacros(s,addDays(day,-5));assert.equal(none.kcal,null);assert.equal(none.entries,0);assert.ok(MACROS.every(k=>none[k]===null));
});

test('periodMacros averages logged days, each macro over the days that recorded it',()=>{
 const s=journal({calories:[{id:'a',date:day,description:'',kcal:2000,protein:150},{id:'b',date:addDays(day,-1),description:'',kcal:1800,protein:130,fiber:20},{id:'c',date:addDays(day,-9),description:'',kcal:5000}],calorieDays:[day]});
 const w=periodMacros(s,day,7);
 assert.deepEqual([w.days,w.complete,w.kcal,w.protein,w.fiber,w.fat],[2,1,1900,140,20,null]);
});

test('macroSuggestion: protein per kg, fat 25% of energy, carbs the rest, fiber 14 g per 1000 kcal',()=>{
 const s=macroSuggestion({goal:'maintenance'},80,2500);
 assert.deepEqual([s.protein,s.fat,s.carbs,s.fiber],[128,69,342,35]);
 const energy=s.protein*4+s.fat*9+s.carbs*4;assert.ok(Math.abs(energy-2500)<=6,'the split adds up to the target');
 assert.ok(s.fat*9/2500>=.2,'fat never under 20% of energy');
 for(const k of MACROS){assert.ok(s.why[k].length>10);for(const id of s.sources[k])assert.ok(evidence.sources.some(x=>x.id===id),id)}
 const cut=macroSuggestion({goal:'fat-loss'},80,2000);assert.equal(cut.protein,160);assert.ok(cut.sources.protein.includes('longland2016'));
 assert.equal(macroSuggestion({goal:'recomposition'},70,2200).protein,140);
});

test('macroSuggestion handles a missing weight or calorie target',()=>{
 const noWeight=macroSuggestion({goal:'maintenance'},null,2000);
 assert.equal(noWeight.protein,null);assert.equal(noWeight.carbs,null);assert.equal(noWeight.fat,56);assert.equal(noWeight.fiber,28);assert.match(noWeight.why.protein,/weight/);
 const noKcal=macroSuggestion({goal:'maintenance'},80,null);
 assert.equal(noKcal.protein,128);assert.equal(noKcal.fat,null);assert.equal(noKcal.carbs,null);assert.equal(noKcal.fiber,null);
 assert.equal(macroSuggestion({},80,900).carbs>=0,true,'carbs never go negative');
});

test('addCalorieEntry validates, assigns an id, reopens a completed day and returns the entry',()=>{
 const s=journal({calorieDays:[TODAY()]});
 const e=addCalorieEntry(s,{kcal:'512.4',protein:'31',carbs:60,fat:null,fiber:'',description:'  Rice bowl ',meal:'dinner',extra:'dropped'});
 assert.match(e.id,/^[a-zA-Z0-9_-]+$/);assert.equal(s.calories.length,1);assert.equal(s.calories[0],e);
 assert.deepEqual({...e,id:undefined},{id:undefined,date:TODAY(),description:'Rice bowl',kcal:512,protein:31,carbs:60,meal:'dinner'});
 assert.deepEqual(s.calorieDays,[]);
 validateState(s);
 for(const [bad,msg] of [[{},/calories/],[{kcal:0},/1 to 20,000/],[{kcal:25000},/20,000/],[{kcal:300,carbs:2500},/carbs from 0 to 2,000 g/],[{kcal:300,meal:'brunch'},/Meal/],[{kcal:300,date:'2026-02-30'},/YYYY-MM-DD/],[{kcal:300,date:addDays(TODAY(),1)},/future/],[{kcal:300,description:'x'.repeat(161)},/160/],[null,/calories/]])assert.throws(()=>addCalorieEntry(s,bad),msg);
 assert.equal(s.calories.length,1,'nothing is added when the entry is invalid');
});

test('foodToEntry scales a saved food by servings',()=>{
 assert.deepEqual(foodToEntry(food(),day),{date:day,description:'Oat porridge',kcal:350,protein:12,carbs:58,fat:7,fiber:8});
 assert.deepEqual(foodToEntry(food({fat:undefined,fiber:null}),day,1.5),{date:day,description:'Oat porridge × 1.5',kcal:525,protein:18,carbs:87});
 assert.equal(foodToEntry(food({kcal:1}),day,.1).kcal,1);
 for(const n of [0,25,'x'])assert.throws(()=>foodToEntry(food(),day,n),/Servings/);
 const s=journal({foods:[food()]});addCalorieEntry(s,foodToEntry(s.foods[0],day,2));validateState(s);assert.equal(s.calories[0].kcal,700);
});

test('saveFood adds, updates by id or name, and refuses a full list',()=>{
 const s=journal();
 const a=saveFood(s,{name:'Greek yogurt',kcal:'150',protein:'15',serving:'170 g',fat:''});
 assert.deepEqual({...a,id:undefined,date:undefined},{id:undefined,date:undefined,name:'Greek yogurt',kcal:150,protein:15,serving:'170 g'});
 const b=saveFood(s,{name:'greek YOGURT',kcal:160});assert.equal(b.id,a.id);assert.equal(s.foods.length,1);assert.equal(s.foods[0].kcal,160);
 const c=saveFood(s,{name:'Skyr',kcal:120},a.id);assert.equal(c.id,a.id);assert.equal(s.foods[0].name,'Skyr');
 validateState(s);
 assert.throws(()=>cleanFood({name:' ',kcal:100}),/name/);assert.throws(()=>cleanFood({name:'A',kcal:''}),/calories/);
 s.foods=Array.from({length:500},(_,i)=>food({id:'f'+i,name:'Food '+i}));assert.throws(()=>saveFood(s,{name:'New',kcal:10}),/full/);
 assert.deepEqual(entryToFood({description:'Toast',kcal:200,protein:7,carbs:null}),{name:'Toast',kcal:200,protein:7});
});

test('foodsByUse puts the most recently logged foods first',()=>{
 const s=journal({foods:[food({id:'a',name:'Apple',date:'2026-10-01'}),food({id:'b',name:'Bagel',date:'2026-10-05'}),food({id:'c',name:'Chili',date:'2026-10-02'})],calories:[{id:'x',date:'2026-11-01',description:'Chili × 2',kcal:900},{id:'y',date:'2026-10-20',description:'apple',kcal:90}]});
 assert.deepEqual(foodsByUse(s).map(f=>f.id),['c','a','b']);
});

test('the protein reason gives the reference weight in pounds for imperial profiles',()=>{
 assert.match(macroSuggestion({goal:'maintenance',height:170,units:'imperial'},100,2500).why.protein,/reference weight \(159 lb,/);
 assert.match(macroSuggestion({goal:'maintenance',height:170},100,2500).why.protein,/reference weight \(72 kg,/);
});

test('renaming a food to another food’s name is refused instead of making a duplicate',()=>{
 const s=initialState();const a=saveFood(s,{name:'Oats',kcal:150}),b=saveFood(s,{name:'Rice',kcal:200});
 assert.throws(()=>saveFood(s,{name:'oats',kcal:210},b.id),/already have a food called Oats/);
 assert.equal(s.foods.length,2);
 saveFood(s,{name:'Oats',kcal:160},a.id);assert.equal(s.foods.find(f=>f.id===a.id).kcal,160);
});

test('saving an entry back to My foods keeps the food’s serving',()=>{
 const s=initialState();
 const oats=saveFood(s,{name:'Oats',kcal:150,protein:5,serving:'40 g'});
 saveFood(s,entryToFood({...foodToEntry(oats,'2026-12-01'),kcal:160}));
 assert.deepEqual(s.foods.map(f=>[f.name,f.kcal,f.serving]),[['Oats',160,'40 g']]);
 // The food dialog can still clear it on purpose.
 saveFood(s,{name:'Oats',kcal:160,serving:''},oats.id);
 assert.equal(s.foods[0].serving,undefined);
});

test('Protein amounts and the protein target are optional and range-checked',()=>{
 const s=initialState();
 assert.equal(s.profile.proteinTarget,null);
 s.calories=[{id:'a',date:'2026-10-09',kcal:500,description:'Oats'},{id:'b',date:'2026-10-09',kcal:300,description:'Shake',protein:40}];
 s.profile.proteinTarget=140;
 validateState(structuredClone(s));
 assert.throws(()=>validateState({...structuredClone(s),calories:[{id:'c',date:'2026-10-09',kcal:300,description:'',protein:-1}]}));
 assert.throws(()=>validateState({...structuredClone(s),profile:{...s.profile,proteinTarget:5}}));
 const old=initialState();delete old.profile.proteinTarget;
 assert.equal(validateState(old).profile.proteinTarget,null,'older backups without a protein target still restore');
});
