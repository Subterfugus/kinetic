// Fixes from the nutrition and body bug hunt (after 1.15.11). Each test fails on the code before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {saveFood,foodToEntry,entryToFood} from '../dist/nutrition.js';
import {productFromOFF} from '../dist/barcode.js';

const off=nutriments=>({status:1,product:{product_name:'Bar',quantity:'50 g',nutriments}});

test('saving an entry back to My foods keeps the food’s serving',()=>{
 const s=initialState();
 const oats=saveFood(s,{name:'Oats',kcal:150,protein:5,serving:'40 g'});
 saveFood(s,entryToFood({...foodToEntry(oats,'2026-12-01'),kcal:160}));
 assert.deepEqual(s.foods.map(f=>[f.name,f.kcal,f.serving]),[['Oats',160,'40 g']]);
 // The food dialog can still clear it on purpose.
 saveFood(s,{name:'Oats',kcal:160,serving:''},oats.id);
 assert.equal(s.foods[0].serving,undefined);
});

test('Open Food Facts: an empty nutrient value is missing, not zero',()=>{
 const p=productFromOFF(off({'energy-kcal_100g':250,proteins_100g:'',carbohydrates_100g:' ',fat_100g:'',fiber_100g:''}));
 assert.deepEqual(p.per100,{kcal:250,protein:null,carbs:null,fat:null,fiber:null});
 assert.deepEqual(p.warnings,['No protein value on this entry.']);
});

test('Open Food Facts: a kcal value of 0 next to a positive kJ value uses the kJ value',()=>{
 const p=productFromOFF(off({'energy-kcal_100g':0,'energy-kj_100g':1569,proteins_100g:10,carbohydrates_100g:60,fat_100g:10}));
 assert.equal(Math.round(p.per100.kcal),375);
 assert.deepEqual(p.warnings,[]);
 // Water and diet drinks: 0 in both is still 0.
 assert.equal(productFromOFF(off({'energy-kcal_100g':0,'energy-kj_100g':0})).per100.kcal,0);
});

test('Open Food Facts: a label near 0 kcal whose macros add up to a lot is flagged',()=>{
 const p=productFromOFF(off({'energy-kcal_100g':0,proteins_100g:10,carbohydrates_100g:60,fat_100g:10}));
 assert.match(p.warnings.join(' '),/add up to about 370 kcal per 100 g, not 0/);
 // A low-energy food with a small gap (vegetables, fiber counted in carbs) is not.
 assert.deepEqual(productFromOFF(off({'energy-kcal_100g':34,proteins_100g:2.8,carbohydrates_100g:6.6,fat_100g:0.4})).warnings,[]);
});

test('Open Food Facts: calories given only per serving, with no serving weight, are not called missing',()=>{
 const p=productFromOFF({status:1,product:{product_name:'Bar',serving_size:'1 bar',nutriments:{'energy-kcal_serving':210,proteins_serving:20}}});
 assert.equal(p.error,'Bar lists calories only per serving on Open Food Facts (210 kcal for 1 bar), without the serving’s weight, so the amount can’t be scaled. Enter the values from the label.');
 const kj=productFromOFF({status:1,product:{product_name:'Bar',nutriments:{'energy-kj_serving':836.8}}});
 assert.match(kj.error,/\(200 kcal a serving\)/);
 assert.match(productFromOFF({status:1,product:{product_name:'Bar',nutriments:{}}}).error,/has no calorie values/);
});
