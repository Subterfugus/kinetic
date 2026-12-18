// Import from another app: CSV and date reading, Strong, Hevy, MyFitnessPal, weigh-in CSVs, Apple Health (streamed, zipped),
// exercise-name matching, de-duplication on re-import, undo, and that everything built passes the journal's own validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {parseCSV,parseNumber,parseDateTime,detectOrder,parseDuration,parseText,parseMany,detectCSV,decodeText,rankExercises,matchNames,buildPlan,applyPlan,undoImport,undoCounts,scanAppleHealth,zipEntries,zipCSVs,hashId,CONFIDENT,LIKELY} from '../dist/importers.js';
import {initialState} from '../dist/store.js';
import {validateState} from '../dist/validation.js';
import {one} from '../dist/import-view.js';

const TODAY='2026-12-10';
const fixture=name=>fs.readFileSync(new URL('./fixtures/import/'+name,import.meta.url));
const read=(name,options={})=>parseText(decodeText(fixture(name)),options);
// The choices the preview starts with: every name at its automatic match.
const auto=parsed=>({map:Object.fromEntries(Object.entries(matchNames(parsed.workouts||[])).map(([n,m])=>[n,m.id]))});
const plan=(parsed,state=initialState(),choices=auto(parsed))=>buildPlan(parsed,state,choices,TODAY);

test('CSV: quotes, escaped quotes, line breaks in cells, CRLF, CR, a BOM, blank lines and the delimiter is sniffed',()=>{
 const {rows,delimiter}=parseCSV('﻿a,b,c\r\n"x, y","say ""hi""","two\r\nlines"\r\n\r\n1,,3\r4,5,6');
 assert.equal(delimiter,',');
 assert.deepEqual(rows,[['a','b','c'],['x, y','say "hi"','two\r\nlines'],['1','','3'],['4','5','6']]);
 assert.equal(parseCSV('a;b\n"1;2";3').delimiter,';');assert.deepEqual(parseCSV('a;b\n"1;2";3').rows[1],['1;2','3']);
 assert.equal(parseCSV('a\tb\n1\t2').delimiter,'\t');
 // UTF-16 (Excel "Unicode text") and Windows-1252 decode.
 const utf16=Buffer.concat([Buffer.from([0xFF,0xFE]),Buffer.from('Date,Weight\n2024-01-02,80\n','utf16le')]);
 assert.equal(decodeText(utf16).split('\n')[0],'Date,Weight');
 assert.equal(decodeText(Buffer.from([0x4B,0xF6,0x72,0x70,0x65,0x72])),'Körper');
});

test('numbers with decimal commas, thousands separators and units',()=>{
 for(const [v,n] of [['80.5',80.5],['80,5',80.5],['1,234.5',1234.5],['1.234,5',1234.5],['1 234',1234],["1'234",1234],['-2',-2],['',null],['abc',null],['12kg',null],['1,2,3',null],['1,234,567',1234567]])assert.equal(parseNumber(v),n,v);
 assert.equal(parseNumber('1,050',{int:true}),1050);assert.equal(parseNumber('1,050'),1.05);
});

