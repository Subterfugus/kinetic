import fs from 'node:fs';
import {test,expect,openApp,today} from './fixtures.js';
import {parseCSV} from '../../dist/importers.js';

test('measurements, body fat, recovery, goals and routine exercises export with units and notes',async({page})=>{
 const date=today();
 await openApp(page,{hash:'#settings',journal:{
  profile:{units:'imperial'},
  measurements:[{id:'m1',date,waist:80.5,neck:32,note:'Morning, "relaxed"'}],
  bodyfat:[{id:'b1',date,percentage:20.5,uncertainty:0,method:'DXA',note:'=1+1'}],
  wellbeing:[{id:'w1',date,sleep:7.5,steps:0,energy:4,soreness:2,recovery:3,note:'Fine'}],
  goals:[
   {id:'g1',date,type:'lift',target:90,start:75,exerciseId:'bench-press',reps:5,deadline:date,achieved:date,note:'Paused'},
   {id:'g2',date,type:'run',activity:'Running',distance:5,target:23.5},
   {id:'g3',date,type:'habit',target:4}
  ],
  routines:[{id:'r1',name:'Upper',restSeconds:90,notes:'Monday',exercises:[
   {exerciseId:'bench-press',sets:3,reps:8,range:[6,10],rir:2,load:60,rest:120,note:'Pause'},
   {exerciseId:'plank',sets:2,reps:0,duration:45}
  ]}]
 }});
 const rows=async(label,type)=>{
  const pending=page.waitForEvent('download');
  await page.locator('#set-backup').getByRole('button',{name:label,exact:true}).click();
  const file=await pending;
  expect(file.suggestedFilename()).toBe('kinetic-'+type+'-'+date+'.csv');
  const raw=fs.readFileSync(await file.path(),'utf8');
  expect(raw.charCodeAt(0)).toBe(0xFEFF);
  const [head,...data]=parseCSV(raw).rows;
  return data.map(row=>{
   expect(row.length).toBe(head.length);
   return Object.fromEntries(head.map((key,i)=>[key,row[i]]));
  });
 };
 expect(await rows('Measurements','measurements')).toMatchObject([{date,waist_cm:'80.5',chest_cm:'',neck_cm:'32',note:'Morning, "relaxed"'}]);
 expect(await rows('Body fat','bodyfat')).toMatchObject([{date,body_fat_percent:'20.5',uncertainty_percentage_points:'0',method:'DXA',note:"'=1+1"}]);
 expect(await rows('Recovery logs','wellbeing')).toMatchObject([{date,sleep_hours:'7.5',steps:'0',energy_1_to_5:'4',soreness_1_to_5:'2',recovery_1_to_5:'3',note:'Fine'}]);
 expect(await rows('Goals','goals')).toMatchObject([
  {type:'lift',exercise:'Barbell bench press',reps:'5',start:'75',target:'90',target_unit:'kg',deadline:date,achieved:date,note:'Paused'},
  {type:'run',activity:'Running',distance_km:'5',target:'23.5',target_unit:'minutes'},
  {type:'habit',target:'4',target_unit:'workouts per week'}
 ]);
 expect(await rows('Routines','routines')).toMatchObject([
  {routine:'Upper',routine_notes:'Monday',default_rest_sec:'90',order:'1',exercise_id:'bench-press',sets:'3',reps:'8',min_reps:'6',max_reps:'10',load_kg:'60',RIR:'2',rest_sec:'120',note:'Pause'},
  {routine:'Upper',order:'2',exercise:'Forearm plank',sets:'2',duration_sec:'45',load_kg:''}
 ]);
});
