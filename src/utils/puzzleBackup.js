export const MIN_PUZZLE_PASSPHRASE_LENGTH = 16;

const encoder = new TextEncoder();
const backupVersion = 1;

async function deriveBackupKey(passphrase, salt, usage) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

export async function preparePuzzleBackup(passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveBackupKey(passphrase, salt, 'encrypt');
  return { key, salt };
}

export async function encryptPuzzleFind(secret, address, { key, salt }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(address) },
    key,
    encoder.encode(JSON.stringify(secret))
  );
  return { version: backupVersion, salt, iv, ciphertext };
}

export async function decryptPuzzleFind({ address, backup }, passphrase) {
  if (backup.version !== backupVersion) throw new Error('Unsupported backup version');
  const key = await deriveBackupKey(passphrase, backup.salt, 'decrypt');
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: backup.iv, additionalData: encoder.encode(address) },
    key,
    backup.ciphertext
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}
