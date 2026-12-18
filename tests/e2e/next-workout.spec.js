// Today and Training show one next workout: today's scheduled routine, else the program's session, else a suggestion. The rest is
// under Other workouts, and a recommended program is previewed before it starts.
import {test,expect,openApp,go,storedJournal,sampleJournal,today} from './fixtures.js';

const routine={id:'r-1',name:'Bench day',restSeconds:90,exercises:[{exerciseId:'bench-press',sets:3,reps:8,duration:null}]};
const program={templateId:'fb3',startedAt:today(),next:1,completed:1,deloadUntil:null};
const schedule=[{id:'sc-1',date:today(),routineId:'r-1'}];
const main=page=>page.locator('#main .btn.primary:is([data-action^="start-scheduled:"],[data-action^="start-routine:"],[data-action="program-workout"],[data-action="suggest-start"],[data-action="start-workout"])');

for(const page_ of ['overview','training'])test.describe(page_==='overview'?'Today':'Training',()=>{
 test('the scheduled routine comes before the program, and the program is under Other workouts',async({page})=>{
  await openApp(page,{journal:{routines:[routine],schedule,program},hash:'#'+page_});
  await expect(main(page)).toHaveCount(1);
  await expect(main(page)).toHaveAccessibleName('Start Bench day');
  const others=page.locator('.other-workouts');
  await expect(others.getByRole('button',{name:'Start Full body B'})).toBeHidden();
  await others.locator(':scope>summary').click();
  await expect(others.getByRole('button',{name:'Start Full body B'})).toBeVisible();
  await expect(others.getByRole('button',{name:'Empty workout'})).toBeVisible();
 });
 test('then the program, then a suggestion',async({page})=>{
  await openApp(page,{journal:{routines:[routine],program},hash:'#'+page_});
  await expect(main(page)).toHaveCount(1);await expect(main(page)).toHaveAccessibleName('Start Full body B');
  await openApp(page,{journal:{routines:[routine],program:null},hash:'#'+page_});
  await expect(main(page)).toHaveCount(1);await expect(main(page)).toHaveAttribute('data-action','suggest-start');
 });
});

test('a workout with the same title does not complete a scheduled routine',async({page})=>{
 const j=sampleJournal();j.sessions[0].date=today();j.sessions[0].name='Bench day';
 await openApp(page,{journal:{...j,routines:[routine],schedule,program}});
 await expect(main(page)).toHaveAccessibleName('Start Bench day');
});

test('a renamed workout completes only the occurrence it was started from',async({page})=>{
 await openApp(page,{journal:{routines:[routine],schedule,program},prefs:{autoRest:false}});
 await main(page).click();
 await expect(page).toHaveURL(/#training$/);
 await page.reload();
 await page.locator('.workout-details>summary').click();
 await page.getByLabel('Workout name').fill('Friday strength');
 await page.getByLabel(/bench press set 1 load/i).fill('50');
 await page.getByLabel(/^Complete .*bench press set 1$/i).check();
 await page.locator('[data-action="finish-workout"]').first().click();
 await page.locator('#modal .modal-footer [data-close]').click();
 await expect(main(page)).toHaveAccessibleName('Start Full body B');
 const [session]=(await storedJournal(page)).sessions;
 expect(session).toMatchObject({name:'Friday strength',scheduleId:'sc-1'});
 await page.locator(`[data-action="session:${session.id}"]`).click();
 await page.getByRole('button',{name:'Duplicate'}).click();
 await expect(page.locator('.workout-details')).toBeVisible();
 expect((await storedJournal(page)).draft).not.toHaveProperty('scheduleId');
});

test('another occurrence of the same routine stays pending',async({page})=>{
 const j=sampleJournal();Object.assign(j.sessions[0],{date:today(),name:routine.name,scheduleId:'sc-1'});
 await openApp(page,{journal:{...j,routines:[routine],schedule:[...schedule,{...schedule[0],id:'sc-2'}],program},hash:'#training'});
 await expect(main(page)).toHaveAccessibleName('Start Bench day');
 await main(page).click();
 await expect.poll(async()=>(await storedJournal(page)).draft?.scheduleId).toBe('sc-2');
});

test('the recommended program is shown once, and only starts from its preview',async({page})=>{
 await openApp(page,{journal:{profile:{days:2,goal:'strength'}}});
 await expect(page.locator('#main [data-action^="program-start"]')).toHaveCount(0);
 await expect(page.locator('.program-prompt')).toHaveCount(1);
 await page.locator('.program-prompt').getByRole('button',{name:'Preview Strength foundations · 3 days'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog).toContainText('With 2, do Strength A one day and Strength B the other.');
 await expect(dialog.getByRole('heading',{name:'Strength B'})).toBeVisible();
 expect((await storedJournal(page)).program).toBeNull();
 await dialog.getByRole('button',{name:'Start this program'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(main(page)).toHaveAccessibleName('Start Strength A');
 await expect(page.locator('.program-prompt')).toHaveCount(0);
 await go(page,'training');
 await expect(page.locator('.program-prompt')).toHaveCount(0);
});

test('Today shows each number once',async({page})=>{
 await openApp(page,{journal:{...sampleJournal(),profile:{proteinTarget:150}}});
 await expect(page.locator('#main').getByText('Calories today')).toHaveCount(1);
 await expect(page.locator('.metric').filter({hasText:'Calories today'})).toContainText(/Protein\s*42 \/ 150 g/);
 await expect(page.locator('#main').getByText('Latest weight')).toHaveCount(1);
});
