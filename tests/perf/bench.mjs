// Startup and page-render benchmark. Seeds a heavy three-year journal, throttles the CPU to approximate
// a mid-range phone, and reports the median of several runs. Usage:
//   npm run bench                 (4x CPU slowdown, 5 runs)
//   npm run bench -- --cpu 1 --runs 3 --json out.json
// Start the app server first (npm start) or let this script start it. PORT picks the port (default 4173), as in playwright.config.js.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {heavyJournal} from './heavy-journal.js';
import {validateState} from '../../dist/validation.js';

const arg=(name,d)=>{const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:d};
const CPU=Number(arg('cpu',4)),RUNS=Number(arg('runs',5)),OUT=arg('json',null),PORT=Number(process.env.PORT)||4173,URL='http://127.0.0.1:'+PORT;
const ROUTES=['overview','training','anatomy','plan','progress','body','calories','exercises','goals','insights','coach','settings'];
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)]};

async function up(){try{return (await fetch(URL)).ok}catch{return false}}
let server=null;
if(!await up()){server=spawn(process.execPath,['server.mjs'],{stdio:'ignore',env:{...process.env,PORT:String(PORT)}});for(let i=0;i<50&&!await up();i++)await new Promise(r=>{setTimeout(r,100)})}

const journal=validateState(heavyJournal());
const browser=await chromium.launch();
const results={cpu:CPU,runs:RUNS,sessions:journal.sessions.length,calories:journal.calories.length,startup:[],routes:Object.fromEntries(ROUTES.map(r=>[r,[]]))};
try{
 for(let run=0;run<RUNS;run++){
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:412,height:915},deviceScaleFactor:1});
  await context.route(u=>u.hostname!=='127.0.0.1',r=>r.fulfill({status:204}));
  const page=await context.newPage();
  await page.goto(URL+'/favicon.svg');
  await page.evaluate(async j=>{localStorage.setItem('kinetic-device-prefs',JSON.stringify({tourSeen:true,updateCheck:false,focusAuto:false}));const store=await import('/store.js');await store.saveState(j)},journal);
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:CPU});
  // Startup: navigation start to the first rendered page heading.
  await page.goto(URL+'/',{waitUntil:'commit'});
  await page.waitForSelector('#main h1',{timeout:60000});
  results.startup.push(await page.evaluate(()=>new Promise(r=>{requestAnimationFrame(()=>{setTimeout(()=>r(performance.now()))})})));
  // Each route: hash change to the next painted frame.
  for(const route of ROUTES){
   const ms=await page.evaluate(r=>new Promise(res=>{const t=performance.now();location.hash=r;requestAnimationFrame(()=>{setTimeout(()=>res(performance.now()-t))})}),route);
   results.routes[route].push(ms);
  }
  await context.close();
 }
}finally{await browser.close();server?.kill()}

const summary={startup:Math.round(median(results.startup)),routes:Object.fromEntries(ROUTES.map(r=>[r,Math.round(median(results.routes[r]))]))};
console.log(`Heavy journal: ${results.sessions} workouts, ${results.calories} calorie entries. CPU slowdown ${CPU}x, median of ${RUNS} runs.`);
console.log(`startup        ${String(summary.startup).padStart(6)} ms`);
for(const r of ROUTES)console.log(`${r.padEnd(14)} ${String(summary.routes[r]).padStart(6)} ms`);
if(OUT)fs.writeFileSync(OUT,JSON.stringify({...results,summary},null,1));
