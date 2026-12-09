// A muscle map keeps 0-set muscles (1.15.10) but a map with nothing above 0 is refused, not drawn blank.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCard} from '../dist/coach-blocks.js';
test('an all-zero muscle map is refused rather than drawn blank',()=>{
 assert.match(parseCard({type:'muscles',raw:JSON.stringify({title:'This week',unit:'sets',load:{chest:0,lats:0}})}).error,/no muscles/);
});
