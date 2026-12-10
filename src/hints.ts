// Hints for the model: what an error code means for the agent and what to tell the human (0.1.3; 0.1.5: local checks; 0.1.6: BNB Chain, Avalanche; 0.1.8: EVM swaps (CoW), the USDT bridge).
// Our own text only — never the Signer's words. The protocol has no hint field: the
// hint goes into this package's tool answer next to `summary` (`hint.do`, `hint.tell_human`) and into the summary.

export interface Hint { do: string; tell_human: string }

const H: Record<string, Hint> = {
  AGENTS_PAUSED: {
    do: 'The human paused all agents of this wallet. Do not retry and do not create new requests until the human says the pause is over.',
    tell_human: 'All agents are paused in your Don\'t Ask Again wallet. If you want me to continue, turn the pause off in the extension and tell me.',
  },
  BUILD_FAILED: {
    do: 'The wallet could not build the transaction (nothing was signed or sent). Do not loop: tell the human; send it again (with a new client_request_id) only after the human says the cause is fixed.',
    tell_human: 'The wallet could not prepare this transaction, so nothing was signed or sent. Open the extension to see the reason; if it is a network problem, check that the wallet can reach the network and ask me to try again.',
  },
  BUILD_FAILED_TIMEOUT: {
    do: 'The wallet could not reach the network in time ("signal timed out"); nothing was signed or sent. Do not loop: tell the human; after they fix it, send the request once more with a new client_request_id (the old one is final).',
    tell_human: 'Your wallet could not reach the blockchain network in time, so nothing was signed or sent. Check the internet connection and the network (node) access of the extension, or turn on Settings → End-to-end encryption → "Read everything through the Signer" in the extension (the Signer operator then sees recipients and estimated amounts). Then tell me to try again.',
  },
  INSUFFICIENT_GAS: {
    do: 'Not enough native coin for gas on that network (detail: network, need_native, have_native). If detail.refuel_hint is present, request that refuel yourself (ETH Ethereum → Base/Optimism/Arbitrum, same account, the human signs); on other networks a swap of the account\'s own USDC/USDT into the native coin also works. for a USDC bridge with delivery "self" you may retry with delivery "forwarding"; for a USDT bridge the native coin also pays the LayerZero fee (detail.lz_fee_native).',
    tell_human: 'There is not enough of the network\'s native coin (gas) on this account. I can move some from your own funds (refuel from Ethereum or a swap) — you will sign it; if there is nothing to move, please top it up.',
  },
  INVITE_REQUIRED: {
    do: 'The public Signer accepts new wallets by invitation only. You cannot register yourself: only the human can request access and create the wallet.',
    tell_human: 'The public Signer works by invitation. Request access at https://dontaskagain.xyz/#access with your email or Telegram username; the invitation comes to that contact.',
  },
  INVITE_INVALID: {
    do: 'The invitation code is unknown, expired, revoked or used. Only the human can get a new one.',
    tell_human: 'The invitation code did not work (unknown, expired or already used). Request a new one at https://dontaskagain.xyz/#access.',
  },
  RATE_LIMITED: {
    do: 'Too many calls. Wait retry_after seconds (or at least a minute), then retry the same call with the same client_request_id. Do not create new requests meanwhile.',
    tell_human: 'I am sending requests too often; I will wait a moment and continue.',
  },
  TOO_MANY_PENDING: {
    do: 'You have 20 pending requests. Wait for the human to answer them or cancel the ones you no longer need (wallet_cancel). Do not create new ones.',
    tell_human: 'There are many of my requests waiting for your signature. Please review them in the extension.',
  },
  DECISION_NOT_ALLOWED: {
    do: 'Only the human can decide: the wallet never signs on its own. There is no way around it; wait for the human\'s signature.',
    tell_human: 'This wallet never signs on its own: every transaction waits for your signature in the extension window.',
  },
  REJECTED_BY_HUMAN: {
    do: 'The human rejected the request. This is an answer, not an error: do not resend it unchanged.',
    tell_human: 'You rejected the request; tell me if you want something changed.',
  },
  TYPE_NOT_ALLOWED: {
    do: 'This operation type is not allowed for you. You cannot add it yourself.',
    tell_human: 'I am not allowed to request this type of operation. If you want me to, allow it in the extension: agent settings → allowed types.',
  },
  ACCOUNT_NOT_ALLOWED: {
    do: 'This account is not bound to you. You cannot bind it yourself.',
    tell_human: 'I am not connected to this account. If you want me to use it, add it to my agent settings in the extension.',
  },
  ACCOUNT_NOT_BOUND: {
    do: 'This account is not bound to you. You cannot bind it yourself.',
    tell_human: 'I am not connected to this account. If you want me to use it, add it to my agent settings in the extension.',
  },
  INVALID_ADDRESS: {
    do: 'The recipient address is not valid for this network (TRON: base58check T…, 34 characters, case-sensitive; EVM: 0x + 40 hex, the EIP-55 checksum must match if the case is mixed). Nothing was sent. Never guess or "fix" an address yourself: ask the human for the exact address, then send the request again.',
    tell_human: 'The recipient address does not look valid for this network, so I did not send the request. Please copy the exact address again (and tell me which network it is on).',
  },
  BAD_AMOUNT: {
    do: 'The amount is not valid for this asset: a positive decimal string with at most the asset\'s decimals (USDT, USDC, TRX: 6; ETH, POL, BNB, AVAX: 18; on BNB Chain USDT and USDC: 18). Nothing was sent. Do not round on your own if the amount came from the human: ask them.',
    tell_human: 'The amount has more decimal places than this token allows (or is zero), so I did not send the request. Please confirm the exact amount.',
  },
  UNSUPPORTED_NETWORK: {
    do: 'The wallet does not serve this network for this operation (served for transfers: tron, evm:1, evm:42161, evm:10, evm:137, evm:8453, evm:56, evm:43114; swap: tron (sun.io) and evm:1, evm:42161, evm:8453, evm:137, evm:56, evm:43114 (CoW; no swaps on evm:10); bridge: USDC (provider cctp) between evm:1, evm:42161, evm:10, evm:137, evm:8453, USDT (provider usdt0) between evm:1, evm:42161, evm:10, evm:137, tron; refuel: evm:1 → evm:8453 / evm:10 / evm:42161), or the account has no address there. Nothing was sent. Do not try other networks on your own: ask the human.',
    tell_human: 'Your Don\'t Ask Again wallet does not support this network for this operation, so I did not send the request. Tell me if another network works for you.',
  },
  UNSUPPORTED_ASSET: {
    do: 'This asset is not in the wallet\'s token list for that network (TRON: TRX, USDT; EVM: the native coin, USDC, USDT; Base: ETH, USDC; Optimism also USDT.e, the bridged USDT; the bridge moves USDC with provider cctp and USDT with provider usdt0). Nothing was sent. Ask the human.',
    tell_human: 'The wallet cannot send this token on that network, so I did not send the request. Tell me if another token or network works for you.',
  },
  SELF_TRANSFER: {
    do: 'The recipient is the account\'s own address. Nothing was sent. Ask the human for the right recipient.',
    tell_human: 'The recipient is this same account, so I did not send the request. Please give me the address it should go to.',
  },
  INSUFFICIENT_BALANCE: {
    do: 'The balance looks lower than the amount. In wallet_preview this is a warning from data the Signer reports (not signed by the wallet): you may still send the request if the human wants it; the wallet checks the real balance when the human signs. If the account lacks the asset here but you hold it in another network, you may request a bridge or swap to this same account first (the human signs it).',
    tell_human: 'The balance on this account looks lower than the amount. Please top it up or tell me a smaller amount; if you think the balance is enough, tell me and I will send the request anyway.',
  },
  RESOURCE_PAYMENT_FAILED: {
    do: 'The transfer amount is not the problem: TRON energy/bandwidth are paid in USDC on Base (evm:8453), and no account could pay them. Nothing was sent. Since 0.1.11 (extension 0.3.34+) the payer need not be this account: the wallet window puts another account of the human with USDC on Base in its place and the human may change it; you may also suggest one of YOUR bound accounts that holds USDC on Base with payer_account (check wallet_status, evm:8453 USDC) and send the same transfer again with a new client_request_id (the old request is final). If none of your accounts holds enough, move the wallet\'s own funds to Base yourself (bridge USDC, swap ETH → USDC on Base; the human signs each), then resend. Ask the human to top up only if no account holds enough.',
    tell_human: 'The account has enough for the transfer itself, but no account could pay the TRON fees (energy/bandwidth) in USDC on Base. I will send it again with an account that holds USDC on Base as the payer — you can choose the payer in the wallet window — or move USDC to Base from your own funds first.',
  },
  PAYER_ACCOUNT_UNSUPPORTED: {
    do: 'The wallet extension is older than 0.3.34 and does not take payer_account. Send the same request without payer_account (the account of the request pays); if that account lacks USDC, move the wallet\'s own funds to it first.',
    tell_human: 'Your wallet extension cannot take my suggestion of which account pays yet; I will send the request without it. Updating the extension lets you pick the paying account in the window.',
  },
  NOT_CANCELLABLE: {
    do: 'The request is no longer pending (signed, sent or final), so it cannot be withdrawn. Check it with wallet_request_status; do not create a reverse operation on your own.',
    tell_human: 'I could not cancel the request: it was already signed or finished. Check it in the extension; if it must be undone, tell me what to do.',
  },
  BAD_REQUEST: {
    do: 'The request is malformed (error.detail.field names the field). Fix that field from the tool description and send it again; if the value came from the human, ask them instead of guessing.',
    tell_human: 'My request to the wallet was not well-formed; I am fixing it. If a detail is missing (recipient, amount, network), I will ask you.',
  },
  UNAUTHORIZED: {
    do: 'The Signer does not accept your token (revoked or reconnected). Stop calling the wallet.',
    tell_human: 'My connection to your wallet no longer works. Reconnect me in the extension ("Connect agent") and update my configuration.',
  },
  AGENT_REVOKED: {
    do: 'Your token was revoked or reissued. Stop calling the wallet.',
    tell_human: 'My access to your wallet was revoked or reissued. If you want me back, reconnect me in the extension ("Connect agent").',
  },
  WALLET_BLOCKED: {
    do: 'The wallet is blocked on this Signer. Stop calling it.',
    tell_human: 'Your wallet is blocked on the public Signer. Contact the operator through https://dontaskagain.xyz/.',
  },
  E2E_VIEW_NOT_SYNCED: {
    do: 'The wallet has not published its data for you yet. Wait; do not create requests until wallet_status shows accounts.',
    tell_human: 'Please open the Don\'t Ask Again extension and unlock it, so it can finish connecting me.',
  },
  MAILBOX_FULL: {
    do: 'The wallet mailbox is full. Wait for the human to open the extension.',
    tell_human: 'Please open the Don\'t Ask Again extension: my messages are waiting for it.',
  },
  RESOURCE_UNAVAILABLE: {
    do: 'TRON resources could not be bought, nothing was sent. Report it; do not loop.',
    tell_human: 'The wallet could not buy TRON energy/bandwidth for this transfer right now, so nothing was sent. We can try again later.',
  },
  UNAVAILABLE: {
    do: 'The Signer cannot be reached. Retry later with the same client_request_id.',
    tell_human: 'I cannot reach the wallet\'s Signer right now; I will try again later.',
  },
  X402_UNSUPPORTED: {
    do: 'The wallet pays only x402 v2, scheme exact, USDC (EIP-3009) on Base, Arbitrum, Optimism, Polygon, Avalanche, Ethereum (error.detail.reason and offered[] say what the seller asked). Nothing was signed. Ask the seller for such a payment option or tell the human; do not try another wallet or a workaround.',
    tell_human: 'This seller asks for a kind of payment the wallet does not support (it pays x402 v2 in USDC on Base, Arbitrum, Optimism, Polygon, Avalanche or Ethereum), so I did not ask you to sign.',
  },
  X402_UNSAFE: {
    do: 'The seller\'s payment requirements do not match the real USDC token (EIP-712 domain). Do not pay and do not retry with changed requirements; tell the human.',
    tell_human: 'The payment request of this seller does not match the real USDC token — it may be a scam. I did not pay.',
  },
  X402_BAD_PAYLOAD: {
    do: 'The 402 requirements could not be read or are invalid (error.detail.reason). Pass the PAYMENT-REQUIRED header value exactly as received; if it is the seller\'s fault, tell the human.',
    tell_human: 'The seller\'s payment request is malformed, so I could not ask you to pay it.',
  },
  X402_RESOURCE_MISMATCH: {
    do: 'The 402 names a resource on another site than the URL you called. Pass the URL you really called; never pay a 402 that came from another site.',
    tell_human: 'The payment request came for another site than the one I called, so I did not pay it.',
  },
  X402_ABOVE_MAX: {
    do: 'The price is above your max_amount. Do not raise max_amount on your own: ask the human whether to pay this price.',
    tell_human: 'The seller asks more than I planned to pay. Tell me if I should pay this price.',
  },
  X402_OVER_CAP: {
    do: 'The price is above the per-payment ceiling the human set for you (error.detail.amount, error.detail.cap). Do not retry and do not split the payment: tell the human the price and the ceiling.',
    tell_human: 'This payment is above my per-payment ceiling in your wallet. If you want me to pay it, raise "x402 payment ceiling" for me in the extension: Agents → my agent → Settings.',
  },
  X402_INSUFFICIENT_FUNDS: {
    do: 'Not enough USDC in the seller\'s networks on the account — and (extension 0.3.34+) on no other account of the human either, otherwise the window would offer another payer (error.detail.balances). Use the wallet\'s own funds first: wallet_status shows balances of all accounts bound to you in every network (unverified, the wallet checks when the human signs). If this account or another of your accounts holds enough elsewhere, request it yourself to the same account: type bridge (USDC via CCTP, USDT via usdt0), swap, or refuel (ETH Ethereum → L2) — the human signs each step, so you do not need permission to ask. Ask the human to top up only when no bound account holds enough. Then retry the payment once.',
    tell_human: 'There is not enough USDC in the seller\'s network. I will move USDC from your own funds (a bridge or a swap that you sign) and then pay; if you hold none, please top up.',
  },
  X402_PENDING_EXISTS: {
    do: 'Another payment of yours is waiting for the human (error.detail.request_id). One payment at a time: wait for it (wallet_request_status) or cancel it (wallet_cancel).',
    tell_human: 'One of my payments is waiting for your signature in the wallet; please look at it first.',
  },
  X402_UNUSED_EXPIRED: {
    do: 'The signed payment was not used before it expired: no money was taken. If you still need the resource, call it again to get a new 402 and ask again.',
    tell_human: 'The payment you signed was not used in time, so no money was taken. I can ask again if you still want the resource.',
  },
  X402_PAYMENT_REFUSED: {
    do: 'The seller answered 402 again after the payment (why: error.detail.payment_response.errorReason or error.detail.seller.reason_code and .error; a new price, if any, in error.detail.seller.new_amount_usdc). Do not pay again; tell the human the reason. price_changed: the price moved while the human was signing — tell the human the new price; pay it only as a new call if they want. The money moves only if the signed authorization is used on chain — check wallet_request_status later.',
    tell_human: 'The seller refused the payment I sent. I did not pay a second time; the wallet shows whether any money moved.',
  },
  X402_ALREADY_USED: {
    do: 'This payment was already sent to the seller once. Never send it again; if you need the resource again, make a new call.',
    tell_human: 'This payment was already used once; I will not send it again.',
  },
  X402_FETCH_BLOCKED: {
    do: 'The URL is refused (not https, or a local, private, internal or reserved address). This tool fetches only public https sites. Do not try to get around it.',
    tell_human: 'I can pay only public https sites through the wallet; this address is local or internal, so I did not call it.',
  },
  X402_FETCH_FAILED: {
    do: 'The request to the seller failed (network or timeout); nothing was paid unless the answer says signed. Retry later, once.',
    tell_human: 'I could not reach the seller right now; I will try again later.',
  },
  X402_FETCH_LIMIT: {
    do: 'A limit of this tool was hit (too many redirects, request body too large). Change the request; do not loop.',
    tell_human: 'The seller\'s site redirects too much or the request is too large for the wallet tool.',
  },
  SWAP_NO_ROUTE: {
    do: 'No swap route: Optimism has no swaps in the wallet, or CoW Protocol has no liquidity for this pair/amount now (error.detail.alternatives lists the networks with swaps). Nothing was signed. Do not try other networks or bridges on your own: ask the human; a bridge of USDC (type bridge) to Arbitrum or Base and a swap there is an option only if the human agrees.',
    tell_human: 'This swap is not available right now (no swaps on Optimism, or no liquidity for this pair). I can swap on Arbitrum, Base, Ethereum, Polygon, BNB Chain or Avalanche instead — tell me if you want that.',
  },
  PROVIDER_UNSUPPORTED: {
    do: 'Only CoW Protocol is connected for EVM swaps (error.detail.supported). Send the request again with provider "cow" or without provider.',
    tell_human: 'The wallet swaps on EVM networks only through CoW Protocol; I will use it.',
  },
  SAME_ASSET: {
    do: 'asset_in and asset_out are the same. Fix the request; ask the human which asset they want to get.',
    tell_human: 'You asked to swap a token into itself; which token do you want to get?',
  },
  BAD_SLIPPAGE: {
    do: 'slippage_bps must be an integer 1…300 (100 = 1 %). Use the default 50 unless the human asked for more.',
    tell_human: 'The allowed price slippage must be between 0.01 % and 3 %.',
  },
  BAD_VALIDITY: {
    do: 'valid_for_sec (how long the CoW order lives) must be an integer 120…1800; default 600.',
    tell_human: 'An order can live from 2 to 30 minutes.',
  },
  AMOUNT_TOO_SMALL: {
    do: 'The amount does not cover the network fee of the swap (CoW SellAmountDoesNotCoverFee; error.detail.fee_amount_raw). Nothing was signed. Ask the human for a larger amount; do not split or loop.',
    tell_human: 'This amount is too small to swap: the network fee would eat it. Tell me a larger amount if you want.',
  },
  QUOTE_UNAVAILABLE: {
    do: 'The CoW API did not answer with a usable quote. Retry later once with the same client_request_id; do not switch provider or network on your own.',
    tell_human: 'The swap service did not answer with a price right now; I will try again a bit later.',
  },
  TOO_MANY_OPEN_ORDERS: {
    do: 'Too many open swap orders on this account and network. Wait until they fill or expire (wallet_request_status); do not create more.',
    tell_human: 'Several of my swap orders are still open; I will wait until they finish.',
  },
  ORDER_EXPIRED: {
    do: 'The CoW order expired unfilled: nothing was swapped and the tokens stayed on the account (the exact allowance may remain; the next swap overwrites it). If the human still wants it, make a new request with a new client_request_id (the market may have moved).',
    tell_human: 'The swap order expired without a fill, so nothing was swapped and your tokens stayed where they were. Tell me if I should try again.',
  },
  ORDER_EXPIRED_REFUND: {
    do: 'The EthFlow order (native coin sold) expired unfilled: the coins are held by the CoW EthFlow escrow until the refund. Only the human can sign it. Do not retry and do not create a new swap of the same coins: tell the human.',
    tell_human: 'The swap order expired without a fill. Your coins wait in the CoW EthFlow escrow: open the operation page in the extension and press «Return funds» to get them back (a small gas fee), unless CoW refunds it by itself first.',
  },
  ORDER_CANCELLED: {
    do: 'The CoW order was cancelled; nothing more will be swapped. Do not resend unchanged; ask the human.',
    tell_human: 'The swap order was cancelled. Tell me if you want a new one.',
  },
  ORDER_REJECTED: {
    do: 'CoW refused the order (error.detail.provider_error has errorType and description). Nothing was swapped. Tell the human; retry with a new client_request_id only if the cause is gone (e.g. InsufficientBalance after a top-up).',
    tell_human: 'The swap service refused the order, so nothing was swapped. I can tell you why and try again if you want.',
  },
  INTENT_MISMATCH: {
    do: 'The wallet found that what would be signed or sent differs from the request (a safety check); nothing was signed. Do not retry blindly; tell the human.',
    tell_human: 'The wallet stopped this operation on a safety check (what would be signed did not match the request), so nothing was signed.',
  },
  BRIDGE_NO_ROUTE: {
    do: 'There is no USDT bridge for this pair in one operation (nothing was sent). error.detail.via / detail.alternatives say what works: TRON ↔ Optimism / Polygon goes as two bridges through Arbitrum (evm:42161) — each is its own request signed by the human, ask for the second only after the first is delivered (wallet_request_status bridge.state = delivered); Base, BNB Chain and Avalanche have no USDT0 (for Base: USDC with provider cctp). Do not swap or move funds on your own: offer the human the alternative.',
    tell_human: 'There is no direct USDT bridge for these two networks. I can do it in two steps (each one you sign) or move USDC instead where it is supported — tell me what you prefer.',
  },
  BRIDGE_LIQUIDITY: {
    do: 'The Legacy Mesh pool on this route has less USDT than the amount (error.detail.available). Nothing was signed. Offer the human a smaller amount (≤ available) or to wait for the pool to be refilled; do not split it into many requests on your own.',
    tell_human: 'The USDT0 pool for this route does not hold enough right now. I can send a smaller amount (up to the available one) or try again later.',
  },
  INSUFFICIENT_TRX: {
    do: 'Not enough TRX for the LayerZero fee of the bridge (paid as call_value; error.detail.need_trx, have_trx). Energy and bandwidth are bought separately through x402 and no TRX is burned for them. If the account holds USDT on TRON you may request a swap USDT → TRX on tron (the human signs); otherwise ask the human to top up TRX.',
    tell_human: 'The bridge from TRON needs a little TRX for the LayerZero fee (about 5 TRX). Please top up TRX on this account and tell me to try again.',
  },
  BRIDGE_FEE_ABOVE_MAX: {
    do: 'The LayerZero fee is above the wallet\'s ceiling for this network (error.detail.native_fee, cap). Nothing was signed. Do not retry in a loop; tell the human and try later.',
    tell_human: 'The LayerZero delivery fee is unusually high right now, above the wallet\'s limit, so I did not ask you to sign. We can try later.',
  },
  BRIDGE_ROUTE_CHANGED: {
    do: 'The USDT0 addresses published by USDT0 no longer match the wallet\'s built-in list (a migration). The route is closed until the wallet is updated. Do not look for other addresses; tell the human.',
    tell_human: 'USDT0 moved to new addresses, so this bridge is closed until your Don\'t Ask Again extension is updated. Please update it.',
  },
  BRIDGE_NOT_DELIVERED: {
    do: 'The bridge was sent but LayerZero has not delivered it (error.detail.guid, lz_status, links.layerzero_scan). The funds are in transit, not lost: NEVER send the bridge again. Give the human the guid and the LayerZero Scan link; a stored message can be re-executed by anyone.',
    tell_human: 'The bridge was sent, but LayerZero has not delivered it yet. The funds are in transit — here is the LayerZero Scan link to follow it; please do not send it a second time.',
  },
  ACCOUNT_NO_ADDRESS: {
    do: 'The account has no address in the destination network family (TRON or EVM), and the bridge always sends to the same account. Nothing was sent. Ask the human which account to use.',
    tell_human: 'This account has no address in the destination network, and a bridge always goes to your own account. Tell me which account to use.',
  },
  E2E_TYPE_UNSUPPORTED: {
    do: 'The wallet extension of the human is too old for this type. Ask the human to update the extension; do not retry until then.',
    tell_human: 'Your Don\'t Ask Again extension does not support this yet — please update it to the latest version.',
  },
  E2E_NOT_CONFIGURED: {
    do: 'The MCP server is not configured (DAA_CONFIG or DAA_* variables). You cannot fix it yourself.',
    tell_human: 'My wallet connection is not set up. In the extension use "Connect agent" and follow its steps on this machine.',
  },
};

