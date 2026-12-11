// Repeat logging: copying entries, saved meals, suggestions by meal, undo records, CSV rows, and backward-compatible validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {copyEntry,copyEntries,addEntries,trackAdds,undoAdds,scaleItem,entryItem,groupEntries,cleanSavedMeal,saveMeal,mealEntries,mealTotals,mealName,mealSuggestions,yesterdayMeal,slotAt,savedMealRows,SAVED_MEAL_LIMIT} from '../dist/meals.js';
import {addCalorieEntry,foodToEntry} from '../dist/nutrition.js';
import {validateState,repairState,validateSavedMeal} from '../dist/validation.js';
import {initialState,TODAY} from '../dist/store.js';
import {addDays} from '../dist/science.js';

const T=TODAY(),ago=n=>addDays(T,-n);
const journal=(calories=[],extra={})=>Object.assign(initialState(),{calories},extra);
let n=0;const entry=(date,description,kcal,meal,more={})=>({id:'c'+(++n),date,description,kcal,...(meal?{meal}:{}),...more});

test('A copy keeps every field of the entry, including ones this module does not know, with a new date and meal and no id',()=>{
 const src={id:'a1',date:ago(3),description:'Oats',kcal:350,protein:12,carbs:60,fat:6,fiber:8,meal:'breakfast',sodium:120,sugar:14.5};
 assert.deepEqual(copyEntry(src,T,'lunch'),{description:'Oats',kcal:350,protein:12,carbs:60,fat:6,fiber:8,sodium:120,sugar:14.5,date:T,meal:'lunch'});
 // No meal: the copy has none, even though the source had one.
 assert.equal('meal' in copyEntry(src,T,''),false);
 assert.throws(()=>copyEntry(src,addDays(T,1),''),/future/);
 assert.deepEqual(entryItem({id:'x',date:T,meal:'snack',description:'Tea',kcal:2,protein:null,fat:''}),{description:'Tea',kcal:2});
});

test('Copying a meal adds new entries, never marks the day complete, and undo removes exactly them and restores the day',()=>{
 const s=journal([entry(ago(1),'Eggs',150,'breakfast',{protein:12}),entry(ago(1),'Toast',90,'breakfast'),entry(ago(1),'Soup',300,'lunch'),entry(T,'Coffee',5,'breakfast')],{calorieDays:[ago(1),T]});
 const before=structuredClone(s),group=groupEntries(s,ago(1),'breakfast');assert.deepEqual(group.map(e=>e.description),['Eggs','Toast']);
 const undo=copyEntries(s,group,T,'keep');
 assert.equal(s.calories.length,6);const copies=s.calories.slice(4);
 assert.ok(copies.every(c=>c.date===T&&c.meal==='breakfast'&&!before.calories.some(b=>b.id===c.id)));
 assert.equal(copies[0].protein,12);
 // Today was complete: adding reopens it, as any new entry does; yesterday stays complete.
 assert.deepEqual(s.calorieDays,[ago(1)]);assert.deepEqual(undo.reopened,[T]);assert.equal(undo.kcal,240);
 assert.equal(undoAdds(s,undo),2);assert.deepEqual(s.calories,before.calories);assert.deepEqual([...s.calorieDays].sort(),[...before.calorieDays].sort());
 // A second undo finds nothing and changes nothing.
 assert.equal(undoAdds(s,undo),0);
 // A whole day, as dinner; entries without a meal form their own group.
 s.calories.push(entry(ago(1),'Apple',80));
 assert.deepEqual(groupEntries(s,ago(1),'none').map(e=>e.description),['Apple']);
 copyEntries(s,groupEntries(s,ago(1)),ago(0),'dinner');assert.deepEqual(s.calories.filter(c=>c.meal==='dinner').map(c=>c.description),['Eggs','Toast','Soup','Apple']);
 assert.throws(()=>copyEntries(s,[],T),/at least one/);
 // An invalid entry adds nothing.
 const count=s.calories.length;assert.throws(()=>addEntries(s,[{date:T,description:'ok',kcal:100},{date:T,description:'bad',kcal:0}]),/Calories/);assert.equal(s.calories.length,count);
});

