// First-run setup and the welcome tour.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {isFreshJournal,setupTitles} from '../dist/setup.js';
import {tourSteps} from '../dist/tour.js';

test('Welcome tour steps are complete and cover the main areas',async()=>{const {tourSteps}=await import('../dist/tour.js');assert.ok(tourSteps.length>=5);for(const s of tourSteps){assert.ok(s.title&&s.body&&s.icon&&Array.isArray(s.points))}for(const name of ['Today','Training','Plan','Coach','Track','Library'])assert.ok(tourSteps.some(s=>s.title===name),name+' step missing')});

test('First-run setup only opens on a fresh journal, and the tour mentions the new features',()=>{
 const s=initialState();
 assert.ok(isFreshJournal(s));
 assert.ok(!isFreshJournal({...s,weights:[{id:'w',date:'2026-10-09',kg:80}]}));
 assert.ok(!isFreshJournal({...s,program:{templateId:'fb3'}}));
 assert.deepEqual(setupTitles,['Units','Equipment','Training days','Your program']);
 const text=JSON.stringify(tourSteps);
 for(const phrase of ['protein','first-time setup','+ button'])assert.ok(text.includes(phrase),phrase+' missing from the tour');
});
