// The phone menu: Settings stays in view whatever the list above it needs.
import {test,expect,openApp} from './fixtures.js';

for(const height of [740,480])test('Settings is in view in the menu at 360 x '+height,async({page})=>{
 await page.setViewportSize({width:360,height});
 await openApp(page);
 await page.getByRole('button',{name:'More'}).click();
 const nav=page.getByRole('navigation',{name:'Main navigation'}),link=nav.getByRole('link',{name:'Settings'});
 await expect(link).toBeInViewport({ratio:1});
 // Nothing lies over it: the middle of the row is the link itself.
 expect(await link.evaluate(a=>{const r=a.getBoundingClientRect();return a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})).toBe(true);
 await expect(nav).not.toContainText('on this device');
 // The last page above it can still be scrolled to.
 await nav.getByRole('link',{name:'Sources'}).scrollIntoViewIfNeeded();
 await expect(nav.getByRole('link',{name:'Sources'})).toBeInViewport({ratio:1});
 await link.click();
 await expect(page.locator('#main h1')).toHaveText('Settings');
});
