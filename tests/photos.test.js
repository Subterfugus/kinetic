// Filtering progress photos.
import test from 'node:test';
import {studioView} from '../dist/photos.js';
import assert from 'node:assert/strict';

const T='2026-10-10';

test('the photo filter decides what Compare and Time-lapse can use',()=>{
 const p=(id,pose)=>({id,date:T,caption:'',data:'data:image/jpeg;base64,AA',pose}),C={state:{photos:[p('1','front'),p('2','front'),p('3','front'),p('4','side')]},ui:{}};
 let h=studioView(C);assert.match(h,/photo-compare/);assert.match(h,/photo-lapse/);
 C.ui.photoPose='side';h=studioView(C);assert.ok(!/photo-compare|photo-lapse/.test(h));assert.match(h,/Add one more side photo to compare, or two more side photos for a time-lapse/);
 C.ui.photoPose='back';h=studioView(C);assert.match(h,/No back photos yet/);
});
