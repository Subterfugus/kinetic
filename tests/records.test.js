// 1.14: personal records, the workout summary, warm-up sets, weekly streaks and the training calendar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {setRecords,priorSets,liveRecord,sessionRecords,recordTimeline,describeRecord,shortRecord} from '../dist/records.js';
import {workoutSummary,previousOf,comparisonLine,summaryCardSVG,summaryAction} from '../dist/summary.js';
import {warmupPlan,workingLoad,addWarmups,canWarmUp} from '../dist/warmup.js';
import {weekStreaks,calendarDays,progressView} from '../dist/progress.js';
import {tourSteps} from '../dist/tour.js';

const set=(load,reps,o={})=>({id:Math.random().toString(36).slice(2),done:true,warmup:false,load,reps,rir:null,duration:0,distance:0,...o});
const session=(id,date,items,o={})=>({id,name:'Upper',date,startedAt:Date.parse(date),durationMinutes:50,exercises:items.map(([exerciseId,sets],i)=>({id:id+i,exerciseId,sets})),...o});
const C={loadUnit:()=>'kg',displayLoad:v=>v,prefs:{},state:{profile:{units:'metric'}}};

test('A set is a record only against earlier history, and the first time is a baseline',()=>{
 assert.deepEqual(setRecords('bench-press',set(100,5),[]),[]);
 const prior=[set(95,5),set(90,8)];
 assert.equal(setRecords('bench-press',set(100,3),prior)[0].kind,'load');
 assert.equal(setRecords('bench-press',set(100,3),prior)[0].previous,95);
 // Same weight, more reps: a rep record (the headline), and the estimated max is better too.
 const r=setRecords('bench-press',set(95,7),prior);assert.deepEqual(r.map(x=>x.kind),['reps','max']);assert.equal(r[0].previous,5);
 // Ties are not records; warm-ups never are.
 assert.deepEqual(setRecords('bench-press',set(95,5),prior),[]);
 assert.deepEqual(setRecords('bench-press',set(120,5,{warmup:true}),prior),[]);
 // Machines get weight and rep records but no estimated max.
 assert.deepEqual(setRecords('leg-press',set(150,10),[set(140,10)]).map(x=>x.kind),['load']);
 // Timed holds: longest time.
 assert.deepEqual(setRecords('plank',{done:true,warmup:false,duration:75},[{duration:60}]).map(x=>x.kind),['duration']);
 // Bodyweight reps with no load: most reps.
 assert.deepEqual(setRecords('push-up',set(null,21),[set(null,20)]).map(x=>x.kind),['reps']);
});

test('Live records compare with history and earlier sets in the workout, not later ones',()=>{
 const state={...initialState(),sessions:[session('a','2026-12-01',[['bench-press',[set(95,5)]]])]};
 const s1=set(100,5),s2=set(100,5);
 state.draft={id:'d',name:'W',date:'2026-12-09',startedAt:1,exercises:[{id:'x',exerciseId:'bench-press',sets:[s1,s2]}],notes:'',restSeconds:120};
 assert.equal(liveRecord(state,state.draft.exercises[0],s1).kind,'load');
 assert.equal(liveRecord(state,state.draft.exercises[0],s2),null,'a repeat of the record set is not another record');
 s2.done=false;assert.equal(liveRecord(state,state.draft.exercises[0],s2),null);
 // Nothing to beat on a new exercise.
 const fresh={id:'y',exerciseId:'deadlift',sets:[set(140,5)]};state.draft.exercises.push(fresh);
 assert.equal(liveRecord(state,fresh,fresh.sets[0]),null);
});

