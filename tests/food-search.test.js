// Food search: tokens, plurals, synonyms and typos; ranking on the real database; portions and scaling; the lazy loader; online search parsing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalize,stem,tokens,queryTokens,editDistance,wordMatch,nameScore,buildIndex,loadFoods,searchIndex,searchAll,baseName,portionUnits,scaleFood,amountText,foodEntry,productsFromSearch,searchOnline,OZ,splitAmount} from '../dist/foods-db.js';
import {initialState} from '../dist/store.js';

const data=JSON.parse(fs.readFileSync(new URL('../dist/assets/foods.json',import.meta.url),'utf8')),index=buildIndex(data);
const top=(q,n=1)=>searchIndex(index,q,{limit:n}).map(r=>r.food.name);

test('Names and queries normalize the same way: case, accents, punctuation and plurals',()=>{
 assert.equal(normalize('Crème Brûlée, 2%-fat!'),'creme brulee 2 fat');
 for(const [w,s] of [['berries','berry'],['tomatoes','tomato'],['peaches','peach'],['eggs','egg'],['oats','oat'],['glass','glass'],['hummus','hummus'],['fries','fry'],['rice','rice'],['gas','gas']])assert.equal(stem(w),s,w);
 assert.deepEqual(tokens('Bananas, raw'),['banana','raw']);
 // Joining words are dropped unless they are the whole query.
 assert.deepEqual(queryTokens('rice and beans').map(a=>a[0]),['rice','bean']);
 assert.deepEqual(queryTokens('and').map(a=>a[0]),['and']);
});

test('Synonyms work both ways for spellings, one way for words with two meanings',()=>{
 assert.ok(queryTokens('yoghurt')[0].includes('yogurt'));assert.ok(queryTokens('yogurt')[0].includes('yoghurt'));
 assert.ok(queryTokens('courgettes')[0].includes('zucchini'));assert.ok(queryTokens('prawns')[0].includes('shrimp'));
 assert.ok(queryTokens('crisps')[0].includes('chip'));assert.ok(!queryTokens('chips')[0].includes('crisp'));
});

test('Edit distance counts swaps as one edit and stops early',()=>{
 assert.equal(editDistance('chiken','chicken'),1);assert.equal(editDistance('brocoli','broccoli'),1);assert.equal(editDistance('aple','pale'),1);assert.equal(editDistance('abcd','badc'),2);assert.equal(editDistance('teh','the'),1);
 assert.equal(editDistance('apple','banana',2),3);
 assert.equal(wordMatch(['chicken'],'chicken'),1);assert.equal(wordMatch(['chick'],'chicken',true),.8);assert.equal(wordMatch(['chiken'],'chicken'),.6);assert.equal(wordMatch(['cat'],'chicken'),0);
 // A short word never matches by typo: "egg" must not match "eel".
 assert.equal(wordMatch(['egg'],'eel'),0);
});

test('Name scores favour the first part of the name and shorter names, and need every query word',()=>{
 const q=queryTokens('coffee');
 assert.ok(nameScore(q,'Coffee')>nameScore(q,'Coffee creamer'));
 assert.ok(nameScore(q,'Coffee, brewed')>nameScore(q,'Ice cream, coffee'));
 assert.equal(nameScore(queryTokens('coffee milk'),'Coffee'),0);
 assert.ok(nameScore(queryTokens('chicken'),'Chicken, roasted')>nameScore(queryTokens('chicken'),'Chicken, meatless'));
});

test('The database answers common searches, typos, plurals and synonyms sensibly',()=>{
 assert.match(top('olive oil')[0],/^Olive oil/);
 assert.match(top('chiken brest')[0],/^Chicken breast/);
 assert.match(top('bananas')[0],/^Banana/);
 assert.match(top('yoghurt')[0],/^Yogurt/);
 assert.match(top('greek yogurt')[0],/Greek/);
 assert.match(top('brocoli')[0],/^Broccoli/);
 assert.match(top('peanut butter')[0],/^Peanut butter/);
 assert.ok(top('chicken burrito',3).some(n=>/burrito/i.test(n)&&/chicken/i.test(n)));
 assert.ok(top('courgette',3).some(n=>/zucchini/i.test(n)));
 assert.ok(top('coffee',3).includes('Coffee'));
 assert.ok(!/meatless/i.test(top('chicken')[0]));
 assert.deepEqual(searchIndex(index,'xqzv'),[]);assert.deepEqual(searchIndex(index,''),[]);
});

test('Recently logged database foods rank first among the database',()=>{
 const plain=searchIndex(index,'rice',{limit:20}),pick=plain[10].food,boosted=searchIndex(index,'rice',{limit:20,boost:new Set([pick.key])});
 assert.equal(boosted[0].food,pick);
});

test('Search stays fast on the whole database',()=>{
 const t=performance.now();const fresh=buildIndex(data);const build=performance.now()-t;
 const queries=['c','ch','chi','chic','chick','chicke','chicken','chicken b','chicken br','chicken breast','spagetti bolognese','yoghurt','a','apple pie'];
 const s=performance.now();for(const q of queries)searchIndex(fresh,q);const each=(performance.now()-s)/queries.length;
 assert.ok(build<500,`building the index took ${build.toFixed(0)} ms`);assert.ok(each<60,`a search took ${each.toFixed(1)} ms on average`);
});

