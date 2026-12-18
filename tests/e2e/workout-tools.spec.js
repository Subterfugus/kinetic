import {test,expect,openApp,storedJournal,today,daysAgo} from './fixtures.js';
import {itemFor} from '../../dist/training.js';

const equipment=['bodyweight','dumbbell','barbell','bench','rack','machine'];
const draft=exercises=>({id:'d1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises});
const session=(n,id='bench-press',kg=60)=>{
 const item=itemFor(id,3,8);
 for(const set of item.sets)Object.assign(set,{load:kg,done:true,rir:2});
 return {...draft([item]),id:'workout-'+n,name:'Workout '+n,date:daysAgo(n),durationMinutes:35};
};
const modal=page=>page.locator('#modal');
const submit=page=>modal(page).locator('[type=submit]').click();
const openEquipment=async page=>{
 await page.locator('.workout-details>summary').click();
 await page.locator('[data-action="equipment-today"]').click();
};

test('assisted pull-up step-up offers less help and accepts zero assistance',async({page})=>{
 const exerciseId='assisted-pull-up-machine';
 await openApp(page,{hash:'#training',journal:{profile:{equipment},sessions:[session(1,exerciseId,2.5)],
  routines:[{id:'pull',name:'Pull',restSeconds:120,exercises:[{exerciseId,sets:3,reps:8}]}]}});
 await page.locator('[data-action="start-routine:pull"]').click();
 await expect(modal(page)).toContainText('Ready to step up?');
 await expect(modal(page)).toContainText('Assistance 2.5 kg → 0 kg');
 await submit(page);
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets.map(s=>s.load)).toEqual([0,0,0]);
 await page.locator('[data-set-field="done"]').first().check();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].done).toBe(true);
});

test('Equipment today previews the new targets, preserves order, and keeps groups and notes',async({page})=>{
 const bench={...itemFor('bench-press',3,8),notes:'Alternate with rows',superset:'A'},
  row={...itemFor('dumbbell-row'),superset:'A'};
 row.sets[0].done=true;
 const original=draft([itemFor('plank'),bench,row]);
 await openApp(page,{hash:'#training',journal:{profile:{equipment},draft:original}});
 await openEquipment(page);
 await submit(page);
 await expect(modal(page)).toBeHidden();
 expect((await storedJournal(page)).draft).toEqual(original);
 await page.locator('[data-action="equipment-today"]').click();
 await modal(page).locator('[value="barbell"]').uncheck();
 await submit(page);
 await expect(modal(page)).toContainText('Preview workout changes');
 await expect(modal(page)).toContainText('Dumbbell bench press');
 await expect(modal(page)).toContainText('3 × 8 reps');
 await modal(page).getByRole('button',{name:'Go back'}).click();
 await expect(modal(page).locator('[value="barbell"]')).not.toBeChecked();
 expect((await storedJournal(page)).draft).toEqual(original);
 await submit(page);
 await submit(page);
 await expect(modal(page)).toBeHidden();
 const next=(await storedJournal(page)).draft.exercises;
 expect(next.map(e=>e.exerciseId)).toEqual(['plank','dumbbell-bench','dumbbell-row']);
 expect(next[1]).toMatchObject({notes:bench.notes,superset:'A'});
 expect(next[2]).toEqual(row);
});

test('Focus history shows the five latest working sessions without losing the active set',async({page})=>{
 const sessions=[6,4,2,3,5,1].map(n=>session(n,'bench-press',60+n));
 sessions[0].exercises[0].sets[0].warmup=true;
 sessions.push(session(0,'barbell-row'));
 await openApp(page,{hash:'#training',journal:{sessions,draft:draft([itemFor('bench-press')])}});
 await page.locator('[data-action="focus-open"]').click();
 const history=page.locator('.focus [data-f="history"]'),load=page.locator('.focus-num[data-key="load"]');
 await load.fill('80');
 await history.click();
 await expect(modal(page).locator('.focus-past')).toHaveCount(5);
 await expect(modal(page).locator('.focus-past').first()).toContainText('61 kg × 8 reps');
 await expect(modal(page)).not.toContainText('Workout 6');
 await page.keyboard.press('Escape');
 await expect(history).toBeFocused();
 await expect(load).toHaveValue('80');
 await page.locator('.focus [data-f="done"]').click();
 await expect(page.locator('.focus [data-f="undo"]')).toBeVisible();
 await history.click();
 await submit(page);
 await expect(page.locator('.focus [data-f="undo"]')).toBeVisible();
});

test('recovery can be scheduled, postponed, customized, started and ended',async({page})=>{
 const program={templateId:'fb3',startedAt:today(),next:0,completed:0,deloadUntil:null};
 await openApp(page,{hash:'#plan',journal:{profile:{equipment},program,sessions:[session(1,'bench-press',80)]}});
 const options=page.locator('[data-action="program-recovery-options"]');
 await options.click();
 await modal(page).locator('[name=after]').fill('1');
 await modal(page).locator('[name=sessions]').fill('2');
 await modal(page).locator('[name=load]').selectOption('75');
 await modal(page).locator('[name=sets]').selectOption('25');
 await modal(page).locator('[name=rir]').selectOption('5');
 await submit(page);
 await expect(page.locator('.program .recovery-summary')).toContainText('Starts after 1 session');
 await options.click();
 await modal(page).locator('[data-postpone]').click();
 await expect(modal(page).locator('[name=after]')).toHaveValue('4');
 await submit(page);
 await expect.poll(async()=>(await storedJournal(page)).program.deloadUntil).toBe(6);
 await page.reload();
 await options.click();
 await modal(page).locator('[name=after]').fill('0');
 await submit(page);
 await expect(page.locator('.program .recovery-summary')).toContainText('Recovery in progress');
 await page.locator('[data-action="program-workout"]').first().click();
 await expect(page).toHaveURL(/#training$/);
 const d=(await storedJournal(page)).draft;
 expect(d.program.deload).toBe(true);
 const b=d.exercises.find(e=>e.exerciseId==='bench-press');
 expect(b).toMatchObject({targetLoad:60,targetRir:5});
 expect(b.sets).toHaveLength(1);
 await page.goto('/#plan');
 await page.locator('[data-action="program-deload"]').click();
 await expect(page.locator('.program .recovery-summary')).toHaveCount(0);
 expect((await storedJournal(page)).draft).toEqual(d);
});
