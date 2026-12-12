// Recipes: totals, servings and weights, saving, scaling, CSV rows, and backward-compatible validation and repair.
import test from 'node:test';
import assert from 'node:assert/strict';
import {recipeTotals,perServing,recipeToEntry,cleanRecipe,cleanIngredient,saveRecipe,scaleIngredient,recipeRows,RECIPE_LIMIT} from '../dist/recipes.js';
import {validateState,repairState,validateRecipe} from '../dist/validation.js';
import {initialState} from '../dist/store.js';
import {checkAmount,convertAmount} from '../dist/recipes-view.js';
import {OZ} from '../dist/foods-db.js';

const chili=()=>({name:'Chili',servings:4,cooked:1200,ingredients:[{name:'Ground beef',amount:'500 g',grams:500,kcal:1270,protein:85,carbs:0,fat:100,fdcId:174036},{name:'Kidney beans',grams:400,kcal:508,protein:34.8,carbs:91.2,fat:2,fiber:25.6},{name:'Spices',kcal:20}]});

test('Totals add the ingredients; a macro nobody recorded stays unknown',()=>{
 const t=recipeTotals(chili());
 assert.equal(t.kcal,1798);assert.equal(t.protein,119.8);assert.equal(t.fiber,25.6);assert.deepEqual(t.recorded,{protein:2,carbs:2,fat:2,fiber:1});
 // Spices have no weight, so the raw weight is unknown; the cooked weight is what logging by weight uses.
 assert.equal(t.rawGrams,null);assert.equal(t.weight,1200);
 assert.equal(recipeTotals({...chili(),ingredients:[{name:'Salt',kcal:0}]}).protein,null);
 const raw={...chili(),cooked:null,ingredients:chili().ingredients.slice(0,2)};assert.equal(recipeTotals(raw).rawGrams,900);assert.equal(recipeTotals(raw).weight,900);
});

test('A serving is the totals over the servings, with its weight when the dish was weighed',()=>{
 assert.deepEqual(perServing(chili()),{kcal:450,grams:300,protein:30,carbs:22.8,fat:25.5,fiber:6.4});
 assert.equal(perServing({...chili(),cooked:null}).grams,null);
});

test('Logging: servings read like My foods, grams like the database, both scaled from the totals',()=>{
 const r=chili();
 assert.deepEqual(recipeToEntry(r,{servings:1},'2026-03-01'),{date:'2026-03-01',description:'Chili',kcal:450,protein:30,carbs:22.8,fat:25.5,fiber:6.4});
 assert.equal(recipeToEntry(r,{servings:1.5},'2026-03-01').description,'Chili × 1.5');
 const g=recipeToEntry(r,{grams:250},'2026-03-01');assert.equal(g.description,'Chili · 250 g');assert.equal(g.kcal,375);assert.equal(g.protein,25);
 assert.throws(()=>recipeToEntry({...r,cooked:null},{grams:100}),/cooked weight/);
 assert.throws(()=>recipeToEntry(r,{servings:0}),/0.1 to 20/);assert.throws(()=>recipeToEntry(r,{grams:-5}),/above 0/);
 assert.throws(()=>recipeToEntry({...r,ingredients:[{name:'Water',kcal:0}]},{servings:1}),/under 1 kcal/);
});

test('cleanRecipe checks the input and says what is wrong in plain words',()=>{
 const r=cleanRecipe({name:'  Porridge ',servings:'2',cooked:'',ingredients:[{name:'Oats',grams:'80',kcal:'303',protein:'10.6',carbs:'',fdcId:2708489}]});
 assert.deepEqual(r,{name:'Porridge',servings:2,cooked:null,ingredients:[{name:'Oats',kcal:303,grams:80,protein:10.6,fdcId:2708489}]});
 assert.throws(()=>cleanRecipe({name:'',servings:1,ingredients:[{name:'a',kcal:1}]}),/name/);
 assert.throws(()=>cleanRecipe({name:'X',servings:0,ingredients:[{name:'a',kcal:1}]}),/servings from 0.1 to 100/);
 assert.throws(()=>cleanRecipe({name:'X',servings:1,ingredients:[]}),/at least one ingredient/);
 assert.throws(()=>cleanRecipe({name:'X',servings:1,cooked:0,ingredients:[{name:'a',kcal:1}]}),/cooked weight/);
 assert.throws(()=>cleanRecipe({name:'X',servings:10,ingredients:[{name:'Water',kcal:5}]}),/under 1 kcal/);
 assert.throws(()=>cleanIngredient({name:'Oil',kcal:'lots'}),/calories for Oil/);
 assert.throws(()=>cleanIngredient({name:'Oil',kcal:100,fat:2000}),/fat in grams/);
});

