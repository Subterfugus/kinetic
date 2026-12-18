// Settings → Import from another app: preview, fixing exercise names, merging into an existing journal, remembering choices,
// de-duplicating a second import, undo, and the Apple Health and MyFitnessPal paths.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test,expect,openApp,storedJournal,sampleJournal,unfoldSettings} from './fixtures.js';

const fixture=name=>path.join(path.dirname(fileURLToPath(import.meta.url)),'..','fixtures','import',name);

async function openImport(page,file){
 await page.locator('[data-action="import-apps"]').click();
 const dialog=page.locator('#modal');
 await expect(dialog.getByRole('heading',{name:'Import from another app'})).toBeVisible();
 await dialog.getByLabel('Export file').setInputFiles(fixture(file));
 await dialog.getByRole('button',{name:'Preview'}).click();
 await expect(dialog.getByRole('heading',{name:'Check before importing'})).toBeVisible();
 return dialog;
}
const stat=(dialog,label)=>dialog.locator('.import-stat').filter({hasText:label}).locator('strong');

test('Strong: preview, unit and name fixes, merge into the journal, a second import adds nothing, undo removes it',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 let dialog=await openImport(page,'strong-ios.csv');
 await expect(stat(dialog,'Workouts')).toHaveText('2');
 await expect(dialog.locator('.import-source')).toContainText('Strong workouts');
 // Strong's newer export has no unit column: the preview asks, quoting the heaviest set.
 const unit=dialog.getByLabel('Weights in this file are in');
 await expect(unit).toHaveValue('kg');
 await expect(dialog.locator('[data-unit-hint]')).toContainText('Romanian Deadlift (Barbell): 225 × 8');
 await unit.selectOption('lb');
 // An uncertain match is listed first and flagged; skipping it keeps a note on the workout.
 const decline=dialog.locator('.import-map-row').filter({hasText:'Decline Bench Press (Barbell)'});
 await expect(decline).toContainText('Check this match');
 await decline.locator('select').selectOption({label:'Don’t import (noted on the workout)'});
 await expect(decline).toContainText('Won’t be imported');
 await expect(dialog.locator('.import-settled summary')).toContainText('matched automatically');
 await dialog.getByRole('button',{name:'Import 2 workouts'}).click();
 await expect(dialog.getByRole('heading',{name:'Import finished'})).toBeVisible();
 await expect(dialog.locator('.import-done')).toContainText('Added 2 workouts');

 let journal=await storedJournal(page);
 expect(journal.sessions.map(s=>s.name)).toEqual(['Seeded push day','Upper A','Lower A']);
 const upper=journal.sessions[1];
 expect(upper.exercises[0].exerciseId).toBe('bench-press');
 expect(upper.exercises[0].sets[1]).toMatchObject({load:83.915,reps:8,rpe:8,done:true});
 expect(journal.sessions[2].notes).toContain('Not imported: Decline Bench Press (Barbell) (1 set).');
 expect(journal.calories).toEqual(sampleJournal().calories);

 // The same file again: nothing new, and the skipped name is remembered.
 await dialog.getByRole('button',{name:'Done'}).click();
 dialog=await openImport(page,'strong-ios.csv');
 await expect(stat(dialog,'Workouts')).toHaveText('0');
 await expect(dialog.locator('.import-skips')).toContainText('2 workouts already in your journal');
 await expect(dialog.getByRole('button',{name:'Nothing to import'})).toBeDisabled();
 const remembered=dialog.locator('.import-map-row').filter({hasText:'Decline Bench Press (Barbell)'});
 await expect(remembered).toContainText('Your earlier choice');
 await expect(remembered.locator('select')).toHaveValue('skip');
 await dialog.getByRole('button',{name:'Cancel'}).click();

 // Undo from the first step removes exactly what the import added.
 await page.locator('[data-action="import-apps"]').click();
 await expect(dialog.locator('.import-last')).toContainText('2 workouts from it are still in your journal');
 await dialog.getByRole('button',{name:'Undo that import'}).click();
 await expect(dialog.getByRole('heading',{name:'Undo the last import?'})).toBeVisible();
 await dialog.getByRole('button',{name:'Remove'}).click();
 await expect(page.locator('#toast')).toHaveText('Import undone');
 journal=await storedJournal(page);
 expect(journal.sessions.map(s=>s.name)).toEqual(['Seeded push day']);
});

test('Hevy: an unknown exercise can be picked from the library, and the choice is used next time',async({page})=>{
 await openApp(page,{hash:'#settings'});
 let dialog=await openImport(page,'hevy.csv');
 const twist=dialog.locator('.import-map-row').filter({hasText:'Russian Twist'});
 await expect(twist).toContainText('Not in the library');
 await expect(twist.locator('select')).toHaveValue('skip');
 await twist.locator('select').selectOption({label:'Crunch'});
 await expect(stat(dialog,'Workouts')).toHaveText('2');
 await dialog.getByRole('button',{name:'Import 2 workouts'}).click();
 await expect(dialog.getByRole('heading',{name:'Import finished'})).toBeVisible();
 const journal=await storedJournal(page);
 expect(journal.sessions[0].exercises.map(e=>e.exerciseId)).toEqual(['pull-up','dumbbell-curl','face-pull','crunch']);
 expect(journal.sessions[0].exercises[1].superset).toBe('A');
 await dialog.getByRole('button',{name:'Done'}).click();
 dialog=await openImport(page,'hevy.csv');
 const again=dialog.locator('.import-map-row').filter({hasText:'Russian Twist'});
 await expect(again).toContainText('Your earlier choice');
 await expect(again.locator('select')).toHaveValue('crunch');
});