test('dates and times as Strong, Hevy, Withings and spreadsheets write them',()=>{
 const at=(v,o)=>{const d=parseDateTime(v,o);return d&&d.date+' '+d.time};
 assert.equal(at('2024-03-04 07:12:44'),'2024-03-04 07:12');
 assert.equal(at('2024-06-10 07:05:00 +0100'),'2024-06-10 07:05');
 assert.equal(at('2024-06-10T19:05:00Z'),'2024-06-10 19:05');
 assert.equal(at('15 Jan 2024, 18:02'),'2024-01-15 18:02');
 assert.equal(at('Feb 3, 2024, 6:02 PM'),'2024-02-03 18:02');
 assert.equal(at('Feb 5, 2024, 12:30 AM'),'2024-02-05 00:30');
 assert.equal(at('16 Dez 2025, 15:06'),'2025-12-16 15:06');
 assert.equal(at('3 févr. 2024 18h02'),'2024-02-03 18:02');
 assert.equal(at('12 mai 2024, 07:00'),'2024-05-12 07:00');
 assert.equal(at('03.04.2024'),'2024-04-03 00:00');
 assert.equal(at('03/04/2024','mdy'),'2024-03-04 00:00');
 assert.equal(at('2024-02-30'),null);assert.equal(at('yesterday'),null);assert.equal(at('13:00 PM 2024-01-01'),null);
 assert.equal(parseDateTime('1718000000').date,new Date(1718000000000).toLocaleDateString('en-CA'));
 assert.deepEqual(detectOrder(['01/02/2024','13/02/2024']),{order:'dmy',ambiguous:false});
 assert.deepEqual(detectOrder(['01/02/2024','02/13/2024']),{order:'mdy',ambiguous:false});
 assert.deepEqual(detectOrder(['01/02/2024','03/04/2024']),{order:'dmy',ambiguous:true});
 for(const [v,m] of [['1h 5m',65],['45m',45],['01:02:00',62],['3720',62],['62 min',62],['2h',120]])assert.equal(parseDuration(v),m,v);
});

test('each export format is recognised from its header',()=>{
 for(const [file,kind] of [['strong-android.csv','strong'],['strong-ios.csv','strong'],['hevy.csv','hevy'],['hevy-lbs.csv','hevy'],['mfp-nutrition.csv','mfp'],['withings-weight.csv','weights'],['weights-european.csv','weights'],['google-fit-daily.csv','weights']])
  assert.equal(detectCSV(parseCSV(decodeText(fixture(file))).rows[0]),kind,file);
 assert.throws(()=>parseText('name,colour\nSam,blue'),/doesn’t recognise/);
 assert.throws(()=>parseText(JSON.stringify({format:'kinetic-backup',version:1,data:{}})),/Restore a backup/);
});

test('exercise names from Strong and Hevy map to the library; uncertain ones are flagged, unknown ones are not guessed',()=>{
 const expect={'Bench Press (Barbell)':'bench-press','Bench Press (Dumbbell)':'dumbbell-bench','Incline Bench Press (Dumbbell)':'incline-dumbbell-press','Squat (Barbell)':'barbell-squat','Front Squat (Barbell)':'front-squat','Deadlift (Barbell)':'deadlift','Romanian Deadlift (Dumbbell)':'dumbbell-rdl','Overhead Press (Barbell)':'overhead-press','Shoulder Press (Dumbbell)':'dumbbell-shoulder-press','Lateral Raise (Cable)':'cable-lateral-raise','Bent Over Row (Barbell)':'barbell-row','Seated Cable Row - V Grip (Cable)':'cable-row','Lat Pulldown (Cable)':'lat-pulldown','Pull Up':'pull-up','Chin Up':'chin-up','Pull Up (Assisted)':'assisted-pull-up-machine','Bicep Curl (Dumbbell)':'dumbbell-curl','Hammer Curl (Dumbbell)':'hammer-curl','Triceps Pushdown (Cable - Straight Bar)':'triceps-pushdown','Skullcrusher (Barbell)':'skull-crusher','Leg Press (Machine)':'leg-press','Lying Leg Curl (Machine)':'lying-leg-curl','Seated Leg Curl (Machine)':'leg-curl','Standing Calf Raise (Machine)':'standing-calf-machine','Hip Thrust (Barbell)':'hip-thrust','Bulgarian Split Squat':'bulgarian-split-squat','Goblet Squat (Kettlebell)':'kettlebell-goblet-squat','Face Pull (Cable)':'face-pull','Chest Fly (Dumbbell)':'dumbbell-fly','Cable Crossover':'cable-fly','Butterfly (Pec Deck)':'pec-deck','Push Up':'push-up','Plank':'plank','Hanging Leg Raise':'hanging-leg-raise','Running (Treadmill)':'running','Treadmill':'running','Cycling':'cycling','Rowing (Machine)':'rowing','Farmers Walk':'farmer-carry','Hyperextension':'back-extension','Hip Abductor (Machine)':'machine-hip-abduction','Squat (Smith Machine)':'smith-squat','EZ Bar Curl':'barbell-curl','Bench Press - Close Grip (Barbell)':'close-grip-bench','Single Leg Romanian Deadlift (Dumbbell)':'single-leg-rdl','Chest Press (Machine)':'machine-chest-press'};
 for(const [name,id] of Object.entries(expect)){const [top]=rankExercises(name);assert.equal(top.id,id,name);assert.ok(top.score>=CONFIDENT,name+' should be confident')}
 // A word the library name lacks keeps it below confident, so the preview asks.
 for(const name of ['Decline Bench Press (Barbell)','Sumo Deadlift (Barbell)','Lat Pulldown - Close Grip (Cable)']){const [top]=rankExercises(name);assert.ok(top.score>=LIKELY&&top.score<CONFIDENT,name)}
 for(const name of ['Russian Twist','Ab Wheel','Chest Dip','Box Jump','Elliptical Trainer'])assert.ok(!(rankExercises(name)[0]?.score>=LIKELY),name);
});

