// Accessibility smoke checks: skip link, landmarks, labelled controls, and real modal dialogs that close with Escape.
import {test,expect,openApp,go,quickLog,sampleJournal} from './fixtures.js';

test('skip link is the first stop and moves focus to the main content',async({page})=>{
 await openApp(page);
 await page.keyboard.press('Tab');
 const skip=page.getByRole('link',{name:'Skip to content'});
 await expect(skip).toBeFocused();
 await expect(skip).toHaveAttribute('href','#main');
 await page.keyboard.press('Enter');
 await expect(page.locator('#main')).toBeFocused();
});

test('skip link keeps you on the current page',async({page})=>{
 // Regression: the skip link once set location.hash to "#main", which the router sent to Today.
 await openApp(page,{hash:'#calories'});
 await page.keyboard.press('Tab');
 await page.keyboard.press('Enter');
 await expect(page.locator('#main')).toBeFocused();
 await expect(page).toHaveTitle('Kinetic · Calories');
});

test('pages expose landmarks, one h1 and named controls',async({page,isMobile})=>{
 await openApp(page,{journal:sampleJournal()});
 for(const route of ['overview','training','anatomy','plan','body','calories','settings']){
  await go(page,route);
  await expect(page.getByRole('main'),route).toHaveCount(1);
  await expect(page.locator('#main h1'),route).toHaveCount(1);
  await expect(page.getByRole('navigation',{name:isMobile?'Quick navigation':'Main navigation'})).toBeVisible();
  // Every visible button, link and form control in the page has an accessible name.
  const unnamed=await page.evaluate(()=>{
   const nameOf=el=>{
    const by=el.getAttribute('aria-labelledby');if(by)return by.split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ').trim();
    if(el.getAttribute('aria-label'))return el.getAttribute('aria-label');
    if(el.labels?.length)return [...el.labels].map(l=>l.textContent).join(' ').trim();
    if(['INPUT','SELECT','TEXTAREA'].includes(el.tagName))return el.title||el.placeholder||'';
    return (el.textContent||el.title||'').trim();
   };
   return [...document.querySelectorAll('#main button,#main a[href],#main input:not([type=hidden]),#main select,#main textarea')].filter(el=>el.getClientRects().length&&!nameOf(el)).map(el=>el.outerHTML.slice(0,120));
  });
  expect(unnamed,'unnamed controls on #'+route).toEqual([]);
 }
});

test('dialogs are modal <dialog> elements, labelled, closed by Escape, and return focus',async({page})=>{
 await openApp(page);
 const modal=page.locator('#modal');
 expect(await modal.evaluate(el=>el.tagName)).toBe('DIALOG');

 const trigger=page.getByRole('button',{name:'Quick log'});
 await trigger.click();
 await expect(modal).toHaveJSProperty('open',true);
 expect(await modal.evaluate(el=>el.matches(':modal'))).toBe(true);
 await expect(page.getByRole('dialog',{name:'Quick log'})).toBeVisible();
 // Focus moves into the dialog.
 expect(await modal.evaluate(el=>el.contains(document.activeElement))).toBe(true);
 await page.keyboard.press('Escape');
 await expect(modal).toHaveJSProperty('open',false);
 await expect(trigger).toBeFocused();
 // A re-render while the dialog is open (going offline or online) replaces the button; focus still returns to the visible one.
 await trigger.click();await expect(modal).toHaveJSProperty('open',true);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.keyboard.press('Escape');
 await expect(page.getByRole('button',{name:'Quick log'})).toBeFocused();

 const add=page.locator('#main .page-head').getByRole('button',{name:'Add calories'});
 await add.click();
 await expect(page.getByRole('dialog',{name:'Add calories'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(modal).toHaveJSProperty('open',false);
 await expect(add).toBeFocused();

 // The close (×) button is labelled and works too.
 await add.click();
 await modal.getByRole('button',{name:'Close dialog'}).click();
 await expect(modal).toHaveJSProperty('open',false);
});

test('labels inside a dialog point at the dialog\'s own fields',async({page})=>{
 // Regression: field() ids are named after the field, so a dialog over a page with a same-named field
 // (Quick log → Weight over Settings → Profile "weight") has duplicate ids; the dialog's "Weight (kg)" label targets the page's input.
 await openApp(page,{hash:'#settings'});
 const dialog=await quickLog(page,'Weight');
 await expect(dialog.getByLabel('Weight (kg)')).toBeVisible();
 const dupes=await page.evaluate(()=>[...document.querySelectorAll('[id]')].map(e=>e.id).filter((x,i,a)=>a.indexOf(x)!==i));
 expect(dupes).toEqual([]);
});

async function menuClosesWithEscape(page,{waitForWorker=false}={}){
 await openApp(page);
 if(waitForWorker)await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:15_000});
 const toggle=page.getByRole('button',{name:'More'});
 await toggle.click();
 await expect(toggle).toHaveAttribute('aria-expanded','true');
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 await expect(nav).toBeVisible();
 await expect(nav.locator('a[aria-current="page"]')).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(toggle).toHaveAttribute('aria-expanded','false');
 await expect(toggle).toBeFocused();
 // The closed panel is inert, so it cannot be tabbed into.
 expect(await page.locator('.sidebar').evaluate(el=>el.inert)).toBe(true);
}

test.describe('phone menu',()=>{
 test.beforeEach(({isMobile})=>{test.skip(!isMobile,'The More menu exists only in the phone layout; desktop shows the sidebar permanently.')});

 test.describe('with offline caching ready',()=>{
  test.use({serviceWorkers:'allow'});
  test('opens as a panel and closes with Escape',async({page})=>{
   await menuClosesWithEscape(page,{waitForWorker:true});
  });
 });

 test('closes with Escape even when the service worker never becomes ready',async({page})=>{
  // Regression: the Escape / tap-outside / resize listeners for the menu once sat after the top-level
  // `await prepareOffline()`, which waits on navigator.serviceWorker.ready: not attached on a first visit until caching finishes, and never if the worker fails to activate.
  await menuClosesWithEscape(page);
 });
});
