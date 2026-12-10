// Water and the eating-window timer: the pure rules, validation and backward compatibility, CSV rows and the coach digest.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initialState} from '../dist/store.js';
import {validateState,repairState} from '../dist/validation.js';
import {addDays} from '../dist/science.js';
import {toShown,fromShown,waterSizes,waterSuggestion,dayWater,waterSeries,waterStats,addWater,waterCSV,waterContext} from '../dist/hydration.js';
import {presetLabel,localDate,toLocalInput,fromLocalInput,activeFast,fastHours,fastDone,fastStreak,fastStats,fastSeries,saveFast,startFast,endFast,checkFast,fastingCSV,fastingContext,HOUR} from '../dist/fasting.js';
import {journalContext,systemPrompt} from '../dist/coach-context.js';

const evidence=JSON.parse(fs.readFileSync(new URL('../dist/assets/evidence.json',import.meta.url)));
const T='2026-12-10',noon=d=>new Date(d+'T12:00:00').getTime();
const fast=(id,startDay,startHour,hours,target=16)=>{const start=new Date(startDay+'T00:00:00').getTime()+startHour*HOUR;return {id,date:localDate(start),start,end:start+hours*HOUR,target,note:''}};

test('journals without water or fasting still load, and the new settings start off',()=>{
 const old=initialState();delete old.water;delete old.fasting;for(const k of ['trackWater','waterTarget','waterGlass','waterBottle','trackFasting','fastTarget'])delete old.profile[k];
 const s=validateState(old);assert.deepEqual(s.water,[]);assert.deepEqual(s.fasting,[]);assert.equal(s.profile.trackWater,false);assert.equal(s.profile.trackFasting,false);assert.equal(s.profile.fastTarget,16);assert.equal(s.profile.waterTarget,null);
});

test('water and fasting records are validated on load',()=>{
 const s=initialState();s.water=[{id:'w1',date:T,ml:250,at:noon(T)}];s.fasting=[fast('f1','2026-12-08',20,16)];assert.doesNotThrow(()=>validateState(structuredClone(s)));
 for(const bad of [{ml:0},{ml:5001},{ml:'250'},{at:-1},{date:'2026-13-01'}])assert.throws(()=>validateState({...structuredClone(s),water:[{...s.water[0],...bad}]}),JSON.stringify(bad));
 for(const bad of [{end:s.fasting[0].start},{target:0},{target:73},{start:'x'},{end:s.fasting[0].start+169*HOUR},{note:'x'.repeat(301)}])assert.throws(()=>validateState({...structuredClone(s),fasting:[{...s.fasting[0],...bad}]}),JSON.stringify(bad));
 assert.throws(()=>validateState({...structuredClone(s),fasting:[{...s.fasting[0],end:null},{...s.fasting[0],id:'f2',end:null}]}),/one fast/);
 assert.throws(()=>validateState({...structuredClone(s),profile:{...s.profile,waterTarget:100}}));assert.throws(()=>validateState({...structuredClone(s),profile:{...s.profile,trackFasting:'yes'}}));
});

test('repair keeps good water and fasting records and drops broken ones',()=>{
 const s=initialState();s.water=[{id:'w1',date:T,ml:250},{id:'w2',date:T,ml:-5}];s.fasting=[fast('f1','2026-12-08',20,16),{...fast('f2','2026-12-09',20,16),target:500}];
 const r=repairState(s);assert.deepEqual(r.state.water.map(w=>w.id),['w1']);assert.deepEqual(r.state.fasting.map(f=>f.id),['f1']);assert.ok(r.dropped.includes('1 water record'));assert.ok(r.dropped.includes('1 fasting record'));
});

test('water amounts convert between ml and fl oz, with sizes and a suggestion by body',()=>{
 const metric={units:'metric'},us={units:'imperial'};
 assert.equal(toShown(250,metric),250);assert.equal(toShown(237,us),8);assert.equal(fromShown(8,us),237);assert.equal(toShown(500,us),16.9);
 assert.deepEqual(waterSizes(metric).map(s=>s.ml),[250,500]);assert.deepEqual(waterSizes(us).map(s=>s.ml),[237,500]);assert.deepEqual(waterSizes({units:'metric',waterGlass:300,waterBottle:750}).map(s=>s.ml),[300,750]);
 assert.deepEqual([waterSuggestion({sex:'female'}).drinks,waterSuggestion({sex:'male'}).drinks,waterSuggestion({sex:''}).drinks],[1600,2000,1800]);
 assert.equal(waterSuggestion({sex:'male'}).total,2500);
});

