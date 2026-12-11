// Fixes from the live check of meal estimates, food search and import (each test fails on the code before the fix).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {SYSTEM,parseEstimate,cleanItem,mealName} from '../dist/meal-estimate.js';
import {buildIndex,searchIndex,searchAll,splitAmount} from '../dist/foods-db.js';
import {initialState} from '../dist/store.js';
import {one} from '../dist/import-view.js';
import {chart} from '../dist/ui.js';

const index=buildIndex(JSON.parse(fs.readFileSync(new URL('../dist/assets/foods.json',import.meta.url),'utf8')));
const item=(name,kcal)=>({name,portion:'1',grams:100,kcal,kcal_low:kcal*.8,kcal_high:kcal*1.2,protein:1,carbs:1,fat:1,fiber:0,confidence:'medium'});

test('The instructions name every top-level field, since the development bridge ignores the JSON schema',()=>{
 // Through the bridge the model left out the meal's name in 5 of 6 live runs: the instructions never mentioned it.
 for(const f of ['is_food','name','note','confidence','items','assumptions','questions'])assert.match(SYSTEM,new RegExp('\\b'+f+'\\b'),f);
 assert.match(SYSTEM,/name \(a short name for the whole meal/);
});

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

test('A leading amount in a food search is read as the amount, not as a word to match',()=>{
 assert.deepEqual(splitAmount('2 eggs'),{qty:2,unit:null,text:'eggs'});
 assert.deepEqual(splitAmount('150g chicken breast'),{qty:150,unit:'g',text:'chicken breast'});
 assert.deepEqual(splitAmount('5 oz salmon'),{qty:5,unit:'oz',text:'salmon'});
 assert.equal(splitAmount('1/2 avocado').qty,.5);
 assert.equal(splitAmount('2% milk').qty,null);
 // Before: "2 eggs" found nothing.
 assert.match(searchIndex(index,'2 eggs',{limit:1})[0]?.food.name||'',/^Eggs?\b/);
 assert.ok(searchAll(initialState(),index,'150 g chicken breast').db.length>0);
});

test('A word the database has exactly is not also read as a typo',()=>{
 // Before: "coke" listed six cakes and no cola.
 assert.equal(searchIndex(index,'coke',{limit:1})[0].food.name,'Carbonated, cola');
 assert.ok(!searchIndex(index,'coke',{limit:6}).some(r=>/^Cake/.test(r.food.name)));
 // Typos still work when no word matches exactly.
 assert.match(searchIndex(index,'chiken brest',{limit:1})[0].food.name,/^Chicken breast/);
 assert.match(searchIndex(index,'brocoli',{limit:1})[0].food.name,/^Broccoli/);
});

test('A skipped-records line reads correctly for one',()=>{
 // Before: "1 days that already have a weigh-in", "1 extra weigh-ins on the same day".
 assert.equal(one('days that already have a weigh-in'),'day that already has a weigh-in');
 assert.equal(one('extra weigh-ins on the same day (the first of the day is kept)'),'extra weigh-in on the same day (the first of the day is kept)');
 assert.equal(one('weigh-ins outside 25–400 kg'),'weigh-in outside 25–400 kg');
 assert.equal(one('calorie entries on days you already logged in Kinetic'),'calorie entry on a day you already logged in Kinetic');
 assert.equal(one('workouts already in your journal'),'workout already in your journal');
});

test('Bar charts keep the first and last bars inside the plot',()=>{
 const svg=chart([{date:'2026-12-01',value:1800},{date:'2026-12-04',value:1500},{date:'2026-12-07',value:900}],{unit:'ml',bars:true});
 const xs=[...svg.matchAll(/<rect class="bar[^"]*" x="([\d.]+)"[^>]* width="([\d.]+)"/g)].map(m=>[Number(m[1]),Number(m[2])]);
 const left=Number(svg.match(/<line[^>]*x1="([\d.]+)"/)?.[1]??52),right=640-20;
 assert.equal(xs.length,3);
 assert.ok(xs[0][0]>=left-0.01,`first bar starts at ${xs[0][0]}, plot at ${left}`);
 assert.ok(xs[2][0]+xs[2][1]<=right+0.01,`last bar ends at ${xs[2][0]+xs[2][1]}, plot at ${right}`);
});
