// Retakes every picture in docs/readme/ from the real app with a made-up journal whose dates end today.
// From the project root, after `npm ci` and `npx playwright install chromium`, run
//   node scripts/readme-shots.mjs                      (all of them)
//   node scripts/readme-shots.mjs today banner         (only these)
//   node scripts/readme-shots.mjs --out some/folder    (leave docs/readme/ alone)
// It starts its own server on port 4199 (PORT changes it). Look at the pictures before committing them.
// The app is set in Inter where the computer has it. INTER_FONT=path/to/Inter-Variable.ttf loads that file instead, for a computer
// without Inter or with only some of its weights (the missing ones come out as smeared bold text).
import {chromium} from '@playwright/test';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {buildProgram,nextTarget} from '../dist/programs.js';
import {initialState} from '../dist/store.js';
import {validateState} from '../dist/validation.js';

const args=process.argv.slice(2),outAt=args.indexOf('--out'),OUT=outAt<0?'docs/readme':args.splice(outAt,2)[1];
const PORT=Number(process.env.PORT)||4199,URL='http://127.0.0.1:'+PORT,QUALITY=84;

// ---------- The journal: one person, eight weeks of upper / lower training, food and weigh-ins ----------
const iso=d=>d.toLocaleDateString('en-CA');
const ago=n=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()-n);return d};
// A fixed sequence, so every run gives the same numbers.
const random=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;
const DAYS=56;

const profile={name:'Sam',age:31,height:180,sex:'male',goal:'fat-loss',activity:1.55,experience:'intermediate',days:4,proteinTarget:160,carbTarget:240,fatTarget:75,fiberTarget:30,
 equipment:['bodyweight','barbell','dumbbell','cable','machine','bench','rack','pullup']};

// Loads in the first week, in kg. Later ones follow the app's own progression rule.
const START={'bench-press':77.5,'barbell-row':65,'overhead-press':42.5,'lat-pulldown':57.5,'lateral-raise':8,'overhead-triceps':20,'dumbbell-curl':12,
 'barbell-squat':95,'romanian-deadlift':80,'leg-extension':50,'leg-curl':42.5,'cable-crunch':35,
 'incline-dumbbell-press':26,'cable-row':57.5,'dumbbell-shoulder-press':20,'cable-fly':12.5,'face-pull':20,'triceps-pushdown':25,'incline-dumbbell-curl':10,
 'leg-press':140,'hip-thrust':90,'bulgarian-split-squat':16,'seated-calf-raise':35};

function workouts(){
 const rnd=random(11),sessions=[],days=buildProgram('ul4',profile).days,dates=[];
 // Monday, Tuesday, Thursday and Friday, up to yesterday. The last one closes a round, so Upper A with the bench press is next.
 for(let n=DAYS;n>=1;n--)if([1,2,4,5].includes(ago(n).getDay()))dates.push(ago(n));
 dates.splice(0,dates.length%4);
 dates.forEach((date,i)=>{
  const d=days[i%4],at=new Date(date);
  at.setHours(17,40,0,0);
  sessions.push({id:'s'+i,name:d.name,date:iso(date),startedAt:at.getTime(),notes:'',restSeconds:150,durationMinutes:56+Math.round(rnd()*14),program:{templateId:'ul4',day:i%4,week:Math.floor(i/4)+1,deload:false},
   exercises:d.items.map((slot,k)=>{
    const t=nextTarget(slot,sessions),load=t.load??START[slot.exerciseId]??null,off=rnd()<.15?1:0;
    return {id:`e${i}-${k}`,exerciseId:slot.exerciseId,targetReps:t.reps,targetDuration:null,superset:'',notes:'',
     sets:Array.from({length:slot.sets},(_,n)=>({id:`x${i}-${k}-${n}`,load,reps:Math.max(slot.reps[0],Math.min(slot.reps[1],t.reps+(n?0:1))-(n===slot.sets-1?off:0)),duration:0,distance:0,resistance:'',rpe:null,rir:Math.max(1,slot.rir+(n?0:1)),warmup:false,done:true}))};
   })});
 });
 return sessions;
}

