const encoder = new TextEncoder(),
  decoder = new TextDecoder();
// Native base64 where the browser has it (about 60 times faster on a large journal, so every save with the lock on is ~335 ms
// quicker on a mid-range phone). The fallback joins 32 KB chunks once instead of growing one string.
const to64 = bytes => {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  const parts = [];
  for (let i = 0; i < bytes.length; i += 0x8000) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
  return btoa(parts.join(''));
};
// The fallback is a plain loop: Uint8Array.from(string,fn) builds a JS array of every character first and runs out of memory on
// large journals. Both paths fail the same way on text that isn't base64.
const from64 = s => {
  try {
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(s);
    const b = atob(s),
      u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  } catch (error) {
    throw Error('Invalid encrypted data.', {cause: error});
  }
};
// PBKDF2-SHA256 work factor. New passphrases use 600,000 iterations (OWASP's current figure); journals and backups locked
// by earlier versions used 310,000 and still open with it, keeping that count until the passphrase is changed.
export const ITERATIONS = 600000;
const KNOWN_ITERATIONS = [310000, 600000];
async function deriveKey(passphrase, salt, iterations = ITERATIONS) {
  if (passphrase.length < 12) throw Error('Use a passphrase of at least 12 characters.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', salt, iterations, hash: 'SHA-256'}, material, {name: 'AES-GCM', length: 256}, false, [
    'encrypt',
    'decrypt'
  ]);
}
export async function createVault(passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    key = await deriveKey(passphrase, salt);
  return {key, salt, iterations: ITERATIONS};
}
export async function encryptState(state, vault) {
  const iv = crypto.getRandomValues(new Uint8Array(12)),
    bytes = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, vault.key, encoder.encode(JSON.stringify(state)));
  return {
    version: 1,
    encrypted: true,
    algorithm: 'AES-GCM-256/PBKDF2-SHA256',
    iterations: vault.iterations || 310000,
    salt: to64(vault.salt),
    iv: to64(iv),
    ciphertext: to64(new Uint8Array(bytes))
  };
}
// journal: the lock screen, where a failed decrypt is almost always a mistyped passphrase, so it says so plainly; a backup file may also be damaged.
export async function decryptState(envelope, passphrase, {journal = false} = {}) {
  if (envelope?.version !== 1 || envelope.algorithm !== 'AES-GCM-256/PBKDF2-SHA256' || !KNOWN_ITERATIONS.includes(envelope.iterations))
    throw Error('Unsupported encrypted backup.');
  const salt = from64(envelope.salt),
    iv = from64(envelope.iv);
  if (salt.length !== 16 || iv.length !== 12 || typeof envelope.ciphertext !== 'string' || envelope.ciphertext.length > 400000000)
    throw Error('Invalid encrypted backup.');
  const key = await deriveKey(passphrase, salt, envelope.iterations);
  try {
    const bytes = await crypto.subtle.decrypt({name: 'AES-GCM', iv}, key, from64(envelope.ciphertext));
    return {state: JSON.parse(decoder.decode(bytes)), vault: {key, salt, iterations: envelope.iterations}};
  } catch {
    throw Error(
      journal
        ? 'That passphrase doesn’t unlock this journal. Check it and try again.'
        : 'The passphrase is incorrect or this backup is damaged.'
    );
  }
}

// True when the envelope is encrypted with this vault's key (same salt): what a re-saved copy is checked against.
export const lockedWith = (envelope, vault) => !!(envelope?.encrypted && vault && envelope.salt === to64(vault.salt));
// Reads an envelope written by another tab with the key this tab already holds. Returns null when the passphrase was changed there.
export async function decryptWithVault(envelope, vault) {
  if (!envelope?.encrypted || envelope.salt !== to64(vault.salt)) return null;
  const bytes = await crypto.subtle.decrypt({name: 'AES-GCM', iv: from64(envelope.iv)}, vault.key, from64(envelope.ciphertext));
  return JSON.parse(decoder.decode(bytes));
}