test('Apple Health and MyFitnessPal: weigh-ins, body fat and calories land on their pages',async({page})=>{
 await openApp(page,{hash:'#settings'});
 let dialog=await openImport(page,'apple-health-export.xml');
 await expect(stat(dialog,'Weigh-ins')).toHaveText('2');
 await expect(stat(dialog,'Body fat')).toHaveText('1');
 await expect(dialog.locator('.import-skips')).toContainText('1 extra weigh-in on the same day');
 await expect(dialog).toContainText('Recorded by Withings & Co, Health');
 await dialog.getByRole('button',{name:'Import 2 weigh-ins, 1 body-fat reading'}).click();
 await expect(dialog.getByRole('heading',{name:'Import finished'})).toBeVisible();
 await dialog.getByRole('button',{name:'Done'}).click();

 dialog=await openImport(page,'mfp-nutrition.csv');
 await expect(stat(dialog,'Calorie entries')).toHaveText('7');
 await expect(dialog.getByLabel('Count imported days in averages (marks them complete)')).toBeChecked();
 await dialog.getByRole('button',{name:'Import 7 calorie entries'}).click();
 await expect(dialog.locator('.import-done')).toContainText('Added 7 calorie entries');
 const journal=await storedJournal(page);
 expect(journal.weights.map(w=>[w.date,w.kg])).toEqual([['2024-06-10',80.3],['2024-06-12',80.014]]);
 expect(journal.bodyfat[0]).toMatchObject({date:'2024-06-10',percentage:20.1});
 expect(journal.calories.length).toBe(7);
 expect(journal.calorieDays).toEqual(['2024-02-01','2024-02-02','2024-02-03']);
});

test('a file that is not an export is refused with a plain explanation and nothing changes',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 await page.locator('[data-action="import-apps"]').click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Export file').setInputFiles({name:'notes.csv',mimeType:'text/csv',buffer:Buffer.from('name,colour\nSam,blue\n')});
 await dialog.getByRole('button',{name:'Preview'}).click();
 await expect(dialog.locator('.error')).toContainText('Kinetic doesn’t recognise this file');
 expect((await storedJournal(page)).sessions.length).toBe(1);
});

test('restoring a backup clears import Undo even for matching ids, but keeps exercise choices',async({page,context})=>{
 await openApp(page,{hash:'#settings'});
 const map={'russian twist':'crunch'};
 await page.evaluate(async map=>(await import('/store.js')).putRecord('state','import-memory',{map,last:null}),map);
 const dialog=page.locator('#modal');
 await page.locator('[data-action="import-apps"]').click();
 await dialog.getByLabel('Export file').setInputFiles({name:'weights.csv',mimeType:'text/csv',buffer:Buffer.from('Date,Weight (kg)\n2024-04-01,75\n')});
 await dialog.getByRole('button',{name:'Preview'}).click();
 await dialog.getByRole('button',{name:'Import 1 weigh-in'}).click();
 await dialog.getByRole('button',{name:'Done'}).click();
 const data=await storedJournal(page);
 expect(data.weights[0].kg).toBe(75);
 const other=await context.newPage();
 await other.goto('/#settings');
 await unfoldSettings(other);
 await other.locator('[data-action="import-apps"]').click();
 await other.getByRole('button',{name:'Undo that import'}).click();
 await expect(other.getByRole('heading',{name:'Undo the last import?'})).toBeVisible();
 // Another journal imported a reading for the same day, so its id matches.
 data.weights[0].kg=90;
 const backup=JSON.stringify({format:'kinetic-backup',version:1,data});
 await page.getByRole('button',{name:'Restore a backup'}).click();
 await dialog.getByLabel('Kinetic backup file').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(backup)});
 await dialog.getByLabel('I understand this replaces the current journal.').check();
 await dialog.getByRole('button',{name:'Restore',exact:true}).click();
 await expect(page.locator('#toast')).toHaveText('Backup restored');
 await expect(other.locator('#modal')).not.toBeVisible();
 await page.locator('[data-action="import-apps"]').click();
 await expect(dialog.getByLabel('Export file')).toBeVisible();
 await expect(dialog.locator('[data-import-undo]')).toHaveCount(0);
 expect((await storedJournal(page)).weights[0].kg).toBe(90);
 expect(await page.evaluate(async()=>(await import('/store.js')).getRecord('state','import-memory'))).toEqual({map,last:null});
});

test('Delete all also forgets the import memory: exercise-name choices and the last import',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 await page.evaluate(async()=>{const s=await import('/store.js');await s.putRecord('state','import-memory',{map:{'bench press (barbell)':'bench-press'},last:{at:new Date().toISOString(),label:'Strong workouts',counts:{sessions:1},sessions:['s-1']}})});
 await page.locator('[data-action="reset-journal"]').click();
 await page.locator('#modal [name=confirm]').fill('DELETE');
 await page.locator('#modal [type=submit]').click();
 await expect(page.locator('#modal')).not.toBeVisible();
 await expect.poll(()=>page.evaluate(async()=>(await import('/store.js')).getRecord('state','import-memory'))).toBeUndefined();
});
