// Storage, security and backup fixes: two tabs saving at once, the Content-Security-Policy, and odd backups.
import {test,expect,openApp,ready,go,storedJournal,sampleJournal,quickLog} from './fixtures.js';

// Holds back the "saved" message from other tabs for `window.__tabDelay` ms, as on a phone busy drawing a large journal.
const slowTab=()=>{const d=Object.getOwnPropertyDescriptor(BroadcastChannel.prototype,'onmessage');Object.defineProperty(BroadcastChannel.prototype,'onmessage',{configurable:true,get(){return d.get.call(this)},set(fn){d.set.call(this,e=>setTimeout(()=>fn(e),window.__tabDelay||0))}})};

test('two tabs saving at once: the later save never writes over the other tab’s new record',async({page,context})=>{
 await openApp(page,{journal:sampleJournal()});
 const other=await context.newPage();await other.addInitScript(slowTab);await other.goto('/');await ready(other);
 await other.evaluate(()=>{window.__tabDelay=1500});
 // This tab logs a weigh-in. The other tab hasn't heard about it yet when it saves its own change.
 const dialog=await quickLog(page,'Weight');
 await dialog.getByLabel('Weight (kg)').fill('79.9');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await other.evaluate(()=>document.querySelector('[data-action="theme"]').click());
 await expect(other.locator('#toast')).toContainText('changed in another tab');
 // The weigh-in survives on disk, and both tabs end up showing it.
 await expect.poll(async()=>(await storedJournal(page)).weights.map(w=>w.kg)).toContain(79.9);
 await other.evaluate(()=>{window.__tabDelay=0});
 for(const p of [page,other]){await go(p,'body');await expect(p.locator('#main')).toContainText('79.9')}
 // The tab that lost the race saves normally from then on.
 await other.evaluate(()=>document.querySelector('[data-action="theme"]').click());
 await expect.poll(async()=>(await storedJournal(page)).profile.theme).toBe('light');
 const stored=await storedJournal(page);
 expect(stored.weights.map(w=>w.kg)).toContain(79.9);expect(stored.profile.theme).toBe('light');
});

test.describe('content security policy',()=>{
 test.use({allowedConsoleErrors:[/Content Security Policy/]});
 test('the page carries a CSP that blocks inline script, and no page breaks it',async({page})=>{
  const violations=[];
  await page.exposeFunction('__cspViolation',v=>violations.push(v));
  await page.addInitScript(()=>{document.addEventListener('securitypolicyviolation',e=>window.__cspViolation(e.violatedDirective+' '+e.blockedURI))});
  await openApp(page,{journal:sampleJournal()});
  const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp.split(';').find(s=>s.trim().startsWith('connect-src')).trim().split(/\s+/)).toEqual([
   'connect-src',"'self'",'https://api.anthropic.com','https://auth.openai.com','https://api.openai.com',
   'https://api.github.com','https://raw.githubusercontent.com','https://world.openfoodfacts.org'
  ]);
  expect(csp).toContain("script-src 'self'");expect(csp).toContain("object-src 'none'");expect(csp).toContain("base-uri 'none'");
  for(const route of ['overview','training','coach','anatomy','plan','body','calories','cardio','progress','goals','exercises','evidence','settings']){await go(page,route);await expect(page.locator('#main h1').first()).toBeVisible()}
  expect(violations).toEqual([]);
  // Markup that slipped past escaping could not run script.
  const ran=await page.evaluate(async()=>{window.__ran=false;const box=document.createElement('div');box.innerHTML='<img src="data:image/png;base64,AA" onerror="window.__ran=true">';document.body.append(box);const s=document.createElement('script');s.textContent='window.__ran=true';document.body.append(s);await new Promise(r=>{setTimeout(r,200)});return window.__ran});
  expect(ran).toBe(false);
  expect(violations.length).toBeGreaterThan(0);
 });
});

test('the “Journal unavailable” screen’s Try again button reloads the page',async({page})=>{
 await page.addInitScript(()=>{if(!sessionStorage.getItem('opened')){sessionStorage.setItem('opened','1');indexedDB.open=()=>{throw Error('Storage is switched off in this test.')}}});
 await page.goto('/');
 await expect(page.locator('main.locked h1')).toHaveText('Journal unavailable');
 await page.getByRole('button',{name:'Try again'}).click();
 await expect(page.locator('#main h1').first()).toBeVisible();
});
