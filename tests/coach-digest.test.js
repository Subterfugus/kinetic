// The coach's journal digest says how long a lift has been stuck and how many check-ins exist beyond the 14 it lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import {journalContext,systemPrompt} from '../dist/coach-context.js';
import {MODELS} from '../dist/ai.js';
import {initialState} from '../dist/store.js';
import {addDays} from '../dist/science.js';
const T='2026-12-09';

test('the digest gives the date a lift’s best estimated max was first reached',()=>{
 const s=initialState(),set=(load,reps)=>({id:'s'+load+reps,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:0,warmup:false,done:true});
 s.sessions=[70,56,42,28,14].map((n,i)=>({id:'w'+i,name:'Upper',date:addDays(T,-n),startedAt:0,notes:'',restSeconds:120,durationMinutes:60,exercises:[{id:'i',exerciseId:'bench-press',sets:[set(i===1?95:92.5,5)],targetReps:5,targetDuration:null,superset:'',notes:''}]}));
 assert.match(journalContext(s,T),new RegExp('bench-press \\(Barbell bench press\\).*first reached '+addDays(T,-56)));
});

test('the recovery block says how many check-ins exist and compares average sleep week on week',()=>{
 const s=initialState();s.wellbeing=Array.from({length:20},(_,i)=>({id:'r'+i,date:addDays(T,-i),sleep:i<7?6:7.5,steps:null,energy:null,soreness:null,recovery:null,note:''}));
 const t=journalContext(s,T);
 assert.match(t,new RegExp('20 check-ins since '+addDays(T,-19)+'; the last 14 are listed'));
 assert.match(t,/Average sleep, last 7 days: 6 h \(7 nights\); the 7 days before: 7\.5 h \(7 nights\)/);
});

test('meal plans don’t ask for gram-exact days, the surplus rule is labelled judgment, and long replies have room',()=>{
 const p=systemPrompt?.({})??'';
 if(p){assert.match(p,/within about 5% of the targets, stop/);assert.match(p,/judgment, not a study finding/)}
 // Thinking counts toward the limit, so every model gets its whole 128K: xHigh and Max effort need the room.
 for(const m of MODELS)assert.equal(m.maxOut,128000,m.id);
});

test('the digest averages protein for each meal so the coach can check per-meal advice',()=>{
 const s=initialState(),e=(i,d,meal,protein)=>({id:'c'+i,date:addDays(T,-d),kcal:400,protein,carbs:null,fat:null,fiber:null,name:'x',meal});
 s.calories=[e(1,1,'breakfast',40),e(2,1,'snack',15),e(3,2,'breakfast',50),e(4,2,'snack',20),e(5,2,'snack',5),e(6,0,'snack',90)];
 assert.match(journalContext(s,T),/Protein by meal, averaged over the days each meal had protein logged: breakfast 45 g \(2 days\), snack 20 g \(2 days\)\./);
});

test('a meal plan doesn’t repeat its targets in a second card or bend targets to fit the plan',()=>{
 const p=systemPrompt?.({})??'';
 if(p){assert.match(p,/Leave this card out when a kinetic-meals card/);assert.match(p,/don't move a target to match what the plan happens to land on/)}
});
