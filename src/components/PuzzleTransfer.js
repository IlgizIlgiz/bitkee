import React, { useEffect, useRef, useState } from 'react';
import {
  getPuzzleAttempt, getPuzzleInputs, getPuzzleTransferStatus, getSlipstreamRates,
  loadPuzzleParents, quotePuzzleTransfer, reservePuzzleAttempt, signPuzzleTransfer, submitPuzzleTransfer
} from '../utils/puzzleTransfer';

const formatBTC = sats => (sats / 100000000).toFixed(8) + ' BTC';

function PuzzleTransfer({ source, recipient, wif }) {
  const [ready, setReady] = useState(false);
  const [plan, setPlan] = useState(null);
  const [rate, setRate] = useState('');
  const [attempt, setAttempt] = useState(null);
  const [status, setStatus] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  useEffect(() => {
    let active = true;
    getPuzzleAttempt(source).then(existing => {
      if (active) {
        setAttempt(existing || null);
        setReady(true);
      }
    }).catch(() => {
      if (active) setMessage('Could not read local transfer history. Reload and unlock the find to try again.');
    });
    return () => { active = false; };
  }, [source]);

  const txid = attempt?.txid;
  useEffect(() => {
    if (!txid || busy) return;
    let active = true;
    const refresh = async () => {
      try {
        const result = await getPuzzleTransferStatus(txid);
        if (active) setStatus(result);
      } catch {
        if (active) setStatus(previous => previous || 'unknown');
      }
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [txid, busy]);

  const quote = plan && quotePuzzleTransfer(source, recipient, plan.inputs, rate, plan.rates.minimum);

  const run = async (operation, failure) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await operation();
    } catch {
      setMessage(failure);
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const prepare = () => run(async () => {
    setPlan(null);
    const [inputs, rates] = await Promise.all([getPuzzleInputs(source), getSlipstreamRates()]);
    if (!inputs.length) {
      setMessage('There are no confirmed outputs to claim.');
      return;
    }
    const parents = await loadPuzzleParents(source, inputs);
    setRate(String(Math.ceil(Math.max(rates.minimum, rates.mineable) * 100) / 100));
    setPlan({ inputs, parents, rates });
  }, 'Could not verify the puzzle outputs or get a Slipstream fee quote. Try again.');

  const send = () => run(async () => {
    if (!quote) return;
    const [inputs, rates] = await Promise.all([getPuzzleInputs(source), getSlipstreamRates()]);
    if (JSON.stringify(inputs) !== JSON.stringify(plan.inputs) || Number(rate) < rates.minimum) {
      setPlan(null);
      setMessage('The outputs or minimum fee changed. Review a fresh quote before sending.');
      return;
    }
    const signed = signPuzzleTransfer(source, recipient, inputs, plan.parents, quote, wif);
    if (quote.fee / signed.vsize < Number(rate)) throw new Error('Signed fee rate is too low');
    const { attempt: saved, created } = await reservePuzzleAttempt(source, {
      ...quote, inputs, recipient, txid: signed.txid
    });
    setAttempt(saved);
    setStatus('unknown');
    if (!created) return;
    await submitPuzzleTransfer(signed.hex);
    setStatus('pending');
  }, 'Could not complete submission. If a transaction ID is shown, check its status before retrying.');

  const retry = () => run(async () => {
    try {
      const current = await getPuzzleTransferStatus(txid);
      setStatus(current);
      return;
    } catch {
      // A missing acknowledgement is ambiguous. Only the identical transaction may be resent.
    }
    const parents = await loadPuzzleParents(source, attempt.inputs);
    const signed = signPuzzleTransfer(source, attempt.recipient, attempt.inputs, parents, attempt, wif);
    if (signed.txid !== txid) throw new Error('The signed transaction differs from the saved attempt');
    await submitPuzzleTransfer(signed.hex);
    setStatus('pending');
  }, 'Slipstream has not acknowledged this transaction. Keep the backup and check the saved transaction ID.');

  return (
    <section className="puzzle-backup-controls puzzle-transfer">
      <strong>Claim through MARA Slipstream</strong>
      {attempt ? (
        <>
          <div className="puzzle-transfer-totals">
            <span>Recipient</span><span className="puzzle-transfer-address">{attempt.recipient}</span>
            <span>Network fee</span><span>{formatBTC(attempt.fee)}</span>
            <span>You receive</span><span>{formatBTC(attempt.amount)}</span>
          </div>
          <a className="puzzle-transfer-address" href={`https://slipstream.mara.com/status?txid=${txid}`}
            target="_blank" rel="noopener noreferrer">{txid}</a>
          <small role="status">
            {status === 'confirmed' && 'Confirmed in a Bitcoin block.'}
            {status === 'nextBlock' && 'Slipstream estimates inclusion in its next block.'}
            {status === 'pending' && 'Submitted. Waiting for confirmation.'}
            {status === 'unknown' && 'Submission status is unknown.'}
          </small>
          {status === 'unknown' && (
            <button type="button" onClick={retry} disabled={busy} className="puzzle-segmented-btn">
              Check and retry same transaction
            </button>
          )}
        </>
      ) : (
        <>
          <div>
            <small>Recipient</small>
            <div className="puzzle-transfer-address">{recipient}</div>
          </div>
          {plan ? (
            <>
              <label>
                Fee rate (sat/vB)
                <input type="number" inputMode="decimal" step="0.01" min={plan.rates.minimum}
                  value={rate} onChange={event => setRate(event.target.value)} disabled={busy} />
              </label>
              <small>Slipstream mineable rate {plan.rates.mineable} sat/vB · minimum {plan.rates.minimum} sat/vB</small>
              {quote ? (
                <div className="puzzle-transfer-totals">
                  <span>Confirmed inputs</span><span>{plan.inputs.length}</span>
                  <span>Network fee</span><span>{formatBTC(quote.fee)}</span>
                  <span>You receive</span><span>{formatBTC(quote.amount)}</span>
                </div>
              ) : <small role="alert">Choose a valid fee rate that leaves a spendable output.</small>}
              <small>MARA can see the puzzle public key before confirmation. The private key stays in this browser.</small>
              <button type="button" onClick={send} disabled={busy || !quote} className="puzzle-segmented-btn active">
                Send via MARA
              </button>
            </>
          ) : (
            <button type="button" onClick={prepare} disabled={!ready || busy} className="puzzle-segmented-btn">
              Review Slipstream payment
            </button>
          )}
        </>
      )}
      {busy && <small role="status">Working…</small>}
      {message && <small role="alert">{message}</small>}
    </section>
  );
}

export default PuzzleTransfer;