test('remembered choices win over the matcher, and names that are object keys stay harmless',()=>{
 const workouts=[{exercises:[{name:'Ab Wheel',sets:[{},{}]},{name:'Bench Press (Barbell)',sets:[{}]},{name:'__proto__',sets:[{}]},{name:'constructor',sets:[{}]}]}];
 const m=matchNames(workouts,{'ab wheel':'crunch','bench press (barbell)':'skip'});
 assert.equal(m['Ab Wheel'].id,'crunch');assert.equal(m['Ab Wheel'].status,'remembered');assert.equal(m['Bench Press (Barbell)'].id,'skip');
 assert.equal(m['Ab Wheel'].sets,2);assert.equal(m.__proto__.status,'unmatched');assert.equal({}.sets,undefined);assert.equal(Object.prototype.status,undefined);
});

test('Strong on Android: semicolons, decimal commas, kg and lbs rows, warm-up, notes, timed and distance sets',()=>{
 const p=read('strong-android.csv');assert.equal(p.kind,'strong');assert.equal(p.units.known,true);
 const r=plan(p);assert.equal(r.sessions.length,3);assert.equal(r.problems.length,0);
 const push=r.sessions.find(s=>s.date==='2024-03-04');
 assert.equal(push.name,'Push; heavy');assert.equal(push.durationMinutes,65);assert.match(push.notes,/^Felt "great" today\nImported from Strong\.\nNot imported: Ab Wheel \(1 set\)\.$/);
 const [bench,ohp,plank]=push.exercises;
 assert.equal(bench.exerciseId,'bench-press');assert.deepEqual(bench.sets.map(s=>[s.load,s.reps,s.warmup,s.rpe]),[[40,10,true,null],[82.5,5,false,8],[82.5,5,false,8.5]]);
 assert.equal(bench.notes,'Paused');assert.equal(ohp.notes,'Elbows in');assert.equal(ohp.exerciseId,'standing-dumbbell-press');
 assert.equal(ohp.sets[0].load,22.68);
 assert.equal(plank.exerciseId,'plank');assert.deepEqual([plank.sets[0].duration,plank.sets[0].load],[60,null]);
 const run=r.sessions.find(s=>s.date==='2024-03-06');assert.equal(run.exercises[0].exerciseId,'running');assert.deepEqual([run.exercises[0].sets[0].distance,run.exercises[0].sets[0].duration],[5200,1680]);
 assert.equal(r.skippedNames['Ab Wheel'],1);
});

test('Strong on iOS: no unit column, so the unit chosen in the preview converts the weights; drop and failure sets',()=>{
 const kg=read('strong-ios.csv');assert.equal(kg.units.known,false);assert.equal(kg.units.weight,'kg');
 assert.equal(read('strong-ios.csv',{profileUnit:'imperial'}).units.weight,'lb');
 const p=read('strong-ios.csv',{weightUnit:'lb'}),r=plan(p),upper=r.sessions[0],[bench,lat]=upper.exercises;
 assert.equal(bench.sets[1].load,83.915);assert.equal(bench.sets.length,5);assert.match(bench.notes,/Drop sets: 5$/);
 assert.equal(lat.sets.at(-1).rir,0);assert.equal(lat.sets.length,2);assert.equal(upper.durationMinutes,62);
 const m=matchNames(p.workouts);assert.equal(m['Decline Bench Press (Barbell)'].status,'likely');assert.equal(m['Bench Press (Barbell)'].status,'confident');
});

