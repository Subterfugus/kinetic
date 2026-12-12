// The calorie target: none until it can be calculated or is chosen, never an invented 2,000. Every reader copes with none, and
// journals and backups that have a real or chosen target keep it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {validateState} from '../dist/validation.js';
import {syncCalorieTarget,calorieGoal} from '../dist/science.js';
import {macroSuggestion} from '../dist/nutrition.js';
import {journalContext} from '../dist/coach-context.js';
import {widgetSummary} from '../dist/widget.js';

const T='2026-12-11',body={age:30,height:180,sex:'male',weight:80};
const journal=(profile={})=>{const s=initialState();Object.assign(s.profile,profile);return s};
const opened=raw=>{const s=validateState(structuredClone(raw));syncCalorieTarget(s);return s.profile};

test('a new journal has no target, and gets one once the profile is complete',()=>{
 const s=journal();assert.equal(s.profile.calorieTarget,null);assert.equal(syncCalorieTarget(s),false);assert.equal(s.profile.calorieTarget,null);
 assert.equal(validateState(structuredClone(s)).profile.calorieTarget,null);
 Object.assign(s.profile,body);assert.equal(syncCalorieTarget(s),true);assert.equal(s.profile.calorieTarget,calorieGoal(s).value);
});

test('the old 2,000 default is dropped; a calculated or typed target stays',()=>{
 assert.equal(opened(journal({calorieTarget:2000,calorieMode:'auto'})).calorieTarget,null);
 assert.equal(opened(journal({calorieTarget:2340,calorieMode:'auto'})).calorieTarget,2340,'calculated earlier, profile incomplete now');
 assert.deepEqual((p=>[p.calorieTarget,p.calorieMode])(opened(journal({calorieTarget:1800,calorieMode:'manual'}))),[1800,'manual']);
 assert.deepEqual((p=>[p.calorieTarget,p.calorieMode])(opened(journal({calorieTarget:2000,calorieMode:'manual',calorieModeChecked:true}))),[2000,'manual'],'2,000 typed on purpose');
});

test('backups from before the automatic target still restore',()=>{
 const old=p=>{const s=journal(p);delete s.profile.calorieMode;delete s.profile.calorieModeChecked;return s};
 assert.equal(opened(old({calorieTarget:2000})).calorieTarget,null);
 assert.deepEqual((p=>[p.calorieTarget,p.calorieMode])(opened(old({calorieTarget:1750}))),[1750,'manual']);
 const full=opened(old({calorieTarget:2000,...body}));assert.equal(full.calorieMode,'auto');assert.ok(full.calorieTarget>2000);
 assert.throws(()=>validateState(journal({calorieTarget:100})));
});

test('the coach is told where the target comes from',()=>{
 assert.match(journalContext(journal(),T),/Calorie target: none set/);
 assert.match(journalContext(journal({calorieTarget:1800,calorieMode:'manual'}),T),/Calorie target: 1800 kcal \(set by them\)/);
 const s=journal(body);syncCalorieTarget(s);assert.match(journalContext(s,T),/Calorie target: \d+ kcal \(calculated from their profile and goal\)/);
 assert.doesNotMatch(journalContext(journal(),T),/null|NaN/);
});

test('the widget gets 0, which it shows as no target, and suggestions only cover what is known',()=>{
 assert.equal(widgetSummary(journal(),T).kcalTarget,0);
 const s=macroSuggestion(journal({goal:'fat-loss'}).profile,80,null);assert.equal(s.carbs,null);assert.ok(s.protein>0);
});
