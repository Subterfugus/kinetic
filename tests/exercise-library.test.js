// The exercise list and its substitutes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {exercises,groups,exerciseById} from '../dist/data.js';
import {substitutes,programs,buildProgram} from '../dist/programs.js';
import {initialState} from '../dist/store.js';

test('The library is larger and every strength exercise is tagged with real muscle groups for the map',()=>{
 assert.ok(exercises.length>=190,'only '+exercises.length+' exercises');
 for(const e of exercises.filter(e=>e.category==='strength')){
  assert.ok(e.primary.length,e.id+' has no primary muscle');
  for(const g of [...e.primary,...e.secondary,...e.stabilizers])assert.ok(groups.some(x=>x.id===g),e.id+': '+g);
  assert.ok(!e.primary.some(g=>e.secondary.includes(g)),e.id+' lists a muscle as both primary and secondary');
 }
});

const ex=id=>exerciseById(id);

test('No shoulder press machine: dumbbells alone give a dumbbell overhead press as the closest match',()=>{
 const top=substitutes(ex('machine-shoulder-press'),['bodyweight','dumbbell'])[0];
 assert.equal(top.exercise.id,'standing-dumbbell-press');assert.equal(top.tier,'Closest match');
});

test('Each common home setup has a same-movement option for the main gym lifts',()=>{
 const setups={dumbbells:['bodyweight','dumbbell'],kettlebell:['bodyweight','kettlebell'],bands:['bodyweight','band'],cableMachines:['bodyweight','cable','machine']};
 const lifts=['barbell-squat','romanian-deadlift','bench-press','overhead-press','barbell-row','leg-extension','leg-curl','triceps-pushdown','dumbbell-curl','hip-adduction','hip-abduction'];
 for(const [name,eq]of Object.entries(setups))for(const id of lifts){
  const s=substitutes(ex(id),eq);assert.ok(s.length,name+': nothing for '+id);
  assert.ok(s[0].exercise.primary.some(g=>ex(id).primary.includes(g)),name+': '+id+' → '+s[0].exercise.id);
 }
});

const profile=(o={})=>({...initialState().profile,experience:'intermediate',...o});

test('Programs still build with nothing uncovered on a dumbbell-and-bench home setup',()=>{
 for(const p of programs){const b=buildProgram(p.id,profile({equipment:['bodyweight','dumbbell','bench','pullup']}));for(const d of b.days)assert.deepEqual(d.uncovered,[],p.id+'/'+d.name)}
});