test('Hevy: supersets, set types, RPE, cardio and workout length; pounds and miles in the imperial export',()=>{
 const r=plan(read('hevy.csv'));assert.equal(r.sessions.length,2);
 const pull=r.sessions[0],[pu,curl,face]=pull.exercises;
 assert.equal(pull.durationMinutes,68);assert.match(pull.notes,/^Gym was quiet\nImported from Hevy\.\nNot imported: Russian Twist/);
 assert.deepEqual(pu.sets.map(s=>[s.warmup,s.load,s.rpe,s.rir]),[[true,null,null,null],[false,10,8.5,null],[false,10,10,0]]);
 assert.deepEqual([curl.superset,face.superset,pu.superset],['A','A','']);assert.equal(curl.notes,'Slow negatives · Drop sets: 2');
 const cardio=r.sessions[1];assert.equal(cardio.exercises[0].exerciseId,'running');assert.deepEqual([cardio.exercises[0].sets[0].distance,cardio.exercises[0].sets[0].duration],[4800,1800]);
 const lb=plan(read('hevy-lbs.csv'));assert.equal(lb.sessions[0].exercises[0].sets[0].load,102.058);assert.equal(lb.sessions[1].date,'2024-02-05');assert.equal(lb.sessions[1].exercises[0].sets[0].distance,9977.9);
 assert.equal(new Date(lb.sessions[1].startedAt).getHours(),0);
});

test('an import merges, passes validation, adds nothing the second time, and undo removes exactly what it added',()=>{
 const state=initialState();state.sessions=[{id:'own',name:'My own',date:'2024-03-05',startedAt:Date.parse('2024-03-05T10:00:00'),notes:'',restSeconds:120,exercises:[{id:'i',exerciseId:'pull-up',targetReps:8,targetDuration:null,superset:'',notes:'',sets:[{id:'s',reps:8,load:null,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:true}]}]}];
 const p=read('strong-android.csv'),first=plan(p,state),undo=applyPlan(state,first);
 const saved=validateState(structuredClone(state));assert.equal(saved.sessions.length,4);assert.equal(saved.sessions[0].id,'own');
 assert.equal(undo.ids.sessions.length,3);
 // Same file again: every workout is already there.
 const again=plan(p,state);assert.equal(again.sessions.length,0);assert.equal(again.skipped['workouts already in your journal'],3);
 // The same workout from another app (same start time) is a duplicate too.
 const hevyCopy={kind:'hevy',problems:[],workouts:[{...p.workouts[2],key:'other'}]};assert.equal(plan(hevyCopy,state).sessions.length,0);
 // An edit since the import is removed by undo as well; the person's own workout stays.
 state.sessions[1].name='Edited';assert.deepEqual(undoCounts(state,undo),{sessions:3,calories:0,weights:0,bodyfat:0});
 undoImport(state,undo);assert.deepEqual(state.sessions.map(s=>s.id),['own']);
 // Ids are stable: the same rows give the same ids.
 assert.deepEqual(plan(p).sessions.map(s=>s.id),first.sessions.map(s=>s.id));assert.match(hashId('x'),/^[a-z0-9]+$/);
});

test('future dates and implausible values are left out, never clamped',()=>{
 const csv='Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n2030-01-01 10:00:00,Later,1h,Pull Up,1,0,8,0,0,,,\n2024-01-01 10:00:00,Big,1h,Deadlift (Barbell),1,2500,1,0,0,,,\n2024-01-01 10:00:00,Big,1h,Deadlift (Barbell),2,200,0,0,0,,,\n2024-01-01 10:00:00,Big,1h,Deadlift (Barbell),3,200,3,0,0,,,11';
 const r=plan(parseText(csv));assert.equal(r.skipped['workouts dated in the future'],1);
 assert.equal(r.sessions.length,1);assert.deepEqual(r.sessions[0].exercises[0].sets.map(s=>[s.load,s.reps,s.rpe]),[[200,3,null]]);
 assert.equal(r.skipped['sets with a weight over 1,000 kg or no reps, time or distance'],2);
});

