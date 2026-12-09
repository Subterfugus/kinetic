import {test,expect,openApp,sampleJournal} from './fixtures.js';
const KEY='sk-ant-api03-'+'k'.repeat(40);
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
test.use({allowedConsoleErrors:[/401|Unauthorized/]});
test('a re-render during the key check leaves a usable form and shows the error',async({page})=>{
 await page.route('https://api.anthropic.com/**',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  await new Promise(r=>{setTimeout(r,800)});
  return route.fulfill({status:401,headers:{...cors,'content-type':'application/json'},body:JSON.stringify({type:'error',error:{type:'authentication_error',message:'invalid x-api-key'}})});
 });
 await openApp(page,{journal:sampleJournal(),hash:'#coach'});
 await page.getByRole('textbox',{name:'API key'}).fill(KEY);
 await page.getByRole('button',{name:'Save and start'}).click();
 await expect(page.locator('.coach-settings [type=submit]')).toHaveText('Checking the key…');
 // The connection drops while the key is being checked; the app re-renders on 'offline'.
 await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
 await page.waitForTimeout(1500);
 await expect(page.locator('.coach-settings [type=submit]')).toBeEnabled();
 await expect(page.locator('.coach-settings .error')).not.toHaveText('');
});