// name, kcal, protein, carbs, fat, fiber
const MENU={
 breakfast:[['Oats, berries and yogurt',520,32,72,11,10],['Eggs on sourdough toast',480,28,41,22,5],['Banana protein smoothie',430,36,56,7,6]],
 lunch:[['Chicken rice bowl',740,55,86,18,8],['Turkey and avocado wrap',620,42,58,24,9],['Tuna pasta salad',680,46,78,19,7]],
 snack:[['Greek yogurt and honey',210,20,24,4,1],['Apple and peanut butter',270,7,31,15,6],['Protein bar',220,20,22,8,5]],
 dinner:[['Salmon, potatoes and greens',760,48,62,34,9],['Beef chili with beans',720,52,64,26,15],['Chicken stir-fry with noodles',700,50,80,18,7],['Lentil curry with rice',690,30,102,17,16]]
};
function food(){
 const rnd=random(23),calories=[],calorieDays=[];
 for(let n=DAYS;n>=0;n--){
  const date=iso(ago(n)),partial=n===11||n===25;
  for(const [m,[meal,list]] of Object.entries(MENU).entries()){
   // Today is logged up to the afternoon snack; two earlier days were left half finished.
   if(meal==='dinner'&&(!n||partial))continue;
   const [description,...v]=list[n?Math.floor(rnd()*list.length):0],size=n?.94+rnd()*.2:1,[kcal,protein,carbs,fat,fiber]=v.map(x=>Math.round(x*size));
   calories.push({id:`c${n}-${m}`,date,meal,description,kcal,protein,carbs,fat,fiber});
  }
  if(n&&!partial)calorieDays.push(date);
 }
 return {calories,calorieDays};
}
function weighIns(){
 const rnd=random(5),weights=[];
 for(let n=DAYS;n>=0;n--)if(n%7!==3&&n%7!==5||!n)weights.push({id:'w'+n,date:iso(ago(n)),kg:n?Math.round((82.2+n*.061+(rnd()-.5)*.8)*10)/10:82.2,note:''});
 return weights;
}
function journal(){
 const sessions=workouts(),base=initialState();
 const foods=[['Oats, berries and yogurt','1 bowl'],['Chicken rice bowl','1 bowl'],['Greek yogurt and honey','1 pot']].map(([name,serving],i)=>{
  const [,kcal,protein,carbs,fat,fiber]=Object.values(MENU).flat().find(x=>x[0]===name);return {id:'f'+i,date:iso(ago(40)),name,serving,kcal,protein,carbs,fat,fiber};
 });
 return validateState({...base,profile:{...base.profile,...profile},...food(),weights:weighIns(),sessions,foods,
  cardio:[47,40,33,26,19,12,6].map((n,i)=>({id:'r'+n,date:iso(ago(n)),type:'Running',duration:28+i,distance:4.6+i*.2,hr:148,met:null,intensity:'vigorous',note:''})),
  program:{templateId:'ul4',startedAt:sessions[0].date,next:0,completed:sessions.length,deloadUntil:null}});
}

