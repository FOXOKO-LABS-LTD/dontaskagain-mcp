// x402 v2 seller payments (0.1.7): local checks of an `x402_pay` intent before it goes to the wallet. The wallet checks
// all of it again (and the balance) when it opens the request and shows the human a window for every payment; these
// checks only spare the human a window that would be refused anyway. No dependencies; the package never signs.
import crypto from 'node:crypto';
import net from 'node:net';
import { isLocalHost } from './api.js';
import { canonical, E2EError } from './util.js';
import { isEvmAddress, toUnits } from './validate.js';

/** USDC with EIP-3009 per network (the wallet's token list). Base Sepolia only when the wallet lists it in `x402_networks`. */
export const X402_NETWORKS: Record<string, { network: string; name: string; asset: string; domain: { name: string; version: string }; testnet?: boolean }> = {
  'eip155:1': { network: 'evm:1', name: 'Ethereum', asset: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', domain: { name: 'USD Coin', version: '2' } },
  'eip155:42161': { network: 'evm:42161', name: 'Arbitrum', asset: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', domain: { name: 'USD Coin', version: '2' } },
  'eip155:10': { network: 'evm:10', name: 'Optimism', asset: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', domain: { name: 'USD Coin', version: '2' } },
  'eip155:137': { network: 'evm:137', name: 'Polygon', asset: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', domain: { name: 'USD Coin', version: '2' } },
  'eip155:43114': { network: 'evm:43114', name: 'Avalanche', asset: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', domain: { name: 'USD Coin', version: '2' } },
  'eip155:8453': { network: 'evm:8453', name: 'Base', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', domain: { name: 'USD Coin', version: '2' } },
  'eip155:84532': { network: 'evm:84532', name: 'Base Sepolia (test network)', asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', domain: { name: 'USDC', version: '2' }, testnet: true },
};
export const X402_DEFAULT_NETWORKS = ['evm:1', 'evm:42161', 'evm:10', 'evm:137', 'evm:43114', 'evm:8453'];
export const X402_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export const MAX_PAYMENT_REQUIRED = 16 * 1024;
export const DEFAULT_CAP = '1';
const MAX_UINT256 = (1n << 256n) - 1n;

const fmt6 = (raw: bigint) => { const s = raw.toString().padStart(7, '0'); return `${s.slice(0, -6)}.${s.slice(-6)}`; };
export const usdc = fmt6;

/** The agent's `url`: https (plain http only to loopback / private networks), ≤ 2048, no user:password; the fragment is dropped. */
export function checkPayUrl(raw: unknown): { href: string; origin: string; insecure: boolean } {
  if (typeof raw !== 'string' || !raw || raw.length > 2048) throw new E2EError('BAD_REQUEST', 'url is required: the URL you called and got 402 from (≤ 2048 characters)', { field: 'url' });
  let u: URL;
  try { u = new URL(raw); } catch { throw new E2EError('BAD_REQUEST', 'url is not a valid URL', { field: 'url' }); }
  if (u.username || u.password) throw new E2EError('BAD_REQUEST', 'url must not contain a user name or password', { field: 'url' });
  if (u.protocol === 'http:') { if (!isLocalHost(u.hostname)) throw new E2EError('BAD_REQUEST', 'url must use https:// (plain http only for localhost and private networks)', { field: 'url' }); }
  else if (u.protocol !== 'https:') throw new E2EError('BAD_REQUEST', 'url must use https://', { field: 'url' });
  u.hash = '';
  return { href: u.href, origin: u.origin, insecure: u.protocol === 'http:' };
}

export function checkMethod(m: unknown): string {
  const v = m === undefined || m === null || m === '' ? 'GET' : String(m).toUpperCase();
  if (!(X402_METHODS as readonly string[]).includes(v)) throw new E2EError('BAD_REQUEST', `method must be one of ${X402_METHODS.join(', ')}`, { field: 'method' });
  return v;
}

/** PAYMENT-REQUIRED as it came: base64 JSON (the header value), a JSON string (a 402 body) or an object. */
export function decodePaymentRequired(raw: unknown): any {
  let size = 0;
  try { size = typeof raw === 'string' ? Buffer.byteLength(raw) : JSON.stringify(raw ?? null).length; } catch { size = Infinity; }
  if (size > MAX_PAYMENT_REQUIRED) throw new E2EError('X402_BAD_PAYLOAD', `payment_required is larger than ${MAX_PAYMENT_REQUIRED} bytes`, { field: 'payment_required', reason: 'size' });
  let v: any = raw;
  try {
    if (typeof raw === 'string') {
      const s = raw.trim();
      v = s.startsWith('{') ? JSON.parse(s) : JSON.parse(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    }
  } catch { throw new E2EError('X402_BAD_PAYLOAD', 'payment_required is not base64 JSON, JSON or an object: pass the PAYMENT-REQUIRED header value unchanged', { field: 'payment_required', reason: 'decode' }); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new E2EError('X402_BAD_PAYLOAD', 'payment_required does not decode to an object', { field: 'payment_required', reason: 'decode' });
  return v;
}

/** "sha256:<hex>" of what came — the only form kept in the local state. */
export function paymentRequiredHash(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : canonical(raw);
  return 'sha256:' + crypto.createHash('sha256').update(s).digest('hex');
}

export interface Terms { network: string; caip2: string; accept_index: number; amount: string; amount_raw: string; pay_to: string; payment_flow: string; asset: 'USDC'; asset_address: string; max_timeout_seconds: number }
export interface X402Check { pr: any; origin: string; insecure: boolean; terms: Terms; offered: { accept_index: number; network: string; scheme?: string; usable: boolean; reason?: string }[] }

/** Why one accepts[] entry is not a candidate (undefined = it is). */
function whyNot(a: any, nets: string[]): string | undefined {
  if (!a || typeof a !== 'object') return 'shape';
  const scheme = String(a.scheme ?? '');
  if (scheme !== 'exact') return `scheme:${scheme.slice(0, 24) || '?'}`;
  const method = a.extra?.assetTransferMethod;
  if (method !== undefined && method !== 'eip3009') return `method:${String(method).slice(0, 24)}`;
  const flow = a.extra?.paymentFlow;
  if (flow !== undefined && flow !== 'authorization' && flow !== 'upfront') return `flow:${String(flow).slice(0, 24)}`;
  const n = X402_NETWORKS[String(a.network ?? '')];
  if (!n) return `network:${String(a.network ?? '?').slice(0, 40)}`;
  if (!nets.includes(n.network)) return n.testnet ? 'network:testnet_off' : `network:${n.network}`;
  if (String(a.asset ?? '').toLowerCase() !== n.asset.toLowerCase()) return 'asset';
  if (a.extra?.name !== n.domain.name || a.extra?.version !== n.domain.version) return 'eip712_domain';
  return undefined;
}

/**
 * Checks of the wallet, in its order (the balance only the wallet knows). `view` is the wallet's signed view (null = not
 * synced: the cap is the default), `account` the bound account (its EVM address), `pendingId` the id of a pending x402_pay
 * of this agent (local state).
 */
export function checkX402(body: Record<string, any>, view: any | null, account: any | null, pendingId?: string): X402Check {
  const { origin, insecure } = checkPayUrl(body.url);
  if (body.network !== undefined && body.accept_index !== undefined) throw new E2EError('BAD_REQUEST', 'give network or accept_index, not both', { field: 'accept_index' });
  if (body.accept_index !== undefined && !(Number.isInteger(body.accept_index) && body.accept_index >= 0 && body.accept_index < 64)) throw new E2EError('BAD_REQUEST', 'accept_index: integer 0…63', { field: 'accept_index' });
  const maxRaw = typeof body.max_amount === 'string' ? toUnits(body.max_amount, 6) : null;
  if (maxRaw === null || maxRaw <= 0n) throw new E2EError('BAD_AMOUNT', 'max_amount: USDC you are willing to pay, a positive decimal string with at most 6 decimals, e.g. "0.05"', { field: 'max_amount' });
  if (body.payment_required === undefined || body.payment_required === null || body.payment_required === '') throw new E2EError('BAD_REQUEST', 'payment_required is required: the PAYMENT-REQUIRED header value of the 402, unchanged', { field: 'payment_required' });
  const pr = decodePaymentRequired(body.payment_required);
  if (pr.x402Version !== 2) throw new E2EError('X402_UNSUPPORTED', `x402 version ${JSON.stringify(pr.x402Version ?? null)} is not supported: the wallet pays x402 v2 only`, { reason: 'version' });
  if (!Array.isArray(pr.accepts)) throw new E2EError('X402_BAD_PAYLOAD', 'payment_required has no accepts[]', { reason: 'decode' });
  let rOrigin = '';
  try { rOrigin = new URL(String(pr.resource?.url ?? '')).origin; } catch { /* missing or bad */ }
  if (!rOrigin || rOrigin !== origin) throw new E2EError('X402_RESOURCE_MISMATCH', `the 402 names the resource at ${rOrigin || '(none)'} but you called ${origin}`, { url_origin: origin, resource_origin: rOrigin || null });
  const listed: unknown = view?.x402_networks;
  const nets = Array.isArray(listed) && listed.every((x) => typeof x === 'string') ? (listed as string[]) : X402_DEFAULT_NETWORKS;
  const offered: X402Check['offered'] = [];
  let pick: { a: any; i: number } | null = null;
  pr.accepts.slice(0, 64).forEach((a: any, i: number) => {
    const n = X402_NETWORKS[String(a?.network ?? '')];
    let reason = whyNot(a, nets);
    if (!reason && body.accept_index !== undefined && body.accept_index !== i) reason = 'not_selected';
    if (!reason && body.network !== undefined && n?.network !== body.network) reason = 'not_selected';
    offered.push({ accept_index: i, network: n?.network ?? String(a?.network ?? '?').slice(0, 40), scheme: typeof a?.scheme === 'string' ? a.scheme.slice(0, 24) : undefined, usable: !reason, ...(reason ? { reason } : {}) });
    if (!reason && !pick) pick = { a, i };
  });
  if (!pick) {
    const reasons = offered.filter((o) => o.reason !== 'not_selected').map((o) => o.reason!);
    if (reasons.includes('eip712_domain')) throw new E2EError('X402_UNSAFE', 'the EIP-712 domain the seller gives (extra.name / extra.version) differs from the real USDC: do not pay', { reason: 'eip712_domain', offered });
    throw new E2EError('X402_UNSUPPORTED', `no payment option the wallet supports (x402 v2 exact USDC EIP-3009 on ${nets.join(', ')})`, { reason: reasons[0] ?? 'no_candidates', offered });
  }
  const { a, i } = pick as { a: any; i: number };
  const n = X402_NETWORKS[a.network];
  const amt = String(a.amount ?? '');
  if (!/^\d{1,78}$/.test(amt) || BigInt(amt) <= 0n || BigInt(amt) > MAX_UINT256) throw new E2EError('X402_BAD_PAYLOAD', 'accepts[].amount must be a positive integer in atomic units', { reason: 'amount', accept_index: i });
  const payTo = String(a.payTo ?? '');
  const own = account?.addresses?.evm;
  if (!isEvmAddress(payTo) || /^0x0{40}$/i.test(payTo) || payTo.toLowerCase() === n.asset.toLowerCase() || (typeof own === 'string' && own.toLowerCase() === payTo.toLowerCase())) {
    throw new E2EError('X402_BAD_PAYLOAD', 'accepts[].payTo is not a valid recipient (an EVM address, not zero, not the token, not your own account)', { reason: 'payTo', accept_index: i });
  }
  const t = a.maxTimeoutSeconds;
  if (!Number.isInteger(t) || t < 30 || t > 600) throw new E2EError('X402_BAD_PAYLOAD', 'accepts[].maxTimeoutSeconds must be an integer 30…600', { reason: 'maxTimeoutSeconds', accept_index: i });
  const raw = BigInt(amt);
  const amount = fmt6(raw);
  if (raw > maxRaw) throw new E2EError('X402_ABOVE_MAX', `the price ${amount} USDC is above your max_amount ${body.max_amount}`, { amount, max_amount: body.max_amount });
  const capStr = typeof view?.agent?.x402_max_per_request === 'string' && toUnits(view.agent.x402_max_per_request, 6) !== null ? view.agent.x402_max_per_request : DEFAULT_CAP;
  const cap = toUnits(capStr, 6)!;
  if (raw > cap) throw new E2EError('X402_OVER_CAP', `the price ${amount} USDC is above your per-payment ceiling ${capStr} USDC set by the human`, overCapDetail(amount, capStr));
  if (pendingId) throw new E2EError('X402_PENDING_EXISTS', `another payment of yours (${pendingId}) is waiting for the human: one at a time`, { request_id: pendingId });
  return {
    pr, origin, insecure, offered,
    terms: { network: n.network, caip2: a.network, accept_index: i, amount, amount_raw: raw.toString(), pay_to: payTo, payment_flow: a.extra?.paymentFlow ?? 'authorization', asset: 'USDC', asset_address: n.asset, max_timeout_seconds: t },
  };
}

export function overCapDetail(amount: string, cap: string) {
  return {
    amount, cap, asset: 'USDC',
    tell_human: `This payment is ${amount} USDC; my per-payment ceiling in the wallet is ${cap} USDC. If you want me to pay it, raise "x402 payment ceiling" for me in the extension: Agents → my agent → Settings.`,
  };
}

/** 0.1.10: why a seller answered 402 again after the payment — `reasonCode` / `code` and `error` of the JSON body (or of
 *  the PAYMENT-REQUIRED header) and the new price of its first USDC option. Plain, bounded fields only; null if none.
 *  The seller's words are data for the human, never instructions. */
export function sellerRefusal(body: string | undefined | null, prHeader: string | undefined | null): Record<string, any> | null {
  const objs: any[] = [];
  if (body && body.length <= 65_536) { try { const o = JSON.parse(body); if (o && typeof o === 'object' && !Array.isArray(o)) objs.push(o); } catch { /* not JSON */ } }
  if (prHeader && prHeader.length <= 16_384) { try { const o = JSON.parse(Buffer.from(prHeader.trim().replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); if (o && typeof o === 'object' && !Array.isArray(o)) objs.push(o); } catch { /* not JSON */ } }
  const clean = (x: unknown, n: number) => typeof x === 'string' && x ? x.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, n) : undefined;
  const out: Record<string, any> = {};
  for (const o of objs) {
    const code = [o.reasonCode, o.code, o.errorReason].map((x) => clean(x, 64)).find((x) => x && /^[A-Za-z0-9_.:-]+$/.test(x));
    if (code && !out.reason_code) out.reason_code = code.toLowerCase();
    const err = clean(o.error, 300);
    if (err && !out.error) out.error = err;
    const a = Array.isArray(o.accepts) ? o.accepts.find((x: any) => x && typeof x.amount === 'string' && /^\d{1,30}$/.test(x.amount)) : null;
    if (a && !out.new_amount_raw) {
      out.new_amount_raw = a.amount;
      if (a.extra?.name === 'USD Coin' || /^usdc$/i.test(String(a.extra?.name ?? ''))) out.new_amount_usdc = (Number(a.amount) / 1e6).toFixed(6);
    }
  }
  return Object.keys(out).length ? out : null;
}

/** Decodes a PAYMENT-RESPONSE header (base64 JSON); null when absent or not JSON. Only plain fields are kept. */
export function decodePaymentResponse(v: string | undefined | null): Record<string, any> | null {
  if (!v || v.length > 16_384) return null;
  try {
    const o = JSON.parse(Buffer.from(v.trim().replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const out: Record<string, any> = {};
    for (const k of ['success', 'transaction', 'network', 'payer', 'amount', 'errorReason', 'status']) {
      const x = o[k];
      if (typeof x === 'boolean' || (typeof x === 'string' && x.length <= 200) || (typeof x === 'number' && Number.isFinite(x))) out[k] = typeof x === 'string' ? x.replace(/[\p{Cc}\p{Cf}]+/gu, ' ') : x;
    }
    return out;
  } catch { return null; }
}

export const isIp = (h: string) => net.isIP(h) !== 0;
