// Fixes from the browser-driven UI check (after 1.17.0): the logic half. The page-level half is tests/e2e/ui-bugs.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {exercises,searchExercises} from '../dist/data.js';
import {checkAmount,convertAmount} from '../dist/recipes-view.js';
import {figure} from '../dist/figure.js';
import {OZ} from '../dist/foods-db.js';

const names=q=>searchExercises(exercises,q).map(e=>e.name);

test('exercise search forgives two swapped neighbouring letters',()=>{
 assert.ok(names('bnech').includes('Barbell bench press'));
 assert.ok(names('pulldwon').includes('Lat pulldown'));
 // Still one slip only: two swaps in one word find nothing.
 assert.ok(!names('bnehc').includes('Barbell bench press'));
});

test('a recipe amount that is empty or 0 is refused, not logged as one serving',()=>{
 for(const v of ['','  ','0','-1','abc',null,undefined])assert.throws(()=>checkAmount(v),/above 0/);
 assert.equal(checkAmount(' 1.5 '),'1.5');
});

test('switching a recipe’s unit converts the amount instead of keeping "1"',()=>{
 // A 300 g serving.
 assert.equal(convertAmount('1','serving','g',300),'300');
 assert.equal(convertAmount('2','serving','g',300),'600');
 assert.equal(convertAmount('150','g','serving',300),'0.5');
 assert.equal(convertAmount('300','g','oz',300),String(Math.round(300/OZ*10)/10));
 // An empty box becomes one serving in the new unit.
 assert.equal(convertAmount('','serving','g',300),'300');
 // No serving weight: nothing to convert with.
 assert.equal(convertAmount('2','serving','g',0),'2');
});

test('the muscle map says "1 set", not "1 sets", and says secondary muscles count half',()=>{
 const label=figure({'front-delts':1,chest:2.5}).match(/aria-label="([^"]*)"/)[1];
 assert.match(label,/Front deltoids 1 set\b/);
 assert.doesNotMatch(label,/\b1 sets\b/);
 assert.match(label,/Chest 2\.5 sets/);
 assert.match(label,/count half/);
});