test('MyFitnessPal: meals, macros, custom meal names, thousands, complete days and days already logged',()=>{
 const p=read('mfp-nutrition.csv');assert.equal(p.kind,'mfp');
 const r=plan(p);assert.equal(r.calories.length,7);
 assert.deepEqual(r.calories.map(c=>c.meal??''),['breakfast','lunch','dinner','snack','breakfast','','lunch']);
 assert.deepEqual(r.calories[0],{id:r.calories[0].id,date:'2024-02-01',description:'Breakfast · MyFitnessPal',kcal:512,protein:31,carbs:58.2,fat:18.4,fiber:6.5,sodium:640,sugars:12,satFat:6.1,potassium:410,meal:'breakfast'});
 assert.equal(r.calories[5].description,'Pre-workout · MyFitnessPal');assert.equal(r.calories[6].kcal,1050);
 assert.deepEqual(r.days,['2024-02-01','2024-02-02','2024-02-03']);
 const state=initialState();state.calories=[{id:'mine',date:'2024-02-01',kcal:300,description:'Logged here'}];
 const kept=plan(p,state,{skipLoggedDays:true});assert.equal(kept.calories.length,3);assert.equal(kept.skipped['calorie entries on days you already logged in Kinetic'],4);
 const all=plan(p,state,{skipLoggedDays:false,completeDays:true});assert.equal(all.calories.length,7);assert.ok(!all.days.includes('2024-02-01'),'a day partly logged in Kinetic is not marked complete');
 assert.deepEqual(plan(p,initialState(),{completeDays:false}).days,[]);
 const undo=applyPlan(state,all);validateState(structuredClone(state));undoImport(state,undo);assert.deepEqual(state.calories.map(c=>c.id),['mine']);assert.deepEqual(state.calorieDays,[]);
});

test('weigh-in CSVs: Withings (first reading of the day, fat % from fat mass), Google Fit averages, European pounds',()=>{
 const w=plan(read('withings-weight.csv'));assert.deepEqual(w.weights.map(x=>[x.date,x.kg]),[['2024-04-01',82.4],['2024-04-03',82.1],['2024-04-05',81.9]]);
 assert.deepEqual(w.bodyfat.map(x=>[x.date,x.percentage]),[['2024-04-01',20],['2024-04-03',19.9]]);assert.equal(w.skipped['extra weigh-ins on the same day (the first of the day is kept)'],1);
 assert.deepEqual(plan(read('google-fit-daily.csv')).weights.map(x=>[x.date,x.kg]),[['2024-06-02',78.35],['2024-06-04',78.1]]);
 const eu=read('weights-european.csv');assert.equal(eu.units.weight,'lb');assert.equal(eu.problems.length,1);
 const e=plan(eu);assert.deepEqual(e.weights.map(x=>[x.date,x.kg]),[['2024-04-03',82.735],['2024-04-15',82.1],['2024-04-28',81.737]]);assert.deepEqual(e.bodyfat.map(x=>x.percentage),[22.5,22.1]);
 // A day that already has a weigh-in keeps it.
 const state=initialState();state.weights=[{id:'mine',date:'2024-04-03',kg:90,note:''}];const k=plan(read('withings-weight.csv'),state);assert.equal(k.weights.length,2);assert.equal(k.skipped['days that already have a weigh-in'],1);
 applyPlan(state,k);validateState(structuredClone(state));
 // No unit anywhere: the middle reading guesses, and the preview can override it.
 const bare='date,weight\n2024-01-01,80\n2024-01-02,80.4';assert.equal(parseText(bare).units.known,false);assert.equal(parseText(bare).units.weight,'kg');assert.equal(parseText('date,weight\n2024-01-01,180').units.weight,'lb');
 assert.equal(plan(parseText(bare,{weightUnit:'lb'})).weights[0].kg,36.287);
});

