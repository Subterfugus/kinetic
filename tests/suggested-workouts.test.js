// Workouts suggested from the last week of training.
import test from 'node:test';
import {initialState} from '../dist/store.js';
import assert from 'node:assert/strict';
import {exerciseById} from '../dist/data.js';
import {FOCI,suggestWorkout} from '../dist/suggest.js';

test('Suggested workouts use available equipment, fit the focus and skip muscles still recovering',async()=>{
 const {suggestWorkout}=await import('../dist/suggest.js');
 const {available,isCompound}=await import('../dist/programs.js');
 const s=initialState(),today='2026-10-10';
 const w=suggestWorkout(s,{focus:'auto',today});
 assert.ok(w.items.length>=3&&w.items.length<=5,'beginner session length');
 for(const i of w.items){const e=exerciseById(i.exerciseId);assert.ok(available(e,s.profile.equipment));assert.ok(i.sets>=2&&i.sets<=3);assert.ok(i.why.length<=300)}
 const kinds=w.items.map(i=>isCompound(exerciseById(i.exerciseId)));assert.deepEqual(kinds,[...kinds].sort((a,b)=>b-a),'big lifts first');
 const pull=suggestWorkout(s,{focus:'pull',today});
 assert.ok(pull.items.every(i=>exerciseById(i.exerciseId).primary.some(g=>['lats','upper-back','rear-delts','biceps'].includes(g))));
 const done=n=>({id:'s'+n,reps:8,load:20,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true});
 s.sessions=[{id:'x',name:'Chest',date:'2026-10-09',notes:'',restSeconds:120,exercises:[{id:'i',exerciseId:'floor-press',targetReps:8,notes:'',superset:'',sets:[1,2,3].map(done)}]}];
 const after=suggestWorkout(s,{focus:'auto',today});
 assert.ok(after.skipped.includes('chest'));
 assert.ok(after.items.every(i=>!exerciseById(i.exerciseId).primary.includes('chest')),'chest trained yesterday is skipped');
 assert.equal(suggestWorkout(s,{focus:'push',today}).tired.includes('chest'),true);
});

const set=(load,reps,o={})=>({id:Math.random().toString(36).slice(2),done:true,warmup:false,load,reps,rir:null,duration:0,distance:0,...o});

test('Suggested workouts only use exercises counted in reps, never timed holds or carries shown as reps',()=>{
 const s=initialState();s.profile.equipment=['barbell','dumbbell','kettlebell','bench','rack','cable','machine','band','bodyweight','pullup'];
 // Yesterday trained everything but the core, so the core is what's left to suggest.
 const trained=['barbell-squat','leg-curl','bench-press','barbell-row','pull-up','overhead-press','romanian-deadlift','barbell-curl','triceps-pushdown','standing-calf-raise','lateral-raise','face-pull','hip-thrust'];
 const yesterday={id:'y',name:'Full',date:'2026-12-09',startedAt:1,notes:'',restSeconds:120,durationMinutes:60,exercises:trained.map((exerciseId,i)=>({id:'i'+i,exerciseId,targetReps:8,targetDuration:null,superset:'',notes:'',sets:[set(50,8),set(50,8),set(50,8)]}))};
 for(const sessions of [[],[yesterday]])for(const experience of ['beginner','intermediate','advanced'])for(const [focus] of FOCI)for(let shuffle=0;shuffle<6;shuffle++){
  s.profile.experience=experience;s.sessions=sessions;
  for(const i of suggestWorkout(s,{focus,today:'2026-12-10',shuffle}).items)assert.equal(exerciseById(i.exerciseId).tracking,'reps-load',`${focus} ${shuffle}: ${i.exerciseId} is suggested as ${i.reps.join('–')} reps`);
 }
});