test('trackAdds records what any logging added, for the undo of My foods and recipes',()=>{
 const s=journal([entry(T,'Tea',2)],{calorieDays:[T]});
 const undo=trackAdds(s,()=>{addCalorieEntry(s,{date:T,description:'Bar',kcal:200})});
 assert.equal(undo.ids.length,1);assert.deepEqual(undo.reopened,[T]);assert.equal(undo.kcal,200);
 assert.equal(undoAdds(s,undo),1);assert.deepEqual(s.calories.map(c=>c.description),['Tea']);assert.deepEqual(s.calorieDays,[T]);
});

test('Scaling an item multiplies calories and every amount, whatever it is called',()=>{
 const i={description:'Rice',kcal:200,protein:4.2,carbs:44,sodium:3,potassium:55};
 assert.deepEqual(scaleItem(i,1.5),{description:'Rice × 1.5',kcal:300,protein:6.3,carbs:66,sodium:5,potassium:83});
 assert.deepEqual(scaleItem(i,1),i);assert.notEqual(scaleItem(i,1),i);
 assert.equal(scaleItem({description:'Gum',kcal:1},0.1).kcal,1);
 assert.throws(()=>scaleItem(i,0),/0.1 to 20/);assert.throws(()=>scaleItem(i,21),/0.1 to 20/);
});

test('Saved meals: items lose their id, date and meal; names are unique; editing keeps the id and creation date',()=>{
 const s=journal(),items=[entry(ago(1),'Eggs',150,'breakfast',{protein:12,sodium:140}),entry(ago(1),'Toast',90,'breakfast')];
 const m=saveMeal(s,{name:'  Usual breakfast ',meal:'breakfast',items});
 assert.deepEqual(m.items,[{description:'Eggs',kcal:150,protein:12,sodium:140},{description:'Toast',kcal:90}]);assert.equal(m.name,'Usual breakfast');assert.equal(m.date,T);assert.ok(m.id);
 assert.throws(()=>saveMeal(s,{name:'usual BREAKFAST',items}),/already have a saved meal called Usual breakfast/);
 const e=saveMeal(s,{name:'Weekday breakfast',meal:'',items:m.items.slice(0,1)},m.id);
 assert.equal(e.id,m.id);assert.equal(e.date,m.date);assert.equal(e.meal,undefined);assert.equal(s.savedMeals.length,1);
 assert.throws(()=>cleanSavedMeal({name:'',items}),/name/);assert.throws(()=>cleanSavedMeal({name:'X',items:[]}),/at least one item/);assert.throws(()=>cleanSavedMeal({name:'X',meal:'brunch',items}),/breakfast, lunch/);
 assert.throws(()=>cleanSavedMeal({name:'X',items:Array.from({length:31},()=>items[1])}),/at most 30/);
 s.savedMeals=Array.from({length:SAVED_MEAL_LIMIT},(_,i)=>({id:'m'+i,date:T,name:'Meal '+i,items:[{description:'x',kcal:1}]}));
 assert.throws(()=>saveMeal(s,{name:'One more',items}),/full/);
});

test('Logging a saved meal gives one entry per item, scaled per item, and leaves out items set to 0',()=>{
 const m={id:'m1',date:T,name:'Lunch box',meal:'lunch',items:[{description:'Wrap',kcal:420,protein:25,sodium:900},{description:'Apple',kcal:80,fiber:4},{description:'Crisps',kcal:160}]};
 const list=mealEntries(m,T,'lunch',[1,2,0]);
 assert.deepEqual(list,[{description:'Wrap',kcal:420,protein:25,sodium:900,date:T,meal:'lunch'},{description:'Apple × 2',kcal:160,fiber:8,date:T,meal:'lunch'}]);
 assert.deepEqual(mealEntries(m,ago(2),'').map(e=>[e.date,e.meal]),[[ago(2),undefined],[ago(2),undefined],[ago(2),undefined]]);
 assert.throws(()=>mealEntries(m,T,'',[0,0,0]),/at least one item/);
 assert.deepEqual(mealTotals(m.items),{kcal:660,protein:25,carbs:null,fat:null,fiber:4});
 assert.equal(mealName([{description:'Oats × 2'},{description:'Banana'},{description:'Coffee'},{description:'Banana'}]),'Oats, Banana and Coffee');
 assert.equal(mealName([{description:''}]),'');assert.equal(mealName([{description:'x'.repeat(120)}]).length,100);
});