/** The hint for an error code; `message` (our own or the wallet's) refines BUILD_FAILED. */
export function hintFor(code: unknown, message?: unknown): Hint | undefined {
  const c = String(code ?? '');
  if (c === 'BUILD_FAILED' && /timed?\s*out|timeout/i.test(String(message ?? ''))) return H.BUILD_FAILED_TIMEOUT;
  return Object.prototype.hasOwnProperty.call(H, c) ? H[c] : undefined;
}

/** Adds `hint` to a tool answer and its text to `summary`. */
export function withHint<T extends Record<string, any>>(out: T, code: unknown, message?: unknown, detail?: any): T {
  let h = hintFor(code, message);
  // the wallet reports «no USDC on Base for TRON resources» as INSUFFICIENT_BALANCE with detail.code RESOURCE_PAYMENT_FAILED
  if (detail && detail.code === 'RESOURCE_PAYMENT_FAILED') h = H.RESOURCE_PAYMENT_FAILED;
  if (!h) return out;
  // X402_OVER_CAP: the human is told the price and the ceiling (numbers only from the detail)
  if (code === 'X402_OVER_CAP' && detail && /^\d{1,20}(\.\d{1,6})?$/.test(String(detail.amount)) && /^\d{1,20}(\.\d{1,6})?$/.test(String(detail.cap))) {
    h = { ...h, tell_human: `This payment is ${detail.amount} USDC; my per-payment ceiling in your wallet is ${detail.cap} USDC. If you want me to pay it, raise "x402 payment ceiling" for me in the extension: Agents → my agent → Settings.` };
  }
  // X402_PAYMENT_REFUSED: the reason code and the new price (plain values from the detail) go to the human
  if (code === 'X402_PAYMENT_REFUSED' && detail) {
    const why = [detail.payment_response?.errorReason, detail.seller?.reason_code].find((x) => typeof x === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(x));
    const np = /^\d{1,20}\.\d{6}$/.test(String(detail.seller?.new_amount_usdc ?? '')) ? detail.seller.new_amount_usdc : null;
    if (why === 'price_changed' && np) h = { ...h, tell_human: `The price changed while you were signing: the seller now asks ${np} USDC. Nothing was taken for the old price. Shall I ask you to pay the new price?` };
    else if (why) h = { ...h, tell_human: `The seller refused the payment (${why}). I did not pay a second time; the wallet shows whether any money moved.` };
  }
  return { ...out, hint: h, summary: `${out.summary ?? ''} — ${h.do} Tell the human: "${h.tell_human}"`.replace(/^ — /, '') };
}

export const HINT_CODES = Object.keys(H);
