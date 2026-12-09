// The faster versions of hot helpers must give exactly the results of the straightforward versions they replaced.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {dayNumber,addDays,smoothWeight,dailyCalories,currentWeight} from '../dist/science.js';
import {num,dateLabel,formatDate} from '../dist/ui.js';
import {initialState} from '../dist/store.js';

let seed=11;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const refDay=d=>Date.parse(d+'T12:00:00Z')/86400000;
const refSmooth=(entries,days=7)=>{const sorted=[...entries].sort((a,b)=>a.date.localeCompare(b.date));return sorted.map(e=>{const w=sorted.filter(x=>x.date<=e.date&&refDay(e.date)-refDay(x.date)<days);return {date:e.date,value:w.reduce((s,x)=>s+x.kg,0)/w.length,observations:w.length}})};
const refDaily=(entries,complete=[],end,days=30)=>Array.from({length:days},(_,i)=>addDays(end,i-days+1)).map(date=>({date,value:entries.filter(x=>x.date===date).reduce((n,x)=>n+x.kcal,0),complete:complete.includes(date),logged:entries.some(x=>x.date===date)}));
// Irregular weigh-ins: gaps, several on one day, unsorted input.
const weighIns=n=>{const out=[];let d='2023-01-01';for(let i=0;i<n;i++){d=addDays(d,Math.floor(rnd()*4));out.push({id:'w'+i,date:d,kg:60+rnd()*40,note:''});if(rnd()<.2)out.push({id:'w'+i+'b',date:d,kg:60+rnd()*40,note:''})}return out.sort(()=>rnd()-.5)};

test('dayNumber gives the same day numbers as Date.parse, including for repeated and invalid dates',()=>{
 for(const d of ['2024-02-29','1999-12-31','2024-02-29','2030-06-15','not-a-date','',undefined]){
  const a=dayNumber(d),b=refDay(d);
  if(Number.isNaN(b))assert.ok(Number.isNaN(a),String(d));else assert.equal(a,b,String(d));
 }
});

test('smoothWeight matches the per-entry window filter exactly, for 1, 7 and 14 day windows',()=>{
 for(const n of [0,1,2,30,400]){const w=weighIns(n);for(const days of [1,7,14])assert.deepEqual(smoothWeight(w,days),refSmooth(w,days),`n=${n} days=${days}`)}
});

test('dailyCalories matches the per-day filter exactly',()=>{
 const entries=Array.from({length:500},(_,i)=>({id:'c'+i,date:addDays('2024-01-01',Math.floor(rnd()*90)),kcal:Math.round(rnd()*900),description:''}));
 const complete=[...new Set(entries.filter(()=>rnd()<.5).map(x=>x.date))];
 for(const [end,days] of [['2024-03-01',30],['2024-04-15',28],['2023-12-31',7],['2024-02-10',1]])assert.deepEqual(dailyCalories(entries,complete,end,days),refDaily(entries,complete,end,days));
});

test('A long weigh-in history no longer makes currentWeight quadratic',()=>{
 const s=initialState();s.weights=Array.from({length:5000},(_,i)=>({id:'w'+i,date:addDays('2010-01-01',i),kg:80+Math.sin(i/9),note:''}));
 const t=performance.now();const w=currentWeight(s);const ms=performance.now()-t;
 assert.equal(w.source,'trend');assert.ok(ms<250,`currentWeight took ${ms.toFixed(0)} ms for 5000 weigh-ins`);
});

test('Cached number and date formatters give the same text as toLocaleString',()=>{
 // Same text as toLocaleString, except that negatives use a true minus sign and nothing shows as -0.
 for(const [v,d] of [[0,0],[1234.5678,0],[1234.5678,1],[1234.5678,2],[-3.14159,3],['42',0],[1e9,1]])assert.equal(num(v,d),Number(v).toLocaleString(undefined,{maximumFractionDigits:d}).replace(/^-/,'\u2212'));
 assert.equal(num(-0.04,1),'0');assert.equal(num(-0.4),'0');
 for(const v of [null,'',undefined,NaN,Infinity,'x'])assert.equal(num(v),'—');
 for(const o of [undefined,{weekday:'short'},{weekday:'long',month:'long',day:'numeric'},{year:'numeric',month:'short',day:'numeric'}])
  assert.equal(dateLabel('2024-07-04',o),new Date('2024-07-04T12:00:00').toLocaleDateString(undefined,o??{month:'short',day:'numeric'}));
 assert.equal(dateLabel('garbage'),new Date('garbageT12:00:00').toLocaleDateString());
 assert.equal(formatDate(new Date('2024-01-02T12:00:00Z'),{month:'short',year:'2-digit',timeZone:'UTC'}),new Date('2024-01-02T12:00:00Z').toLocaleDateString(undefined,{month:'short',year:'2-digit',timeZone:'UTC'}));
});

test('TODAY gives the local date in the same YYYY-MM-DD form as toLocaleDateString("en-CA")',async()=>{
 const {TODAY}=await import('../dist/store.js');
 const before=new Date().toLocaleDateString('en-CA'),today=TODAY(),after=new Date().toLocaleDateString('en-CA');
 assert.match(today,/^\d{4}-\d{2}-\d{2}$/);assert.ok(today===before||today===after);
});

test('index.html preloads every app module and the service worker caches each one',()=>{
 const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8'),sw=fs.readFileSync(new URL('../dist/sw.js',import.meta.url),'utf8');
 const modules=fs.readdirSync(new URL('../dist/',import.meta.url)).filter(f=>f.endsWith('.js')&&f!=='sw.js').sort();
 const preloaded=[...html.matchAll(/<link rel="modulepreload" href="\/([^"]+)">/g)].map(m=>m[1]).sort();
 assert.deepEqual(preloaded,modules,'modulepreload links in dist/index.html');
 for(const m of modules)assert.ok(sw.includes(`'/${m}'`),m+' is missing from the service worker FILES list');
});

test('num never shows a negative zero, whatever the locale formats',async()=>{
 const {num}=await import('../dist/ui.js');
 for(const [v,d] of [[-0.001,2],[-0.004,0],[-0.4,0],[-0,1]])assert.equal(num(v,d),'0');
 assert.equal(num(-1.5,1),'−1.5');
});

test('bar charts with negative values draw from zero and never hang choosing ticks',async()=>{
 const {chart}=await import('../dist/ui.js');
 for(const vals of [[-2],[-5,-1,-3],[-200,150],[0],[0,0]]){
  const svg=chart(vals.map((value,i)=>({date:'2026-12-0'+(i+1),value})),{bars:true});
  const heights=[...svg.matchAll(/height="([^"]+)"/g)].map(m=>Number(m[1]));
  assert.ok(heights.length&&heights.every(h=>Number.isFinite(h)&&h>=0),vals.join(','));
  assert.ok(!/NaN/.test(svg),vals.join(','));
 }
});