// ---------- Opening the app ----------
// The phone pictures are 600 x 1299 and the desktop one 1600 x 1025.
const PHONE={viewport:{width:412,height:892},deviceScaleFactor:600/412,isMobile:true,hasTouch:true},DESKTOP={viewport:{width:1600,height:1025},deviceScaleFactor:1};
// The same phones, sharper, for the banner, where they are drawn at an angle.
const BANNER_PHONE={...PHONE,deviceScaleFactor:2};
const FONT=process.env.INTER_FONT?`@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/ttf;base64,${(await readFile(process.env.INTER_FONT)).toString('base64')})}`:'';
const PNG={type:'png'},JPEG={type:'jpeg',quality:QUALITY};
let browser;
// A returning user with a recent backup: no setup, tour, update check or backup reminder.
async function open(state,route='',device=PHONE){
 const context=await browser.newContext({...device,colorScheme:'dark',locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 await context.route(url=>url.hostname!=='127.0.0.1',r=>r.fulfill({status:204,headers:{'access-control-allow-origin':'*'}}));
 if(FONT)await context.route('**/style.css',async route=>{const response=await route.fetch();await route.fulfill({response,body:await response.text()+FONT})});
 const page=await context.newPage();
 page.on('pageerror',e=>{throw e});
 await page.goto(URL+'/favicon.svg');
 await page.evaluate(async({state,prefs})=>{localStorage.setItem('kinetic-device-prefs',JSON.stringify(prefs));const store=await import('/store.js');await store.saveState(state)},
  {state,prefs:{tourSeen:true,updateCheck:false,focusAuto:true,navyLook:true,lastBackup:iso(ago(2))}});
 await page.goto(URL+'/#'+route);
 await page.locator('#main h1').first().waitFor();
 await settled(page);
 return page;
}
// Everything loaded, no message showing and the mouse out of the way, so nothing is drawn as hovered.
async function settled(page){
 await page.mouse.move(0,0);
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForLoadState('networkidle');
 await page.locator('#toast.show').waitFor({state:'detached'}).catch(()=>{});
 await page.waitForTimeout(300);
}
// Puts the top of an element a little below the top of the screen.
async function scrollTo(page,selector,gap=16){
 await page.locator(selector).first().evaluate((el,gap)=>scrollTo(0,el.getBoundingClientRect().top+scrollY-gap),gap);
 await settled(page);
 return page;
}
// Starts the program's next workout, taking the suggested step up; focus mode opens.
async function startWorkout(page){
 await page.locator('.next-workout [data-action="program-workout"]').click();
 await page.getByRole('button',{name:'Use ticked'}).click();
}
// Today with a workout under way, which leaves room for the whole of the week's muscle map.
async function today(state,device){
 const page=await open(state,'',device);
 await startWorkout(page);
 await page.locator('.focus-head [data-f="close"]').click();
 await page.evaluate(()=>{location.hash=''});
 await page.locator('.live-banner').waitFor();
 await page.evaluate(()=>document.activeElement?.blur());
 await settled(page);
 return page;
}
// On a phone the map is further down, so the picture starts at the day's calories.
const todayMap=async(state,device)=>scrollTo(await today(state,device),'.metrics.today',12);
async function atlas(state){
 // A slightly smaller phone, so that the tab bar starts where the map's card ends.
 const page=await open(state,'anatomy',{...PHONE,viewport:{width:406,height:879},deviceScaleFactor:600/406});
 await page.getByLabel('Overlay').selectOption('volume');
 await page.evaluate(()=>document.activeElement?.blur());
 await settled(page);
 return page;
}
// Focus mode part-way into Upper A: two bench press sets are done and the third is on screen, seven minutes in.
async function focusMode(state,device){
 const page=await open(state,'training',device);
 await startWorkout(page);
 await page.clock.setSystemTime(Date.now()+7*60000);
 for(let n=0;n<2;n++){
  await page.locator('.focus-done[data-f="done"]').click();
  await page.locator('.focus-chips [data-rir="2"]').click();
  await page.locator('.focus-done[data-f="next"]').click();
 }
 await page.locator('.focus-dials').waitFor();
 await page.evaluate(()=>document.activeElement?.blur());
 await settled(page);
 return page;
}
async function shot(page,options=JPEG){
 const image=await page.screenshot(options);
 await page.context().close();
 return image;
}

// ---------- The banner and the two buttons ----------
async function draw(width,height,html,options){
 const context=await browser.newContext({viewport:{width,height}}),page=await context.newPage();
 await page.setContent(`<!doctype html><style>${FONT}*{box-sizing:border-box;margin:0}body{width:${width}px;height:${height}px;overflow:hidden;font-family:Inter,"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}</style>${html}`);
 await page.evaluate(()=>Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]));
 return shot(page,options);
}
async function banner(state){
 const data=png=>'data:image/png;base64,'+png.toString('base64');
 const map=data(await shot(await todayMap(state,BANNER_PHONE),PNG)),focus=data(await shot(await focusMode(state,BANNER_PHONE),PNG));
 const mark=await readFile('dist/favicon.svg','utf8');
 return draw(1600,800,`<style>
  body{position:relative;color:#f3f5f9;background:radial-gradient(1000px 760px at 82% -6%,#2f7de6 0,#0b4aa3 42%,transparent 100%),linear-gradient(100deg,#0b111c 30%,#0b2c60)}
  .text{position:absolute;left:96px;top:149px;width:640px}
  .brand{display:flex;align-items:center;gap:23px;font-size:60px;font-weight:700;letter-spacing:-.035em;line-height:1}
  .brand svg{width:86px;height:86px;border-radius:21.5px;box-shadow:0 0 0 1.5px #4c9aff66}
  h1{margin-top:43px;font-size:75px;font-weight:800;letter-spacing:-.04em;line-height:76px;white-space:nowrap}
  p{margin-top:27px;font-size:30px;line-height:42.7px;color:#c9d3e4}
  .pills{display:flex;gap:14px;margin-top:40px}
  .pills span{height:50px;padding:0 19px;display:flex;align-items:center;border-radius:25px;font-size:22px;font-weight:600;background:#4c9aff26;border:1px solid #4c9aff73;white-space:nowrap}
  .phone{position:absolute;width:332px;padding:12px;border-radius:50px;background:#05070c;box-shadow:0 0 0 1.5px #3a4560,0 34px 70px #000a}
  .phone img{display:block;width:100%;border-radius:38px}
 </style>
 <div class="text"><div class="brand">${mark}kinetic</div><h1>See every muscle<br>you train.</h1>
 <p>A private fitness journal that lights up the muscles you worked, plans your sessions and tracks your progress. No account, no internet needed.</p>
 <div class="pills"><span>Android</span><span>Windows · Mac · Linux</span><span>Works offline</span></div></div>
 <div class="phone" style="left:853px;top:92px;transform:rotate(-6.5deg)"><img src="${map}"></div>
 <div class="phone" style="left:1180px;top:52px;transform:rotate(4.5deg)"><img src="${focus}"></div>`,JPEG);
}
const button=(width,fill,icon,small,large)=>draw(width,128,`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="128" style="display:block;font-family:inherit">
 <rect width="${width}" height="128" rx="28" fill="${fill}"/>${icon}
 <text x="132" y="48" font-size="26" letter-spacing=".5" fill="#fff" fill-opacity=".86">${small}</text><text x="132" y="92" font-size="42" font-weight="700" letter-spacing="-1" fill="#fff">${large}</text></svg>`,{...PNG,omitBackground:true});
