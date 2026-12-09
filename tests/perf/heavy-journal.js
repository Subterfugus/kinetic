// A deterministic, heavy and believable journal for performance work: about three years of training,
// four workouts a week, daily calories and weigh-ins. Valid under dist/validation.js (checked by bench.mjs).
import {exercises} from '../../dist/data.js';
import {initialState} from '../../dist/store.js';

export function heavyJournal({years=3,now=Date.now()}={}){
 let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
 const day=86400000,iso=t=>new Date(t).toLocaleDateString('en-CA'),days=Math.round(years*365);
 // A 4-day split that changes every 12 weeks. Loads start from the equipment, rise slowly and level off, reps fall across
 // sets as fatigue builds, and effort varies, so charts, records and the coach see believable training.
 const pool=exercises.filter(e=>e.category==='strength'&&e.tracking==='reps-load');
 const base=e=>e.equipment.includes('barbell')?60:e.equipment.includes('machine')?45:e.equipment.includes('cable')?25:e.equipment.includes('dumbbell')?18:e.equipment.includes('kettlebell')?16:0;
 const step=e=>e.equipment.includes('barbell')?2.5:e.equipment.includes('dumbbell')||e.equipment.includes('kettlebell')?2:e.equipment.includes('machine')||e.equipment.includes('cable')?2.5:1;
 const s=initialState();s.profile={...s.profile,name:'Bench',age:34,height:178,sex:'male',weight:82,experience:'intermediate',days:4,equipment:['bodyweight','dumbbell','barbell','bench','rack','cable','machine']};
 let slot=0;
 for(let i=days;i>=1;i--){
  const t=now-i*day,date=iso(t),weeks=(days-i)/7;
  for(let m=0;m<3;m++)s.calories.push({id:`c${i}-${m}`,date,kcal:500+Math.round(rnd()*500),protein:20+Math.round(rnd()*40),description:'Meal '+(m+1)});
  s.calorieDays.push(date);
  s.weights.push({id:'w'+i,date,kg:Math.round((84-i*.002+rnd())*10)/10,note:''});
  if(i%7===1||i%7===3||i%7===5||i%7===6){
   const block=Math.floor(weeks/12),d=slot++%4,items=[];
   for(let k=0;k<6;k++){
    const e=pool[(block*5+d*6+k*3)%pool.length],b=base(e),inc=step(e),level=.8+.35*(1-Math.exp(-weeks/60));
    const load=b?Math.max(inc,Math.round(b*level*(1+(rnd()-.5)*.04)/inc)*inc):0,top=(b?8:12)+Math.round(rnd()*3);
    items.push({id:`i${i}-${k}`,exerciseId:e.id,sets:Array.from({length:4},(_,n)=>({id:`s${i}-${k}-${n}`,reps:Math.max(3,top-n+Math.round(rnd()-.3)),load,duration:0,distance:0,resistance:'',rpe:null,rir:Math.max(0,3-n+Math.round(rnd()-.5)),warmup:false,done:true})),targetReps:b?8:12,targetDuration:null,superset:'',notes:''});
   }
   s.sessions.push({id:'x'+i,name:'Day '+'ABCD'[d],date,startedAt:t,notes:'',restSeconds:120,durationMinutes:60,exercises:items});
  }
 }
 return s;
}