test('re-import skips a weigh-in and body-fat reading moved to another date, but still adds new records',async()=>{
 for(const parsed of [read('withings-weight.csv'),await scanAppleHealth(new Blob([fixture('apple-health-export.xml')]))]){
  const state=initialState(),first=plan(parsed);
  applyPlan(state,{...first,weights:first.weights.slice(0,1),bodyfat:first.bodyfat.slice(0,1)});
  state.weights[0].date=state.bodyfat[0].date='2024-01-01';
  const before=structuredClone(state),again=plan(parsed,state);
  assert.equal(again.skipped['weigh-ins already in your journal'],1);
  assert.equal(again.skipped['body-fat readings already in your journal'],1);
  assert.deepEqual(again.weights,first.weights.slice(1));
  assert.deepEqual(again.bodyfat,first.bodyfat.slice(1));
  const undo=applyPlan(state,again);
  validateState(structuredClone(state));
  undoImport(state,undo);
  assert.deepEqual(state,before);
 }
});

// A Blob-like source that streams its bytes in tiny chunks, so tags and multi-byte characters straddle chunk edges.
const chunky=(buf,size=7)=>{const blob=new Blob([buf]);return {size:blob.size,slice:(a,b)=>blob.slice(a,b),stream:()=>{let at=0;return new ReadableStream({pull(c){if(at>=buf.length){c.close();return}c.enqueue(new Uint8Array(buf.subarray(at,at+size)));at+=size}})}}};
test('Apple Health export.xml: body mass in kg and lb, body fat, first of the day kept, other records ignored, across chunk edges',async()=>{
 const xml=fixture('apple-health-export.xml');let calls=0;
 for(const source of [new Blob([xml]),chunky(xml),chunky(xml,64)]){const p=await scanAppleHealth(source,{onProgress:()=>calls++});
  assert.deepEqual(p.weights.map(w=>[w.date,Math.round(w.kg*100)/100]),[['2024-06-10',80.3],['2024-06-10',81.2],['2024-06-12',80.01],['2024-06-14',9.5]]);
  assert.deepEqual(p.fats.map(f=>[f.date,f.pct]),[['2024-06-10',20.1]]);assert.deepEqual(p.sources,['Withings & Co','Health'])}
 assert.ok(calls>3);
 const r=plan(await scanAppleHealth(new Blob([xml])));assert.deepEqual(r.weights.map(w=>[w.date,w.kg]),[['2024-06-10',80.3],['2024-06-12',80.014]]);assert.equal(r.skipped['weigh-ins outside 25–400 kg'],1);assert.equal(r.bodyfat[0].percentage,20.1);
 await assert.rejects(scanAppleHealth(new Blob(['<?xml version="1.0"?><svg></svg>'])),/isn’t an Apple Health export/);
 const stop=new AbortController();stop.abort();await assert.rejects(scanAppleHealth(new Blob([xml]),{signal:stop.signal}),{name:'AbortError'});
});

// Builds a zip in memory: deflated (method 8) or stored (method 0) entries.
function makeZip(files,method=8){const locals=[],central=[];let offset=0;for(const [name,text] of files){const data=Buffer.from(text),body=method===8?zlib.deflateRawSync(data):data,n=Buffer.from(name),lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(method,8);lh.writeUInt32LE(0,14);lh.writeUInt32LE(body.length,18);lh.writeUInt32LE(data.length,22);lh.writeUInt16LE(n.length,26);locals.push(lh,n,body);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(method,10);ch.writeUInt32LE(body.length,20);ch.writeUInt32LE(data.length,24);ch.writeUInt16LE(n.length,28);ch.writeUInt32LE(offset,42);central.push(ch,n);offset+=30+n.length+body.length}
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,cd,end])}
test('Apple Health export.zip is read without unzipping, deflated or stored; a zip without export.xml is refused',async()=>{
 const xml=fixture('apple-health-export.xml').toString();
 for(const method of [8,0]){const zip=makeZip([['apple_health_export/export_cda.xml','<x/>'],['apple_health_export/export.xml',xml]],method);const p=await scanAppleHealth(new Blob([zip]));assert.equal(p.weights.length,4,'method '+method)}
 assert.deepEqual((await zipEntries(new Blob([makeZip([['a.csv','x'],['b/c.xml','y']])]))).map(e=>e.name),['a.csv','b/c.xml']);
 await assert.rejects(scanAppleHealth(new Blob([makeZip([['notes.txt','hi']])])),/no export\.xml/);
 await assert.rejects(zipEntries(new Blob([Buffer.from('PK\x03\x04 broken')])),/damaged/);
});

