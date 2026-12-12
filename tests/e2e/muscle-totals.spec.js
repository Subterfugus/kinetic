// Weekly muscle totals count a direct set as 1 and an assisting set as half, as the muscle map and the programs do.
import {test,expect,openApp,sampleJournal,daysAgo} from './fixtures.js';

test('two bench press sets are 2 for the chest and 1 for the triceps on Today',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 const row=name=>page.locator('.week-map .volume-row').filter({hasText:name}).locator('.mono');
 await expect(row('Chest')).toHaveText('2');
 await expect(row('Triceps')).toHaveText('1');
});

test('today: the muscle map counts the workouts of the last 7 days only',async({page})=>{
 const s={id:'s1',name:'Old',date:daysAgo(20),startedAt:0,notes:'',restSeconds:120,durationMinutes:40,exercises:[{id:'x',exerciseId:'bench-press',sets:[{id:'a',reps:8,load:80,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:true}],targetReps:8,targetDuration:null,superset:'',notes:''}]};
 await openApp(page,{journal:{sessions:[s]}});
 await expect(page.locator('.week-map .meta').first()).toHaveText('0 workouts');
});
