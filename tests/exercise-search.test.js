// Finding exercises by name, muscle, equipment, shorthand or a typo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {rankExercises} from '../dist/importers.js';
import {searchExercises,exercises,matchesQuery,exerciseById} from '../dist/data.js';

test('exercise names that are Object.prototype keys match nothing instead of throwing',()=>{
 for(const name of ['constructor','toString','__proto__','hasOwnProperty'])assert.deepEqual(rankExercises(name),[],name);
});

test('searching "shoulder press" ranks exercises named shoulder press first',()=>{
 const top=searchExercises(exercises,'shoulder press').slice(0,2).map(e=>e.id);
 assert.ok(top.includes('dumbbell-shoulder-press'),top.join());
});

test('Exercise search matches words in any order, across muscles and equipment, with gym shorthand',()=>{
 const find=q=>exercises.filter(e=>matchesQuery(e,q)).map(e=>e.id);
 assert.equal(find('').length,exercises.length);
 const squat=exerciseById('goblet-squat');
 assert.ok(matchesQuery(squat,'squat goblet'));
 assert.ok(matchesQuery(squat,'DUMBBELL quadriceps'));
 assert.ok(matchesQuery(squat,'db squat'));
 assert.ok(!matchesQuery(squat,'barbell'));
 assert.match(searchExercises(exercises,'biceps')[0].name,/curl/i,'curls come before rows for biceps');
 assert.ok(find('chest barbell').every(id=>{const e=exerciseById(id);return e.equipment.includes('barbell')}));
});

const names=q=>searchExercises(exercises,q).map(e=>e.name);

test('exercise search forgives two swapped neighbouring letters',()=>{
 assert.ok(names('bnech').includes('Barbell bench press'));
 assert.ok(names('pulldwon').includes('Lat pulldown'));
 // Still one slip only: two swaps in one word find nothing.
 assert.ok(!names('bnehc').includes('Barbell bench press'));
});

test('Exercise search forgives one typo and missing spaces',()=>{
 const top=q=>searchExercises(exercises,q)[0]?.name||'';
 assert.match(top('bensh'),/bench press/i);
 assert.match(top('benchpress'),/bench press/i);
 assert.match(top('squt'),/squat/i);
 assert.ok(searchExercises(exercises,'dumbell').every(e=>e.equipment.includes('dumbbell')||/dumbbell/i.test(e.name)));
 assert.ok(searchExercises(exercises,'dumbell').length>10);
 assert.equal(searchExercises(exercises,'xyzzy').length,0);
});
