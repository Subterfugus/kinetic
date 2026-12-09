// Program target and exercise search fixes from the 1.15.11 bug hunt.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTarget,buildProgram} from '../dist/programs.js';
import {searchExercises,exercises} from '../dist/data.js';

const set=(i,load,reps,rir)=>({id:'s'+i,reps,load,duration:0,distance:0,rpe:null,rir,warmup:false,done:true});
const session=(date,load,repsList,rir,program)=>({id:'x'+date,name:'F',date,notes:'',restSeconds:120,...(program?{program}:{}),exercises:[{id:'i'+date,exerciseId:'bench-press',targetReps:6,notes:'',superset:'',sets:repsList.map((r,i)=>set(i,load,r,rir))}]});

test('a recovery-week session does not set back the next normal target',()=>{
 const slot=buildProgram('fb3',{experience:'intermediate',equipment:['bodyweight','barbell','bench','rack','dumbbell','cable','machine','pullup']}).days[0].items.find(i=>i.exerciseId==='bench-press');
 // Before the recovery week: every set at the top of the 6-10 range, so the load goes up.
 const before=[session('2026-11-20',100,[10,10,10],2)];
 const t1=nextTarget(slot,before);
 assert.equal(t1.reason,'progress');
 // The recovery week itself, done exactly as instructed: half the sets at the usual load, reps at the bottom, well short of failure.
 const deloadT=nextTarget(slot,before,{deload:true});
 const after=[...before,session('2026-11-27',deloadT.load,Array(deloadT.sets).fill(deloadT.reps),3,{templateId:'fb3',day:0,week:4,deload:true})];
 const t2=nextTarget(slot,after);
 assert.equal(t2.load,t1.load,'the first session after the recovery week should resume from the pre-deload target');
});

test('searching "shoulder press" ranks exercises named shoulder press first',()=>{
 const top=searchExercises(exercises,'shoulder press').slice(0,2).map(e=>e.id);
 assert.ok(top.includes('dumbbell-shoulder-press'),top.join());
});
