// Year in review: the numbers behind each slide, the streak and record rules, and when the recap is offered.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {yearRecap,yearRecords,longestWeekStreak,recapYear,recapCard,recapButton,recapAction,buildSlides,summaryStats,comparison,cardSVG} from '../dist/recap.js';

const set=(load,reps,o={})=>({id:'s'+Math.random(),done:true,warmup:false,load,reps,rir:0,...o});
const session=(date,items,o={})=>({id:'w'+date,name:'W',date,exercises:items.map(([exerciseId,sets],i)=>({id:exerciseId+i,exerciseId,sets})),...o});
const sessions=[
 session('2025-12-29',[['bench-press',[set(80,5)]]],{durationMinutes:50}), // previous year: history only (same week as 2026-01-01)
 session('2026-01-01',[['bench-press',[set(80,5),set(60,10,{warmup:true})]]],{durationMinutes:45}), // ties the old best: not a record
 session('2026-01-06',[['bench-press',[set(82.5,5),set(82.5,5)]],['barbell-squat',[set(100,5)]]],{durationMinutes:60}), // bench record; squat first ever
 session('2026-01-13',[['barbell-squat',[set(110,5),set(70,5,{done:false})]],['plank',[{id:'p',done:true,warmup:false,duration:60}]]]), // squat record
 session('2026-02-17',[['bench-press',[set(80,8)]]]), // e1RM 101.3 > 96.25: a record by estimate
];
const state={...initialState(),sessions,weights:[{id:'a',date:'2026-01-01',kg:80},{id:'b',date:'2026-01-10',kg:79.5},{id:'c',date:'2026-02-20',kg:78}],cardio:[{id:'c1',date:'2026-03-01',type:'Running',duration:30,distance:5,intensity:'moderate'},{id:'c2',date:'2025-03-01',type:'Running',duration:30,distance:5,intensity:'moderate'}],calories:[{id:'k1',date:'2026-01-01',kcal:500,description:''},{id:'k2',date:'2026-01-01',kcal:600,description:''},{id:'k3',date:'2026-01-02',kcal:700,description:''}]};
const C={state,loadUnit:()=>'kg',weightUnit:()=>'kg',distUnit:()=>'km',displayLoad:v=>v,displayWeight:v=>v,displayDist:v=>v};

test('yearRecap counts only the chosen year',()=>{
 const r=yearRecap(state,2026);
 assert.equal(r.sessions,4);assert.equal(r.trainingDays,4);
 assert.equal(r.minutes,105);assert.equal(r.timedSessions,2);
 assert.equal(r.volume,400+825+500+550+640);
 assert.equal(r.hardSets,1+2+1+1+1+1);
 assert.deepEqual(r.cardio,{count:1,minutes:30,distance:5});
 assert.equal(r.calorieDays,2);
 assert.equal(r.favourite.exerciseId,'bench-press');assert.equal(r.favourite.sets,4);assert.equal(r.favourite.sessions,3);
 assert.equal(r.busiestMonth.name,'January');assert.equal(r.busiestMonth.sessions,3);
 assert.equal(r.favouriteWeekday.name,'Tuesday');
 assert.ok(r.muscles.length&&r.muscleLoad.chest>0);
});

test('Biggest gain compares the first session of the year with the best later one',()=>{
 const g=yearRecap(state,2026).gain;
 assert.equal(g.exerciseId,'barbell-squat');
 assert.ok(Math.abs(g.pct-10)<1e-9);
});

test('Records need earlier history and beat the best load or estimated max; one per exercise per workout',()=>{
 const rec=yearRecords(sessions,2026);
 assert.deepEqual(rec.map(x=>x.date+' '+x.exerciseId),['2026-01-06 bench-press','2026-01-13 barbell-squat','2026-02-17 bench-press']);
 assert.equal(yearRecords(sessions,2025).length,0);
});

test('Longest streak counts Monday-start weeks in a row',()=>{
 assert.deepEqual(longestWeekStreak(['2026-01-01','2026-01-06','2026-01-13','2026-02-17']),{weeks:3,from:'2025-12-29',to:'2026-01-18'});
 assert.equal(longestWeekStreak(['2026-03-02']).weeks,1);
 assert.equal(longestWeekStreak([]),null);
 // Sunday and the next Monday are different weeks.
 assert.equal(longestWeekStreak(['2026-03-08','2026-03-09']).weeks,2);
});

test('Missing data is skipped, not invented',()=>{
 const bare={...initialState(),sessions:[session('2026-05-05',[['plank',[{id:'p',done:true,warmup:false,duration:60}]]])]};
 const r=yearRecap(bare,2026);
 assert.equal(r.volume,0);assert.equal(r.minutes,0);assert.equal(r.gain,null);assert.equal(r.records,0);assert.equal(r.cardio,null);assert.equal(r.weight,null);assert.equal(r.favourite?.exerciseId,'plank');
 const keys=buildSlides(r,{...C,state:bare}).map(s=>s[0]);
 assert.ok(!keys.includes('volume')&&!keys.includes('gain')&&!keys.includes('records')&&!keys.includes('cardio')&&!keys.includes('body')&&!keys.includes('streak'));
 assert.equal(keys[0],'intro');assert.equal(keys.at(-1),'summary');
 const html=buildSlides(r,{...C,state:bare}).map(s=>s[2]).join('');
 assert.ok(!html.includes('NaN')&&!html.includes('undefined'));
});

test('Bodyweight change needs three weigh-ins over two weeks',()=>{
 const w=yearRecap(state,2026).weight;assert.ok(w&&w.change<0&&w.weighIns===3);
 assert.equal(yearRecap({...state,weights:state.weights.slice(0,2)},2026).weight,null);
});

test('Slides and the card use the chosen units',()=>{
 const lb={...C,loadUnit:()=>'lb',displayLoad:v=>v/0.45359237};
 const all=buildSlides(yearRecap(state,2026),lb).map(s=>s[2]).join('');
 assert.match(all,/lb/);
 const stats=summaryStats(yearRecap(state,2026),lb);assert.ok(stats.length<=6&&stats[1].value.endsWith('lb'));
 const svg=cardSVG(yearRecap(state,2026),lb);assert.match(svg,/^<svg xmlns/);assert.match(svg,/2026/);
});

test('Weight comparisons pick a sensible reference',()=>{
 assert.equal(comparison(500),null);
 assert.equal(comparison(4000).one,'grand piano');assert.equal(comparison(4000).count,10);
 assert.equal(comparison(60000).one,'car');
 assert.equal(comparison(500000).one,'Boeing 737');
});

test('Recap is offered on Today in December and January only, with at least 3 workouts',()=>{
 assert.equal(recapYear('2026-12-09'),2026);assert.equal(recapYear('2027-01-20'),2026);assert.equal(recapYear('2026-06-01'),null);
 assert.match(recapCard(C,'2026-12-01'),/open-recap:2026/);
 assert.match(recapCard(C,'2027-01-31'),/open-recap:2026/);
 assert.equal(recapCard(C,'2027-02-01'),'');
 assert.equal(recapCard(C,'2026-11-30'),'');
 assert.equal(recapCard({...C,state:{...state,sessions:sessions.slice(0,3)}},'2026-12-09'),'');
 assert.match(recapButton(C,'2026-06-01'),/Your 2026 so far/);
 assert.match(recapButton(C,'2026-12-09'),/Your 2026 recap/);
 assert.equal(recapButton(C,'2028-06-01'),'');
});

test('recapAction ignores actions it does not own',()=>{
 assert.equal(recapAction('start-workout','',C),false);
 assert.equal(recapAction('recap-go','1',C),false); // no recap open
});
