// Effort-aware double progression and progression for saved routines.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTarget,EASY,sameLoad,buildProgram} from '../dist/programs.js';
import {performance,progression} from '../dist/science.js';

const set=(i,reps,load,rir)=>({id:'s'+i,reps,load,duration:0,distance:0,rpe:null,rir,warmup:false,done:true});
const session=(date,exerciseId,load,reps,rir=null)=>({id:date,name:'x',date,notes:'',restSeconds:120,exercises:[{id:'i'+date,exerciseId,notes:'',superset:'',sets:reps.map((r,i)=>set(i,r,load,rir))}]});
const slot={exerciseId:'dumbbell-bench',sets:3,reps:[8,12],rir:2,rest:150,main:false};

test('Plain double progression is unchanged when effort is not logged',()=>{
 assert.equal(nextTarget(slot,[session('2026-10-01','dumbbell-bench',30,[12,12,12])]).load,32);
 const t=nextTarget(slot,[session('2026-10-01','dumbbell-bench',30,[10,9,9])]);assert.equal(t.load,30);assert.equal(t.reps,10);
});

test('Sets with lots left in reserve progress faster',()=>{
 const t=nextTarget(slot,[session('2026-10-01','dumbbell-bench',30,[9,9,9],2+EASY)]);assert.equal(t.reps,11);assert.match(t.note,/reps in reserve/);
 const big=nextTarget(slot,[session('2026-10-01','dumbbell-bench',50,[12,12,12],6)]);assert.equal(big.load,54,'two steps when that is still a modest jump');
 const small=nextTarget(slot,[session('2026-10-01','dumbbell-bench',30,[12,12,12],6)]);assert.equal(small.load,32,'one step when two would be over 10%');
 const hard=nextTarget(slot,[session('2026-10-01','dumbbell-bench',50,[12,12,12],1)]);assert.equal(hard.load,52);
});

test('A short session with reps to spare is not counted toward a load reset',()=>{
 const easy=[session('2026-09-28','dumbbell-bench',30,[7,6,6],5),session('2026-10-01','dumbbell-bench',30,[7,6,6],5)];
 assert.equal(nextTarget(slot,easy).reason,'repeat');
 const hard=[session('2026-09-28','dumbbell-bench',30,[7,6,6],0),session('2026-10-01','dumbbell-bench',30,[7,6,6],0)];
 assert.equal(nextTarget(slot,hard).reason,'reset');
});

test('Saved routines step up load once every set reaches the target',()=>{

 const one={exerciseId:'dumbbell-bench',sets:3,reps:[10,10],rir:2};
 assert.equal(nextTarget(one,[session('2026-10-01','dumbbell-bench',30,[10,10,10])]).load,32);
 assert.equal(nextTarget(one,[session('2026-10-01','dumbbell-bench',30,[10,9,9])]).load,30);
});

test('Step-ups are offered, not applied: a held-back item starts at last time and keeps the target as a suggestion',async()=>{
 const {holdBack,change,lastTime}=await import('../dist/steps.js');
 const sessions=[session('2026-10-01','dumbbell-bench',30,[12,12,11])];
 assert.deepEqual(lastTime(sessions,'dumbbell-bench'),{load:30,reps:11});
 assert.equal(change({load:30,reps:10},{load:30,reps:10}),null);
 const item={id:'a',exerciseId:'dumbbell-bench',targetLoad:32,targetReps:8,why:'Add load',sets:[{reps:8,load:32,done:false},{reps:8,load:32,done:false}]};
 holdBack({state:{sessions}},item);
 assert.deepEqual(item.suggest,{load:32,reps:8,note:'Add load'});
 assert.equal(item.targetLoad,30);assert.ok(item.sets.every(s=>s.load===30&&s.reps===11));
 assert.match(nextTarget({...slot,reps:[10,10]},[session('2026-10-01','dumbbell-bench',30,[10,10,10])]).note,/aim for 10\./);
});

test('A workout cut short does not trigger a load increase',()=>{
 const t=nextTarget(slot,[session('2026-10-01','dumbbell-bench',30,[12])]);assert.equal(t.load,30);assert.equal(t.reason,'build');assert.match(t.note,/1 of 3 sets/);
 assert.equal(nextTarget({...slot,sets:1},[session('2026-10-01','dumbbell-bench',30,[12])]).load,32);
});

test('a fixed-rep routine on light dumbbells builds reps toward the big jump instead of stalling',()=>{
 const set=(i,load,reps)=>({id:'s'+i,reps,load,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true});
 for(const [ex,load,reps,done,aim] of [['lateral-raise',8,12,12,13],['lateral-raise',8,12,13,14],['dumbbell-curl',10,10,10,11]]){
  const sessions=[{id:'a',date:'2026-12-01',name:'R',exercises:[{id:'i',exerciseId:ex,sets:[0,1,2].map(i=>set(i,load,done))}]}];
  const t=nextTarget({exerciseId:ex,sets:3,reps:[reps,reps],rir:2},sessions,{units:'metric'});
  assert.equal(t.reason,'build');assert.equal(t.reps,reps,'capped for a program range');assert.equal(t.aim,aim,ex+' '+done);
 }
});

const LB=.45359237;

const effortSet=o=>({id:'s',reps:8,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true,...o});