test('Workout records name the best before this workout and drop kinds only beaten within it',()=>{
 const old=session('a','2026-12-01',[['bench-press',[set(95,5)]]]),now=session('b','2026-12-08',[['bench-press',[set(97.5,5),set(100,4),set(100,5)]],['deadlift',[set(150,5)]]]);
 const r=sessionRecords([old,now],now);assert.equal(r.length,1,'first deadlift is a baseline');
 const load=r[0].kinds.find(k=>k.kind==='load');assert.equal(load.value,100);assert.equal(load.previous,95);
 assert.ok(!r[0].kinds.some(k=>k.kind==='reps'),'100 × 5 only beat 100 × 4 from the same workout');
 assert.match(describeRecord(load,C),/heaviest weight \(was 95\)/);assert.match(shortRecord(load,C),/100 kg × 4, heaviest yet/);
 const t=recordTimeline([now,old]);assert.equal(t.length,1);assert.equal(t[0].sessionId,'b');assert.deepEqual(t[0].kinds,['load','max']);
 assert.equal(priorSets([old,now],'bench-press',{before:now}).length,1);
});

test('A rep record at one weight survives a later improvement at a new weight',()=>{
 const old=session('a','2026-12-01',[['bench-press',[set(100,5)]]]),now=session('b','2026-12-08',[['bench-press',[set(100,6),set(110,5),set(110,7)]]]);
 const reps=sessionRecords([old,now],now)[0].kinds.find(k=>k.kind==='reps');
 assert.ok(reps,'100 × 6 is still a rep record');assert.equal(reps.value,6);assert.equal(reps.previous,5);
 assert.ok(recordTimeline([old,now])[0].kinds.includes('reps'));
});

test('Live records in a backdated workout ignore later workouts',()=>{
 const state={...initialState(),sessions:[session('a','2026-11-01',[['bench-press',[set(100,5)]]]),session('c','2026-12-01',[['bench-press',[set(110,5)]]])]};
 const s1=set(105,5);state.draft={id:'d',name:'W',date:'2026-11-15',startedAt:Date.parse('2026-11-15'),exercises:[{id:'x',exerciseId:'bench-press',sets:[s1]}],notes:'',restSeconds:120};
 assert.equal(liveRecord(state,state.draft.exercises[0],s1)?.kind,'load');
});

test('The summary adds up the workout and compares only like with like',()=>{
 const a=session('a','2026-12-01',[['bench-press',[set(90,5),set(90,5),set(40,8,{warmup:true})]],['overhead-press',[set(40,8)]]]);
 const b=session('b','2026-12-08',[['bench-press',[set(95,5),set(95,5)]],['overhead-press',[set(42.5,8)]]]);
 const s=workoutSummary([a,b],b);
 assert.equal(s.sets,3);assert.equal(s.volume,95*10+42.5*8);assert.equal(s.records.length,2);assert.equal(s.firstEver,false);
 assert.equal(previousOf([a,b],b).id,'a');assert.match(comparisonLine(s,C),/^\+\d+% weight lifted/);
 const c=session('c','2026-12-10',[['bench-press',[set(95,5)]]]);
 assert.equal(comparisonLine(workoutSummary([a,b,c],c),C),'','a shorter workout is not compared');
 assert.equal(workoutSummary([a],a).firstEver,true);
 const svg=summaryCardSVG(s,C);assert.match(svg,/^<svg/);assert.match(svg,/NEW RECORDS/);assert.match(svg,/Barbell bench press/);assert.ok(!/undefined|NaN/.test(svg));
 assert.equal(summaryAction('nope','',C),false);
});

