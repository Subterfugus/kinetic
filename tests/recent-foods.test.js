// Repeating a food: Log again and Search → Recent read one list, newest first, with each food's newest entry (and its meal).
import test from 'node:test';
import assert from 'node:assert/strict';
import {recentEntries} from '../dist/nutrition.js';
import {searchAll} from '../dist/foods-db.js';

const s={foods:[],recipes:[],calories:[
 {id:'a',date:'2026-12-10',kcal:300,description:'Oats',meal:'breakfast'},
 {id:'b',date:'2026-12-11',kcal:310,description:'oats',meal:'breakfast'},
 {id:'c',date:'2026-12-11',kcal:500,description:'Soup',meal:'lunch'},
 {id:'d',date:'2026-12-11',kcal:350,description:'Oats',meal:'snack'},
 {id:'e',date:'2026-12-11',kcal:90,description:''}]};

test('newest first, also within a day, one per food',()=>{
 assert.deepEqual(recentEntries(s).map(x=>x.id),['d','c']);
});

test('search finds the same entry, with its meal',()=>{
 assert.deepEqual(searchAll(s,null,'oats').recent.map(x=>[x.entry.id,x.entry.meal]),[['d','snack']]);
});