test('Suggestions count days eaten at that meal in the last 4 weeks, more recent days weighing more, and explain themselves',()=>{
 const c=[
  // Oats: 3 days, older. Yogurt: 3 days, recent. Toast: 1 day (not enough). Pasta: dinner only. Old cereal: outside the window.
  ...[20,18,16].map(d=>entry(ago(d),'Oats',350,'breakfast')),...[3,2,1].map(d=>entry(ago(d),'Yogurt',180,'breakfast')),entry(ago(2),'Toast',90,'breakfast'),
  ...[1,2,3,4].map(d=>entry(ago(d),'Pasta',600,'dinner')),...[29,30,31].map(d=>entry(ago(d),'Cereal',250,'breakfast')),
  // Same food with servings counts as the same food; the latest entry is the one logged again.
  entry(ago(5),'Coffee',5,'breakfast'),entry(ago(4),'Coffee × 2',10,'breakfast'),
  entry(ago(6),'Toast',90)];
 const s=journal(c),list=mealSuggestions(s,{date:T,meal:'breakfast'});
 assert.deepEqual(list.map(x=>[x.name,x.days,x.last]),[['Yogurt',3,ago(1)],['Oats',3,ago(16)],['Coffee × 2',2,ago(4)]]);
 assert.ok(list[0].score>list[1].score);
 assert.deepEqual(mealSuggestions(s,{date:T,meal:'dinner'}).map(x=>x.name),['Pasta']);
 assert.deepEqual(mealSuggestions(s,{date:T,meal:'brunch'}),[]);
 // Something already logged at that meal today is not offered again.
 s.calories.push(entry(T,'Yogurt',180,'breakfast'));assert.deepEqual(mealSuggestions(s,{date:T,meal:'breakfast'}).map(x=>x.name),['Oats','Coffee × 2']);
 // Deterministic: the same journal gives the same order every time.
 assert.deepEqual(mealSuggestions(s,{date:T,meal:'breakfast'}),mealSuggestions(structuredClone(s),{date:T,meal:'breakfast'}));
 assert.equal(mealSuggestions(s,{date:T,meal:'breakfast',limit:1}).length,1);
});

test('A saved meal is suggested on days all its items were eaten, hides its own items, and one saved for the meal shows even unused',()=>{
 const c=[...[1,3,5].flatMap(d=>[entry(ago(d),'Eggs',150,'breakfast'),entry(ago(d),'Toast',90,'breakfast')]),entry(ago(2),'Eggs',150,'breakfast'),entry(ago(2),'Porridge',300,'breakfast'),entry(ago(4),'Porridge',300,'breakfast')];
 const s=journal(c,{savedMeals:[{id:'m1',date:T,name:'Eggs on toast',items:[{description:'Eggs',kcal:150},{description:'Toast',kcal:90}]},{id:'m2',date:T,name:'Smoothie',meal:'breakfast',items:[{description:'Smoothie',kcal:250}]},{id:'m3',date:T,name:'Sandwich',meal:'lunch',items:[{description:'Sandwich',kcal:400}]}]});
 const list=mealSuggestions(s,{date:T,meal:'breakfast'});
 assert.deepEqual(list.map(x=>[x.type,x.name,x.days]),[['meal','Eggs on toast',3],['entry','Porridge',2],['meal','Smoothie',0]]);
 assert.deepEqual(mealSuggestions(s,{date:T,meal:'lunch'}).map(x=>x.name),['Sandwich']);
 // Once the whole meal is logged today, it is not suggested.
 s.calories.push(entry(T,'Eggs',150,'breakfast'),entry(T,'Toast',90,'breakfast'));assert.deepEqual(mealSuggestions(s,{date:T,meal:'breakfast'}).map(x=>x.name),['Porridge','Smoothie']);
});

test('Yesterday’s meal is offered while today has nothing at that meal; the time of day picks a meal',()=>{
 const s=journal([entry(ago(1),'Eggs',150,'breakfast'),entry(ago(1),'Toast',90,'breakfast'),entry(ago(1),'Soup',300,'lunch'),entry(T,'Salad',250,'lunch')]);
 assert.deepEqual(yesterdayMeal(s,T,'breakfast').map(e=>e.description),['Eggs','Toast']);
 assert.deepEqual(yesterdayMeal(s,T,'lunch'),[]);assert.deepEqual(yesterdayMeal(s,T,'dinner'),[]);
 assert.deepEqual([0,3,4,7,10,11,14,15,16,17,21,22,23].map(slotAt),['snack','snack','breakfast','breakfast','breakfast','lunch','lunch','snack','snack','dinner','dinner','snack','snack']);
});