test('MyFitnessPal’s emailed zip: the nutrition and measurement CSVs are read together; the exercise CSV is listed as not read',async()=>{
 const nutrition=fixture('mfp-nutrition.csv').toString(),zip=makeZip([['Nutrition-Summary-2024-02-01-to-2024-02-03.csv',nutrition],['Exercise-Summary-2024.csv','Date,Exercise,Type,Exercise Calories,Exercise Minutes\n2024-02-01,Walking,Cardio,120,30\n'],['Measurement-Summary-2024.csv','Date,Weight\n2024-02-01,180.2\n2024-02-03,179.6\n']]);
 const files=await zipCSVs(new Blob([zip]));assert.equal(files.length,3);
 const p=parseMany(files,{});assert.equal(p.entries.length,7);assert.equal(p.weights.length,2);assert.deepEqual(p.ignored,['Exercise-Summary-2024.csv']);
 const r=plan(p);assert.equal(r.calories.length,7);assert.equal(r.weights.length,2);assert.equal(r.weights[0].kg,81.737);
 // The nutrition CSV on its own later gives the same calorie ids, so nothing is added twice.
 assert.deepEqual(plan(read('mfp-nutrition.csv')).calories.map(c=>c.id),r.calories.map(c=>c.id));
});

test('a large Apple Health export streams quickly and keeps only weight and body fat',async()=>{
 const noise='<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" creationDate="2024-01-01 07:00:00 +0000" startDate="2024-01-01 07:00:00 +0000" endDate="2024-01-01 07:00:00 +0000" value="61"><MetadataEntry key="HKMetadataKeyHeartRateMotionContext" value="0"/></Record>\n',parts=['<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [\n]>\n<HealthData locale="en_US">\n'];
 for(let d=0;d<365;d++){const date=new Date(Date.UTC(2023,0,1+d)).toISOString().slice(0,10);parts.push(noise.repeat(200),`<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="lb" creationDate="${date} 07:00:00 +0000" startDate="${date} 07:00:00 +0000" endDate="${date} 07:00:00 +0000" value="180.5"/>\n`)}
 parts.push('</HealthData>\n');const blob=new Blob(parts);assert.ok(blob.size>20e6);
 const t=performance.now(),p=await scanAppleHealth(blob),ms=performance.now()-t;assert.equal(p.weights.length,365);assert.ok(ms<8000,'took '+Math.round(ms)+' ms');
 const r=plan(p);assert.equal(r.weights.length,365);const state=initialState();applyPlan(state,r);validateState(structuredClone(state));
});

test('MyFitnessPal sodium and potassium written as "1,210" are read as 1210 mg, not 1.21',()=>{
 const csv='Date,Meal,Calories,Fat (g),Carbohydrates (g),Protein (g),Sodium (mg),Potassium\n2024-02-01,Lunch,650,20,70,40,"1,210","2,045"\n';
 const p=parseText(csv,{});assert.equal(p.kind,'mfp');assert.equal(p.entries[0].sodium,1210);assert.equal(p.entries[0].potassium,2045);
});

test('A skipped-records line reads correctly for one',()=>{
 // Before: "1 days that already have a weigh-in", "1 extra weigh-ins on the same day".
 assert.equal(one('days that already have a weigh-in'),'day that already has a weigh-in');
 assert.equal(one('extra weigh-ins on the same day (the first of the day is kept)'),'extra weigh-in on the same day (the first of the day is kept)');
 assert.equal(one('weigh-ins outside 25–400 kg'),'weigh-in outside 25–400 kg');
 assert.equal(one('calorie entries on days you already logged in Kinetic'),'calorie entry on a day you already logged in Kinetic');
 assert.equal(one('workouts already in your journal'),'workout already in your journal');
});
