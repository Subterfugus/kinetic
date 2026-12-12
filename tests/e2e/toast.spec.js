// The toast and its Undo button.
import {test,openApp,daysAgo,expect,go,stopClock} from './fixtures.js';

const journal=()=>({profile:{calorieMode:'manual',calorieTarget:2300,proteinTarget:140,trackWater:true,waterTarget:2000,trackNutrients:true},
 calories:[{id:'c1',date:daysAgo(1),kcal:150,protein:12,sodium:140,b12:.25,meal:'breakfast',description:'Eggs'},{id:'c2',date:daysAgo(1),kcal:90,carbs:16,meal:'breakfast',description:'Toast'}],
 savedMeals:[{id:'m1',date:daysAgo(3),name:'Eggs on toast',meal:'breakfast',items:[{description:'Eggs',kcal:150,protein:12,sodium:140,b12:.25},{description:'Toast',kcal:90,carbs:16}]}],
 water:[]});

const undoButton=page=>page.locator('#toast').getByRole('button',{name:'Undo'});

// Before: when the 8 s ran out, the toast lost its action layout in the same frame it started to fade, so the Undo button
// jumped under the text and the pill changed shape while still visible.
test('a toast with Undo fades out as it was shown',async({page})=>{
 await page.clock.install();
 await openApp(page,{journal:journal(),hash:'#calories'});
 await stopClock(page);
 await page.locator('#saved-meals').getByRole('button',{name:'Log Eggs on toast',exact:true}).click();
 await expect(undoButton(page)).toBeVisible();
 const toast=page.locator('#toast');
 // A pointer resting on the toast holds it open, so move it off and let the countdown start again.
 await page.mouse.move(0,0);
 await expect(toast).toHaveCSS('display','flex');
 await page.clock.runFor(8100);
 await expect(toast).not.toHaveClass(/\bshow\b/);
 await expect(toast).toHaveCSS('display','flex');
 // The next toast without a button is laid out as plain text again.
 await go(page,'settings');await go(page,'calories');
 await page.evaluate(async()=>(await import('/ui.js')).toast('Plain'));
 await expect(toast).toHaveText('Plain');
 await expect(toast).toHaveCSS('display','block');
});