test('Warm-ups ramp toward the working weight on loadable lifts only',()=>{
 const plan=warmupPlan('bench-press',90,{targetReps:6});
 assert.deepEqual(plan.map(p=>p.load),[20,35,55,72.5]);assert.equal(plan[0].reps,8);assert.ok(plan.every(p=>p.load<90));
 assert.deepEqual(warmupPlan('bench-press',40,{targetReps:8}).map(p=>p.load),[20,32.5],'light work: bar, then 80%');
 assert.deepEqual(warmupPlan('plank',50),[]);assert.deepEqual(warmupPlan('push-up',20),[]);
 assert.ok(warmupPlan('dumbbell-bench',30).every(p=>p.load%2===0),'dumbbells round to 2 kg');
 const item={exerciseId:'bench-press',targetReps:6,sets:[set(90,6,{done:false}),set(90,6,{done:false}),set(30,6,{done:false,warmup:true})]};
 assert.equal(workingLoad(item),90);assert.ok(canWarmUp(item));
 const n=addWarmups(item,C);assert.equal(n,4);assert.equal(item.sets.length,6,'an old unticked warm-up is replaced');assert.ok(item.sets.slice(0,4).every(s=>s.warmup&&!s.done));
 assert.throws(()=>addWarmups({exerciseId:'bench-press',sets:[set(null,6,{done:false})]},C),/weight/);
});

test('Weekly streaks keep going through the current week and count the longest run',()=>{
 assert.deepEqual(weekStreaks(['2026-12-01','2026-11-24','2026-11-17','2026-10-01'],'2026-12-09'),{current:3,longest:3,thisWeek:false});
 assert.equal(weekStreaks(['2026-12-08','2026-12-01'],'2026-12-09').current,2);
 assert.equal(weekStreaks(['2026-11-17'],'2026-12-09').current,0);
 assert.deepEqual(weekStreaks([],'2026-12-09'),{current:0,longest:0,thisWeek:false});
});

test('The calendar starts on a Monday and shades days by sets',()=>{
 const state={...initialState(),sessions:[session('a','2026-12-08',[['bench-press',[set(90,5),set(90,5)]]]),session('b','2026-12-02',[['bench-press',[set(90,5)]]])],cardio:[{id:'c',date:'2026-12-05',type:'Running',duration:30,distance:5,intensity:'moderate',hr:null,met:null,note:''}]};
 const {first,days}=calendarDays(state,'2026-12-09',4);
 assert.equal(first,'2026-11-16');assert.equal(new Date(first+'T12:00:00Z').getUTCDay(),1);assert.equal(days.length,28);
 const at=d=>days.find(x=>x.date===d);assert.equal(at('2026-12-08').level,4);assert.equal(at('2026-12-05').level,'c');assert.equal(at('2026-12-07').level,0);assert.ok(at('2026-12-10').future);
 const html=progressView({state,ui:{progressDays:0},loadUnit:()=>'kg',weightUnit:()=>'kg',displayLoad:v=>v,displayWeight:v=>v});
 assert.match(html,/Training calendar/);assert.match(html,/data-action="session:a"/);
});

test('The tour mentions records, warm-ups and the calendar',()=>{
 const text=JSON.stringify(tourSteps);
 assert.match(text,/record/i);assert.match(text,/warm-up/i);assert.match(text,/calendar/i);
});

