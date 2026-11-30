/** @jest-environment node */
import { webcrypto } from 'crypto';
import { decryptPuzzleFind, encryptPuzzleFind, preparePuzzleBackup } from './puzzleBackup';

Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

const passphrase = 'local test recovery passphrase';
const address = 'test-puzzle-address';
const secret = { wif: 'test-only-wif', hex: 'test-only-hex' };

test('recovers an encrypted find without storing the secret or recovery key in its envelope', async () => {
  const recovery = await preparePuzzleBackup(passphrase);
  const backup = await encryptPuzzleFind(secret, address, recovery);
  const second = await encryptPuzzleFind(secret, address, recovery);
  const nextRecovery = await preparePuzzleBackup(passphrase);

  expect(Object.keys(backup).sort()).toEqual(['ciphertext', 'iv', 'salt', 'version']);
  expect(second.iv).not.toEqual(backup.iv);
  expect(nextRecovery.salt).not.toEqual(backup.salt);
  await expect(decryptPuzzleFind({ address, backup }, passphrase)).resolves.toEqual(secret);
});

test('rejects a wrong passphrase, a different address, or altered ciphertext', async () => {
  const recovery = await preparePuzzleBackup(passphrase);
  const backup = await encryptPuzzleFind(secret, address, recovery);
  const changed = new Uint8Array(backup.ciphertext.slice(0));
  changed[0] ^= 1;

  await expect(decryptPuzzleFind({ address, backup }, 'wrong passphrase')).rejects.toBeDefined();
  await expect(decryptPuzzleFind({ address: 'different address', backup }, passphrase)).rejects.toBeDefined();
  await expect(decryptPuzzleFind({ address, backup: { ...backup, ciphertext: changed } }, passphrase))
    .rejects.toBeDefined();
});
