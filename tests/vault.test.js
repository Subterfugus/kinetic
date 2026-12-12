// Passphrase encryption of the journal.
import test from 'node:test';
import {createVault,encryptState,lockedWith,decryptState,decryptWithVault} from '../dist/vault.js';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';

test('lockedWith accepts only an envelope made with that vault',async()=>{
 const a=await createVault('correct horse battery staple'),b=await createVault('correct horse battery staple');
 const env=await encryptState({x:1},a);
 assert.equal(lockedWith(env,a),true);
 assert.equal(lockedWith(env,b),false,'same passphrase, different salt');
 assert.equal(lockedWith({x:1},a),false,'plaintext');
 assert.equal(lockedWith(null,a),false);
 assert.equal(lockedWith(env,null),false);
});

test('A large encrypted journal decrypts, and another tab can read it with the same key',async()=>{
 const vault=await createVault('correct horse battery'),s=initialState();
 s.photos=[{id:'p',date:'2026-01-01',caption:'',pose:'',data:'data:image/jpeg;base64,'+Buffer.alloc(3_000_000,7).toString('base64')}];
 const env=await encryptState(s,vault);
 const {state}=await decryptState(env,'correct horse battery');
 assert.equal(state.photos[0].data,s.photos[0].data);
 assert.deepEqual(await decryptWithVault(env,vault),state);
 const other=await createVault('correct horse battery');
 assert.equal(await decryptWithVault(env,other),null,'a different salt (passphrase changed elsewhere) is reported, not guessed');
});

test('the lock reads and writes the same base64 with or without native support',async()=>{
 const vault=await createVault('correct horse battery'),s=initialState();s.calories=Array.from({length:3000},(_,i)=>({id:'c'+i,date:'2026-01-01',kcal:500+i,description:'Meal '+i}));
 const native={to:Uint8Array.prototype.toBase64,from:Uint8Array.fromBase64};
 const plain=async()=>{delete Uint8Array.prototype.toBase64;delete Uint8Array.fromBase64;try{return await encryptState(s,vault)}finally{if(native.to)Uint8Array.prototype.toBase64=native.to;if(native.from)Uint8Array.fromBase64=native.from}};
 const a=await plain(),b=await encryptState(s,vault);
 for(const env of [a,b])assert.deepEqual(await decryptWithVault(env,vault),s);
 // Same salt either way, and a damaged envelope fails with one clear message.
 assert.equal(a.salt,b.salt);
 await assert.rejects(()=>decryptState({...a,salt:'%%%not base64%%%'},'correct horse battery'),/Invalid encrypted data/);
});
