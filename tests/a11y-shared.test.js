// Shared accessibility helpers in ui.js: button labels and toggle state, metric units, destructive dialog verbs, passphrase fields.
import test from 'node:test';
import assert from 'node:assert/strict';
import {btn,metric,actionVerb,field} from '../dist/ui.js';

test('btn keeps its old output without the fifth argument',()=>{
 assert.equal(btn('Save','save','primary'),'<button type="button" class="btn primary" data-action="save">Save</button>');
});

test('btn takes an aria-label as a string, escaped',()=>{
 assert.match(btn('Edit','edit-weight:w-1','small','','Edit "81 kg" <today>'),/ aria-label="Edit &quot;81 kg&quot; &lt;today&gt;">Edit<\/button>$/);
 assert.doesNotMatch(btn('Edit','x','','',''),/aria-label/);
});

test('btn takes {aria, pressed} for a toggle',()=>{
 assert.match(btn('Volume','overlay:volume','','',{pressed:true}),/ aria-pressed="true"/);
 assert.match(btn('Volume','overlay:volume','','',{aria:'Show volume',pressed:false}),/ aria-label="Show volume" aria-pressed="false"/);
 assert.doesNotMatch(btn('Volume','overlay:volume','','',{aria:'Show volume'}),/aria-pressed/);
});

test('metric leaves the unit off a missing value',()=>{
 assert.doesNotMatch(metric('Weight','—','kg','No weigh-in','weight'),/<span>kg<\/span>/);
 assert.match(metric('Weight','81.4','kg','Today','weight'),/81\.4<span>kg<\/span>/);
});

test('destructive titles name their verb',()=>{
 assert.equal(actionVerb('Delete this fast?'),'Delete');
 assert.equal(actionVerb('Remove the passphrase lock?'),'Remove');
 assert.equal(actionVerb('reset the atlas'),'Reset');
 assert.equal(actionVerb('Discard this workout?'),'Discard');
 assert.equal(actionVerb('Skip Full body B?'),'');
 assert.equal(actionVerb('Deleted items'),'');
});

test('a new passphrase field states its minimum and has a Show button; its confirmation does not repeat the hint',()=>{
 const set=field('passphrase','Passphrase','','password','required minlength="12" autocomplete="new-password"');
 assert.match(set,/<small id="help-passphrase">At least 12 characters\.<\/small>/);
 assert.match(set,/aria-describedby="help-passphrase"/);
 assert.match(set,/data-pass-toggle>Show<\/button>/);
 assert.doesNotMatch(field('confirm','Confirm passphrase','','password','required minlength="12" autocomplete="new-password"'),/At least/);
 assert.doesNotMatch(field('passphrase','Passphrase','','password','required minlength="12" autocomplete="current-password"'),/At least/);
 assert.doesNotMatch(field('name','Name'),/data-pass-toggle/);
});
