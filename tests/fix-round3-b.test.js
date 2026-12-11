// Round 3 fixes (b): backups measured in bytes against the same limit Restore uses, and the check that a re-saved copy is
// encrypted with the current passphrase.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MAX_BACKUP,backupBytes,restorable,tooLarge} from '../dist/settings.js';
import {createVault,encryptState,lockedWith} from '../dist/vault.js';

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

test('export and restore share one limit constant, and lastBackup is set only after the size check',()=>{
 const src=fs.readFileSync(new URL('../dist/settings.js',import.meta.url),'utf8');
 assert.equal((src.match(/200\*1024\*1024/g)||[]).length,1);
 assert.match(src,/file\.size>MAX_BACKUP/);
 const exp=src.slice(src.indexOf("a==='export-backup'"),src.indexOf("a==='import-backup'"));
 assert.ok(exp.indexOf('restorable(bytes)')>0&&exp.indexOf('restorable(bytes)')<exp.indexOf("setPref('lastBackup'"),'the size check comes before lastBackup is recorded');
 assert.ok(exp.indexOf('await download(')<exp.indexOf("setPref('lastBackup'"),'lastBackup is recorded only after the save');
 assert.doesNotMatch(exp,/text\.length/);
});

test('lockedWith accepts only an envelope made with that vault',async()=>{
 const a=await createVault('correct horse battery staple'),b=await createVault('correct horse battery staple');
 const env=await encryptState({x:1},a);
 assert.equal(lockedWith(env,a),true);
 assert.equal(lockedWith(env,b),false,'same passphrase, different salt');
 assert.equal(lockedWith({x:1},a),false,'plaintext');
 assert.equal(lockedWith(null,a),false);
 assert.equal(lockedWith(env,null),false);
});
