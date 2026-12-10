// Scientific and numerical correctness audit (after 1.15.11). Each test failed on the code before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {exerciseById} from '../dist/data.js';
import {substitutes,isCompound,buildProgram,defaultReps,preferredReps} from '../dist/programs.js';
import {project} from '../dist/goals.js';
import {progressView,weekStreaks,calendarDays,bins} from '../dist/progress.js';
import {longestWeekStreak,yearRecap} from '../dist/recap.js';
import {addDays,dayNumber,within} from '../dist/science.js';

const ALL=['barbell','dumbbell','kettlebell','cable','machine','band','bench','rack','pullup','step'];

test('a face pull is swapped for rear-delt work, not a row, and the band face pull is an accessory',()=>{
 for(const eq of [['dumbbell','bench'],['bodyweight']]){const best=substitutes(exerciseById('face-pull'),eq)[0].exercise;assert.ok(best.primary[0]==='rear-delts'&&!/row/.test(best.id),eq.join()+': '+best.id)}
 assert.equal(substitutes(exerciseById('face-pull'),['band'])[0].exercise.id,'band-face-pull');
 assert.equal(isCompound(exerciseById('face-pull')),false);assert.equal(isCompound(exerciseById('band-face-pull')),false);
 // An accessory gets accessory reps for a higher-rep preference, like the cable face pull.
 assert.deepEqual(preferredReps(exerciseById('band-face-pull'),[12,20],'lower'),[8,12]);assert.deepEqual(defaultReps(exerciseById('face-pull')),[10,15]);
 // Upper B (upper/lower, 4 days) at home: the face pull slot becomes a rear-delt exercise, and no extra row is added.
 const b=buildProgram('ul4',{experience:'intermediate',equipment:['dumbbell','bench','pullup'],goal:'muscle-growth'}),swap=b.days[2].changes.find(c=>c.from==='face-pull');
 assert.ok(swap?.to&&exerciseById(swap.to).primary.includes('rear-delts')&&exerciseById(swap.to).pattern!=='horizontal-pull',JSON.stringify(swap));
 // With every piece of equipment the programs are unchanged.
 assert.ok(buildProgram('ppl6',{experience:'advanced',equipment:ALL,goal:'muscle-growth'}).days.every(d=>!d.changes.length));
});

test('the steady goal pace needs four points over three weeks in the last 12 weeks, as documented',()=>{
 const at=(date,value)=>({date,value});
 // Plenty of old history, then three sessions in three days: no steady pace from three days of data.
 const old=[at('2026-01-01',100),at('2026-01-10',101),at('2026-01-20',102),at('2026-02-01',103)],recent=[at('2026-07-01',104),at('2026-07-02',106),at('2026-07-03',109)];
 assert.equal(project([...old,...recent],140,'2026-07-03'),null);
 // Four recent points over three weeks are enough.
 const ok=project([...old,at('2026-06-10',103.5),...recent],140,'2026-07-03');assert.ok(ok&&ok.weeksSteady>0);
});

test('the Progress weekly-set band matches the Plan band for each experience level',()=>{
 const C=exp=>{const state={...initialState(),sessions:[{id:'s',name:'W',date:'2026-09-01',exercises:[{id:'b',exerciseId:'bench-press',sets:[{id:'x',done:true,warmup:false,load:60,reps:8,rir:2}]}]}]};state.profile={...state.profile,experience:exp};return {state,ui:{progressDays:0},loadUnit:()=>'kg',weightUnit:()=>'kg',displayLoad:v=>v,displayWeight:v=>v}};
 for(const [exp,band] of [["beginner","6–10 sets"],["intermediate","10–16 sets"],["advanced","12–20 sets"]])assert.ok(progressView(C(exp)).includes(band),exp);
});

test('the Progress note states the 10-rep rule for estimated maxes correctly',()=>{
 const state={...initialState(),sessions:[{id:'s',name:'W',date:'2026-09-01',exercises:[{id:'b',exerciseId:'bench-press',sets:[{id:'x',done:true,warmup:false,load:60,reps:8,rir:2}]}]}]};
 const html=progressView({state,ui:{progressDays:0},loadUnit:()=>'kg',weightUnit:()=>'kg',displayLoad:v=>v,displayWeight:v=>v});
 // 8 reps with 4 in reserve still has an estimate (counted as 10), so "including those left" was wrong.
 assert.ok(!html.includes("including those left")&&html.includes("more than 10 reps are not used"));
});

// A guard rather than a fix: every date helper works on UTC noon, so the answers must not depend on the device's time zone.
test('date maths gives the same answers in every time zone, across DST, leap days and year ends',()=>{
 const zones=['UTC','America/New_York','Australia/Lord_Howe','Pacific/Apia','Pacific/Kiritimati','Europe/London'],had='TZ' in process.env,old=process.env.TZ;
 const run=()=>JSON.stringify({add:[['2024-02-28',1],['2024-02-29',1],['2023-02-28',1],['2026-12-31',1],['2026-03-08',1],['2026-11-01',-1],['2026-10-04',1],['2011-12-29',1],['2027-01-01',-7]].map(([d,n])=>addDays(d,n)),span:dayNumber('2027-01-01')-dayNumber('2026-12-25'),within:within('2026-03-02','2026-03-08',7),
  streak:weekStreaks(['2026-12-21','2026-12-28','2027-01-04'],'2027-01-05'),longest:longestWeekStreak(['2025-12-29','2026-01-05','2026-01-12']),bins:bins('2026-01-01','2027-03-01').list.slice(0,2),first:calendarDays({sessions:[],cardio:[]},'2026-03-08',2).first,
  recap:(r=>[r.favouriteWeekday?.name,r.streak])(yearRecap({sessions:['2026-01-01','2026-01-05','2026-12-31'].map((date,i)=>({id:'s'+i,name:'W',date,exercises:[]})),weights:[],cardio:[],calories:[]},2026))});
 let results;try{results=zones.map(z=>{process.env.TZ=z;return run()})}finally{if(had)process.env.TZ=old;else delete process.env.TZ}
 for(const r of results)assert.equal(r,results[0]);
 const v=JSON.parse(results[0]);
 assert.deepEqual(v.add,['2024-02-29','2024-03-01','2023-03-01','2027-01-01','2026-03-09','2026-10-31','2026-10-05','2011-12-30','2026-12-25']);
 assert.equal(v.span,7);assert.equal(v.within,true);assert.deepEqual(v.streak,{current:3,longest:3,thisWeek:true});assert.deepEqual(v.longest,{weeks:3,from:'2025-12-29',to:'2026-01-18'});assert.equal(v.first,'2026-02-23');
 assert.deepEqual(v.recap[1],{weeks:2,from:'2026-01-01',to:'2026-01-11'});
});