// The fast timeline keeps running numbers instead of rescanning; this checks it against the plain definition:
// a kind counts when the set beats every earlier working set and also the earlier sets of its own workout.
test('the record timeline matches the plain definition on random journals',async()=>{
 const {heavyJournal}=await import('./perf/heavy-journal.js');const {workSets}=await import('../dist/science.js');const {bests}=await import('../dist/records.js');
 const reference=sessions=>{const order=[...sessions].sort((a,b)=>a.date.localeCompare(b.date)||(a.startedAt||0)-(b.startedAt||0)),history={},out=[];
  for(const s of order){const ids=[...new Set(s.exercises.map(e=>e.exerciseId))];for(const id of ids){const sets=s.exercises.filter(x=>x.exerciseId===id).flatMap(workSets);if(!sets.length)continue;const prior=history[id]||[],kinds=new Set();
   sets.forEach((set,i)=>{if(!prior.length)return;const h=setRecords(id,set,bests(prior)).map(r=>r.kind);for(const r of setRecords(id,set,bests([...prior,...sets.slice(0,i)])))if(h.includes(r.kind))kinds.add(r.kind)});
   if(kinds.size)out.push({date:s.date,sessionId:s.id,exerciseId:id,kinds:['load','assist','reps','max','duration'].filter(k=>kinds.has(k))});history[id]=[...prior,...sets]}}return out};
 const heavy=heavyJournal({years:0.5}).sessions;assert.deepEqual(recordTimeline(heavy),reference(heavy));
 let seed=7;const rnd=n=>{seed=(seed*1103515245+12345)%2147483648;return (seed>>>16)%n};
 const ids=['bench-press','bench-press','bench-press','plank','pull-up','assisted-pull-up-machine','not-an-exercise'];
 for(let j=0;j<2000;j++){const sessions=[];for(let k=0;k<1+rnd(8);k++)sessions.push({id:'s'+k,date:'2026-0'+(1+rnd(3))+'-1'+rnd(10),startedAt:rnd(5),exercises:Array.from({length:1+rnd(4)},(_,x)=>({id:'e'+x,exerciseId:ids[rnd(ids.length)],sets:Array.from({length:rnd(6)},()=>({id:'x',load:[0,40,40,60,62.5][rnd(5)],reps:rnd(4)?rnd(12):0,duration:[0,30,45][rnd(3)],rir:rnd(3)?rnd(4):null,warmup:!rnd(6),done:!!rnd(5)}))}))});
  assert.deepEqual(recordTimeline(sessions),reference(sessions),JSON.stringify(sessions))}
 // A heavier set earlier in the workout raises the bar for rep records at lighter weights.
 const set=(load,reps)=>({id:'x',load,reps,duration:0,rir:null,warmup:false,done:true}),pair=[{id:'a',date:'2026-01-01',exercises:[{id:'1',exerciseId:'bench-press',sets:[set(40,5)]}]},{id:'b',date:'2026-01-08',exercises:[{id:'1',exerciseId:'bench-press',sets:[set(60,8),set(40,6)]}]}];
 assert.deepEqual(recordTimeline(pair),reference(pair));assert.deepEqual(recordTimeline(pair)[0].kinds,['load','max']);
});

test('Machine-assisted pull-ups: less assistance is the record, more assistance never is',()=>{
 const id='assisted-pull-up-machine',prior=[set(30,8),set(40,12)];
 assert.deepEqual(setRecords(id,set(45,8),prior),[],'more assistance than ever is easier, not a heavier weight');
 const less=setRecords(id,set(25,6),prior);assert.deepEqual(less.map(r=>r.kind),['assist']);assert.equal(less[0].previous,30);
 assert.match(describeRecord({...less[0],set:set(25,6)},C),/least assistance \(was 30\)/);assert.match(shortRecord({...less[0],set:set(25,6)},C),/least assistance yet/);
 // More reps at 30 kg than ever at 30 kg or less: a rep record. The 12 reps at 40 kg had more help, so they don't count.
 const reps=setRecords(id,set(30,10),prior);assert.deepEqual(reps.map(r=>r.kind),['reps']);assert.equal(reps[0].previous,8);
 assert.match(describeRecord(reps[0],C),/most reps at this assistance \(was 8\)/);
 assert.deepEqual(setRecords(id,set(40,12),prior),[]);
 // No assistance at all is the least.
 assert.deepEqual(setRecords(id,set(0,3),prior).map(r=>r.kind),['assist']);
 const old={id:'a',date:'2026-12-01',startedAt:1,exercises:[{id:'x',exerciseId:id,sets:prior}]},now={id:'b',date:'2026-12-08',startedAt:2,exercises:[{id:'y',exerciseId:id,sets:[set(50,10),set(25,5),set(20,4)]}]};
 const best=sessionRecords([old,now],now)[0].kinds;assert.deepEqual(best.map(k=>k.kind),['assist']);assert.equal(best[0].value,20,'the least help in the workout is the one named');
 assert.deepEqual(recordTimeline([old,now])[0].kinds,['assist']);
});