test('daily water totals, the 30-day series and the weekly average leave out today and days with nothing logged',()=>{
 const s=initialState();s.profile.waterTarget=2000;addWater(s,500,T,noon(T),'a');addWater(s,250,T,noon(T)+1,'b');
 for(let i=1;i<=6;i++)if(i!==3)addWater(s,i%2?2000:1500,addDays(T,-i),noon(T),'d'+i);
 assert.equal(dayWater(s,T),750);const series=waterSeries(s,T,30);assert.equal(series.length,6);assert.ok(!series.some(p=>p.date===addDays(T,-3)));
 const w=waterStats(s,T,7);assert.equal(w.days,5);assert.equal(w.average,(2000+1500+1500+2000+1500)/5);assert.equal(w.atTarget,2);
 assert.throws(()=>addWater(s,0,T));assert.equal(s.water.length,7);
 assert.deepEqual(waterCSV(s)[0],['date','time','amount_ml']);assert.equal(waterCSV(s).length,8);
});

test('fasting presets, local times and the running fast',()=>{
 assert.equal(presetLabel(16),'16:8');assert.equal(presetLabel(14),'14:10');assert.equal(presetLabel(18),'18 h');assert.equal(presetLabel(13.5),'13.5 h');
 const t=new Date(2026,11,10,20,30).getTime();assert.equal(toLocalInput(t),'2026-12-10T20:30');assert.equal(fromLocalInput('2026-12-10T20:30'),t);assert.equal(fromLocalInput(''),null);
 const s=initialState(),now=new Date(2026,11,10,12,0).getTime();
 const f=startFast(s,16,now-14*HOUR,now);assert.equal(activeFast(s).id,f.id);assert.equal(f.date,localDate(now-14*HOUR));assert.equal(Math.round(fastHours(f,now)),14);
 assert.throws(()=>startFast(s,16,now,now),/already running/);
 const done=endFast(s,now);assert.equal(done.end,now);assert.equal(fastDone(done),false);assert.equal(activeFast(s),null);
 // A start tapped by mistake and ended within a minute is removed rather than kept as a 0-hour fast.
 startFast(s,16,now+10*60000,now+10*60000);assert.equal(endFast(s,now+10*60000+30000),null);assert.equal(s.fasting.length,1);
});

test('fasts may not be in the future, overlap, or run for over a week',()=>{
 const s=initialState(),now=new Date(2026,11,10,12,0).getTime();saveFast(s,{start:now-40*HOUR,end:now-24*HOUR,target:16},now);
 assert.throws(()=>saveFast(s,{start:now-30*HOUR,end:now-20*HOUR,target:16},now),/overlaps/);
 assert.throws(()=>saveFast(s,{start:now+2*HOUR,end:null,target:16},now),/future/);
 assert.throws(()=>saveFast(s,{start:now-20*HOUR,end:now+2*HOUR,target:16},now),/future/);
 assert.throws(()=>saveFast(s,{start:now-200*HOUR,end:null,target:16},now),/168 hours/);
 const edit=saveFast(s,{start:now-20*HOUR,end:now-4*HOUR,target:16},now);assert.ok(fastDone(edit));
 assert.doesNotThrow(()=>checkFast(s,{...edit,end:now-3*HOUR},now),'a fast can be edited without clashing with itself');
 assert.equal(s.fasting.length,2);
});

