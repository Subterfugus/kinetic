// Fixes from the 1.17 code review: MyFitnessPal sodium/potassium with thousands separators, recipe edits keeping their
// creation date, importer lookups that ignore Object.prototype names, and the offline-files fingerprint in sw.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseText,rankExercises} from '../dist/importers.js';
import {saveRecipe} from '../dist/recipes.js';
import {initialState} from '../dist/store.js';

test('MyFitnessPal sodium and potassium written as "1,210" are read as 1210 mg, not 1.21',()=>{
 const csv='Date,Meal,Calories,Fat (g),Carbohydrates (g),Protein (g),Sodium (mg),Potassium\n2024-02-01,Lunch,650,20,70,40,"1,210","2,045"\n';
 const p=parseText(csv,{});assert.equal(p.kind,'mfp');assert.equal(p.entries[0].sodium,1210);assert.equal(p.entries[0].potassium,2045);
});

test('editing a recipe keeps the date it was first saved',()=>{
 const s=initialState(),r={name:'Oats',servings:1,ingredients:[{name:'Oats',grams:80,kcal:300}]};
 const a=saveRecipe(s,r);s.recipes[0]={...a,date:'2024-01-05'};
 const b=saveRecipe(s,{...r,servings:2},a.id);assert.equal(b.date,'2024-01-05');
});

test('exercise names that are Object.prototype keys match nothing instead of throwing',()=>{
 for(const name of ['constructor','toString','__proto__','hasOwnProperty'])assert.deepEqual(rankExercises(name),[],name);
});

test('the offline-files fingerprint matches, so CACHE was bumped for the current files',()=>{
 assert.match(fs.readFileSync(new URL('../dist/sw.js',import.meta.url),'utf8'),/^\/\/ Offline files: kinetic-shell-v\d+ [0-9a-f]{16}$/m);
 assert.doesNotThrow(()=>execFileSync(process.execPath,[fileURLToPath(new URL('./check-assets.js',import.meta.url))],{stdio:'pipe'}));
});

test('a recipe logs an extended nutrient only when every ingredient recorded it',async()=>{
 const {recipeToEntry}=await import('../dist/recipes.js');
 const partial={name:'Rice and beans',servings:1,ingredients:[{name:'Rice',kcal:200,sodium:10},{name:'Beans',kcal:150}]};
 assert.equal('sodium' in recipeToEntry(partial),false);
 const full={...partial,ingredients:[{name:'Rice',kcal:200,sodium:10},{name:'Beans',kcal:150,sodium:300}]};
 assert.equal(recipeToEntry(full).sodium,310);
});
