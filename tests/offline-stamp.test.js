// The stamp in dist/sw.js that proves CACHE was bumped when an offline file changed (tests/check-assets.js).
import test from 'node:test';
import {offlineFingerprint} from './check-assets.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const SW=`const CACHE='kinetic-shell-v9';
// Offline files: kinetic-shell-v9 0123456789abcdef
const FILES=['/','/index.html','/app.js','/sw.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE)));
`;

const FILES={'/index.html':'<!doctype html>\n<title>Kinetic</title>\n','/app.js':'export const a=1;\nexport const b=2;\n'};

const crlf=t=>t.replaceAll('\n','\r\n');

test('LF and CRLF copies of the same files give the same digest, and the stamp line is found in both',()=>{
 const lf=offlineFingerprint(SW,f=>FILES[f]),win=offlineFingerprint(crlf(SW),f=>crlf(FILES[f]));
 assert.match(lf.digest,/^[0-9a-f]{16}$/);assert.equal(win.digest,lf.digest);
 assert.equal(lf.cache,'kinetic-shell-v9');assert.equal(win.cache,'kinetic-shell-v9');
 assert.deepEqual([...win.stamp].slice(1),['kinetic-shell-v9','0123456789abcdef']);assert.deepEqual([...lf.stamp].slice(1),[...win.stamp].slice(1));
});

test('the CACHE name and the stamp line do not change the digest; a change to sw.js or an offline file does',()=>{
 const base=offlineFingerprint(SW,f=>FILES[f]).digest;
 assert.equal(offlineFingerprint(SW.replace('v9','v10').replace('0123456789abcdef','fedcba9876543210'),f=>FILES[f]).digest,base);
 assert.notEqual(offlineFingerprint(SW+'// more\n',f=>FILES[f]).digest,base);
 assert.notEqual(offlineFingerprint(SW,f=>f==='/app.js'?FILES[f]+'x':FILES[f]).digest,base);
});

test('the real dist/sw.js gives one digest whatever its line endings',()=>{
 const sw=fs.readFileSync(new URL('../dist/sw.js',import.meta.url),'utf8'),read=f=>fs.readFileSync(new URL('../dist'+f,import.meta.url),'utf8');
 const lf=offlineFingerprint(sw.replaceAll('\r\n','\n'),read),win=offlineFingerprint(crlf(sw.replaceAll('\r\n','\n')),f=>crlf(read(f).replaceAll('\r\n','\n')));
 assert.equal(win.digest,lf.digest);assert.ok(win.stamp,'the stamp line is found in a CRLF sw.js');
});

test('the offline-files fingerprint matches, so CACHE was bumped for the current files',()=>{
 assert.match(fs.readFileSync(new URL('../dist/sw.js',import.meta.url),'utf8'),/^\/\/ Offline files: kinetic-shell-v\d+ [0-9a-f]{16}$/m);
 assert.doesNotThrow(()=>execFileSync(process.execPath,[fileURLToPath(new URL('./check-assets.js',import.meta.url))],{stdio:'pipe'}));
});