test('streaks count days in a row whose fast reached its target, by the day the fast ended',()=>{
 const s=initialState();s.fasting=[fast('a','2026-12-06',20,16),fast('b','2026-12-07',20,16.5),fast('c','2026-12-08',20,15),fast('d','2026-12-08',21,16)];
 // a ends Dec 7, b ends Dec 8, d ends Dec 9 (c ended early on Dec 8 and overlaps nothing that matters here).
 let st=fastStreak(s,'2026-12-09');assert.equal(st.current,3);assert.equal(st.today,true);
 st=fastStreak(s,'2026-12-10');assert.equal(st.current,3,'today is still open, so yesterday keeps the streak');assert.equal(st.today,false);
 st=fastStreak(s,'2026-12-11');assert.equal(st.current,0);assert.equal(st.best,3);
 const stats=fastStats(s,'2026-12-10',28);assert.equal(stats.count,4);assert.equal(stats.done,3);
 const series=fastSeries(s,'2026-12-10',30);assert.deepEqual(series.map(p=>p.date),['2026-12-07','2026-12-08','2026-12-09']);assert.equal(series[1].value,16.5);
 assert.deepEqual(fastingCSV(s)[0],['started','ended','hours','target_h','reached_target','note']);assert.equal(fastingCSV(s)[1][2],16);
});

test('a fast across midnight counts real hours, including over a daylight-saving change',()=>{
 // Berlin moves its clocks from 02:00 to 03:00 on 29 March 2026. Durations come from stored instants, so a 16-hour fast
 // started at 20:00 ends at 13:00 local time, not 12:00, and still counts as 16 hours.
 const zone=process.env.TZ;process.env.TZ='Europe/Berlin';
 try{const start=fromLocalInput('2026-03-28T20:00'),end=fromLocalInput('2026-03-29T13:00'),f={id:'x',date:localDate(start),start,end,target:16,note:''};
  assert.equal(end-start,16*HOUR);assert.equal(fastHours(f),16);assert.ok(fastDone(f));assert.equal(toLocalInput(start+16*HOUR),'2026-03-29T13:00');assert.equal(localDate(end),'2026-03-29');
  const s=initialState();s.fasting=[f];assert.equal(fastStreak(s,'2026-03-29').current,1);
  // And back: on 25 October 2026 03:00 becomes 02:00, so 20:00 to 11:00 is 16 hours.
  assert.equal(fromLocalInput('2026-10-25T11:00')-fromLocalInput('2026-10-24T20:00'),16*HOUR)}
 finally{if(zone===undefined)delete process.env.TZ;else process.env.TZ=zone}
});

test('the coach sees water totals and fasts in their units, and the prompt frames fasting honestly',()=>{
 const s=initialState();s.profile.trackWater=true;s.profile.waterTarget=2000;for(let i=0;i<9;i++)addWater(s,i<3?500:250,addDays(T,-i%5),noon(T)+i,'w'+i);
 let ctx=journalContext(s,T);assert.match(ctx,/<water>/);assert.match(ctx,/Target: 2000 ml a day/);assert.match(ctx,/The 7 days before today: 4 days logged/);assert.match(ctx,/Last 14 days \(date: total\)/);
 s.profile.units='imperial';assert.match(waterContext(s,T),/fl oz/);
 const empty=initialState();assert.doesNotMatch(journalContext(empty,T),/<water>|<fasting>/,'nothing about either while both are off and empty');
 const f=initialState();f.profile.trackFasting=true;const now=new Date(2026,11,10,12,0).getTime();f.fasting=[fast('a','2026-12-08',20,16),{id:'r',date:'2026-12-09',start:now-14.4*HOUR,end:null,target:16,note:'<b>'}];
 ctx=fastingContext(f,T,now);assert.match(ctx,/Fast running since 2026-12-09 21:3\d local time, about 14 h so far/);assert.match(ctx,/16 h, target 16 h/);
 assert.match(journalContext(f,T),/<fasting>/);
 const p=systemPrompt(evidence);for(const id of ['liu2022','lowe2020','efsa2010water'])assert.ok(p.includes(`[[${id}]]`)&&evidence.sources.some(x=>x.id===id),id);
 assert.match(p,/Don't suggest fasting to anyone with diabetes/);assert.match(p,/Water and Fasting/);
});

test('new sources carry verifiable identifiers',()=>{
 for(const [id,doi] of [['efsa2010water','10.2903/j.efsa.2010.1459'],['iom2005water','10.17226/10925'],['lowe2020','10.1001/jamainternmed.2020.4153'],['liu2022','10.1056/NEJMoa2114833']]){const s=evidence.sources.find(x=>x.id===id);assert.ok(s,id);assert.equal(s.doi,doi);assert.ok(s.url.startsWith('https://'))}
});
