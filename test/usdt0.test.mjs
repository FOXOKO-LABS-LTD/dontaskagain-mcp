// 0.1.8: the USDT bridge through USDT0 / Legacy Mesh — local route checks, refused fields, the
// default provider, the static preview, hints, the status summary and the flow up to the wallet (fake mailbox).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as c from '../dist/crypto.js';
import { Agent } from '../dist/agent.js';
import { callTool, requestAnswer, tools } from '../dist/mcp.js';
import { hintFor, withHint } from '../dist/hints.js';
import * as v from '../dist/validate.js';
import * as u from '../dist/usdt0.js';
import { fakeMailbox, fakeExtension } from './fake.mjs';

const AG = 'ag_usdt0test1', TOKEN = `aw_${AG}_secretSECRET123`;
// the extension's canonical file, when its checkout is at hand: DAA_EXT_USDT0_JSON=<agent-wallet-ext>/src/config/usdt0.json
const EXT_USDT0 = process.env.DAA_EXT_USDT0_JSON ?? '';
const README = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const homes = [];
const tmpHome = () => { const h = fs.mkdtempSync(path.join(os.tmpdir(), 'daa-usdt0-')); homes.push(h); return h; };
test.after(() => { for (const h of homes) fs.rmSync(h, { recursive: true, force: true }); });

