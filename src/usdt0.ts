// The USDT bridge through USDT0 (LayerZero OFT) and the Legacy Mesh (bridge, provider "usdt0"): the wallet's built-in
// route list (the same addresses as the extension's usdt0.json, docs.usdt0.to/api/deployments) for the local route
// check and the static part of wallet_preview. No network reads here: amounts, the minimum to receive, the LayerZero
// fee, the pool liquidity, gas and TRON resources are computed by the wallet when the human signs.
import { E2EError } from './util.js';

export type Mechanism = 'oft' | 'adapter' | 'legacy_mesh';

interface Chain { name: string; eid: number; token: string; native: string; oft?: { address: string; kind: 'oft' | 'adapter'; approve: boolean }; mesh?: { address: string }; approve_reset?: boolean }

export const USDT0_CHAINS: Record<string, Chain> = {
  'evm:1': { name: 'Ethereum', eid: 30101, token: '0xdAC17F958D2ee523a2206206994597C13D831ec7', native: 'ETH', approve_reset: true,
    oft: { address: '0x6C96dE32CEa08842dcc4058c14d3aaAD7Fa41dee', kind: 'adapter', approve: true }, mesh: { address: '0x1F748c76dE468e9D11bd340fA9D5CBADf315dFB0' } },
  'evm:42161': { name: 'Arbitrum', eid: 30110, token: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', native: 'ETH',
    oft: { address: '0x14E4A1B13bf7F943c8ff7C51fb60FA964A298D92', kind: 'oft', approve: false }, mesh: { address: '0x77652D5aba086137b595875263FC200182919B92' } },
  'evm:10': { name: 'Optimism', eid: 30111, token: '0x01bFF41798a0BcF287b996046Ca68b395DbC1071', native: 'ETH',
    oft: { address: '0xF03b4d9AC1D5d1E7c4cEf54C2A313b9fe051A0aD', kind: 'oft', approve: false } },
  'evm:137': { name: 'Polygon', eid: 30109, token: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', native: 'POL',
    oft: { address: '0x6BA10300f0DC58B7a1e4c0e41f5daBb7D7829e13', kind: 'oft', approve: false } },
  tron: { name: 'TRON', eid: 30420, token: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', native: 'TRX', mesh: { address: 'TFG4wBaDQ8sHWWP1ACeSGnoNR6RRzevLPt' } },
};
export const USDT0_NETWORKS = Object.keys(USDT0_CHAINS);
/** Networks the wallet serves where USDT0 does not exist. */
export const NO_USDT0 = ['evm:8453', 'evm:56', 'evm:43114'];
const NO_USDT0_NAMES: Record<string, string> = { 'evm:8453': 'Base', 'evm:56': 'BNB Chain', 'evm:43114': 'Avalanche' };
/** Fields a USDT0 bridge never carries: the recipient is the account, the fees and the minimum are set at signing. */
export const USDT0_FORBIDDEN = ['to', 'recipient', 'dst_eid', 'extra_options', 'compose_msg', 'oft_cmd', 'min_amount', 'min_receive', 'refund_address', 'mode', 'delivery'];
export const MESH_FEE_BPS = 3;
const VIA = 'evm:42161';

/** Approximate LayerZero fee by direction (live quoteSend 27.11.2026, 100 USDT; the wallet shows the exact one). */
function lzFeeHint(from: string, to: string): string {
  if (to === 'tron') return '≈ 0.006 ETH (≈ 10 USD) — the LayerZero executor pays TRON gas; worth it for large amounts only';
  if (from === 'tron') return to === 'evm:1' ? '≈ 5.04 TRX (≈ 1.5 USD)' : '≈ 4.9 TRX (≈ 1.5 USD)';
  if (from === 'evm:137') return to === 'evm:10' ? '≈ 0.006 POL' : '≈ 0.35–0.45 POL';
  if (to === 'evm:1') return '≈ 0.0001–0.0002 ETH (≈ 0.2–0.4 USD)';
  if (to === 'evm:10') return '< 0.000001 ETH (< 0.01 USD)';
  return '≈ 0.00001–0.00002 ETH (≈ 0.02–0.03 USD)';
}

export interface Usdt0Route { from: string; to: string; mechanism: Mechanism; src_address: string; dst_address: string; fee_bps: number }

/** The route of v1 or BRIDGE_NO_ROUTE / UNSUPPORTED_NETWORK / SAME_NETWORK with the wallet's detail. */
export function usdt0Route(from: string, to: string): Usdt0Route {
  for (const [n, f] of [[from, 'from_network'], [to, 'to_network']] as const) {
    if (NO_USDT0.includes(n)) {
      const base = n === 'evm:8453';
      throw new E2EError('BRIDGE_NO_ROUTE', `USDT0 does not exist on ${NO_USDT0_NAMES[n]} (${n}): there is no USDT bridge to or from it` + (base ? '; USDC moves there through Circle CCTP (asset USDC, provider cctp)' : ''),
        { field: f, network: n, alternatives: base ? [{ asset: 'USDC', provider: 'cctp' }] : [] });
    }
    if (!USDT0_CHAINS[n]) throw new E2EError('UNSUPPORTED_NETWORK', `network ${JSON.stringify(n.slice(0, 40))} has no USDT bridge in the wallet; USDT0 networks: ${USDT0_NETWORKS.join(', ')}`, { field: f, served: USDT0_NETWORKS });
  }
  if (from === to) throw new E2EError('SAME_NETWORK', 'from_network and to_network are the same', { field: 'to_network' });
  const tronSide = from === 'tron' ? to : to === 'tron' ? from : null;
  if (tronSide && !USDT0_CHAINS[tronSide].mesh) {
    const steps = from === 'tron' ? [{ from_network: 'tron', to_network: VIA }, { from_network: VIA, to_network: to }] : [{ from_network: from, to_network: VIA }, { from_network: VIA, to_network: 'tron' }];
    throw new E2EError('BRIDGE_NO_ROUTE', `TRON ↔ ${USDT0_CHAINS[tronSide].name} has no single-operation route: make two bridges through Arbitrum (${steps.map((s) => `${s.from_network} → ${s.to_network}`).join(', then ')}), each signed by the human; ask for the second after the first is delivered`,
      { field: 'to_network', via: VIA, alternatives: [{ steps }] });
  }
  const s = USDT0_CHAINS[from], d = USDT0_CHAINS[to];
  if (tronSide) return { from, to, mechanism: 'legacy_mesh', src_address: s.mesh!.address, dst_address: d.mesh!.address, fee_bps: MESH_FEE_BPS };
  return { from, to, mechanism: s.oft!.kind, src_address: s.oft!.address, dst_address: d.oft!.address, fee_bps: 0 };
}

const ETA: Record<string, number> = { oft: 180, adapter: 180, legacy_mesh_from_tron: 240, legacy_mesh_to_tron: 300 };

/** The static part of wallet_preview for a USDT0 bridge (no network reads). */
export function usdt0Preview(r: Usdt0Route, amount: string): Record<string, any> {
  const s = USDT0_CHAINS[r.from], d = USDT0_CHAINS[r.to];
  const approveTo = r.src_address;
  const needsApprove = r.mechanism === 'legacy_mesh' || r.mechanism === 'adapter';
  const steps: Record<string, any>[] = [];
  if (needsApprove && s.approve_reset) steps.push({ step: 'approve_reset', network: r.from, token: s.token, spender: approveTo, amount: '0', when: 'only if the current USDT allowance is neither 0 nor the amount (Ethereum USDT refuses to change a non-zero allowance)' });
  if (needsApprove) steps.push({ step: 'approve', network: r.from, token: s.token, spender: approveTo, amount, when: 'only if the current allowance is not exactly the amount' });
  steps.push({ step: 'send', network: r.from, address: r.src_address, method: 'send(SendParam, MessagingFee, refundAddress)', value: `the LayerZero fee in ${s.native}${r.from === 'tron' ? ' (call_value, SUN)' : ''}` });
  steps.push({ step: 'deliver', network: r.to, address: r.dst_address, by: 'layerzero', note: 'credited by the LayerZero executor: no second signature' });
  const eta = r.mechanism === 'legacy_mesh' ? (r.from === 'tron' ? ETA.legacy_mesh_from_tron : ETA.legacy_mesh_to_tron) : ETA[r.mechanism];
  return {
    provider: 'usdt0', asset: 'USDT', mechanism: r.mechanism, from_network: r.from, to_network: r.to, from_name: s.name, to_name: d.name,
    src_address: r.src_address, dst_address: r.dst_address, src_token: s.token, dst_token: d.token, src_eid: s.eid, dst_eid: d.eid,
    amount, recipient: `your account in ${d.name} (the same account; ${r.to === 'tron' ? 'its TRON address' : 'its EVM address'})`,
    fee_bps: r.fee_bps, fee_token_note: r.fee_bps ? `the Legacy Mesh keeps ${r.fee_bps / 100} % (feeBps read on chain at signing; now ${r.fee_bps})` : 'USDT0 OFT takes no fee in the token',
    lz_fee_estimate: lzFeeHint(r.from, r.to), lz_fee_native: s.native, our_fee: '0', eta_sec: eta, steps,
    ...(r.from === 'tron' ? { resources: 'energy and bandwidth of approve (≈ 100 000 energy) and send (≈ 200 000–240 000 energy) are bought through x402 (Direct/Proxy); no TRX is burned; the LayerZero fee is TRX in call_value' } : { gas: `gas of the steps in ${s.native} plus the LayerZero fee` }),
    tracking: 'wallet_request_status: bridge.state (approving → sending → inflight → delivered | stuck), bridge.guid, bridge.links.layerzero_scan',
    note: 'Exact amounts, the minimum to receive, the LayerZero fee, the Mesh pool liquidity, gas and TRON resources are computed by the wallet when the human signs.',
  };
}
