// Hints for the model: what an error code means for the agent and what to tell the human (0.1.3; 0.1.5: local checks; 0.1.6: BNB Chain, Avalanche).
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
    do: 'Not enough native coin for gas on that network (detail: network, need_native, have_native). Never buy gas yourself. If detail.refuel_hint is present you may offer that refuel intent; for a bridge with delivery "self" you may retry with delivery "forwarding".',
    tell_human: 'There is not enough of the network\'s native coin (gas) on this account. Please top it up (or let me request a refuel from Ethereum if one is offered), then I will try again.',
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
    do: 'The wallet does not serve this network for this operation (served for transfers: tron, evm:1, evm:42161, evm:10, evm:137, evm:8453, evm:56, evm:43114; swap: tron; bridge: USDC between evm:1, evm:42161, evm:10, evm:137, evm:8453; refuel: evm:1 → evm:8453 / evm:10 / evm:42161), or the account has no address there. Nothing was sent. Do not try other networks on your own: ask the human.',
    tell_human: 'Your Don\'t Ask Again wallet does not support this network for this operation, so I did not send the request. Tell me if another network works for you.',
  },
  UNSUPPORTED_ASSET: {
    do: 'This asset is not in the wallet\'s token list for that network (TRON: TRX, USDT; EVM: the native coin, USDC, USDT; Base: ETH, USDC; Optimism also USDT.e, the bridged USDT). Nothing was sent. Ask the human.',
    tell_human: 'The wallet cannot send this token on that network, so I did not send the request. Tell me if another token or network works for you.',
  },
  SELF_TRANSFER: {
    do: 'The recipient is the account\'s own address. Nothing was sent. Ask the human for the right recipient.',
    tell_human: 'The recipient is this same account, so I did not send the request. Please give me the address it should go to.',
  },
  INSUFFICIENT_BALANCE: {
    do: 'The balance looks lower than the amount. In wallet_preview this is a warning from data the Signer reports (not signed by the wallet): you may still send the request if the human wants it; the wallet checks the real balance when the human signs. Do not top up or move funds yourself.',
    tell_human: 'The balance on this account looks lower than the amount. Please top it up or tell me a smaller amount; if you think the balance is enough, tell me and I will send the request anyway.',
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
    do: 'Not enough USDC on the account in the seller\'s networks (error.detail.balances). Never buy or move funds yourself: ask the human to top up.',
    tell_human: 'There is not enough USDC on this account to pay the seller. Please top it up and tell me to try again.',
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
    do: 'The seller answered 402 again after the payment (error.detail.payment_response.errorReason). Do not pay again; tell the human. The money moves only if the signed authorization is used on chain — check wallet_request_status later.',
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
  if (!h) return out;
  // X402_OVER_CAP: the human is told the price and the ceiling (numbers only from the detail)
  if (code === 'X402_OVER_CAP' && detail && /^\d{1,20}(\.\d{1,6})?$/.test(String(detail.amount)) && /^\d{1,20}(\.\d{1,6})?$/.test(String(detail.cap))) {
    h = { ...h, tell_human: `This payment is ${detail.amount} USDC; my per-payment ceiling in your wallet is ${detail.cap} USDC. If you want me to pay it, raise "x402 payment ceiling" for me in the extension: Agents → my agent → Settings.` };
  }
  return { ...out, hint: h, summary: `${out.summary ?? ''} — ${h.do} Tell the human: "${h.tell_human}"`.replace(/^ — /, '') };
}

export const HINT_CODES = Object.keys(H);