test('saveRecipe adds, updates in place, refuses a second recipe with the same name, and has a limit',()=>{
 const s=initialState(),a=saveRecipe(s,chili());
 assert.equal(s.recipes.length,1);assert.match(a.id,/^[0-9a-f-]{36}$/);
 const b=saveRecipe(s,{...chili(),servings:6},a.id);assert.equal(b.id,a.id);assert.equal(s.recipes.length,1);assert.equal(s.recipes[0].servings,6);
 assert.throws(()=>saveRecipe(s,{...chili(),name:'chili'}),/already have a recipe called Chili/);
 s.recipes=Array.from({length:RECIPE_LIMIT},(_,i)=>({...a,id:'r'+i,name:'R'+i}));assert.throws(()=>saveRecipe(s,{...chili(),name:'New'}),/full/);
});

test('Changing an ingredient weight scales its calories and macros',()=>{
 const i=scaleIngredient({name:'Oats',amount:'1 cup (80 g)',grams:80,kcal:303.2,protein:10.6,fiber:8.2},120);
 assert.deepEqual(i,{name:'Oats',grams:120,kcal:454.8,protein:15.9,fiber:12.3});
 assert.throws(()=>scaleIngredient({name:'Spices',kcal:20},10),/no weight/);
});

test('Recipe CSV rows: one row per ingredient',()=>{
 const s=initialState();saveRecipe(s,chili());const rows=recipeRows(s);
 assert.deepEqual(rows[0],['recipe','servings','cooked_g','ingredient','amount','grams','kcal','protein_g','carbs_g','fat_g','fiber_g','usda_fdc_id','sodium_mg','sugars_g','added_sugars_g','sat_fat_g','potassium_mg','calcium_mg','iron_mg','vitamin_d_ug','vitamin_c_mg','vitamin_b12_ug']);
 assert.equal(rows.length,4);assert.deepEqual(rows[1].slice(0,7),['Chili',4,1200,'Ground beef','500 g',500,1270]);
});

test('Journals and backups without recipes still load, and recipes survive a round trip',()=>{
 const old=initialState();delete old.recipes;
 assert.deepEqual(validateState(old).recipes,[]);
 const s=initialState();saveRecipe(s,chili());const back=validateState(JSON.parse(JSON.stringify(s)));
 assert.deepEqual(back.recipes,s.recipes);
});

test('Invalid recipes are refused on save and left out by repair, keeping the rest',()=>{
 const s=initialState(),good=saveRecipe(s,chili());
 assert.throws(()=>validateState({...s,recipes:[{...good,servings:0}]}),/servings/);
 assert.throws(()=>validateState({...s,recipes:[{...good,ingredients:[]}]}),/ingredients/);
 assert.throws(()=>validateState({...s,recipes:[{...good,ingredients:[{name:'X',kcal:-1}]}]}),/Ingredient calories/);
 assert.throws(()=>validateRecipe({...good,ingredients:[{name:'X',kcal:1,fdcId:1.5}]}),/Food database/);
 const plan=repairState({...s,recipes:[good,{...good,id:'bad',servings:'many'}]});
 assert.deepEqual(plan.state.recipes.map(r=>r.id),[good.id]);assert.ok(plan.dropped.includes('1 recipe record'));
});

test('editing a recipe keeps the date it was first saved',()=>{
 const s=initialState(),r={name:'Oats',servings:1,ingredients:[{name:'Oats',grams:80,kcal:300}]};
 const a=saveRecipe(s,r);s.recipes[0]={...a,date:'2024-01-05'};
 const b=saveRecipe(s,{...r,servings:2},a.id);assert.equal(b.date,'2024-01-05');
});

test('a recipe logs an extended nutrient only when every ingredient recorded it',async()=>{
 const {recipeToEntry}=await import('../dist/recipes.js');
 const partial={name:'Rice and beans',servings:1,ingredients:[{name:'Rice',kcal:200,sodium:10},{name:'Beans',kcal:150}]};
 assert.equal('sodium' in recipeToEntry(partial),false);
 const full={...partial,ingredients:[{name:'Rice',kcal:200,sodium:10},{name:'Beans',kcal:150,sodium:300}]};
 assert.equal(recipeToEntry(full).sodium,310);
});

test('a recipe amount that is empty or 0 is refused, not logged as one serving',()=>{
 for(const v of ['','  ','0','-1','abc',null,undefined])assert.throws(()=>checkAmount(v),/above 0/);
 assert.equal(checkAmount(' 1.5 '),'1.5');
});

test('switching a recipe’s unit converts the amount instead of keeping "1"',()=>{
 // A 300 g serving.
 assert.equal(convertAmount('1','serving','g',300),'300');
 assert.equal(convertAmount('2','serving','g',300),'600');
 assert.equal(convertAmount('150','g','serving',300),'0.5');
 assert.equal(convertAmount('300','g','oz',300),String(Math.round(300/OZ*10)/10));
 // An empty box becomes one serving in the new unit.
 assert.equal(convertAmount('','serving','g',300),'300');
 // No serving weight: nothing to convert with.
 assert.equal(convertAmount('2','serving','g',0),'2');
});
