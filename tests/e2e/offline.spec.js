// Offline: after one online visit the service worker serves the whole app, so it boots and works with no network.
import {test,expect,openApp,ready,go,storedJournal} from './fixtures.js';

test.use({serviceWorkers:'allow'});

async function waitForOfflineReady(page){
 // sw.js claims open clients once install (which caches every app file) and activate have finished.
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:15_000});
 await expect.poll(()=>page.evaluate(async()=>(await caches.keys()).some(k=>k.startsWith('kinetic-shell-')))).toBe(true);
}

test('the app boots, navigates and saves while offline after one online visit',async({page,context})=>{
 await openApp(page);
 await waitForOfflineReady(page);

 await context.setOffline(true);
 await page.reload();
 await ready(page);
 await expect(page.locator('#main h1')).toHaveText('Today');
 await expect(page.locator('.topbar .badge')).toHaveText('Offline');
 await expect(page.locator('.nav-footer small')).toHaveText('Offline · stored on this device');

 // Pages that need the cached data files (anatomy artwork, evidence) still work.
 await go(page,'anatomy');
 await expect(page.locator('#anatomy-model svg')).toBeVisible();
 await go(page,'evidence');
 await expect(page.locator('#evidence-results .reference').first()).toBeVisible();

 // Logging works offline and is kept.
 await go(page,'calories');
 await page.locator('#main .page-head').getByRole('button',{name:'Add calories'}).click();
 await page.locator('#modal').getByLabel('Calories (kcal)').fill('420');
 await page.locator('#modal').getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Calories saved for today');
 expect((await storedJournal(page)).calories.map(c=>c.kcal)).toEqual([420]);

 // Back online: the badge goes away without a reload.
 await context.setOffline(false);
 await expect(page.locator('.topbar .badge')).toHaveCount(0);
});

test('Settings reports offline files as cached',async({page})=>{
 await openApp(page,{hash:'#settings'});
 await waitForOfflineReady(page);
 await expect(page.locator('#offline-state')).toHaveText(/Offline files cached/);
});
