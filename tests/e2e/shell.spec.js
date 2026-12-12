import {test,expect,openApp,storedJournal,sampleJournal,ready,unfoldSettings,PREFS_KEY} from './fixtures.js';

const keys=page=>page.evaluate(async()=>(await import('/store.js')).recordKeys('state'));

test('delete-all removes repair copies, and another tab drops the deleted coach chats',async({page,context})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 await page.evaluate(async()=>{const s=await import('/store.js'),ai=await import('/ai.js');
  // A copy as the recovery screen keeps it before a repair: a whole journal.
  await s.putRecord('state','journal-before-repair-1700000000000',{version:1,weights:[{id:'w-x',date:'2026-01-01',kg:90}],photos:[]});
  await ai.saveSettings({provider:'anthropic',apiKey:'sk-ant-api03-'+'k'.repeat(40),model:'claude-opus-5-5',effort:'high'},null);
  await ai.saveChats([{id:'c1',title:'Private chat',created:1,updated:2,messages:[{id:'u1',role:'user',content:[{type:'text',text:'Earlier question about my knee'}],at:1},{id:'a1',role:'assistant',text:'Earlier answer',content:[{type:'text',text:'Earlier answer'}],at:2}],applied:{},digest:null}],null)});
 const other=await context.newPage();await other.goto('/#coach');await expect(other.getByText('Earlier answer')).toBeVisible();
 await page.reload();await ready(page);await unfoldSettings(page);
 await page.locator('[data-action="reset-journal"]').click();
 await page.locator('#modal [name=confirm]').fill('DELETE');
 await page.locator('#modal [type=submit]').click();
 await expect(page.locator('#toast')).toHaveText('Journal reset');
 expect((await keys(page)).sort()).toEqual(['ai-settings','journal','journal-rev']);
 // The other tab forgets the chats it had open, so it can't save them again.
 await expect(other.getByText('Earlier answer')).toHaveCount(0);
});

test('a journal saved by a newer version waits for an update instead of offering a repair',async({page})=>{
 await page.goto('/favicon.svg');
 await page.evaluate(async key=>{localStorage.setItem(key,JSON.stringify({tourSeen:true,updateCheck:false}));const s=await import('/store.js');await s.saveState({...s.initialState(),version:2,weights:[{id:'w1',date:'2026-01-01',kg:80}]})},PREFS_KEY);
 await page.goto('/');
 await expect(page.locator('main.locked')).toContainText('saved by a newer version of Kinetic');
 await expect(page.locator('[data-recovery=repair]')).toHaveCount(0);
 await expect(page.locator('[data-recovery=download]')).toBeVisible();
 expect((await page.evaluate(async()=>(await import('/store.js')).getRecord('state','journal'))).version).toBe(2);
});

test.describe('dark phone',()=>{
 test.use({colorScheme:'dark'});
 test('a new journal on a dark phone stays dark after setup is skipped',async({page})=>{
  await page.goto('/');
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.locator('#modal [data-setup=close]').first().click();
  await page.reload();await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  expect((await storedJournal(page)).profile.theme).toBe('dark');
 });
});

test('the sidebar footer (theme, Lock) stays inside the window',async({page,isMobile})=>{
 await openApp(page,{journal:sampleJournal()});
 if(isMobile){await page.getByRole('button',{name:'More'}).click();await expect(page.locator('.menu-toggle')).toHaveAttribute('aria-expanded','true')}
 const theme=page.locator('.sidebar [data-action="theme"]');
 await expect(theme).toBeVisible();
 const box=await theme.boundingBox(),h=page.viewportSize().height;
 expect(box.y+box.height).toBeLessThanOrEqual(h);
 await expect(theme).toBeInViewport({ratio:1});
});

test('an app left open past midnight shows the new day',async({page})=>{
 await page.clock.install({time:new Date('2026-12-09T23:59:00')});
 const journal={...sampleJournal(),calories:[{id:'cal-1',date:'2026-12-09',kcal:1800,protein:90,description:'Dinner'}],weights:[],sessions:[]};
 await openApp(page,{journal,hash:'#overview'});
 await expect(page.locator('#main h1 + p')).toContainText('December 9');
 await page.clock.runFor(2*60*1000);
 await expect(page.locator('#main h1 + p')).toContainText('December 10');
});
