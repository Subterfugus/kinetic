// Weekly muscle totals count a direct set as 1 and an assisting set as half, as the muscle map and the programs do.
import {test,expect,openApp,sampleJournal} from './fixtures.js';

test('two bench press sets are 2 for the chest and 1 for the triceps on Today',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 const row=name=>page.locator('.week-map .volume-row').filter({hasText:name}).locator('.mono');
 await expect(row('Chest')).toHaveText('2');
 await expect(row('Triceps')).toHaveText('1');
});
