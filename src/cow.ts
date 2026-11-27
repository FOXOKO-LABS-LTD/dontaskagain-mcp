// Swap on EVM networks through a signed CoW Protocol order (0.1.8, unreleased): the local checks of an intent and the
// preview quote asked straight from this machine (POST /api/v1/quote, no key). The wallet builds, checks and shows the
// order itself and the human signs it; nothing here is signed or sent to the wallet by a preview.
// The rules mirror the wallet: CoW in Ethereum, Arbitrum, Base, Polygon, BNB Chain, Avalanche; Optimism has
// no swaps (SWAP_NO_ROUTE); the recipient is always the account; appData is the wallet's own template, no hooks;
// our (integrator) fee is 0; selling the native coin is an EthFlow transaction, refunded by the human after expiry.
import { E2EError } from './util.js';
import { ASSETS, keccak256, toUnits } from './validate.js';

export const COW_NETWORKS: Record<string, { api: string; name: string; native: string; wrapped: string; explorer: string }> = {
  'evm:1': { api: 'mainnet', name: 'Ethereum', native: 'ETH', wrapped: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', explorer: 'mainnet' },
  'evm:42161': { api: 'arbitrum_one', name: 'Arbitrum', native: 'ETH', wrapped: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', explorer: 'arb1' },
  'evm:8453': { api: 'base', name: 'Base', native: 'ETH', wrapped: '0x4200000000000000000000000000000000000006', explorer: 'base' },
  'evm:137': { api: 'polygon', name: 'Polygon', native: 'POL', wrapped: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270', explorer: 'pol' },
  'evm:56': { api: 'bnb', name: 'BNB Chain', native: 'BNB', wrapped: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', explorer: 'bnb' },
  'evm:43114': { api: 'avalanche', name: 'Avalanche', native: 'AVAX', wrapped: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7', explorer: 'avax' },
};
/** Token addresses of the swap list (the wallet's registry). */
export const COW_TOKENS: Record<string, Record<string, string>> = {
  'evm:1': { USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7', USDC: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
  'evm:42161': { USDC: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', USDT: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9' },
  'evm:8453': { USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' },
  'evm:137': { USDC: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', USDT: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F' },
  'evm:56': { USDT: '0x55d398326f99059fF775485246999027B3197955', USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d' },
  'evm:43114': { USDC: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', USDT: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7' },
};
export const SETTLEMENT = '0x9008D19f58AAbD9eD0D60971565AA8510560ab41';
export const VAULT_RELAYER = '0xC92E8bdf79f0507f65a392b0ab4667716BFE0110';
export const ETH_FLOW = '0xbA3cB449bD2B4ADddBc894D8697F5170800EAdeC';
export const NATIVE_BUY = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
export const APP_CODE = 'dontaskagain';
export const APP_DATA_VERSION = '1.6.0';
/** Our (integrator) fee: the mechanism exists (partnerFee in appData), the value is 0. */
export const INTEGRATOR_FEE_BPS = 0;
export const SWAP_LIMITS = { slippage: [1, 300], slippage_default: 50, valid: [120, 1800], valid_default: 600 } as const;
/** Fields an agent may never set in an EVM swap: the wallet builds the order (recipient = the account). */
export const SWAP_FORBIDDEN = ['to', 'recipient', 'receiver', 'beneficiary', 'amount_out_min', 'buy_amount', 'app_data', 'appData', 'app_data_hash', 'hooks', 'partner',
  'partner_fee', 'fee_bps', 'permit', 'valid_to', 'deadline', 'route', 'router', 'settlement', 'quote_id', 'order', 'signature', 'asset', 'amount', 'memo'];

export const isCowNet = (n: string) => Object.prototype.hasOwnProperty.call(COW_NETWORKS, n);
const swapAssets = (network: string) => [COW_NETWORKS[network].native, ...Object.keys(COW_TOKENS[network])];
const alternatives = () => Object.entries(COW_NETWORKS).map(([network, n]) => ({ network, name: n.name }));

/** The appData JSON the wallet signs: byte-for-byte this string (no hooks; partnerFee only when our fee > 0). */
export function appDataJson(slippageBps: number, feeBps = INTEGRATOR_FEE_BPS, recipient?: string): string {
  const fee = feeBps > 0 && recipient ? `,"partnerFee":{"recipient":"${recipient}","volumeBps":${feeBps}}` : '';
  return `{"appCode":"${APP_CODE}","metadata":{${fee ? fee.slice(1) + ',' : ''}"quote":{"slippageBips":${slippageBps}}},"version":"${APP_DATA_VERSION}"}`;
}
export const appDataHash = (json: string) => '0x' + keccak256(Buffer.from(json, 'utf8')).toString('hex');

export interface SwapEvm { network: string; asset_in: string; asset_out: string; amount_in: string; amount_in_raw: bigint; decimals_in: number; decimals_out: number; slippage_bps: number; valid_for_sec: number; native_in: boolean; native_out: boolean }

/**
 * Local checks of an EVM swap. Normalizes body (asset symbols, provider) in place.
 * Codes: SWAP_NO_ROUTE (Optimism), UNSUPPORTED_NETWORK, UNSUPPORTED_ASSET, SAME_ASSET, BAD_AMOUNT, BAD_SLIPPAGE,
 * BAD_VALIDITY, PROVIDER_UNSUPPORTED, BAD_REQUEST (forbidden fields).
 */
export function checkSwapEvm(body: Record<string, any>, addrs: Record<string, unknown> | null): SwapEvm {
  const network = String(body.network);
  for (const k of SWAP_FORBIDDEN) {
    if (body[k] !== undefined) throw new E2EError('BAD_REQUEST', `field ${k} is not allowed in a swap: the wallet builds the order itself and the recipient is always your own account; remove the field`, { field: k });
  }
  if (body.resources !== undefined) throw new E2EError('BAD_REQUEST', 'resources are TRON only; an EVM swap needs none', { field: 'resources' });
  if (network === 'evm:10') {
    throw new E2EError('SWAP_NO_ROUTE', 'the wallet has no swaps on Optimism (evm:10): CoW Protocol does not serve it', {
      field: 'network', alternatives: alternatives(),
      hint: 'swap on another network: e.g. bridge USDC from Optimism to Arbitrum or Base (type bridge, Circle CCTP) and swap there — only if the human wants it',
    });
  }
  if (!isCowNet(network)) throw new E2EError('UNSUPPORTED_NETWORK', `swap is served on tron (sun.io) and on ${Object.keys(COW_NETWORKS).join(', ')} (CoW Protocol); got ${JSON.stringify(network.slice(0, 40))}`, { field: 'network', served: ['tron', ...Object.keys(COW_NETWORKS)] });
  if (addrs && typeof addrs.evm !== 'string') throw new E2EError('UNSUPPORTED_NETWORK', 'the account has no EVM address', { field: 'network' });
  const prov = body.provider === undefined ? 'auto' : String(body.provider).toLowerCase();
  if (prov !== 'auto' && prov !== 'cow') throw new E2EError('PROVIDER_UNSUPPORTED', `provider ${JSON.stringify(String(body.provider).slice(0, 20))} is not available; the wallet swaps on EVM through CoW Protocol only`, { field: 'provider', supported: ['cow'] });
  if (body.provider !== undefined) body.provider = prov;
  const list = swapAssets(network);
  const pick = (v: unknown, field: string) => {
    const sym = list.find((s) => s.toUpperCase() === String(v ?? '').toUpperCase());
    if (!sym) throw new E2EError('UNSUPPORTED_ASSET', `${field} ${JSON.stringify(String(v ?? '').slice(0, 20))} is not in the swap list of ${network}; listed: ${list.join(', ')}`, { field, listed: list });
    return sym;
  };
  const ai = pick(body.asset_in, 'asset_in'), ao = pick(body.asset_out, 'asset_out');
  if (ai === ao) throw new E2EError('SAME_ASSET', 'asset_in and asset_out are the same', { field: 'asset_out' });
  body.asset_in = ai; body.asset_out = ao;
  const dIn = ASSETS[network][ai], dOut = ASSETS[network][ao];
  const raw = typeof body.amount_in === 'string' ? toUnits(body.amount_in, dIn) : null;
  if (raw === null || raw <= 0n) throw new E2EError('BAD_AMOUNT', `amount_in: a positive decimal string, ${ai} has ${dIn} decimal places at most`, { field: 'amount_in', decimals: dIn, asset: ai });
  const slip = body.slippage_bps === undefined ? SWAP_LIMITS.slippage_default : body.slippage_bps;
  if (!Number.isInteger(slip) || slip < SWAP_LIMITS.slippage[0] || slip > SWAP_LIMITS.slippage[1]) throw new E2EError('BAD_SLIPPAGE', 'slippage_bps: integer 1…300 (100 = 1 %)', { field: 'slippage_bps' });
  const valid = body.valid_for_sec === undefined ? SWAP_LIMITS.valid_default : body.valid_for_sec;
  if (!Number.isInteger(valid) || valid < SWAP_LIMITS.valid[0] || valid > SWAP_LIMITS.valid[1]) throw new E2EError('BAD_VALIDITY', 'valid_for_sec: integer 120…1800 seconds (how long the order lives)', { field: 'valid_for_sec' });
  const native = COW_NETWORKS[network].native;
  return { network, asset_in: ai, asset_out: ao, amount_in: body.amount_in, amount_in_raw: raw, decimals_in: dIn, decimals_out: dOut, slippage_bps: slip, valid_for_sec: valid, native_in: ai === native, native_out: ao === native };
}

const fmt = (raw: bigint, d: number) => {
  const s = raw.toString().padStart(d + 1, '0');
  const f = s.slice(s.length - d).replace(/0+$/, '');
  return s.slice(0, s.length - d) + (f ? '.' + f : '');
};
const isUint = (v: unknown) => typeof v === 'string' && /^\d{1,78}$/.test(v);

/** Base of the CoW API: https://api.cow.fi; DAA_COW_API_BASE only for tests (a loopback fake). */
export const cowBase = (env: NodeJS.ProcessEnv = process.env) => (env.DAA_COW_API_BASE?.trim() || 'https://api.cow.fi').replace(/\/+$/, '');

/** Error of the CoW quote → the wallet's code. */
function quoteError(status: number, b: any): { code: string; message: string; detail: Record<string, any> } {
  const t = typeof b?.errorType === 'string' ? b.errorType.slice(0, 60) : '';
  const desc = typeof b?.description === 'string' ? b.description.slice(0, 300) : '';
  const detail: Record<string, any> = { provider: 'cow', http_status: status, ...(t ? { provider_error: { errorType: t, description: desc } } : {}) };
  if (t === 'SellAmountDoesNotCoverFee') {
    const fee = b?.data?.fee_amount;
    return { code: 'AMOUNT_TOO_SMALL', message: 'the amount does not cover the network fee of the swap: swap a larger amount', detail: { ...detail, ...(isUint(fee) ? { fee_amount_raw: fee } : {}) } };
  }
  if (['NoLiquidity', 'InsufficientLiquidity', 'UnsupportedToken', 'TokenTemporarilySuspended'].includes(t) || status === 404) return { code: 'SWAP_NO_ROUTE', message: `CoW Protocol has no route for this swap now (${t || 'no liquidity'})`, detail: { ...detail, alternatives: alternatives() } };
  return { code: 'QUOTE_UNAVAILABLE', message: `the CoW API did not quote (${t || 'HTTP ' + status}); try later`, detail };
}

/**
 * The preview quote from this machine, plus what the wallet will sign. Never throws on a CoW
 * error: returns {ok:false, code, message, detail} — in a preview it is a warning.
 */
export async function cowQuote(s: SwapEvm, owner: string | null, opts: { base?: string; timeoutMs?: number; fetchFn?: typeof fetch; now?: number } = {}): Promise<Record<string, any>> {
  const n = COW_NETWORKS[s.network];
  const app = appDataJson(s.slippage_bps);
  const appHash = appDataHash(app);
  const sellToken = s.native_in ? n.wrapped : COW_TOKENS[s.network][s.asset_in];
  const buyToken = s.native_out ? NATIVE_BUY : COW_TOKENS[s.network][s.asset_out];
  // the wallet asks with the account itself as from = receiver; without a known account a neutral address is used for the price
  const from = owner ?? '0x000000000000000000000000000000000000dEaD';
  const reqBody: Record<string, any> = { sellToken, buyToken, from, receiver: from, kind: 'sell', sellAmountBeforeFee: s.amount_in_raw.toString(), validFor: s.valid_for_sec,
    appData: app, appDataHash: appHash, priceQuality: 'verified', signingScheme: s.native_in ? 'eip1271' : 'eip712', ...(s.native_in ? { onchainOrder: true } : {}) };
  const base = opts.base ?? cowBase();
  const url = `${base}/${n.api}/api/v1/quote`;
  const common = {
    provider: 'cow', network: s.network, network_name: n.name, kind: s.native_in ? 'eth_flow' : 'erc20',
    asset_in: s.asset_in, asset_out: s.asset_out, amount_in: s.amount_in, amount_in_raw: s.amount_in_raw.toString(), slippage_bps: s.slippage_bps, valid_for_sec: s.valid_for_sec,
    app_data: app, app_data_hash: appHash, recipient: owner ?? 'your account (the wallet fills its EVM address)',
    fee: { integrator_bps: INTEGRATOR_FEE_BPS, integrator_amount: '0', note: 'our fee is 0' },
    addresses: { settlement: SETTLEMENT, vault_relayer: VAULT_RELAYER, ...(s.native_in ? { eth_flow: ETH_FLOW, wrapped_native: n.wrapped } : {}) },
    quote_request: reqBody,
  };
  let r: Response;
  try {
    r = await (opts.fetchFn ?? fetch)(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(reqBody), signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000), redirect: 'error' });
  } catch (e) {
    return { ...common, ok: false, code: 'QUOTE_UNAVAILABLE', message: `the CoW API cannot be reached from this machine (${String((e as Error)?.name ?? 'error').slice(0, 40)}); the wallet quotes again when the human signs`, detail: { provider: 'cow' } };
  }
  let b: any = null;
  try { const text = await r.text(); b = text.length <= 256 * 1024 ? JSON.parse(text) : null; } catch { b = null; }
  if (!r.ok) return { ...common, ok: false, ...quoteError(r.status, b) };
  const q = b?.quote;
  if (!q || !isUint(q.sellAmount) || !isUint(q.buyAmount) || !isUint(q.feeAmount) || q.kind !== 'sell' || BigInt(q.buyAmount) <= 0n
    || BigInt(q.sellAmount) + BigInt(q.feeAmount) !== s.amount_in_raw
    || String(q.sellToken).toLowerCase() !== sellToken.toLowerCase() || String(q.buyToken).toLowerCase() !== buyToken.toLowerCase()) {
    return { ...common, ok: false, code: 'QUOTE_UNAVAILABLE', message: 'the CoW quote does not match the request (tokens, kind or sellAmount + feeAmount ≠ amount_in); not used', detail: { provider: 'cow' } };
  }
  const out = BigInt(q.buyAmount);
  const min = (out * BigInt(10_000 - s.slippage_bps)) / 10_000n;
  const fee = BigInt(q.feeAmount);
  const outDec = fmt(out, s.decimals_out), inDec = fmt(s.amount_in_raw, s.decimals_in);
  // rate per 1 asset_in, 6 significant decimals
  const rate = s.amount_in_raw > 0n ? fmt((out * 10n ** BigInt(s.decimals_in) * 1_000_000n) / s.amount_in_raw, s.decimals_out + 6).replace(/(\.\d{6})\d+$/, '$1') : '0';
  const order = { sellToken, buyToken, receiver: owner ?? '<account EVM address>', sellAmount: s.amount_in_raw.toString(), buyAmount: min.toString(), validTo: '<now + valid_for_sec when the human signs>',
    appData: appHash, feeAmount: '0', kind: 'sell', partiallyFillable: false, sellTokenBalance: 'erc20', buyTokenBalance: 'erc20' };
  return {
    ...common, ok: true,
    amount_out: outDec, amount_out_raw: out.toString(), amount_out_min: fmt(min, s.decimals_out), amount_out_min_raw: min.toString(),
    rate: `1 ${s.asset_in} = ${rate} ${s.asset_out}`, amount_in_check: inDec,
    quote: {
      id: Number.isSafeInteger(b.id) ? b.id : null, sell_amount_raw: q.sellAmount, buy_amount_raw: q.buyAmount, fee_amount_raw: q.feeAmount,
      network_fee: fmt(fee, s.decimals_in), network_fee_asset: s.asset_in, protocol_fee_bps: typeof b.protocolFeeBps === 'string' ? b.protocolFeeBps : null,
      verified: b.verified === true, expiration: typeof b.expiration === 'string' ? b.expiration.slice(0, 40) : null,
      gas_amount: typeof q.gasAmount === 'string' ? q.gasAmount.slice(0, 40) : null, gas_price: typeof q.gasPrice === 'string' ? q.gasPrice.slice(0, 40) : null,
      fetched_at: new Date(opts.now ?? Date.now()).toISOString(), source: 'cow_api_direct', raw: b,
    },
    fee: { ...common.fee, protocol: { provider: 'cow', bps: typeof b.protocolFeeBps === 'string' ? b.protocolFeeBps : null, note: 'included in the rate' },
      solver_gas: `${fmt(fee, s.decimals_in)} ${s.asset_in}`, solver_gas_note: 'the solver pays the gas of the trade; it is included in the rate (feeAmount of the quote)' },
    wallet_will_sign: s.native_in
      ? { what: 'one transaction EthFlow.createOrder (value = amount_in) — selling the native coin is an on-chain order, not a signature', to: ETH_FLOW, order_seen_by_cow: { ...order, sellToken: n.wrapped, validTo: 4294967295 },
          refund: 'if the order is not filled before it expires, the coins come back only by a separate refund transaction the human signs (button «Return funds» on the operation page); CoW refunds some expired orders by itself' }
      : { what: 'the CoW order (EIP-712, domain Gnosis Protocol v2, verifying address = the CoW settlement)', order, approve: `before it, a separate approve of exactly ${inDec} ${s.asset_in} for the CoW VaultRelayer if the current allowance differs${s.network === 'evm:1' && s.asset_in === 'USDT' ? ' (USDT on Ethereum: first approve(0))' : ''}` },
    explorer: `https://explorer.cow.fi/${n.explorer}`,
  };
}

export const COW_NOTE = 'The wallet quotes CoW again when the human signs and fixes the price then (amount_out_min = quote × (1 − slippage)); it reads the reference rate (Chainlink) and the current allowance itself '
  + 'and blocks a quote worse than the reference by more than 5 % (warns above 2 %). This quote came straight from the CoW API to this machine: a forecast, not a promise.';
