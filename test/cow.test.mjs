// 0.1.8 (unreleased): EVM swaps through a signed CoW Protocol order — local checks, the appData of the wallet, the preview
// quote from a fake CoW API on loopback, and the request flow with the `swap` block from a fake wallet. No external traffic.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as c from '../dist/crypto.js';
import { Agent } from '../dist/agent.js';
import { callTool, requestAnswer } from '../dist/mcp.js';
import { appDataHash, appDataJson, checkSwapEvm, cowQuote, ETH_FLOW } from '../dist/cow.js';
import { validateIntent } from '../dist/validate.js';
import { hintFor } from '../dist/hints.js';
import { fakeMailbox, fakeExtension } from './fake.mjs';

const V = JSON.parse(fs.readFileSync(new URL('./fixtures/cow-vectors.json', import.meta.url)));
const EVM = '0xe46926E12dC753cfaaD3990dF980E31305389A14';
const code = (f) => { try { f(); } catch (e) { return [e.code, e.detail]; } return ['ok']; };

test('appData: the wallet template byte-for-byte and its keccak = the vector', () => {
  assert.equal(appDataJson(50), V.app_data_json);
  assert.equal(appDataHash(appDataJson(50)), V.app_data_hash);
  assert.equal(appDataHash('{}'), '0xb48d38f93eaa084033fc5970bf96e559c33c4cdc07d889ab00b4d63f9590739d');
  // fee > 0 (the mechanism; our value is 0): partnerFee keys recipient, volumeBps — before quote
  assert.equal(appDataJson(30, 5, EVM), `{"appCode":"dontaskagain","metadata":{"partnerFee":{"recipient":"${EVM}","volumeBps":5},"quote":{"slippageBips":30}},"version":"1.6.0"}`);
  assert.doesNotMatch(appDataJson(50), /hooks|partnerFee/);
});

test('local checks of an EVM swap: networks, assets, amounts, slippage, validity, provider, forbidden fields', () => {
  const ok = (b) => checkSwapEvm({ asset_in: 'USDT', asset_out: 'USDC', amount_in: '250', ...b }, { evm: EVM });
  const s = ok({ network: 'evm:42161' });
  assert.equal(s.amount_in_raw, 250000000n); assert.equal(s.slippage_bps, 50); assert.equal(s.valid_for_sec, 600);
  const [c10, d10] = code(() => ok({ network: 'evm:10' }));
  assert.equal(c10, 'SWAP_NO_ROUTE'); assert.ok(d10.alternatives.some((x) => x.network === 'evm:42161')); assert.match(d10.hint, /bridge/);
  assert.equal(code(() => ok({ network: 'evm:84532' }))[0], 'UNSUPPORTED_NETWORK');
  assert.equal(code(() => ok({ network: 'evm:8453' }))[0], 'UNSUPPORTED_ASSET'); // Base: no USDT
  assert.equal(code(() => checkSwapEvm({ network: 'evm:8453', asset_in: 'eth', asset_out: 'usdc', amount_in: '0.1' }, null))[0], 'ok');
  assert.equal(code(() => ok({ network: 'evm:1', asset_out: 'USDT' }))[0], 'SAME_ASSET');
  assert.equal(code(() => ok({ network: 'evm:1', amount_in: '1.1234567' }))[0], 'BAD_AMOUNT'); // 6 decimals
  assert.equal(code(() => checkSwapEvm({ network: 'evm:56', asset_in: 'USDT', asset_out: 'BNB', amount_in: '1.000000000000000001' }, null))[0], 'ok'); // BNB Chain USDT: 18
  assert.equal(code(() => ok({ network: 'evm:1', amount_in: '0' }))[0], 'BAD_AMOUNT');
  for (const bps of [0, 301, 1.5]) assert.equal(code(() => ok({ network: 'evm:1', slippage_bps: bps }))[0], 'BAD_SLIPPAGE');
  for (const v of [60, 1801, 600.5]) assert.equal(code(() => ok({ network: 'evm:1', valid_for_sec: v }))[0], 'BAD_VALIDITY');
  const [cp, dp] = code(() => ok({ network: 'evm:1', provider: 'velora' }));
  assert.equal(cp, 'PROVIDER_UNSUPPORTED'); assert.deepEqual(dp.supported, ['cow']);
  assert.equal(code(() => ok({ network: 'evm:1', provider: 'COW' }))[0], 'ok');
  for (const f of ['receiver', 'to', 'app_data', 'hooks', 'amount_out_min', 'partner_fee', 'valid_to']) {
    const [cf, df] = code(() => ok({ network: 'evm:1', [f]: 'x' }));
    assert.equal(cf, 'BAD_REQUEST', f); assert.equal(df.field, f);
  }
  assert.equal(code(() => ok({ network: 'evm:1', resources: {} }))[0], 'BAD_REQUEST');
  assert.equal(code(() => checkSwapEvm({ network: 'evm:1', asset_in: 'USDT', asset_out: 'USDC', amount_in: '1' }, { tron: 'T…' }))[0], 'UNSUPPORTED_NETWORK'); // no EVM address
  // the TRON swap is untouched; EVM-only fields are refused there
  assert.equal(validateIntent('swap', { asset_in: 'TRX', asset_out: 'USDT', amount_in: '10' }, null).network, 'tron');
  assert.equal(code(() => validateIntent('swap', { asset_in: 'TRX', asset_out: 'USDT', amount_in: '10', valid_for_sec: 600 }, null))[0], 'BAD_REQUEST');
});

