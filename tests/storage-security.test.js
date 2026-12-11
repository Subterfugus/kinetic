// Vault work factor and backup round trips (storage and security review).
import test from 'node:test';import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';import {validateState} from '../dist/validation.js';import {createVault,encryptState,decryptState,decryptWithVault,ITERATIONS} from '../dist/vault.js';import {journalContext} from '../dist/coach-context.js';

const PASS='a test passphrase 12345';
// An envelope as Kinetic 1.15 and earlier wrote it: PBKDF2-SHA256 with 310,000 iterations.
async function legacyEnvelope(state){const enc=new TextEncoder(),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),b64=u=>Buffer.from(u).toString('base64');const material=await crypto.subtle.importKey('raw',enc.encode(PASS),'PBKDF2',false,['deriveKey']);const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt']);const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(state)));return {version:1,encrypted:true,algorithm:'AES-GCM-256/PBKDF2-SHA256',iterations:310000,salt:b64(salt),iv:b64(iv),ciphertext:b64(new Uint8Array(ct))}}

test('a new passphrase uses 600,000 PBKDF2 iterations; journals locked with 310,000 still open and keep that count',async()=>{
 const state=initialState();state.profile.name='Iteration test';
 assert.equal(ITERATIONS,600000);
 const fresh=await encryptState(state,await createVault(PASS));
 assert.equal(fresh.iterations,600000);
 assert.deepEqual((await decryptState(fresh,PASS)).state,state);
 const old=await legacyEnvelope(state),opened=await decryptState(old,PASS);
 assert.deepEqual(opened.state,state);
 // Saving again with the key from that unlock writes an envelope this and older versions both read.
 const resaved=await encryptState(opened.state,opened.vault);
 assert.equal(resaved.iterations,310000);assert.equal(resaved.salt,old.salt);
 assert.deepEqual((await decryptState(resaved,PASS)).state,state);
 assert.deepEqual(await decryptWithVault(resaved,opened.vault),state);
 // Only the two known work factors are accepted, so a crafted file can't ask for billions of iterations.
 for(const iterations of [1,1000,310001,1e9,'600000'])await assert.rejects(decryptState({...fresh,iterations},PASS),/Unsupported encrypted backup/);
 await assert.rejects(decryptState(null,PASS),/Unsupported encrypted backup/);
});

test('a full journal with every kind of record survives export, restore and encryption unchanged',async()=>{
 const d=n=>{const x=new Date(Date.UTC(2026,0,20));x.setUTCDate(x.getUTCDate()-n);return x.toISOString().slice(0,10)};
 const jpeg='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
 const set=(id,load,reps,extra={})=>({id,reps,load,duration:0,distance:0,rpe:8,rir:2,warmup:false,done:true,...extra});
 const s=initialState();
 Object.assign(s.profile,{name:'Round trip',age:30,height:180,sex:'female',weight:70,weightDate:d(1),targetWeight:65,calorieMode:'manual',calorieTarget:2100,proteinTarget:120,carbTarget:200,fatTarget:70,fiberTarget:30,hrmax:190,limitations:'knee',repPrefs:{'bench-press':'lower'},units:'imperial',theme:'dark',equipment:['bodyweight','dumbbell','barbell']});
 s.calories=[{id:'c1',date:d(0),kcal:600,protein:40,carbs:60,fat:20,fiber:5,meal:'lunch',description:'=HYPERLINK("x") bowl'}];s.calorieDays=[d(1)];
 s.foods=[{id:'f1',date:d(3),name:'Oats',kcal:150,protein:5,carbs:27,fat:3,fiber:4,serving:'40 g'}];
 s.weights=[{id:'w1',date:d(1),kg:70,note:'morning'}];s.measurements=[{id:'m1',date:d(2),waist:75,hips:95,chest:90,arm:30,thigh:55,neck:33,note:''}];
 s.bodyfat=[{id:'b1',date:d(2),percentage:24,uncertainty:3,method:'Navy',note:''}];
 s.photos=[{id:'p1',date:d(2),caption:'front',data:jpeg,pose:'front'},{id:'p2',date:d(9),caption:'',data:jpeg,pose:''}];
 s.sessions=[{id:'s1',name:'Push',date:d(2),startedAt:1767000000000,notes:'good',restSeconds:120,durationMinutes:50,program:{templateId:'fb3',day:0,week:1,deload:false},exercises:[{id:'i1',exerciseId:'bench-press',notes:'n',superset:'A',sets:[set('x1',60,8),set('x2',20,10,{warmup:true})],targetReps:8,targetDuration:null,range:[6,10],targetLoad:60,targetRir:2,rest:120,why:'because'}]}];
 s.draft={id:'d1',name:'Today',date:d(0),startedAt:1767100000000,notes:'',restSeconds:120,exercises:[{id:'i4',exerciseId:'bench-press',notes:'',superset:'',sets:[set('x3',60,0,{done:false,reps:null})]}]};
 s.routines=[{id:'r1',name:'Upper',notes:'',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:3,reps:8,duration:null,range:[6,10],rir:2,rest:120,load:60,note:'x'}]}];
 s.schedule=[{id:'sc1',date:d(0),routineId:'r1'}];
 s.cardio=[{id:'k1',date:d(1),type:'Run',duration:30,distance:5,intensity:'moderate',hr:150,met:9,note:''}];
 s.wellbeing=[{id:'wb1',date:d(0),sleep:7.5,steps:8000,energy:3,soreness:2,recovery:4,note:''}];
 s.goals=[{id:'g1',date:d(10),type:'lift',exerciseId:'bench-press',reps:1,target:100,start:80,deadline:d(-60),achieved:null,note:''},{id:'g2',date:d(10),type:'run',activity:'Run',distance:5,target:25,start:30,deadline:null,achieved:null,note:''}];
 s.program={templateId:'fb3',startedAt:d(10),next:1,completed:2,deloadUntil:null};
 const expected=structuredClone(s);
 assert.deepEqual(validateState(structuredClone(s)),expected);
 const file=JSON.stringify({format:'kinetic-backup',version:1,exportedAt:'2026-01-20T00:00:00.000Z',data:s});
 assert.deepEqual(validateState(JSON.parse(file).data),expected);
 const vault=await createVault(PASS),locked=JSON.parse(JSON.stringify({format:'kinetic-backup',version:1,data:await encryptState(s,vault)}));
 assert.equal(JSON.stringify(locked).includes('Round trip'),false);
 assert.deepEqual(validateState((await decryptState(locked.data,PASS)).state),expected);
});

test('an empty limitations value of another type in a backup opens as no limitations, and the coach digest still builds',()=>{
 for(const value of [null,0,false]){const s=initialState();s.profile.limitations=value;const v=validateState(JSON.parse(JSON.stringify(s)));assert.equal(v.profile.limitations,'');assert.equal(typeof journalContext(v,'2026-01-20'),'string')}
 const s=initialState();s.profile.limitations='Left knee';assert.equal(validateState(s).profile.limitations,'Left knee');
});
