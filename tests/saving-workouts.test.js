// What is kept, flagged and prefilled when a workout is saved or started.
import test from 'node:test';
import {completedSession,itemFor,untickedEdited,needsWeight} from '../dist/training.js';
import assert from 'node:assert/strict';
import {lastSets} from '../dist/science.js';
import {validateDraft} from '../dist/validation.js';
import {exerciseById,exercises} from '../dist/data.js';
import {pendingSchedule} from '../dist/workouts.js';

const set=overrides=>({id:'set',reps:7,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true,...overrides});

const session=(date,sets,targetReps=5)=>({id:date,name:'Regression fixture',date,notes:'',restSeconds:120,exercises:[{id:'item',exerciseId:'bench-press',targetReps,notes:'',superset:'',sets}]});

test('Correcting a historical session preserves its duration and recorded start',()=>{const draft=session('2026-10-01',[set()]);draft.startedAt=1000;draft.durationMinutes=60;draft.editingId=draft.id;const saved=completedSession(draft,120000);assert.equal(saved.durationMinutes,60);assert.equal(saved.startedAt,1000);assert.equal(saved.editingId,undefined);delete draft.editingId;assert.equal(completedSession(draft,121000).durationMinutes,2)});

test('New workout items prefill loads from the most recent working sets only',()=>{
 const sessions=[session('2026-10-01',[set({id:'a',load:50})]),session('2026-10-05',[set({id:'w',load:20,warmup:true}),set({id:'b',load:60}),set({id:'c',load:62.5})])];
 const previous=lastSets(sessions,'bench-press');assert.equal(previous.date,'2026-10-05');assert.deepEqual(previous.sets.map(s=>s.load),[60,62.5]);
 const item=itemFor('bench-press',3,8,30,previous);assert.deepEqual(item.sets.map(s=>s.load),[60,62.5,62.5]);assert.ok(item.sets.every(s=>s.reps===8&&!s.done));
 assert.equal(lastSets(sessions,'plank'),null);assert.equal(itemFor('bench-press',1,8,30,null).sets[0].load,null);
 validateDraft({id:'draft',name:'Prefilled',date:'2026-10-08',restSeconds:120,notes:'',exercises:[item]},{editing:true});
});

const doneSet=(load,reps,o={})=>({id:Math.random().toString(36).slice(2),done:true,warmup:false,load,reps,rir:null,duration:0,distance:0,...o});

test('A workout left open for hours is saved without a made-up duration',()=>{
 const d=start=>({id:'d',name:'W',date:'2026-12-09',startedAt:start,notes:'',restSeconds:120,exercises:[{id:'i',exerciseId:'bench-press',targetReps:8,notes:'',superset:'',sets:[doneSet(80,8)]}]});
 const now=Date.parse('2026-12-10T08:00:00');
 assert.equal(completedSession(d(now-75*60000),now).durationMinutes,75);
 assert.equal(completedSession(d(now-14*3600000),now).durationMinutes,null,'finished the next morning: 14 h is not how long the workout took');
});

const heavySet=o=>({id:'s'+String(Math.random()).slice(2,10),reps:8,load:80,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:true,...o});

const draft=sets=>({id:'d',name:'Push',date:'2026-10-09',startedAt:0,notes:'',restSeconds:120,exercises:[{id:'i',exerciseId:'bench-press',targetReps:8,notes:'',superset:'',sets,suggest:{load:85,reps:8,note:'Step up'}}]});

test('editing a scheduled session keeps its link, and deleting it reopens that occurrence',()=>{
 const schedule=[{id:'first',date:'2026-10-09',routineId:'push'},{id:'second',date:'2026-10-16',routineId:'push'}];
 const d={...draft([heavySet()]),scheduleId:'first'};
 const logged=completedSession(d,60000);
 const edited=completedSession({...logged,editingId:logged.id,name:'Chest and shoulders'});
 assert.equal(edited.scheduleId,'first');
 assert.deepEqual(pendingSchedule({schedule,sessions:[edited]}),[schedule[1]]);
 assert.deepEqual(pendingSchedule({schedule,sessions:[],draft:d}),schedule);
});

test('Typed but unticked sets are counted so finishing can warn about them',()=>{
 const d=draft([heavySet(),heavySet({done:false,edited:true}),heavySet({done:false})]);
 assert.equal(untickedEdited(d),1,'only sets whose numbers were changed count, not untouched pre-filled ones');
});

test('Saved sessions keep no hidden step-up suggestion or editing marks',()=>{
 const saved=completedSession(draft([heavySet({edited:true}),heavySet({done:false,edited:true})]),60000);
 assert.equal(saved.exercises[0].suggest,undefined);
 assert.equal(saved.exercises[0].sets.length,1);
 assert.equal(saved.exercises[0].sets[0].edited,undefined);
});

test('A weighted exercise with no weight is flagged; bodyweight and timed ones are not',()=>{
 assert.ok(needsWeight(exerciseById('back-squat')??exercises.find(e=>e.equipment.includes('barbell')),{load:null}));
 assert.ok(!needsWeight(exerciseById('bench-press'),{load:60}));
 assert.ok(!needsWeight(exerciseById('push-up')??exercises.find(e=>e.equipment.join()==='bodyweight'&&e.tracking==='reps-load'),{load:null}));
 assert.ok(!needsWeight(exerciseById('plank'),{load:null}));
});
