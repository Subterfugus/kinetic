// Integration review of the merged branches after 1.15.11: rules that only meet once the features are combined.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {validateState,repairState} from '../dist/validation.js';

test('repair keeps one running fast when a journal holds two, instead of failing the whole repair',()=>{
 const now=Date.UTC(2026,11,10,12),h=3600000,run=(id,start)=>({id,date:'2026-12-10',start,end:null,target:16,note:''});
 const s={...initialState(),fasting:[run('f1',now-5*h),run('f2',now-3*h),{id:'f0',date:'2026-12-08',start:now-60*h,end:now-44*h,target:16,note:''}]};
 assert.throws(()=>validateState(structuredClone(s)),/one fast/);
 const r=repairState(s);
 assert.deepEqual(r.state.fasting.map(f=>f.id),['f1','f0']);
 assert.ok(r.dropped.includes('1 fasting record'),r.dropped.join('; '));
});
