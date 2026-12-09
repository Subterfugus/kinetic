// Muscle atlas: tapping (or keyboard-selecting) a muscle shows its details and logged work.
import {test,expect,openApp,sampleJournal} from './fixtures.js';

test('tapping a muscle shows its details',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#anatomy'});
 const model=page.locator('#anatomy-model');
 await expect(model.locator('svg[role="group"]')).toBeVisible();
 const panel=page.locator('#muscle-panel');
 // The chest is selected by default.
 await expect(panel.locator('h2').first()).toHaveText('Pectoralis major');

 await model.getByRole('button',{name:'Rectus femoris · left'}).click();
 await expect(panel.locator('h2').first()).toHaveText('Rectus femoris');
 await expect(panel.getByRole('heading',{name:'Related exercises'})).toBeVisible();
 await expect(page.getByLabel('Select a muscle')).toHaveValue('rectus-femoris');
 // Phones also show a summary right under the figure.
 await expect(page.locator('#muscle-summary h2')).toHaveText('Rectus femoris');
 // Nothing trains the quads in the seeded journal.
 await expect(panel.locator('.row').filter({hasText:'Primary working sets · 7 days'}).first()).toContainText('0');
});

test('a muscle can be chosen from the keyboard and reflects logged sets',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#anatomy'});
 const model=page.locator('#anatomy-model');
 await model.getByRole('button',{name:'Rectus femoris · left'}).click();
 const chest=model.getByRole('button',{name:'Pectoralis major · left'});
 await chest.focus();
 await page.keyboard.press('Enter');
 const panel=page.locator('#muscle-panel');
 await expect(panel.locator('h2').first()).toHaveText('Pectoralis major');
 // Two completed bench-press sets two days ago count as direct chest work this week.
 await expect(panel.locator('.row').filter({hasText:'Primary working sets · 7 days'}).first().locator('strong')).toHaveText('2');
 await expect(panel.getByText('Barbell bench press').first()).toBeVisible();
});

test('the back view swaps the figure',async({page})=>{
 await openApp(page,{hash:'#anatomy'});
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await expect(page.getByRole('button',{name:'Back',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#anatomy-model svg')).toHaveAttribute('aria-label','back superficial musculature');
 await page.locator('#anatomy-model').getByRole('button',{name:'Latissimus dorsi · left'}).click();
 await expect(page.locator('#muscle-panel h2').first()).toHaveText('Latissimus dorsi');
});
