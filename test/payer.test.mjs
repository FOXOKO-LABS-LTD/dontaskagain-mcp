// 0.1.11: payer_account — the agent may suggest one of ITS bound accounts as the payer of an x402 payment (x402_pay,
// the TRON resources of a transfer); sent only to a wallet that lists it in `accepts`; the result says only that
// another account paid (its id only when it is the agent's).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as c from '../dist/crypto.js';
import { Agent, FIELDS_BY_TYPE } from '../dist/agent.js';
import { callTool, requestAnswer, requestSummary, tools } from '../dist/mcp.js';
import { hintFor } from '../dist/hints.js';
import { fakeMailbox, fakeExtension } from './fake.mjs';

const AG = 'ag_payagent1', TOKEN = `aw_${AG}_SECRETSECRET`;
const ACCOUNTS = [
  { id: 'acc_main0001', name: 'main', addresses: { tron: 'TSZuTestAddr', evm: '0x1111111111111111111111111111111111111111' } },
  { id: 'acc_base0002', name: 'base payer', addresses: { evm: '0x2222222222222222222222222222222222222222' } },
  { id: 'acc_tron0003', name: 'tron only', addresses: { tron: 'TXyzTestAddr' } },
];
async function world({ accepts = ['client', 'payer_account'] } = {}) {
  const walletPriv = { sig: c.generateKeys().sig_priv, kex: c.generateKeys().kex_priv };
  const W = { sig: c.ed25519Pub(walletPriv.sig), kex: c.x25519Pub(walletPriv.kex) };
  const box = fakeMailbox({ walletKeys: W, agents: { [TOKEN]: AG } });
  const url = await box.listen();
  const code = c.randomB64u(16);
  const ext = fakeExtension({ box, walletPriv, codes: { [AG]: code }, agentExtra: { accounts: ACCOUNTS, allowed_types: ['transfer', 'x402_pay'] }, viewExtra: { accepts } });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'daa-pay-'));
  const cfg = { url, token: TOKEN, walletBundle: c.bundle(W.sig, W.kex), pairCode: code, home, log: () => {} };
  const a = new Agent(cfg).init();
  await a.pairIfNeeded(); await a.waitUntil(() => a.paired, 5);
  return { a, box, ext, close: async () => { await box.close(); fs.rmSync(home, { recursive: true, force: true }); } };
}
const transfer = { type: 'transfer', network: 'tron', asset: 'USDT', to: 'TDp9tmfuQhS2SB7Kzhp3FzexghLAZnUqFb', amount: '1', reason: 'test', wait_seconds: 0 };
const requests = (w) => w.ext.seen.filter((x) => x.payload.t === 'request').map((x) => x.payload);

test('payer_account: one of the agent\'s accounts (by name or id) goes inside the envelope as its id', async () => {
  const w = await world();
  try {
    const [r, err] = await callTool(w.a, 'wallet_request', { ...transfer, payer_account: 'base payer' });
    assert.equal(err, false, JSON.stringify(r));
    assert.equal(requests(w)[0].payer_account, 'acc_base0002');
    assert.ok(!(JSON.stringify(w.box.toWallet) + w.box.log.join('\n')).includes('acc_base0002'), 'encrypted');
  } finally { await w.close(); }
});

test('payer_account: only the agent\'s own accounts, with an EVM address; TRON transfers and x402_pay only', async () => {
  const w = await world();
  try {
    const [r1, e1] = await callTool(w.a, 'wallet_request', { ...transfer, payer_account: 'acc_other9999' });
    assert.equal(e1, true); assert.equal(r1.error.code, 'ACCOUNT_NOT_BOUND'); assert.equal(r1.error.detail.field, 'payer_account');
    const [r2, e2] = await callTool(w.a, 'wallet_request', { ...transfer, payer_account: 'tron only' });
    assert.equal(e2, true); assert.equal(r2.error.code, 'ACCOUNT_NO_ADDRESS');
    const [r3, e3] = await callTool(w.a, 'wallet_request', { type: 'transfer', network: 'evm:8453', asset: 'USDC', to: '0x3333333333333333333333333333333333333333', amount: '1', reason: 't', payer_account: 'base payer', wait_seconds: 0 });
    assert.equal(e3, true); assert.equal(r3.error.code, 'BAD_REQUEST'); assert.equal(r3.error.detail.field, 'payer_account');
    const [r4, e4] = await callTool(w.a, 'wallet_request', { type: 'swap', network: 'tron', asset_in: 'TRX', asset_out: 'USDT', amount_in: '1', reason: 't', payer_account: 'base payer', wait_seconds: 0 });
    assert.equal(e4, true); assert.equal(r4.error.code, 'BAD_REQUEST');
    assert.equal(requests(w).length, 0, 'nothing sent');
    assert.ok(FIELDS_BY_TYPE.x402_pay.includes('payer_account') && FIELDS_BY_TYPE.transfer.includes('payer_account'));
    const fetch = tools().find((t) => t.name === 'wallet_x402_fetch');
    assert.ok(fetch.inputSchema.properties.payer_account);
  } finally { await w.close(); }
});

test('payer_account to an older wallet (its view does not list it): PAYER_ACCOUNT_UNSUPPORTED, nothing sent', async () => {
  const w = await world({ accepts: ['client'] });
  try {
    const [r, err] = await callTool(w.a, 'wallet_request', { ...transfer, payer_account: 'base payer' });
    assert.equal(err, true);
    assert.equal(r.error.code, 'PAYER_ACCOUNT_UNSUPPORTED');
    assert.match(r.hint.do, /without payer_account/);
    assert.equal(requests(w).length, 0);
    // without it the request goes as before
    const [ok, e2] = await callTool(w.a, 'wallet_request', transfer);
    assert.equal(e2, false, JSON.stringify(ok));
    assert.equal(requests(w)[0].payer_account, undefined);
  } finally { await w.close(); }
});

test('RESOURCE_PAYMENT_FAILED hint: no account could pay; payer_account or the human\'s choice in the window', () => {
  const r = requestAnswer({ request_id: 'awr_4', status: 'rejected', error: { code: 'INSUFFICIENT_BALANCE', message: '', detail: { code: 'RESOURCE_PAYMENT_FAILED' } } });
  assert.match(r.hint.do, /payer_account/);
  assert.match(r.hint.do, /window/);
  assert.match(r.hint.tell_human, /choose the payer in the wallet window/);
  assert.ok(hintFor('PAYER_ACCOUNT_UNSUPPORTED'));
});

test('the summary says another account paid (its id only when the wallet gives it)', () => {
  assert.match(requestSummary({ request_id: 'awr_1', status: 'confirmed', paid_by: { other_account: true } }), /paid by another account of the human/);
  assert.match(requestSummary({ request_id: 'awr_1', status: 'confirmed', paid_by: { other_account: true, account: 'acc_base0002' } }), /paid by your account acc_base0002/);
  assert.doesNotMatch(requestSummary({ request_id: 'awr_1', status: 'confirmed' }), /paid by/);
});
