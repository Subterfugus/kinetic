// Backup size limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {backupBytes,MAX_BACKUP,restorable,tooLarge} from '../dist/settings.js';

test('a backup is measured in UTF-8 bytes, not string length',()=>{
 assert.equal(backupBytes('abc'),3);
 // "é" is one UTF-16 unit but two bytes; an emoji is two units and four bytes.
 assert.equal(backupBytes('é'),2);
 assert.equal(backupBytes('💪'),4);
 assert.ok(backupBytes('é'.repeat(10))>'é'.repeat(10).length);
});

test('restorable uses the restore limit, inclusive, as Restore refuses only files over it',()=>{
 assert.equal(MAX_BACKUP,200*1024*1024);
 assert.equal(restorable(MAX_BACKUP),true);
 assert.equal(restorable(MAX_BACKUP+1),false);
 assert.match(tooLarge(MAX_BACKUP+1),/201 MB, over the 200 MB/);
 assert.match(tooLarge(MAX_BACKUP+1),/isn’t counted as a backup/);
});