test('searchAll puts recipes and My foods first, then distinct recent entries, then the database',()=>{
 const state={recipes:[{id:'r1',date:'2026-01-01',name:'Chicken chili',servings:4,cooked:null,ingredients:[{name:'Chicken',kcal:800}]}],foods:[{id:'f1',date:'2026-01-01',name:'Chicken wrap',kcal:450}],
  calories:[{id:'c1',date:'2026-02-01',description:'Chicken soup · 1 cup (240 g)',kcal:120},{id:'c2',date:'2026-02-02',description:'Chicken soup · 1 cup (240 g)',kcal:120},{id:'c3',date:'2026-02-03',description:'Chicken wrap',kcal:450},{id:'c4',date:'2026-02-04',description:'Toast',kcal:90}]};
 const r=searchAll(state,index,'chicken');
 assert.deepEqual(r.mine.map(x=>x.type),['recipe','food']);
 // The saved food's own entries are not repeated under Recent; the soup is listed once.
 assert.deepEqual(r.recent.map(x=>x.entry.id),['c2']);
 assert.ok(r.db.length>0&&r.db.every(x=>x.type==='usda'));
 assert.equal(baseName('Chicken soup · 1 cup (240 g)'),'chicken soup');assert.equal(baseName('Chili × 2'),'chili');
 // Without the database (not loaded yet) the journal's own matches still show.
 assert.deepEqual(searchAll(state,null,'wrap').db,[]);assert.equal(searchAll(state,null,'wrap').mine.length,1);
});

test('Portions come first, then grams and ounces in the order the units setting prefers',()=>{
 const food={name:'Oats',kcal:379,protein:13.2,carbs:67.7,fat:6.5,fiber:10.1,portions:[{label:'1 cup',grams:80}]};
 assert.deepEqual(portionUnits(food,'metric').map(u=>u.label),['1 cup','g','oz']);
 assert.deepEqual(portionUnits(food,'imperial').map(u=>u.label),['1 cup','oz','g']);
 assert.deepEqual(scaleFood(food,80),{kcal:303,protein:10.6,carbs:54.2,fat:5.2,fiber:8.1});
 const {entry,grams}=foodEntry(food,{label:'1 cup',grams:80},2);
 assert.equal(grams,160);assert.deepEqual(entry,{description:'Oats · 2 × 1 cup (160 g)',kcal:606,protein:21.1,carbs:108.3,fat:10.4,fiber:16.2});
 assert.equal(foodEntry(food,{label:'oz',grams:OZ,weight:true},4).entry.description,'Oats · 4 oz');
 assert.equal(amountText({label:'g',grams:1,weight:true},150),'150 g');
 // An unknown macro stays unknown rather than becoming 0.
 assert.equal('fiber' in foodEntry({...food,fiber:null},{label:'g',grams:1,weight:true},100).entry,false);
 assert.throws(()=>foodEntry(food,{label:'g',grams:1},0),/above 0/);assert.throws(()=>foodEntry(food,{label:'g',grams:1},30000),/20 kg/);
});

test('The database loads once, and a failed load can be tried again',async()=>{
 let calls=0;const ok=async()=>{calls++;return {ok:true,json:async()=>({foods:[['Apple, raw',52,0.3,13.8,0.2,2.4,2,1]]})}};
 const failing=async()=>{calls++;throw TypeError('offline')};
 await assert.rejects(loadFoods(failing),/could not be loaded/);
 const [a,b]=await Promise.all([loadFoods(ok),loadFoods(ok)]);
 assert.equal(a,b);assert.equal(calls,2);assert.equal(a.foods[0].name,'Apple, raw');
 assert.throws(()=>buildIndex({nope:1}),/damaged/);
});

test('Online search sends only the typed words and keeps the barcode checks',async()=>{
 let url='';const products={products:[{product_name:'Granola',brands:'Acme, Other',nutriments:{'energy-kcal_100g':450,proteins_100g:10,carbohydrates_100g:60,fat_100g:18},serving_quantity:45},{product_name:'No energy',nutriments:{}},{product_name:'Broken',nutriments:{'energy-kcal_100g':1200,proteins_100g:1,carbohydrates_100g:1,fat_100g:1}}]};
 const list=await searchOnline('  oat granola ',async u=>{url=u;return {ok:true,json:async()=>products}});
 assert.match(url,/^https:\/\/world\.openfoodfacts\.org\/cgi\/search\.pl\?search_terms=oat%20granola&/);
 assert.deepEqual(list.map(p=>p.name),['Granola','Broken']);assert.equal(list[0].brand,'Acme');assert.equal(list[0].serving,45);
 assert.match(list[1].warnings[0],/impossible/);
 assert.deepEqual(productsFromSearch(null),[]);
 await assert.rejects(searchOnline('a',async()=>({})),/two letters/);
 await assert.rejects(searchOnline('oats',async()=>({ok:false,status:503})),/error \(503\)/);
 await assert.rejects(searchOnline('oats',async()=>{const e=Error('t');e.name='TimeoutError';throw e}),/did not answer/);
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
