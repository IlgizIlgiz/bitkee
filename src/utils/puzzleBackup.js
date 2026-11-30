import { Buffer } from 'buffer';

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

export function serializePuzzleBackup({ address, puzzleName, backup }) {
  const { version, salt, iv, ciphertext } = backup;
  return JSON.stringify({
    address, puzzleName, backup: {
      version,
      salt: Buffer.from(salt).toString('base64'),
      iv: Buffer.from(iv).toString('base64'),
      ciphertext: Buffer.from(ciphertext).toString('base64')
    }
  });
}

export function parsePuzzleBackup(text) {
  const { address, puzzleName, backup } = JSON.parse(text);
  if (typeof address !== 'string' || !/^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(address) ||
      typeof puzzleName !== 'string' || puzzleName.length > 100 || backup?.version !== backupVersion ||
      ![backup.salt, backup.iv, backup.ciphertext].every(value => typeof value === 'string')) {
    throw new Error('Invalid puzzle backup');
  }
  const salt = Buffer.from(backup.salt, 'base64');
  const iv = Buffer.from(backup.iv, 'base64');
  const ciphertext = Buffer.from(backup.ciphertext, 'base64');
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length <= 16 || ciphertext.length > 4096) {
    throw new Error('Invalid puzzle backup');
  }
  return { address, puzzleName, backup: { version: backupVersion, salt: Uint8Array.from(salt),
    iv: Uint8Array.from(iv), ciphertext: Uint8Array.from(ciphertext).buffer } };
}
