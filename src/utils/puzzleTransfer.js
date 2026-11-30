import { bech32m } from 'bech32';
import { address, ECPair, Transaction, TransactionBuilder } from 'bitcoinjs-lib';
import { Buffer } from 'buffer';
import { openDB } from 'idb';
import { BITCOIN_PUZZLES } from '../data/puzzles';

const explorer = 'https://mempool.space/api';
const secondExplorer = 'https://blockstream.info/api';
const slipstream = 'https://slipstream.mara.com/api';
const txidPattern = /^[0-9a-f]{64}$/;
const maxMoney = 2100000000000000;

export function canClaimPuzzle(source) {
  return BITCOIN_PUZZLES.some(puzzle => puzzle.address === source && !puzzle.isTest && !puzzle.solved);
}

export function recipientScript(recipient, source) {
  let script;
  if (/^bc1p/i.test(recipient)) {
    const { prefix, words } = bech32m.decode(recipient);
    const program = Buffer.from(bech32m.fromWords(words.slice(1)));
    if (prefix !== 'bc' || words[0] !== 1 || program.length !== 32) throw new Error('Invalid Taproot address');
    script = Buffer.concat([Buffer.from([0x51, 0x20]), program]);
  } else {
    script = address.toOutputScript(recipient);
  }
  if (script.equals(address.toOutputScript(source))) throw new Error('Recipient matches the puzzle');
  return script;
}

async function request(url, options) {
  const response = await fetch(url, {
    cache: 'no-store', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(15000), ...options
  });
  if (!response.ok) throw new Error('Request failed');
  return response;
}

export async function getSlipstreamRates() {
  const res = await request(`${slipstream}/rates`);
  const { submit_fee_rate: minimum, effective_rate: mineable } = await res.json();
  if (!Number.isFinite(minimum) || minimum <= 0 || !Number.isFinite(mineable) || mineable <= 0) {
    throw new Error('Invalid Slipstream fee rates');
  }
  return { minimum, mineable };
}

function outpoint({ txid, vout }) {
  return `${txid}:${vout}`;
}

async function listConfirmedInputs(api, source) {
  const res = await request(`${api}/address/${source}/utxo`);
  const utxos = await res.json();
  const inputs = utxos.filter(row => row.status?.confirmed === true).map(({ txid, vout, value }) => {
    if (!txidPattern.test(txid) || !Number.isInteger(vout) || vout < 0 || vout > 0xffffffff ||
        !Number.isSafeInteger(value) || value < 0 || value > maxMoney) {
      throw new Error('Invalid puzzle output');
    }
    return { txid, vout, value };
  });
  if (new Set(inputs.map(outpoint)).size !== inputs.length) throw new Error('Duplicate puzzle outputs');
  return inputs.sort((a, b) => a.txid.localeCompare(b.txid) || a.vout - b.vout);
}

export async function getPuzzleInputs(source) {
  if (!canClaimPuzzle(source)) throw new Error('Unsupported puzzle');
  const [inputs, second] = await Promise.all([
    listConfirmedInputs(explorer, source), listConfirmedInputs(secondExplorer, source)
  ]);
  if (JSON.stringify(inputs) !== JSON.stringify(second)) throw new Error('Puzzle outputs disagree');
  return inputs;
}

export async function loadPuzzleParents(source, inputs) {
  if (!canClaimPuzzle(source)) throw new Error('Unsupported puzzle');
  const script = address.toOutputScript(source);
  const txids = [...new Set(inputs.map(input => input.txid))];
  const parents = new Map();
  for (let offset = 0; offset < txids.length; offset += 6) {
    await Promise.all(txids.slice(offset, offset + 6).map(async txid => {
      if (!txidPattern.test(txid)) throw new Error('Invalid transaction ID');
      const res = await request(`${explorer}/tx/${txid}/hex`);
      const tx = Transaction.fromHex(await res.text());
      if (tx.getId() !== txid) throw new Error('Previous transaction ID does not match');
      parents.set(txid, tx);
    }));
  }
  return inputs.map(input => {
    const tx = parents.get(input.txid);
    const output = tx.outs[input.vout];
    if (!output || !output.script.equals(script) || output.value !== input.value) {
      throw new Error('Previous output does not match the puzzle');
    }
    return tx;
  });
}

function paymentSize(inputCount, outputLength) {
  // A compressed low-S P2PKH input uses at most 148 bytes including its signature.
  const inputCountLength = inputCount < 253 ? 1 : 3;
  return 8 + inputCountLength + 148 * inputCount + 1 + 9 + outputLength;
}

export function quotePuzzleTransfer(source, recipient, inputs, rate, minimum) {
  const output = recipientScript(recipient, source);
  const size = paymentSize(inputs.length, output.length);
  const total = inputs.reduce((sum, input) => sum + input.value, 0);
  if (!inputs.length || size > 100000 || !Number.isSafeInteger(total) || total > maxMoney ||
      !/^\d+(\.\d{1,2})?$/.test(rate) || Number(rate) <= 0 || Number(rate) < minimum) return null;

  const fee = Math.ceil(size * Math.round(Number(rate) * 100) / 100);
  const dust = 3 * (9 + output.length + (output[0] === 0 || output[0] === 0x51 ? 67 : 148));
  if (!Number.isSafeInteger(fee) || total - fee < dust) return null;
  return { fee, amount: total - fee };
}

export function signPuzzleTransfer(source, recipient, inputs, parents, quote, wif) {
  if (!canClaimPuzzle(source)) throw new Error('Unsupported puzzle');
  const key = ECPair.fromWIF(wif);
  if (!key.compressed || key.getAddress() !== source) throw new Error('Key does not match the puzzle');
  const builder = new TransactionBuilder();
  builder.setVersion(2);
  inputs.forEach(({ vout }, index) => builder.addInput(parents[index], vout));
  builder.addOutput(recipientScript(recipient, source), quote.amount);
  inputs.forEach((_, index) => builder.sign(index, key, undefined, Transaction.SIGHASH_ALL));
  const tx = builder.build();
  return { txid: tx.getId(), hex: tx.toHex(), vsize: tx.virtualSize() };
}

function openTransfers() {
  return openDB('PuzzleTransfers', 1, { upgrade(db) { db.createObjectStore('attempts'); } });
}

export async function getPuzzleAttempt(source) {
  const db = await openTransfers();
  try {
    return await db.get('attempts', source);
  } finally {
    db.close();
  }
}

export async function reservePuzzleAttempt(source, attempt) {
  const db = await openTransfers();
  try {
    const tx = db.transaction('attempts', 'readwrite');
    const existing = await tx.store.get(source);
    if (!existing) await tx.store.add(attempt, source);
    await tx.done;
    return { attempt: existing || attempt, created: !existing };
  } finally {
    db.close();
  }
}

export async function submitPuzzleTransfer(hex) {
  const res = await request(`${slipstream}/transactions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tx_hex: hex })
  });
  if ((await res.json()).status !== 'success') throw new Error('Submission not acknowledged');
}

export async function getPuzzleTransferStatus(txid) {
  if (!txidPattern.test(txid)) throw new Error('Invalid transaction ID');
  const res = await request(`${slipstream}/transactions/status?tx_id=${txid}`);
  const { transaction, is_next_block: nextBlock } = await res.json();
  if (transaction?.txid !== txid || typeof transaction.status?.confirmed !== 'boolean') {
    throw new Error('Unrecognized Slipstream status');
  }
  if (transaction.status.confirmed) return 'confirmed';
  return nextBlock === true ? 'nextBlock' : 'pending';
}
