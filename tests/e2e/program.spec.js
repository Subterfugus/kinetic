// Program actions on Plan: retries after a failed save, a visible error when switching fails, and one toggle per press.
import {test,expect,openApp,storedJournal,today} from './fixtures.js';

const withProgram=()=>({profile:{equipment:['bodyweight','dumbbell','barbell'],experience:'intermediate'},program:{templateId:'fb3',startedAt:today(),next:0,completed:0,deloadUntil:null}});
const failNextWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 test('Skip this session and End program work when confirmed again after a failed save',async({page})=>{
  await openApp(page,{journal:withProgram(),hash:'#plan'});
  await page.locator('[data-action="program-skip"]').click();
  await failNextWrite(page);
  const dialog=page.locator('#modal');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(dialog).toContainText('could not be saved');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(page.locator('#toast')).toHaveText('Moved to the next session');
  expect((await storedJournal(page)).program.next).toBe(1);

  await page.locator('[data-action="program-end"]').click();
  await failNextWrite(page);
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(dialog).toContainText('could not be saved');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(page.locator('#toast')).toHaveText('Program ended');
  expect((await storedJournal(page)).program).toBeNull();
 });

 test('a program switch that fails to save says so and keeps the dialog open',async({page})=>{
  await openApp(page,{journal:withProgram(),hash:'#plan'});
  await page.locator('[data-action="program-change"]').click();
  await page.locator('[data-action="program-preview:ul4"]').click();
  await page.locator('[data-action="program-start:ul4"]').click();
  const dialog=page.locator('#modal');
  await failNextWrite(page);
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(dialog).toBeVisible();await expect(dialog).toContainText('could not be saved');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(page.locator('#toast')).toHaveText('Program started');
  expect((await storedJournal(page)).program.templateId).toBe('ul4');
 });
});

test('a double press on Recovery week turns it on once',async({page})=>{
 await openApp(page,{journal:withProgram(),hash:'#plan'});
 await page.locator('[data-action="program-deload"]').dblclick();
 await expect(page.locator('[data-action="program-deload"]')).toHaveText(/End recovery week/);
 expect((await storedJournal(page)).program.deloadUntil).toBe(3);
});
