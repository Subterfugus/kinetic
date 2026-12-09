// Fixes from the December 2026 science audit: calorie floors, the underweight guard, protein for higher BMIs,
// the 10-rep cap on estimated maxes, photo-estimate ranges and the goal warning below BMI 18.5.
import test from 'node:test';
import assert from 'node:assert/strict';
import {calorieGoal,e1rm,hrBands} from '../dist/science.js';
import {macroSuggestion} from '../dist/nutrition.js';
import {paceCheck} from '../dist/goals.js';
import {parseCard} from '../dist/coach-blocks.js';
import {initialState} from '../dist/store.js';
const journal=profile=>{const s=initialState();Object.assign(s.profile,profile);return s};

test('an automatic deficit never goes under 1,200 kcal (1,500 for a male body) unless maintenance is lower',()=>{
 const woman=calorieGoal(journal({age:60,height:155,sex:'female',weight:50,activity:1.2,goal:'fat-loss'}));
 assert.equal(woman.value,1200);assert.match(woman.label,/minimum without medical supervision/);
 const man=calorieGoal(journal({age:70,height:165,sex:'male',weight:60,activity:1.2,goal:'fat-loss'}));
 assert.equal(man.value,1500);
 // Maintenance itself under 1,200: the target is maintenance, never a surplus for a fat-loss goal.
 const small=calorieGoal(journal({age:75,height:150,sex:'female',weight:45,activity:1.2,goal:'fat-loss'}));
 assert.equal(small.value,Math.round(small.maintenance/10)*10);assert.ok(small.value<1200);assert.match(small.label,/no deficit/);
 // Ordinary cases are unchanged.
 assert.equal(calorieGoal(journal({age:30,height:180,sex:'male',weight:80,activity:1.4,goal:'fat-loss'})).value,1990);
});

test('no deficit is set with a BMI under 18.5, but a surplus still is',()=>{
 const g=calorieGoal(journal({age:25,height:170,sex:'female',weight:50,activity:1.4,goal:'fat-loss'}));
 assert.equal(g.value,Math.round(g.maintenance/10)*10);assert.match(g.label,/BMI under 18\.5/);
 assert.equal(calorieGoal(journal({age:25,height:170,sex:'female',weight:50,activity:1.4,goal:'recomposition'})).delta,g.delta);
 assert.ok(calorieGoal(journal({age:25,height:170,sex:'female',weight:50,activity:1.4,goal:'muscle-growth'})).delta>0);
});

test('protein uses the weight at BMI 25 when BMI is over 30',()=>{
 const s=macroSuggestion({goal:'maintenance',height:170},120,2500);
 assert.equal(s.protein,Math.round(25*1.7*1.7*1.6));assert.match(s.why.protein,/reference weight \(72 kg/);
 assert.equal(macroSuggestion({goal:'fat-loss',height:170},120,2000).protein,Math.round(25*1.7*1.7*2));
 assert.equal(macroSuggestion({goal:'maintenance',height:180},80,2500).protein,128);
 assert.equal(macroSuggestion({goal:'maintenance'},120,2500).protein,192);
});

test('estimated maxes stop past 10 reps, and reserve counts only up to 10 in total',()=>{
 assert.ok(e1rm(100,10,0)>0);assert.equal(e1rm(100,11,0),null);
 // 10 reps at 2 in reserve, a common RIR-logged set, keeps an estimate (as 10 reps).
 assert.equal(e1rm(100,10,2),e1rm(100,10,0));assert.equal(e1rm(100,8,3),e1rm(100,10,0));assert.ok(e1rm(100,8,2)>e1rm(100,8,0));
});

test('a photo estimate shows at least 35% below to 50% above unless confidence is high',()=>{
 const f=o=>parseCard({type:'food',raw:JSON.stringify({name:'Bowl',kcal:800,...o})}).data;
 assert.deepEqual([f({low:700,high:900,confidence:'medium'}).low,f({low:700,high:900,confidence:'medium'}).high],[520,1200]);
 assert.deepEqual([f({confidence:'low'}).low,f({confidence:'low'}).high],[520,1200]);
 assert.deepEqual([f({low:300,high:1500,confidence:'low'}).low,f({low:300,high:1500,confidence:'low'}).high],[300,1500]);
 assert.deepEqual([f({low:760,high:840,confidence:'high'}).low,f({low:760,high:840,confidence:'high'}).high],[760,840]);
});

test('a weight-loss goal below BMI 18.5 is flagged, with or without a deadline',()=>{
 const p=paceCheck({type:'weight',target:52},60,{height:175},'2026-01-12');
 assert.equal(p.level,'fast');assert.match(p.message,/BMI of 18\.5/);
 assert.equal(paceCheck({type:'weight',target:60},70,{height:175},'2026-01-12'),null);
 assert.equal(paceCheck({type:'weight',target:52},60,{},'2026-01-12'),null);
});

test('heart-rate bands say when the age is past the formula’s data',()=>{
 assert.doesNotMatch(hrBands(60).method,/less certain/);assert.match(hrBands(85).method,/less certain past 81/);
});

test('protein by meal adds each meal’s logged protein in meal order, and the reference weight applies over BMI 30',async()=>{
 const {proteinByMeal,referenceWeight}=await import('../dist/nutrition.js');
 const d='2026-12-09',e=(meal,protein,date=d)=>({id:meal+protein,date,kcal:300,protein,meal,description:''});
 const s={calories:[e('dinner',40),e('breakfast',20),e('dinner',15),e('snack',null),e('lunch',30,'2026-12-08'),{...e('',25),meal:undefined}]};
 assert.deepEqual(proteinByMeal(s,d),[{meal:'breakfast',protein:20},{meal:'dinner',protein:55}]);
 assert.equal(referenceWeight({height:170},120),25*1.7*1.7);assert.equal(referenceWeight({height:180},80),null);assert.equal(referenceWeight({},120),null);
});
