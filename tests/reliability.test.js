import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initialState} from '../dist/store.js';
import {validateState,validateDraft,repairState} from '../dist/validation.js';
import {nextTarget,sameLoad} from '../dist/programs.js';
import {createVault,encryptState,decryptState,decryptWithVault} from '../dist/vault.js';

const LB=.45359237;
const set=o=>({id:'s',reps:8,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true,...o});
const session=(date,exerciseId,sets)=>({id:'w'+date.replaceAll('-',''),name:'Fixture',date,notes:'',restSeconds:120,exercises:[{id:'i'+date.replaceAll('-',''),exerciseId,targetReps:8,notes:'',superset:'',sets}]});
const reps=(date,exerciseId,load,list)=>session(date,exerciseId,list.map((r,i)=>set({id:'s'+i,reps:r,load})));
const draft=o=>({id:'d1',name:'Workout',date:'2026-10-01',startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i1',exerciseId:'bench-press',notes:'',superset:'',targetReps:8,sets:[set({done:false})]}],...o});

test('repairState keeps every readable record and names what it leaves out',()=>{
 const s=initialState();
 s.weights=[{id:'a',date:'2026-01-01',kg:80},{id:'b',date:'2026-01-01',kg:81},{id:'c',date:'2026-01-02',kg:9999},{id:'d',date:'2026-01-03',kg:79}];
 s.calories=[{id:'x',date:'2026-01-01',kcal:500,description:'Lunch'},{id:'y',date:'not-a-date',kcal:1,description:''}];
 s.routines=[{id:'r1',name:'Empty',restSeconds:60,exercises:[]}];s.schedule=[{id:'s1',date:'2026-01-01',routineId:'r1'}];
 s.profile.age=5;s.fromNewerVersion=[1];s.draft={id:'broken'};
 assert.throws(()=>validateState(s));
 const {state,dropped,kept}=repairState(s);
 assert.deepEqual(state.weights.map(w=>w.id),['a','d'],'one weigh-in per date, and out-of-range readings left out');
 assert.deepEqual(state.calories.map(c=>c.id),['x']);
 assert.equal(state.schedule.length,0,'a schedule entry whose routine was left out goes too');
 assert.equal(state.profile.age,null,'an invalid setting falls back to its default');
 assert.equal(state.draft,null);
 assert.equal(kept,3);
 assert.ok(dropped.some(d=>d.includes('fromNewerVersion')));
 assert.ok(dropped.includes('2 weigh-in records'));
 assert.doesNotThrow(()=>validateState(state));
});

test('repairState leaves a valid journal unchanged',()=>{
 const s=initialState();s.weights=[{id:'a',date:'2026-01-01',kg:80}];s.sessions=[reps('2026-10-01','bench-press',60,[8,8])];
 const {state,dropped}=repairState(structuredClone(s));
 assert.deepEqual(dropped,[]);assert.deepEqual(state,validateState(s));
});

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
 const mixed=session('2026-10-01','bench-press',[set({id:'a',reps:10,load}),set({id:'b',reps:10,load:load+1e-12}),set({id:'c',reps:10,load:load-1e-12})]);
 assert.equal(nextTarget(bench,[mixed],{units:'imperial'}).reason,'progress');
});

test('Draft target fields must be numbers, and the edit marker a record id',()=>{
 assert.doesNotThrow(()=>validateDraft(draft(),{editing:true}));
 assert.throws(()=>validateDraft(draft({exercises:[{...draft().exercises[0],targetReps:'<img src=x onerror=alert(1)>'}]}),{editing:true}));
 assert.throws(()=>validateDraft(draft({exercises:[{...draft().exercises[0],targetDuration:'30"><script>'}]}),{editing:true}));
 assert.throws(()=>validateDraft(draft({editingId:'../bad id'}),{editing:true}));
 assert.throws(()=>validateDraft(draft({startedAt:'yesterday'}),{editing:true}));
});