test('Saved meals validate, older journals load without them, and repair drops only a bad one',()=>{
 const old=initialState();delete old.savedMeals;assert.deepEqual(validateState(old).savedMeals,[]);
 const good={id:'m1',date:T,name:'Breakfast',meal:'breakfast',items:[{description:'Eggs',kcal:150,protein:12}]};
 assert.equal(validateState({...initialState(),savedMeals:[good]}).savedMeals.length,1);
 for(const bad of [{...good,name:''},{...good,meal:'brunch'},{...good,items:[]},{...good,items:[{description:'x',kcal:0}]},{...good,items:[{id:'c1',description:'x',kcal:5}]},{...good,items:[{description:'x',kcal:5,protein:-1}]},{...good,items:['x']}])
  assert.throws(()=>validateSavedMeal(bad));
 assert.throws(()=>validateState({...initialState(),savedMeals:[{...good,date:'2026-13-01'}]}),/date/);
 const r=repairState({...initialState(),savedMeals:[good,{...good,id:'m2',items:[]}]});
 assert.deepEqual(r.state.savedMeals.map(m=>m.id),['m1']);assert.deepEqual(r.dropped,['1 saved meal record']);
 assert.throws(()=>validateState({...initialState(),savedMeals:Array.from({length:SAVED_MEAL_LIMIT+1},(_,i)=>({...good,id:'m'+i}))}),/at most 200/);
});

// Integration review (1.17): the CSV named the nutrient columns after the fields, without units ("vitD", "b12"), in alphabetical
// order, unlike the calories and recipes CSVs.
test('The Saved meals CSV has one row per item, with the nutrient columns of the calories CSV',()=>{
 const s=journal([],{savedMeals:[{id:'m1',date:T,name:'Lunch',meal:'lunch',items:[{description:'Wrap',kcal:420,protein:25,sodium:900,vitD:1.2},{description:'Apple',kcal:80,fiber:4}]},{id:'m2',date:T,name:'Tea',items:[{description:'Tea',kcal:2,sugars:0.5,b12:0.05}]}]});
 const nutrients=['sodium_mg','sugars_g','added_sugars_g','sat_fat_g','potassium_mg','calcium_mg','iron_mg','vitamin_d_ug','vitamin_c_mg','vitamin_b12_ug'],blank=Array(10).fill(undefined);
 assert.deepEqual(savedMealRows(s),[['saved_meal','meal','item','kcal','protein_g','carbs_g','fat_g','fiber_g',...nutrients],['Lunch','lunch','Wrap',420,25,undefined,undefined,undefined,...blank.map((x,j)=>j===0?900:j===7?1.2:x)],['Lunch','lunch','Apple',80,undefined,undefined,undefined,4,...blank],['Tea','','Tea',2,undefined,undefined,undefined,undefined,...blank.map((x,j)=>j===1?0.5:j===9?0.05:x)]]);
 assert.deepEqual(savedMealRows(initialState()),[['saved_meal','meal','item','kcal','protein_g','carbs_g','fat_g','fiber_g',...nutrients]]);
});

// Integration review (1.17): servings rounded every nutrient to 0.1, so half a serving of 0.25 µg B12 logged 0.1 µg where the
// same food from My foods logs 0.13 µg, and twenty servings over a nutrient's limit made the log fail instead of capping it.
test('Saved-meal servings scale nutrients like My foods: each to its own precision, capped at its limit',()=>{
 const item={description:'Eggs',kcal:150,protein:12,sodium:140,b12:0.25,vitD:1.1,iron:0.9};
 const [e]=mealEntries({items:[item]},T,'breakfast',[0.5]);
 const f=foodToEntry({name:'Eggs',...item},T,0.5);
 for(const k of ['sodium','b12','vitD','iron'])assert.equal(e[k],f[k],k);
 assert.equal(e.b12,0.13);
 const [big]=mealEntries({items:[{description:'Broth',kcal:20,sodium:3000}]},T,'',[20]);
 assert.equal(big.sodium,50000);assert.equal(foodToEntry({name:'Broth',kcal:20,sodium:3000},T,20).sodium,50000);
});
