// The weekly schedule on Plan.
import {test,openApp,expect,storedJournal} from './fixtures.js';

const routine={id:'r1',name:'Push day',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:3,reps:8,duration:null}]};

test('saving the schedule just after midnight does not wipe the next week day the form never showed',async({page})=>{
 await page.clock.install({time:new Date('2026-12-09T23:59:40')});
 await openApp(page,{journal:{routines:[routine],schedule:[{id:'sc1',date:'2026-12-16',routineId:'r1'}]},hash:'#plan'});
 const pick=page.locator('#schedule-form [name="day-2026-12-12"]');
 await pick.selectOption('r1');
 await pick.focus();
 await page.clock.runFor(30*1000);// now 00:00:10 on Dec 10; the form still shows Dec 9-15
 await expect(page.locator('#schedule-form [name="day-2026-12-09"]')).toHaveCount(1);
 await page.locator('#schedule-form [type=submit]').click();
 await expect(page.locator('#toast')).toHaveText('Schedule saved');
 const s=(await storedJournal(page)).schedule.map(x=>x.date).sort();
 expect(s).toEqual(['2026-12-12','2026-12-16']);
});
