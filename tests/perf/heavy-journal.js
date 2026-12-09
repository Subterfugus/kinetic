// A deterministic, heavy but realistic journal for performance work: about three years of training,
// four workouts a week, daily calories and weigh-ins. Valid under dist/validation.js (checked by bench.mjs).
import {exercises} from '../../dist/data.js';
import {initialState} from '../../dist/store.js';

export function heavyJournal({years=3,now=Date.now()}={}){
 let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
 const day=86400000,iso=t=>new Date(t).toLocaleDateString('en-CA'),days=Math.round(years*365);
 const strength=exercises.filter(e=>e.category==='strength').slice(0,40);
 const s=initialState();s.profile={...s.profile,name:'Bench',age:34,height:178,sex:'male',weight:82,experience:'intermediate',days:4,equipment:['bodyweight','dumbbell','barbell','bench','rack','cable','machine']};
 for(let i=days;i>=1;i--){
  const t=now-i*day,date=iso(t);
  for(let m=0;m<3;m++)s.calories.push({id:`c${i}-${m}`,date,kcal:500+Math.round(rnd()*500),protein:20+Math.round(rnd()*40),description:'Meal '+(m+1)});
  s.calorieDays.push(date);
  s.weights.push({id:'w'+i,date,kg:Math.round((84-i*.002+rnd())*10)/10,note:''});
  if(i%7===1||i%7===3||i%7===5||i%7===6){
   const items=[];
   for(let k=0;k<6;k++){const e=strength[(i+k*7)%strength.length],load=Math.round(20+rnd()*80);items.push({id:`i${i}-${k}`,exerciseId:e.id,sets:Array.from({length:4},(_,n)=>({id:`s${i}-${k}-${n}`,reps:6+Math.round(rnd()*6),load,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:true})),targetReps:8,targetDuration:null,superset:'',notes:''})}
   s.sessions.push({id:'x'+i,name:'Workout '+i,date,startedAt:t,notes:'',restSeconds:120,durationMinutes:60,exercises:items});
  }
 }
 return s;
}
