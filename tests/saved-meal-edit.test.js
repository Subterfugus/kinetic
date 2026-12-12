// Resizing a food in a saved meal scales its figures and the amount in its name.
import test from 'node:test';
import assert from 'node:assert/strict';
import {resizeItem} from '../dist/meals.js';

test('a count, a weight and a plain name',()=>{
 assert.deepEqual(resizeItem({description:'Eggs × 2',kcal:156,protein:12},1.5),{description:'Eggs × 3',kcal:234,protein:18});
 assert.deepEqual(resizeItem({description:'Oats · 40 g',kcal:150,sodium:10},2),{description:'Oats · 80 g',kcal:300,sodium:20});
 assert.deepEqual(resizeItem({description:'Soup',kcal:200},1),{description:'Soup',kcal:200});
 assert.throws(()=>resizeItem({description:'Soup',kcal:200},0));
});