const effortSession=(date,exerciseId,sets)=>({id:'w'+date.replaceAll('-',''),name:'Fixture',date,notes:'',restSeconds:120,exercises:[{id:'i'+date.replaceAll('-',''),exerciseId,targetReps:8,notes:'',superset:'',sets}]});

const reps=(date,exerciseId,load,list)=>effortSession(date,exerciseId,list.map((r,i)=>effortSet({id:'s'+i,reps:r,load})));

test('Load step-ups are added to the load lifted, not snapped to a grid from zero',()=>{
 const squat={exerciseId:'barbell-squat',sets:3,reps:[6,10],rir:2};
 for(const lb of [135,225]){
  const t=nextTarget(squat,[reps('2026-10-01','barbell-squat',lb*LB,[12,12,12])],{units:'imperial'});
  assert.equal(t.reason,'progress');assert.ok(Math.abs(t.load/LB-(lb+10))<1e-6,lb+' lb should go to '+(lb+10)+', got '+t.load/LB);
 }
 const metric=nextTarget(squat,[reps('2026-10-01','barbell-squat',62.5,[12,12,12])]);
 assert.equal(metric.load,67.5);
});

test('A reset never suggests 0 kg or a heavier load',()=>{
 const raise={exerciseId:'lateral-raise',sets:3,reps:[10,15],rir:2},hist=load=>[reps('2026-10-01','lateral-raise',load,[8,8,8]),reps('2026-10-04','lateral-raise',load,[8,8,7])];
 for(const load of [2,1,4,10]){const t=nextTarget(raise,hist(load));assert.ok(t.load>0&&t.load<=load,load+' kg gave '+t.load)}
});

test('Loads that differ by a pound-conversion rounding error count as the same load',()=>{
 assert.ok(sameLoad(100*LB,45.35923700000001));assert.ok(!sameLoad(60,62.5));assert.ok(!sameLoad(null,0));
 const bench={exerciseId:'bench-press',sets:3,reps:[6,10],rir:2},load=100*LB;
 const mixed=effortSession('2026-10-01','bench-press',[effortSet({id:'a',reps:10,load}),effortSet({id:'b',reps:10,load:load+1e-12}),effortSet({id:'c',reps:10,load:load-1e-12})]);
 assert.equal(nextTarget(bench,[mixed],{units:'imperial'}).reason,'progress');
});

const benchSet=(i,load,reps,rir)=>({id:'s'+i,reps,load,duration:0,distance:0,rpe:null,rir,warmup:false,done:true});

const benchDay=(date,load,repsList,rir,program)=>({id:'x'+date,name:'F',date,notes:'',restSeconds:120,...(program?{program}:{}),exercises:[{id:'i'+date,exerciseId:'bench-press',targetReps:6,notes:'',superset:'',sets:repsList.map((r,i)=>benchSet(i,load,r,rir))}]});

test('a recovery-week session does not set back the next normal target',()=>{
 const slot=buildProgram('fb3',{experience:'intermediate',equipment:['bodyweight','barbell','bench','rack','dumbbell','cable','machine','pullup']}).days[0].items.find(i=>i.exerciseId==='bench-press');
 // Before the recovery week: every set at the top of the 6-10 range, so the load goes up.
 const before=[benchDay('2026-11-20',100,[10,10,10],2)];
 const t1=nextTarget(slot,before);
 assert.equal(t1.reason,'progress');
 // The recovery week itself, done exactly as instructed: half the sets at the usual load, reps at the bottom, well short of failure.
 const deloadT=nextTarget(slot,before,{deload:true});
 const after=[...before,benchDay('2026-11-27',deloadT.load,Array(deloadT.sets).fill(deloadT.reps),3,{templateId:'fb3',day:0,week:4,deload:true})];
 const t2=nextTarget(slot,after);
 assert.equal(t2.load,t1.load,'the first session after the recovery week should resume from the pre-deload target');
});

const bareSet=overrides=>({id:'set',reps:7,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true,...overrides});

const bareSession=(date,sets,targetReps=5)=>({id:date,name:'Regression fixture',date,notes:'',restSeconds:120,exercises:[{id:'item',exerciseId:'bench-press',targetReps,notes:'',superset:'',sets}]});

test('Missing loads and warm-up-only sessions cannot fabricate performance points',()=>{
 assert.deepEqual(performance([bareSession('2026-10-01',[bareSet({warmup:true})])],'bench-press'),[]);
 const h=performance([bareSession('2026-10-01',[bareSet({load:null})])],'bench-press');assert.equal(h[0].load,null);assert.equal(h[0].volume,null);assert.equal(h[0].e1rm,null);
 assert.equal(performance([bareSession('2026-10-01',[bareSet({load:0})])],'bench-press')[0].load,0);
});

test('Progression respects consistent saved targets and rejects changed targets',()=>{
 const sessions=[bareSession('2026-10-01',[bareSet({id:'a'}),bareSet({id:'b'})]),bareSession('2026-10-04',[bareSet({id:'c'}),bareSet({id:'d'})])];
 const p=progression(sessions,'bench-press');assert.equal(p.ready,true);assert.equal(p.target,5);assert.ok(Math.abs(p.load-61.5)<1e-8);
 sessions[1].exercises[0].targetReps=10;assert.equal(progression(sessions,'bench-press').ready,false);
});
