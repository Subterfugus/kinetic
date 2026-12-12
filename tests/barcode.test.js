import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanBarcode,productFromOFF,scaleProduct,lookupBarcode} from '../dist/barcode.js';

const off=(nutriments,extra={})=>({status:1,product:{product_name:'Rolled oats',brands:'Mill Co, Other',quantity:'500 g',serving_size:'40 g',serving_quantity:40,nutriments,...extra}});
const oats={'energy-kcal_100g':372,proteins_100g:13.5,carbohydrates_100g:58.7,fat_100g:7,fiber_100g:10.1};

test('barcodes: GS1 check digit for 12-14 digits, spaces and dashes ignored, 8 digits accepted as UPC-E or EAN-8',()=>{
 assert.equal(cleanBarcode('4006381333931'),'4006381333931');
 assert.equal(cleanBarcode('4006381333932'),null);
 assert.equal(cleanBarcode('0 36000 29145-2'),'036000291452');
 assert.equal(cleanBarcode('036000291453'),null);
 assert.equal(cleanBarcode('96385074'),'96385074');
 for(const bad of ['','abc','12345','123456789012345',null,undefined])assert.equal(cleanBarcode(bad),null);
});

test('Open Food Facts product: per-100 g values, first brand, serving size, no warnings for a label that adds up',()=>{
 const p=productFromOFF(off(oats));
 assert.equal(p.name,'Rolled oats');assert.equal(p.brand,'Mill Co');assert.equal(p.unit,'g');assert.equal(p.serving,40);
 assert.deepEqual(p.per100,{kcal:372,protein:13.5,carbs:58.7,fat:7,fiber:10.1});
 assert.deepEqual(p.warnings,[]);
 assert.deepEqual(scaleProduct(p,40),{kcal:149,protein:5.4,carbs:23.5,fat:2.8,fiber:4});
});

test('kJ-only labels convert at 4.184 kJ per kcal; strings with commas parse; drinks are per 100 ml',()=>{
 const p=productFromOFF(off({'energy-kj_100g':'180',proteins_100g:'0',carbohydrates_100g:'10,6',fat_100g:0},{product_name:'Cola',quantity:'330 ml',serving_size:'330 ml',serving_quantity:330}));
 assert.equal(Math.round(p.per100.kcal),43);assert.equal(p.per100.carbs,10.6);assert.equal(p.unit,'ml');
 assert.equal(scaleProduct(p,330).kcal,142);
});

test('missing or impossible values are reported instead of guessed',()=>{
 assert.match(productFromOFF({status:0}).error,/Not found/);
 assert.match(productFromOFF(off({proteins_100g:5})).error,/no calorie values/);
 assert.match(productFromOFF(off({'energy-kcal_100g':1200,proteins_100g:5,carbohydrates_100g:5,fat_100g:5})).warnings[0],/impossible/);
 assert.match(productFromOFF(off({'energy-kcal_100g':100,proteins_100g:20,carbohydrates_100g:30,fat_100g:10})).warnings[0],/add up to about 290 kcal/);
 assert.match(productFromOFF(off({'energy-kcal_100g':50})).warnings.at(-1),/No protein/);
 const negative=productFromOFF(off({'energy-kcal_100g':372,proteins_100g:-3,carbohydrates_100g:58.7,fat_100g:7}));
 assert.equal(negative.per100.protein,null);
});

test('lookup: builds the request, maps 404 to not found, and turns network failures into plain messages',async()=>{
 let url='';
 const p=await lookupBarcode('4006381333931',async u=>{url=u;return {ok:true,status:200,json:async()=>off(oats)}});
 assert.match(url,/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/4006381333931\.json\?fields=/);
 assert.equal(p.name,'Rolled oats');
 assert.match((await lookupBarcode('4006381333931',async()=>({ok:false,status:404}))).error,/Not found/);
 await assert.rejects(lookupBarcode('4006381333931',async()=>({ok:false,status:503})),/error \(503\)/);
 await assert.rejects(lookupBarcode('4006381333931',async()=>{throw new TypeError('Failed to fetch')}),/Could not reach/);
});

test('label checks: US labels with fiber inside carbs and drinks with alcohol are not flagged',()=>{
 // Hershey's cocoa (US label): carbs 60 already include fiber 40.
 assert.deepEqual(productFromOFF(off({'energy-kcal_100g':333,proteins_100g:20,carbohydrates_100g:60,fat_100g:10,fiber_100g:40})).warnings,[]);
 // Beer: 5% vol alcohol carries most of the energy.
 const beer=productFromOFF(off({'energy-kcal_100g':42,proteins_100g:0,carbohydrates_100g:3.2,fat_100g:0,alcohol_100g:5},{quantity:'330 ml',serving_size:'330 ml'}));
 assert.deepEqual(beer.warnings,[]);assert.equal(beer.unit,'ml');
});

const off2=nutriments=>({status:1,product:{product_name:'Bar',quantity:'50 g',nutriments}});

test('Open Food Facts: an empty nutrient value is missing, not zero',()=>{
 const p=productFromOFF(off2({'energy-kcal_100g':250,proteins_100g:'',carbohydrates_100g:' ',fat_100g:'',fiber_100g:''}));
 assert.deepEqual(p.per100,{kcal:250,protein:null,carbs:null,fat:null,fiber:null});
 assert.deepEqual(p.warnings,['No protein value on this entry.']);
});

test('Open Food Facts: a kcal value of 0 next to a positive kJ value uses the kJ value',()=>{
 const p=productFromOFF(off2({'energy-kcal_100g':0,'energy-kj_100g':1569,proteins_100g:10,carbohydrates_100g:60,fat_100g:10}));
 assert.equal(Math.round(p.per100.kcal),375);
 assert.deepEqual(p.warnings,[]);
 // Water and diet drinks: 0 in both is still 0.
 assert.equal(productFromOFF(off2({'energy-kcal_100g':0,'energy-kj_100g':0})).per100.kcal,0);
});

test('Open Food Facts: a label near 0 kcal whose macros add up to a lot is flagged',()=>{
 const p=productFromOFF(off2({'energy-kcal_100g':0,proteins_100g:10,carbohydrates_100g:60,fat_100g:10}));
 assert.match(p.warnings.join(' '),/add up to about 370 kcal per 100 g, not 0/);
 // A low-energy food with a small gap (vegetables, fiber counted in carbs) is not.
 assert.deepEqual(productFromOFF(off2({'energy-kcal_100g':34,proteins_100g:2.8,carbohydrates_100g:6.6,fat_100g:0.4})).warnings,[]);
});

test('Open Food Facts: calories given only per serving, with no serving weight, are not called missing',()=>{
 const p=productFromOFF({status:1,product:{product_name:'Bar',serving_size:'1 bar',nutriments:{'energy-kcal_serving':210,proteins_serving:20}}});
 assert.equal(p.error,'Bar lists calories only per serving on Open Food Facts (210 kcal for 1 bar), without the serving’s weight, so the amount can’t be scaled. Enter the values from the label.');
 const kj=productFromOFF({status:1,product:{product_name:'Bar',nutriments:{'energy-kj_serving':836.8}}});
 assert.match(kj.error,/\(200 kcal a serving\)/);
 assert.match(productFromOFF({status:1,product:{product_name:'Bar',nutriments:{}}}).error,/has no calorie values/);
});
