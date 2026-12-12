// Warm-up ramps.
import test from 'node:test';
import assert from 'node:assert/strict';
import {canWarmUp,warmupPlan} from '../dist/warmup.js';

test('Assisted machines get no warm-up ramp: a lighter number there means less help, not an easier set',()=>{
 assert.equal(canWarmUp({exerciseId:'assisted-pull-up-machine',sets:[]}),false);
 assert.deepEqual(warmupPlan('assisted-pull-up-machine',40),[]);
 assert.ok(warmupPlan('lat-pulldown',60).length,'other machines still warm up');
});