const ANDROID='<path d="M47 79a27 24 0 0 1 54 0z" fill="#fff"/><path d="M56 49l6 9M92 49l-6 9" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="61.5" cy="70" r="3" fill="#1a5fd0"/><circle cx="86.5" cy="70" r="3" fill="#1a5fd0"/>';
const LAPTOP='<rect x="51.5" y="43.5" width="45" height="31" rx="5" fill="none" stroke="#fff" stroke-width="5"/><path d="M46.5 84.5h55" stroke="#fff" stroke-width="5" stroke-linecap="round"/>';

const pictures={
 'today.jpg':async s=>shot(await todayMap(s)),
 'muscles.jpg':async s=>shot(await atlas(s)),
 'focus.jpg':async s=>shot(await focusMode(s)),
 // Before the program is started, Plan opens with the recommended one.
 'program.jpg':async s=>shot(await open({...s,program:null},'plan')),
 'calories.jpg':async s=>shot(await open(s,'calories')),
 'body.jpg':async s=>shot(await open(s,'body')),
 'desktop.jpg':async s=>shot(await today(s,DESKTOP)),
 'banner.jpg':banner,
 'download-android.png':()=>button(360,'#1a5fd0',ANDROID,'Download for','Android'),
 'run-on-computer.png':()=>button(390,'#242936',LAPTOP,'Run it on your','Computer')
};

// ---------- Run ----------
const up=()=>fetch(URL).then(r=>r.ok,()=>false);
const wanted=Object.keys(pictures).filter(f=>!args.length||args.includes(f.split('.')[0]));
if(!wanted.length)throw Error('No such picture. Choose from: '+Object.keys(pictures).map(f=>f.split('.')[0]).join(', '));
if(await up())throw Error(`Port ${PORT} is in use. Set PORT to a free one.`);
const server=spawn(process.execPath,['server.mjs'],{stdio:'ignore',env:{...process.env,PORT:String(PORT)}});
try{
 for(let i=0;i<50&&!await up();i++)await new Promise(r=>{setTimeout(r,100)});
 browser=await chromium.launch();
 const state=journal();
 await mkdir(OUT,{recursive:true});
 for(const file of wanted){
  const image=await pictures[file](state);
  await writeFile(path.join(OUT,file),image);
  console.log(file.padEnd(22),Math.round(image.length/1024)+' KB');
 }
}finally{await browser?.close();server.kill()}