function fakeCow(handler) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (x) => { b += x; });
    req.on('end', () => { const body = b ? JSON.parse(b) : null; seen.push({ url: req.url, body }); const [st, out] = handler(req.url, body); res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); });
  });
  return { seen, listen: () => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`))), close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }) };
}
const goodQuote = (body) => [200, { quote: { sellToken: body.sellToken, buyToken: body.buyToken, receiver: body.receiver, sellAmount: String(BigInt(body.sellAmountBeforeFee) - 7268n), buyAmount: '249873355', validTo: 1795000000,
  appData: body.appData, feeAmount: '7268', kind: 'sell', partiallyFillable: false, sellTokenBalance: 'erc20', buyTokenBalance: 'erc20', gasAmount: '189667', gasPrice: '22028600', signingScheme: body.signingScheme },
  from: body.from, expiration: '2026-11-28T10:02:00Z', id: 379698625, verified: true, protocolFeeBps: '0' }];

test('preview quote: success, no liquidity, SellAmountDoesNotCoverFee, unavailable, a quote that does not match', async () => {
  let mode = 'ok';
  const cow = fakeCow((url, body) => mode === 'ok' ? goodQuote(body) : mode === 'noliq' ? [404, { errorType: 'NoLiquidity', description: 'no route' }]
    : mode === 'small' ? [400, { errorType: 'SellAmountDoesNotCoverFee', description: 'fee', data: { fee_amount: '99999' } }] : mode === 'bad' ? [200, { ...goodQuote(body)[1], quote: { ...goodQuote(body)[1].quote, sellAmount: '1' } }] : [500, { errorType: 'InternalServerError', description: 'x' }]);
  const base = await cow.listen();
  try {
    const s = checkSwapEvm({ network: 'evm:42161', asset_in: 'USDT', asset_out: 'USDC', amount_in: '250' }, null);
    const q = await cowQuote(s, EVM, { base });
    assert.equal(cow.seen[0].url, '/arbitrum_one/api/v1/quote');
    const rq = cow.seen[0].body;
    assert.equal(rq.from, EVM); assert.equal(rq.receiver, EVM); assert.equal(rq.kind, 'sell'); assert.equal(rq.sellAmountBeforeFee, '250000000');
    assert.equal(rq.appData, V.app_data_json); assert.equal(rq.appDataHash, V.app_data_hash); assert.equal(rq.priceQuality, 'verified'); assert.equal(rq.signingScheme, 'eip712'); assert.equal(rq.validFor, 600);
    assert.equal(q.ok, true);
    assert.equal(q.amount_out_raw, '249873355'); assert.equal(q.amount_out_min_raw, String((249873355n * 9950n) / 10000n));
    assert.equal(q.quote.id, 379698625); assert.equal(q.quote.network_fee, '0.007268'); assert.equal(q.fee.integrator_bps, 0); assert.equal(q.fee.protocol.bps, '0');
    assert.equal(q.wallet_will_sign.order.receiver, EVM); assert.equal(q.wallet_will_sign.order.feeAmount, '0'); assert.equal(q.wallet_will_sign.order.appData, V.app_data_hash);
    assert.ok(q.quote.raw.quote);
    // native in: EthFlow (wrapped sell token, eip1271, onchainOrder)
    const n = await cowQuote(checkSwapEvm({ network: 'evm:43114', asset_in: 'AVAX', asset_out: 'USDC', amount_in: '2' }, null), EVM, { base });
    const nb = cow.seen.at(-1).body;
    assert.equal(nb.sellToken, V.eth_flow.wrapped_native); assert.equal(nb.signingScheme, 'eip1271'); assert.equal(nb.onchainOrder, true);
    assert.equal(n.kind, 'eth_flow'); assert.equal(n.addresses.eth_flow, ETH_FLOW); assert.match(n.wallet_will_sign.refund, /human signs/);
    // native out: the 0xEeee… sentinel
    await cowQuote(checkSwapEvm({ network: 'evm:1', asset_in: 'USDT', asset_out: 'ETH', amount_in: '1000' }, null), EVM, { base });
    assert.equal(cow.seen.at(-1).body.buyToken, '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE');
    mode = 'noliq'; assert.equal((await cowQuote(s, EVM, { base })).code, 'SWAP_NO_ROUTE');
    mode = 'small'; const sm = await cowQuote(s, EVM, { base }); assert.equal(sm.code, 'AMOUNT_TOO_SMALL'); assert.equal(sm.detail.fee_amount_raw, '99999');
    mode = 'down'; assert.equal((await cowQuote(s, EVM, { base })).code, 'QUOTE_UNAVAILABLE');
    mode = 'bad'; assert.equal((await cowQuote(s, EVM, { base })).code, 'QUOTE_UNAVAILABLE');
  } finally { await cow.close(); }
  const off = await cowQuote(checkSwapEvm({ network: 'evm:1', asset_in: 'USDT', asset_out: 'USDC', amount_in: '1' }, null), EVM, { base: 'http://127.0.0.1:1', timeoutMs: 2000 });
  assert.equal(off.code, 'QUOTE_UNAVAILABLE');
});

const AG = 'ag_testagent1', TOKEN = `aw_${AG}_SECRETSECRET`;
async function setup(onRequest) {
  const walletPriv = { sig: c.generateKeys().sig_priv, kex: c.generateKeys().kex_priv };
  const W = { sig: c.ed25519Pub(walletPriv.sig), kex: c.x25519Pub(walletPriv.kex) };
  const box = fakeMailbox({ walletKeys: W, agents: { [TOKEN]: AG } });
  const url = await box.listen();
  const pc = c.randomB64u(16);
  const ext = fakeExtension({ box, walletPriv, codes: { [AG]: pc }, onRequest,
    agentExtra: { accounts: [{ id: 'acc_main0001', name: 'main', addresses: { tron: 'TSZuTestAddr', evm: EVM } }], allowed_types: ['transfer', 'swap'] }, viewExtra: { networks_trusted: ['tron', 'evm:42161', 'evm:43114'] } });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'daa-cow-'));
  const a = new Agent({ url, token: TOKEN, walletBundle: c.bundle(W.sig, W.kex), pairCode: pc, home, log: () => {} }).init();
  await a.pairIfNeeded(); await a.waitUntil(() => a.paired, 5);
  return { a, ext, box, close: async () => { await box.close(); fs.rmSync(home, { recursive: true, force: true }); } };
}

test('wallet_preview: EVM swap with the CoW quote in `swap`; Optimism and bad fields refused locally', async () => {
  const cow = fakeCow((u, b) => goodQuote(b));
  process.env.DAA_COW_API_BASE = await cow.listen();
  const s = await setup();
  try {
    const [pv, e] = await callTool(s.a, 'wallet_preview', { type: 'swap', network: 'evm:42161', asset_in: 'usdt', asset_out: 'usdc', amount_in: '250' });
    assert.equal(e, false); assert.equal(pv.decision, 'human');
    assert.equal(pv.swap.ok, true); assert.equal(pv.swap.recipient, EVM); assert.equal(cow.seen[0].body.from, EVM);
    assert.equal(pv.swap.asset_in, 'USDT'); assert.match(pv.summary, /CoW quote/); assert.match(pv.swap.note, /Chainlink/);
    const [op, eo] = await callTool(s.a, 'wallet_preview', { type: 'swap', network: 'evm:10', asset_in: 'USDT', asset_out: 'USDC', amount_in: '1' });
    assert.equal(eo, true); assert.equal(op.error.code, 'SWAP_NO_ROUTE'); assert.ok(op.hint.do.length > 20);
    const [br, eb] = await callTool(s.a, 'wallet_request', { type: 'swap', network: 'evm:42161', asset_in: 'USDT', asset_out: 'USDC', amount_in: '1', receiver: EVM, reason: 'r' });
    assert.equal(eb, true); assert.equal(br.error.code, 'BAD_REQUEST'); assert.equal(br.error.detail.field, 'receiver'); assert.match(br.error.message, /recipient is always your own account/);
    // CoW cannot quote → a warning, not a refusal
    cow.seen.length = 0;
  } finally { await s.close(); await cow.close(); delete process.env.DAA_COW_API_BASE; }
  const s2 = await setup();
  process.env.DAA_COW_API_BASE = 'http://127.0.0.1:1';
  try {
    const [pv, e] = await callTool(s2.a, 'wallet_preview', { type: 'swap', network: 'evm:42161', asset_in: 'USDT', asset_out: 'USDC', amount_in: '250' });
    assert.equal(e, false); assert.equal(pv.swap.ok, false); assert.equal(pv.warnings.find((w) => w.code === 'QUOTE_UNAVAILABLE').hint.do.length > 10, true);
  } finally { await s2.close(); delete process.env.DAA_COW_API_BASE; }
});

test('wallet_request: the E2E intent carries exactly the intent fields; the `swap` block of the wallet reaches the agent', async () => {
  let payload;
  const swap = { provider: 'cow', network: 'evm:42161', kind: 'erc20', state: 'open', asset_in: 'USDT', asset_out: 'USDC', amount_in: '250', amount_out_min_raw: '248624000',
    order: { ...V.orders[0].order }, domain: { name: 'Gnosis Protocol', version: 'v2', chainId: 42161, verifyingContract: '0x9008D19f58AAbD9eD0D60971565AA8510560ab41' },
    digest: V.orders[0].digest, signature: V.orders[0].signature, uid: V.orders[0].uid, app_data: V.app_data_json, app_data_hash: V.app_data_hash, valid_to: '2026-11-28T10:10:00Z',
    quote: { id: 1 }, reference: { source: 'chainlink', deviation_bps: 4 }, fee: { integrator_bps: 0 }, steps: [{ step: 'approve', status: 'confirmed', tx: { tx_id: '0x' + '1'.repeat(64) } }], refund: null };
  const s = await setup((req, answer, p) => {
    payload = p;
    setTimeout(() => answer({ status: 'broadcast', swap }), 50);
    setTimeout(() => answer({ status: 'confirmed', swap: { ...swap, state: 'filled', executed_buy_raw: '249700000', executed_buy: '249.7', settlement_tx: '0x' + '2'.repeat(64) } }), 150);
  });
  try {
    const [r, e] = await callTool(s.a, 'wallet_request', { type: 'swap', network: 'evm:42161', asset_in: 'USDT', asset_out: 'USDC', amount_in: '250', slippage_bps: 50, valid_for_sec: 600, reason: 'USDC для счёта', wait_seconds: 10 });
    assert.equal(e, false, JSON.stringify(r));
    for (const k of ['asset_in', 'asset_out', 'amount_in', 'slippage_bps', 'valid_for_sec', 'network', 'type']) assert.ok(k in payload, k);
    assert.equal(payload.receiver, undefined);
    assert.equal(r.status, 'confirmed');
    assert.equal(r.swap.uid, V.orders[0].uid); assert.equal(r.swap.signature, V.orders[0].signature); assert.equal(r.swap.app_data, V.app_data_json);
    assert.deepEqual(r.swap.order, V.orders[0].order); assert.equal(r.swap.steps.length, 1);
    assert.match(r.summary, /swapped: got 249.7 USDC/);
  } finally { await s.close(); }
});

test('hints: expired EthFlow order → «Return funds» for the human; other swap codes have hints', () => {
  const r = requestAnswer({ request_id: 'awr_1', status: 'failed', type: 'swap', swap: { state: 'refund_needed' }, error: { code: 'ORDER_EXPIRED', message: 'expired', detail: { refund_needed: true } } });
  assert.match(r.hint.tell_human, /Return funds/); assert.match(r.hint.do, /Do not retry/);
  const plain = requestAnswer({ request_id: 'awr_2', status: 'failed', type: 'swap', error: { code: 'ORDER_EXPIRED', message: 'expired' } });
  assert.doesNotMatch(plain.hint.tell_human, /Return funds/);
  for (const k of ['SWAP_NO_ROUTE', 'PROVIDER_UNSUPPORTED', 'SAME_ASSET', 'BAD_SLIPPAGE', 'BAD_VALIDITY', 'AMOUNT_TOO_SMALL', 'QUOTE_UNAVAILABLE', 'TOO_MANY_OPEN_ORDERS', 'ORDER_CANCELLED', 'ORDER_REJECTED', 'INTENT_MISMATCH']) assert.ok(hintFor(k), k);
});