const acc = { id: 'acc_main0001', name: 'main', addresses: { tron: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', evm: '0x00000000000000000000000000000000000000e1' } };
const err = (f) => { try { f(); return 'ok'; } catch (e) { return e.code; } };
const errOf = (f) => { try { f(); return null; } catch (e) { return e; } };
const br = (extra = {}, a = acc) => v.validateIntent('bridge', { asset: 'USDT', from_network: 'tron', to_network: 'evm:1', amount: '500', ...extra }, a);

test('usdt0: routes of v1 — OFT between the four EVM networks, the Mesh for TRON ↔ Ethereum / Arbitrum', () => {
  const evm = ['evm:1', 'evm:42161', 'evm:10', 'evm:137'];
  for (const f of evm) for (const t of evm) {
    if (f === t) continue;
    const r = u.usdt0Route(f, t);
    assert.equal(r.mechanism, f === 'evm:1' ? 'adapter' : 'oft', `${f}→${t}`);
    assert.equal(r.fee_bps, 0);
    assert.equal(br({ from_network: f, to_network: t }).network, f);
  }
  for (const n of ['evm:1', 'evm:42161']) {
    for (const [f, t] of [['tron', n], [n, 'tron']]) {
      const r = u.usdt0Route(f, t);
      assert.equal(r.mechanism, 'legacy_mesh'); assert.equal(r.fee_bps, 3);
      assert.equal(br({ from_network: f, to_network: t }).asset, 'USDT');
    }
  }
  assert.equal(u.usdt0Route('tron', 'evm:1').src_address, 'TFG4wBaDQ8sHWWP1ACeSGnoNR6RRzevLPt');
  assert.equal(u.usdt0Route('evm:42161', 'tron').src_address, '0x77652D5aba086137b595875263FC200182919B92');
  assert.equal(u.usdt0Route('evm:1', 'evm:137').src_address, '0x6C96dE32CEa08842dcc4058c14d3aaAD7Fa41dee');
  assert.equal(err(() => br({ to_network: 'tron' })), 'SAME_NETWORK');
});

test('usdt0: the built-in list equals the extension\'s usdt0.json', { skip: !EXT_USDT0 || !fs.existsSync(EXT_USDT0) }, () => {
  const j = JSON.parse(fs.readFileSync(EXT_USDT0, 'utf8'));
  for (const [n, ch] of Object.entries(u.USDT0_CHAINS)) {
    const x = j.chains[n];
    assert.ok(x, n);
    assert.equal(ch.eid, x.eid, n); assert.equal(ch.token, x.token, n);
    assert.equal(ch.oft?.address, x.oft?.address, n); assert.equal(ch.oft?.kind, x.oft?.kind, n);
    assert.equal(ch.mesh?.address, x.mesh?.address, n);
  }
  assert.deepEqual(Object.keys(u.USDT0_CHAINS).sort(), Object.keys(j.chains).sort());
  assert.deepEqual(u.NO_USDT0, j.no_usdt0);
});

test('usdt0: no route — TRON ↔ Optimism / Polygon through Arbitrum, Base / BNB / Avalanche without USDT0', () => {
  for (const n of ['evm:10', 'evm:137']) {
    for (const [f, t] of [['tron', n], [n, 'tron']]) {
      const e = errOf(() => br({ from_network: f, to_network: t }));
      assert.equal(e.code, 'BRIDGE_NO_ROUTE', `${f}→${t}`);
      assert.equal(e.detail.via, 'evm:42161');
      const steps = e.detail.alternatives[0].steps;
      assert.equal(steps.length, 2);
      assert.equal(steps[0].from_network, f); assert.equal(steps[0].to_network, 'evm:42161');
      assert.equal(steps[1].from_network, 'evm:42161'); assert.equal(steps[1].to_network, t);
      assert.match(e.message, /two bridges through Arbitrum/);
    }
  }
  for (const n of ['evm:8453', 'evm:56', 'evm:43114']) {
    const e1 = errOf(() => br({ from_network: 'evm:1', to_network: n })), e2 = errOf(() => br({ from_network: n, to_network: 'tron' }));
    assert.equal(e1.code, 'BRIDGE_NO_ROUTE', n); assert.equal(e2.code, 'BRIDGE_NO_ROUTE', n);
    assert.deepEqual(e1.detail.alternatives, n === 'evm:8453' ? [{ asset: 'USDC', provider: 'cctp' }] : []);
  }
  assert.equal(err(() => br({ to_network: 'evm:250' })), 'UNSUPPORTED_NETWORK');
  assert.equal(err(() => br({ to_network: undefined })), 'UNSUPPORTED_NETWORK');
});

test('usdt0: provider by default, assets, refused fields, resources from TRON only, amount precision', () => {
  // USDT → usdt0, USDC / no asset → cctp (unchanged)
  const b = { asset: 'usdt', from_network: 'evm:42161', to_network: 'evm:10', amount: '1' };
  v.validateIntent('bridge', b, acc);
  assert.equal(b.provider, 'usdt0'); assert.equal(b.asset, 'USDT');
  assert.equal(v.validateIntent('bridge', { from_network: 'evm:10', to_network: 'evm:8453', amount: '1' }, acc).asset, 'USDC');
  assert.equal(err(() => v.validateIntent('bridge', { from_network: 'tron', to_network: 'evm:1', amount: '1' }, acc)), 'UNSUPPORTED_NETWORK', 'no asset = cctp, TRON has no CCTP');
  assert.equal(err(() => br({ asset: 'USDC', provider: 'usdt0' })), 'UNSUPPORTED_ASSET');
  assert.equal(err(() => v.validateIntent('bridge', { asset: 'USDT', provider: 'cctp', from_network: 'evm:1', to_network: 'evm:10', amount: '1' }, acc)), 'UNSUPPORTED_ASSET');
  assert.equal(err(() => br({ provider: 'wormhole' })), 'BAD_REQUEST');
  for (const f of u.USDT0_FORBIDDEN) {
    const e = errOf(() => br({ [f]: f === 'mode' ? 'fast' : 'x' }));
    assert.equal(e?.code, 'BAD_REQUEST', f); assert.equal(e.detail.field, f); assert.match(e.message, /recipient is always your account/);
  }
  // CCTP: the recipient fields are refused too (mode / delivery stay CCTP options)
  assert.equal(err(() => v.validateIntent('bridge', { asset: 'USDC', from_network: 'evm:1', to_network: 'evm:10', amount: '1', recipient: '0x1' }, acc)), 'BAD_REQUEST');
  assert.equal(v.validateIntent('bridge', { asset: 'USDC', from_network: 'evm:1', to_network: 'evm:10', amount: '1', mode: 'fast' }, acc).asset, 'USDC');
  assert.equal(br({ resources: { route: 'auto' } }).network, 'tron');
  assert.equal(errOf(() => br({ from_network: 'evm:1', to_network: 'tron', resources: { route: 'auto' } })).detail.field, 'resources');
  assert.equal(br({ amount: '0.000001' }).raw, 1n);
  assert.equal(err(() => br({ amount: '1.0000001' })), 'BAD_AMOUNT');
  assert.equal(err(() => br({ amount: '0' })), 'BAD_AMOUNT');
});

test('usdt0: the account needs an address in both families (ACCOUNT_NO_ADDRESS for the destination)', () => {
  const evmOnly = { id: 'acc_e', name: 'e', addresses: { evm: '0x00000000000000000000000000000000000000e1' } };
  const tronOnly = { id: 'acc_t', name: 't', addresses: { tron: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' } };
  assert.equal(errOf(() => br({ from_network: 'evm:1', to_network: 'tron' }, evmOnly)).code, 'ACCOUNT_NO_ADDRESS');
  assert.equal(errOf(() => br({ from_network: 'tron', to_network: 'evm:1' }, tronOnly)).code, 'ACCOUNT_NO_ADDRESS');
  assert.equal(err(() => br({ from_network: 'tron', to_network: 'evm:1' }, evmOnly)), 'UNSUPPORTED_NETWORK', 'no source address');
  assert.equal(br({ from_network: 'evm:1', to_network: 'evm:42161' }, evmOnly).network, 'evm:1');
});

test('usdt0: static preview of a route (no network reads)', () => {
  const m = u.usdt0Preview(u.usdt0Route('evm:1', 'tron'), '500');
  assert.equal(m.mechanism, 'legacy_mesh'); assert.equal(m.fee_bps, 3); assert.equal(m.our_fee, '0');
  assert.equal(m.src_address, '0x1F748c76dE468e9D11bd340fA9D5CBADf315dFB0'); assert.equal(m.dst_address, 'TFG4wBaDQ8sHWWP1ACeSGnoNR6RRzevLPt');
  assert.equal(m.src_eid, 30101); assert.equal(m.dst_eid, 30420);
  assert.deepEqual(m.steps.map((s) => s.step), ['approve_reset', 'approve', 'send', 'deliver']);
  assert.equal(m.steps[1].spender, m.src_address); assert.equal(m.steps[1].amount, '500');
  assert.match(m.lz_fee_estimate, /10 USD/); assert.match(m.recipient, /your account in TRON/);
  assert.match(m.note, /computed by the wallet when the human signs/);
  const t = u.usdt0Preview(u.usdt0Route('tron', 'evm:42161'), '10');
  assert.deepEqual(t.steps.map((s) => s.step), ['approve', 'send', 'deliver']);
  assert.match(t.resources, /x402/); assert.match(t.resources, /no TRX is burned/); assert.equal(t.eta_sec, 240);
  const o = u.usdt0Preview(u.usdt0Route('evm:42161', 'evm:137'), '10');
  assert.deepEqual(o.steps.map((s) => s.step), ['send', 'deliver']);
  assert.equal(o.fee_bps, 0); assert.equal(o.mechanism, 'oft');
  assert.deepEqual(u.usdt0Preview(u.usdt0Route('evm:1', 'evm:10'), '1').steps.map((s) => s.step), ['approve_reset', 'approve', 'send', 'deliver'], 'the Adapter takes USDT');
});

test('usdt0: hints for the bridge codes; summary of a bridge status', () => {
  for (const code of ['BRIDGE_NO_ROUTE', 'BRIDGE_LIQUIDITY', 'INSUFFICIENT_TRX', 'BRIDGE_FEE_ABOVE_MAX', 'BRIDGE_ROUTE_CHANGED', 'BRIDGE_NOT_DELIVERED', 'ACCOUNT_NO_ADDRESS']) {
    const h = hintFor(code); assert.ok(h && h.do.length > 40 && h.tell_human.length > 30, code);
  }
  assert.match(hintFor('BRIDGE_NO_ROUTE').do, /two bridges through Arbitrum/);
  assert.match(hintFor('BRIDGE_LIQUIDITY').do, /detail\.available/);
  assert.match(hintFor('BRIDGE_NOT_DELIVERED').do, /NEVER send the bridge again/);
  assert.match(hintFor('UNSUPPORTED_NETWORK').do, /USDT \(provider usdt0\)/);
  const o = withHint({ summary: 'error BRIDGE_LIQUIDITY: x' }, 'BRIDGE_LIQUIDITY');
  assert.match(o.summary, /Tell the human/);
  const guid = '0x769b6ad37a7b7f9debf73158b8670197378d87069cf3721a9999c1bcdb03a38b';
  const s = requestAnswer({ request_id: 'awr_x', type: 'bridge', status: 'broadcast', bridge: { provider: 'usdt0', state: 'inflight', guid, lz_status: 'INFLIGHT' } }).summary;
  assert.match(s, /bridge inflight \(LayerZero is delivering/); assert.match(s, new RegExp(`layerzeroscan\\.com/tx/${guid}`));
  const st = requestAnswer({ request_id: 'awr_x', type: 'bridge', status: 'broadcast', bridge: { provider: 'usdt0', state: 'stuck', guid: 'bad guid <script>' } }).summary;
  assert.match(st, /do NOT send it again/); assert.doesNotMatch(st, /script/);
  const f = requestAnswer({ request_id: 'awr_x', type: 'bridge', status: 'failed', error: { code: 'BRIDGE_NOT_DELIVERED', message: 'm', detail: { guid } } });
  assert.match(f.hint.do, /in transit/);
});

test('usdt0: tool descriptions and README', () => {
  const t = tools();
  const req = t.find((x) => x.name === 'wallet_request');
  assert.match(req.description, /USDT0 \/ LayerZero between Ethereum, Arbitrum, Optimism, Polygon and TRON/);
  assert.match(req.description, /two operations through Arbitrum/); assert.match(req.description, /no TRX is burned/);
  assert.match(req.description, /our fee is 0/); assert.match(req.description, /no second signature/);
  assert.deepEqual(req.inputSchema.properties.provider.enum, ['auto', 'cow', 'cctp', 'usdt0']); // one property: swap (auto | cow) and bridge (cctp | usdt0)
  assert.match(README, /## Bridging USDT \(USDT0 \/ LayerZero\)/);
  assert.doesNotMatch(README + JSON.stringify(t), /92\.62\.|127\.0\.0\.1:99/);
});

// ---- flow through the fake mailbox ----
async function world(opts = {}) {
  const walletPriv = { sig: crypto.randomBytes(32), kex: crypto.randomBytes(32) };
  const W = { sig: c.ed25519Pub(walletPriv.sig), kex: c.x25519Pub(walletPriv.kex) };
  const box = fakeMailbox({ walletKeys: W, agents: { [TOKEN]: AG } });
  const code = c.randomB64u(16);
  const ext = fakeExtension({ box, walletPriv, codes: { [AG]: code }, onRequest: opts.onRequest });
  const url = await box.listen();
  return { box, ext, url, code, walletBundle: c.bundle(W.sig, W.kex) };
}

test('usdt0 flow: preview and request with the bound account; refused routes never reach the wallet', async () => {
  const seen = [];
  const w = await world({ onRequest: (req, push, p) => { seen.push(p); push({ status: 'broadcast', bridge: { provider: 'usdt0', state: 'inflight', guid: '0x' + 'ab'.repeat(32), lz_status: 'INFLIGHT' } }); } });
  try {
    const a = new Agent({ url: w.url, token: TOKEN, walletBundle: w.walletBundle, pairCode: w.code, home: tmpHome(), log: () => {} }).init();
    await a.pairIfNeeded(); await a.waitUntil(() => a.paired, 5);
    const view = w.ext.view(AG, { version: 2 });
    view.agent.allowed_types = ['transfer', 'bridge'];
    view.agent.accounts[0].addresses = { tron: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', evm: '0x00000000000000000000000000000000000000e1' };
    w.box.views[AG] = w.ext.sealTo(AG, view);
    const n0 = w.box.toWallet.length;
    const [pv, pe] = await callTool(a, 'wallet_preview', { type: 'bridge', asset: 'USDT', from_network: 'tron', to_network: 'evm:1', amount: '500' });
    assert.equal(pe, false); assert.equal(pv.decision, 'human');
    assert.equal(pv.bridge.mechanism, 'legacy_mesh'); assert.equal(pv.bridge.fee_bps, 3); assert.equal(pv.bridge.our_fee, '0');
    assert.match(pv.summary, /USDT bridge TRON → Ethereum via legacy_mesh/);
    const [nr, ne] = await callTool(a, 'wallet_request', { type: 'bridge', asset: 'USDT', from_network: 'tron', to_network: 'evm:10', amount: '5', reason: 'r', wait_seconds: 0 });
    assert.equal(ne, true); assert.equal(nr.error.code, 'BRIDGE_NO_ROUTE'); assert.equal(nr.error.detail.via, 'evm:42161'); assert.match(nr.summary, /Tell the human/);
    const [fr] = await callTool(a, 'wallet_request', { type: 'bridge', asset: 'USDT', from_network: 'tron', to_network: 'evm:1', amount: '5', to: 'TDp9tmfuQhS2SB7Kzhp3FzexghLAZnUqFb', reason: 'r', wait_seconds: 0 });
    assert.equal(fr.error.code, 'BAD_REQUEST'); assert.equal(fr.error.detail.field, 'to');
    assert.equal(w.box.toWallet.length, n0, 'nothing sent for refused intents');
    const [ok, oe] = await callTool(a, 'wallet_request', { type: 'bridge', asset: 'USDT', from_network: 'tron', to_network: 'evm:1', amount: '500', reason: 'USDT to Ethereum', resources: { route: 'auto', max_cost_usdc: '3' }, wait_seconds: 5 });
    assert.equal(oe, false);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].provider, 'usdt0'); assert.equal(seen[0].asset, 'USDT'); assert.equal(seen[0].from_network, 'tron'); assert.equal(seen[0].to_network, 'evm:1');
    assert.equal(seen[0].to, undefined); assert.deepEqual(seen[0].resources, { route: 'auto', max_cost_usdc: '3' });
    const id = ok.request_id;
    await a.waitUntil(() => a.state.requests[id]?.request.status === 'broadcast', 5);
    const [st] = await callTool(a, 'wallet_request_status', { request_id: id });
    assert.equal(st.bridge.state, 'inflight'); assert.match(st.summary, /layerzeroscan\.com\/tx\/0xabab/);
  } finally { await w.box.close(); }
});