test('An RPE/RIR mismatch on a set that was never ticked does not block finishing',()=>{
 const d=draft({exercises:[{...draft().exercises[0],sets:[set({id:'a'}),set({id:'b',done:false,rpe:9,rir:4})]}]});
 assert.doesNotThrow(()=>validateDraft(d));
 const ticked=draft({exercises:[{...draft().exercises[0],sets:[set({id:'a',rpe:9,rir:4})]}]});
 assert.throws(()=>validateDraft(ticked),/effort and the reps left don’t match/);
});

test('A large encrypted journal decrypts, and another tab can read it with the same key',async()=>{
 const vault=await createVault('correct horse battery'),s=initialState();
 s.photos=[{id:'p',date:'2026-01-01',caption:'',pose:'',data:'data:image/jpeg;base64,'+Buffer.alloc(3_000_000,7).toString('base64')}];
 const env=await encryptState(s,vault);
 const {state}=await decryptState(env,'correct horse battery');
 assert.equal(state.photos[0].data,s.photos[0].data);
 assert.deepEqual(await decryptWithVault(env,vault),state);
 const other=await createVault('correct horse battery');
 assert.equal(await decryptWithVault(env,other),null,'a different salt (passphrase changed elsewhere) is reported, not guessed');
});

test('The Android plugin keeps backups out of the saved activity state',()=>{
 const java=fs.readFileSync(new URL('../android/app/src/main/java/io/github/subterfugus/kinetic/KineticNativePlugin.java',import.meta.url),'utf8');
 assert.match(java,/protected Bundle saveInstanceState\(\)\s*\{\s*return null;/);
 assert.match(java,/catch \(Throwable e\)/);
});

test('routines may carry workout notes up to 1000 characters',()=>{
 const s=initialState(),r=notes=>({id:'r1',name:'Push',notes,restSeconds:90,exercises:[{exerciseId:'bench-press',sets:3,reps:8}]});
 s.routines=[r('Warm up the shoulders first')];
 assert.equal(validateState(s).routines[0].notes,'Warm up the shoulders first');
 s.routines=[r('x'.repeat(1001))];
 assert.throws(()=>validateState(s),/Routine notes/);
 s.routines=[r(42)];
 assert.throws(()=>validateState(s));
});

test('repair keeps an old journal’s target weight and calorie mode, and reports a profile it can’t read',()=>{
 const old={version:1,profile:{...initialState().profile,targetWeight:70,calorieTarget:1800,hrmax:300},weights:[{id:'w',date:'2026-01-01',kg:80}],calories:[]};
 for(const k of ['calorieMode','calorieModeChecked','goalWeightMoved'])delete old.profile[k];
 const {state,dropped}=repairState(old);
 assert.deepEqual(dropped,['1 profile setting']);
 assert.equal(state.profile.hrmax,null);
 assert.equal(state.profile.goalWeightMoved,false,'the target weight still moves to a goal');
 assert.equal(state.profile.calorieMode,'manual','a custom 1800 kcal target stays manual');
 assert.equal(state.profile.calorieTarget,1800);
 assert.deepEqual(repairState({version:1,profile:'oops'}).dropped,['the profile settings']);
 assert.deepEqual(repairState({version:1,profile:[]}).dropped,['the profile settings']);
});

test('the lock reads and writes the same base64 with or without native support',async()=>{
 const vault=await createVault('correct horse battery'),s=initialState();s.calories=Array.from({length:3000},(_,i)=>({id:'c'+i,date:'2026-01-01',kcal:500+i,description:'Meal '+i}));
 const native={to:Uint8Array.prototype.toBase64,from:Uint8Array.fromBase64};
 const plain=async()=>{delete Uint8Array.prototype.toBase64;delete Uint8Array.fromBase64;try{return await encryptState(s,vault)}finally{if(native.to)Uint8Array.prototype.toBase64=native.to;if(native.from)Uint8Array.fromBase64=native.from}};
 const a=await plain(),b=await encryptState(s,vault);
 for(const env of [a,b])assert.deepEqual(await decryptWithVault(env,vault),s);
 // Same salt either way, and a damaged envelope fails with one clear message.
 assert.equal(a.salt,b.salt);
 await assert.rejects(()=>decryptState({...a,salt:'%%%not base64%%%'},'correct horse battery'),/Invalid encrypted data/);
});
