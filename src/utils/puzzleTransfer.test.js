/** @jest-environment node */
import { Buffer } from 'buffer';
import { address, ECPair, ECSignature, script, Transaction } from 'bitcoinjs-lib';
import BigInteger from 'bigi';
import {
  canClaimPuzzle, getPuzzleInputs, getPuzzleTransferStatus, getSlipstreamRates, loadPuzzleParents,
  quotePuzzleTransfer, recipientScript, signPuzzleTransfer, submitPuzzleTransfer
} from './puzzleTransfer';

jest.mock('../data/puzzles', () => ({
  BITCOIN_PUZZLES: [
    { address: '187NV15KwFeijFa4EHCXyTFJA9Hvdjo4y8' },
    { address: '1PWo3JeB9jrGwfHDNpdGK54CRas7fsVzXU', isTest: true }
  ]
}));

const source = '187NV15KwFeijFa4EHCXyTFJA9Hvdjo4y8';
const recipient = address.toBech32(Buffer.alloc(20, 7), 0, 'bc');
const key = new ECPair(BigInteger.fromHex('01abcd'));
const sourceScript = address.toOutputScript(source);

function makeParent(value, marker, output = sourceScript) {
  const tx = new Transaction();
  tx.addInput(Buffer.alloc(32, marker), 0);
  tx.addOutput(output, value);
  return tx;
}

const parents = [makeParent(250000, 1), makeParent(120000, 2)];
const inputs = parents.map(parent => ({ txid: parent.getId(), vout: 0, value: parent.outs[0].value }));
const originalFetch = global.fetch;

afterEach(() => { global.fetch = originalFetch; });

test('validates mainnet recipients, including BIP350 Taproot, and limits the claim to puzzle addresses', () => {
  const taproot = 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0';
  expect(recipientScript(taproot, source).toString('hex').slice(0, 4)).toBe('5120');
  expect(recipientScript(recipient, source)).toEqual(address.toOutputScript(recipient));
  expect(() => recipientScript(source, source)).toThrow();
  expect(() => recipientScript(address.toBech32(Buffer.alloc(20, 7), 0, 'tb'), source)).toThrow();
  expect(() => recipientScript(taproot.slice(0, -1) + 'q', source)).toThrow();
  expect(canClaimPuzzle(source)).toBe(true);
  expect(canClaimPuzzle(recipient)).toBe(false);
  expect(canClaimPuzzle('1PWo3JeB9jrGwfHDNpdGK54CRas7fsVzXU')).toBe(false);
});

test('uses all reviewed inputs, pays the approved amount, and retries byte for byte', () => {
  const quote = quotePuzzleTransfer(source, recipient, inputs, '4.25', 2);
  const wif = key.toWIF();
  const signed = signPuzzleTransfer(source, recipient, inputs, parents, quote, wif);
  const tx = Transaction.fromHex(signed.hex);
  expect(signed.txid).toBe(tx.getId());
  expect(tx.ins).toHaveLength(2);
  expect(tx.outs).toEqual([{ script: address.toOutputScript(recipient), value: quote.amount }]);
  expect(quote.fee + quote.amount).toBe(370000);
  expect(quote.fee / signed.vsize).toBeGreaterThanOrEqual(4.25);
  tx.ins.forEach((input, index) => {
    expect(Buffer.from(input.hash).reverse().toString('hex')).toBe(inputs[index].txid);
    const [signature, pubkey] = script.decompile(input.script);
    const { hashType, signature: decoded } = ECSignature.parseScriptSignature(signature);
    expect(pubkey).toEqual(key.getPublicKeyBuffer());
    expect(hashType).toBe(Transaction.SIGHASH_ALL);
    expect(key.verify(tx.hashForSignature(index, sourceScript, hashType), decoded)).toBe(true);
  });
  expect(signPuzzleTransfer(source, recipient, inputs, parents, quote, wif)).toEqual(signed);
  expect(() => signPuzzleTransfer(source, recipient, inputs, parents, quote,
    new ECPair(BigInteger.valueOf(3)).toWIF())).toThrow();
  expect(quotePuzzleTransfer(source, recipient, inputs, '1.99', 2)).toBeNull();
  expect(quotePuzzleTransfer(source, recipient, inputs, '99999', 2)).toBeNull();
});

test('verifies previous transaction IDs, scripts and values before quoting', async () => {
  const wrongScript = makeParent(500000, 3, address.toOutputScript(recipient));
  global.fetch = jest.fn(async url => ({
    ok: true,
    text: async () => {
      const found = [...parents, wrongScript].find(parent => url.includes(parent.getId()));
      return (found || parents[0]).toHex();
    }
  }));
  expect((await loadPuzzleParents(source, inputs)).map(tx => tx.getId())).toEqual(inputs.map(input => input.txid));
  await expect(loadPuzzleParents(source, [{ ...inputs[0], value: 500000 }])).rejects.toThrow();
  await expect(loadPuzzleParents(source, [{ txid: wrongScript.getId(), vout: 0, value: 500000 }])).rejects.toThrow();
  await expect(loadPuzzleParents(source, [{ ...inputs[0], txid: 'a'.repeat(64) }])).rejects.toThrow();
});

test('reads confirmed outputs and sends only signed hex to the official endpoint', async () => {
  const txid = inputs[0].txid;
  global.fetch = jest.fn(async url => ({
    ok: true,
    json: async () => {
      if (url.endsWith('/utxo')) return [
        { ...inputs[0], status: { confirmed: true } }, { ...inputs[1], status: { confirmed: false } }
      ];
      if (url.endsWith('/rates')) return { submit_fee_rate: 2, effective_rate: 6 };
      if (url.endsWith('/transactions')) return { status: 'success' };
      return { transaction: { txid, status: { confirmed: false } }, is_next_block: true };
    }
  }));
  await expect(getPuzzleInputs(source)).resolves.toEqual([inputs[0]]);
  await expect(getSlipstreamRates()).resolves.toEqual({ minimum: 2, mineable: 6 });
  await expect(submitPuzzleTransfer('abcdef')).resolves.toBeUndefined();
  expect(global.fetch).toHaveBeenCalledWith('https://slipstream.mara.com/api/transactions', expect.objectContaining({
    method: 'POST', redirect: 'error', body: '{"tx_hex":"abcdef"}'
  }));
  await expect(getPuzzleTransferStatus(txid)).resolves.toBe('nextBlock');
  await expect(getPuzzleTransferStatus('b'.repeat(64))).rejects.toThrow();
});

test('stops when the two sources disagree about the confirmed inputs', async () => {
  global.fetch = jest.fn(async url => ({
    ok: true, json: async () => url.includes('blockstream.info') ? [] : [{ ...inputs[0], status: { confirmed: true } }]
  }));
  await expect(getPuzzleInputs(source)).rejects.toThrow('Puzzle outputs disagree');
});
