# Changelog

## 0.1.12 — 2026-12-10
Texts and metadata only; the code, the tools and their arguments are unchanged.
- **New description.** README, the npm description, `server.json` (MCP Registry) and the server's `instructions` now
  say what the package is for in the first line: an agent wallet for TRON, EVM networks and x402, where the human keeps
  the keys in the Chrome extension and approves each operation, with all its steps, in one window. The README opens
  with the points that set it apart (TRON, EVM and x402 in one wallet; keys only with the human; requests signed and
  end-to-end encrypted; one window per operation, including the TRON energy within the shown ceiling and the mint of a
  USDC bridge; fees from the wallet's own funds; the bounds the human sets) and explains the name. The wallet still
  never signs on its own.
- `server.json` title: "Don't Ask Again — agent wallet (TRON, EVM, x402)".
- MCP Registry name: `xyz.dontaskagain/dontaskagain-mcp` (the site's domain), in `server.json` and `mcpName` of
  `package.json`; was `io.github.FOXOKO-LABS-LTD/dontaskagain-mcp`.
- npm keywords: added `mcp-wallet`, `ai-agents`, `agent-wallet`, `x402`, `http-402`, `trc20`, `trx`, `base`,
  `ethereum`, `arbitrum`, `stablecoin`, `payments`, `self-custody`, `chrome-extension`.

## 0.1.11 — 2026-12-08
- **Who pays an x402 payment (`payer_account`).** `wallet_x402_fetch`, `wallet_request` type `x402_pay` and a TRON
  `transfer` (its energy/bandwidth are bought through x402 with USDC on Base) take an optional `payer_account`: one of
  the agent's own bound accounts (id or name) suggested as the payer. It is checked locally (bound to this agent, has
  an EVM address: `ACCOUNT_NOT_BOUND` / `ACCOUNT_NO_ADDRESS`) and sent only to a wallet whose signed view lists it in
  `accepts` (extension 0.3.34+); an older wallet gets nothing and the call answers `PAYER_ACCOUNT_UNSUPPORTED`. The
  human chooses the payer in the window (any account of theirs — when the account of the request has too little, the
  window puts one in its place by itself); the agent sees only the result: `paid_by: {other_account: true[, account]}`
  in the request (the account id only when it is bound to the agent) and a line in the summary. Tool descriptions,
  README and the hints are updated: `RESOURCE_PAYMENT_FAILED` now says that no account could pay and suggests
  `payer_account` or the human's choice in the window; `X402_INSUFFICIENT_FUNDS` says no account of the human could pay.
- **Update notice.** At most once per 24 h (when `wallet_status` is called; 3 s at most, silent on any failure) the
  package reads `https://dontaskagain.xyz/dl/latest.json` with the same transport rules as `wallet_x402_fetch`
  (`https` only, redirects only within the site, bounded answer) and keeps the result in `$DAA_HOME/update-check.json`
  (0600). When a newer version is published, `wallet_status` and `whoami` include `update_available: {current, latest,
  command, hint}` — `command` pins the exact version (`npx -y dontaskagain-mcp@<latest>`), built by the package from a
  strictly checked `x.y.z`, never copied from the file — and the summary asks the agent to tell the human how to
  update (change the pinned version in the MCP client configuration, restart the client). Nothing is installed or run.
  `DAA_UPDATE_CHECK=0` turns it off; `whoami` reads only the last result (no network).
- **The client version in every request.** Requests and cancels carry `client: {name: "dontaskagain-mcp", version}`
  inside the encrypted payload (the pairing already did), so the wallet can show each agent's package version. A
  request carries it only when the wallet's signed view lists `client` in `accepts` (extension 0.3.33+); an older
  extension gets the request exactly as before.

## 0.1.10 — 2026-12-07
- **Own funds first.** When USDC, USDT or gas is short in one network (`INSUFFICIENT_GAS`, `INSUFFICIENT_BALANCE`,
  `X402_INSUFFICIENT_FUNDS`, `INSUFFICIENT_TRX`), the hints and the server instructions now tell the agent to move the
  wallet's own funds itself — a `bridge`, `swap` or `refuel` to the same account, signed by the human as always — and to
  ask the human for a top-up only when no bound account holds enough. Before, the agent was told never to move funds.
- **Why the seller refused.** `X402_PAYMENT_REFUSED` (a 402 again after the payment) now carries the seller's reason
  from the 402 body or the PAYMENT-REQUIRED header (`error.detail.seller`: `reason_code`, `error`, `new_amount_usdc`,
  marked untrusted), not only `PAYMENT-RESPONSE.errorReason`. For `price_changed` the human is told the new price and
  asked whether to pay it as a new call; nothing is paid twice.
- **TRON fees without USDC on Base.** A transfer the wallet rejects as `INSUFFICIENT_BALANCE` with
  `error.detail.code: RESOURCE_PAYMENT_FAILED` (energy/bandwidth are paid in USDC from the same account's Base address and
  it holds too little) now gets its own hint: the amount is not the problem; move USDC to this account's Base address
  from the wallet's own funds (bridge, swap or a transfer from another bound account), then send the transfer again.
  Before, the agent was told that the balance was lower than the amount.

## 0.1.9 — 2026-12-02
- **Strict keys.** The wallet's and agents' Ed25519 / X25519 keys of small order or not in canonical form are refused
  when the wallet key is pinned and when a signature is checked (the same rule as the Signer and the extension 0.3.31):
  the Signer operator cannot forge an envelope of the wallet with a weak key.

## 0.1.8 — 2026-11-29
- Swaps on EVM networks through a signed CoW Protocol order: `wallet_request` / `wallet_preview` with `type: "swap"` and
  `network` `evm:1`, `evm:42161`, `evm:8453`, `evm:137`, `evm:56`, `evm:43114` (`asset_in`, `asset_out`, `amount_in`,
  `slippage_bps` 1…300, `valid_for_sec` 120…1800, `provider` auto | cow). Local checks with the wallet's codes:
  `SWAP_NO_ROUTE` (Optimism, with alternatives), `UNSUPPORTED_NETWORK`, `UNSUPPORTED_ASSET`, `SAME_ASSET`, `BAD_AMOUNT`,
  `BAD_SLIPPAGE`, `BAD_VALIDITY`, `PROVIDER_UNSUPPORTED`; the recipient and order parts (`to`, `receiver`, `app_data`,
  `hooks`, `amount_out_min`, …) are refused with `BAD_REQUEST`.
- `wallet_preview` of an EVM swap asks the CoW API for a quote from this machine (no key) and returns it in full
  (`swap`: raw and parsed quote, expected and minimum amount, rate, fees with our fee 0, the wallet's `app_data` and its
  hash, the order fields the wallet will sign; EthFlow for the native coin). A CoW error is a warning, not a refusal.
- The wallet's `swap` block of a request (order, uid, signature, app_data, quote, reference, fee, steps, refund) reaches
  the agent unchanged; summaries for open / filled orders; hints for the new codes and for an expired EthFlow order
  (the human presses «Return funds»). `slippage_bps` out of range is now `BAD_SLIPPAGE` (was `BAD_REQUEST`).
- USDT bridge through USDT0 / LayerZero (`type: "bridge"`, `provider: "usdt0"`, the default for USDT; USDC stays
  `provider: "cctp"`): OFT between Ethereum, Arbitrum, Optimism, Polygon and the Legacy Mesh for TRON ↔ Ethereum /
  Arbitrum; the recipient is always the same account. Local route check before any window (`BRIDGE_NO_ROUTE` with
  `detail.via` for TRON ↔ Optimism / Polygon through Arbitrum, Base / BNB Chain / Avalanche without USDT0;
  `ACCOUNT_NO_ADDRESS`; recipient, fee and minimum fields refused with `BAD_REQUEST`; `resources` only from TRON).
  `wallet_preview` returns the static route (`bridge`: mechanism, addresses, endpoint ids, steps, token fee, approximate
  LayerZero fee, time, our fee 0); the status summary names `bridge.state`, the LayerZero guid and the Scan link.
  Hints for `BRIDGE_NO_ROUTE`, `BRIDGE_LIQUIDITY`, `INSUFFICIENT_TRX`, `BRIDGE_FEE_ABOVE_MAX`, `BRIDGE_ROUTE_CHANGED`,
  `BRIDGE_NOT_DELIVERED`, `ACCOUNT_NO_ADDRESS`.

## 0.1.7 — 2026-11-28
- Paying an HTTP 402 (x402 v2, scheme `exact`, USDC with EIP-3009 on Base, Arbitrum, Optimism, Polygon, Avalanche,
  Ethereum): `wallet_request` / `wallet_preview` with `type: "x402_pay"` (`url`, `method`, `payment_required` as
  received, `max_amount`, `network` or `accept_index`; `expires_in` 600 s by default, at most 3600). Every payment is
  a separate window signed by the human; the package never signs.
- New tool `wallet_x402_fetch`: makes the request on this machine, asks the wallet on a 402, waits for the human,
  repeats the request once with `PAYMENT-SIGNATURE` and returns the answer (marked as the seller's data); continues by
  `request_id`; a new 402 after paying is `X402_PAYMENT_REFUSED`, never a second payment. Guard against requests into
  local networks: https only, every resolved address checked at every connection, same-origin redirects only, bounded
  request and answer, no cookies, no proxies.
- Local checks before any window with the wallet's codes: `X402_UNSUPPORTED`, `X402_UNSAFE`, `X402_BAD_PAYLOAD`,
  `X402_RESOURCE_MISMATCH`, `X402_ABOVE_MAX`, `X402_OVER_CAP` (the per-payment ceiling the human set, 1 USDC by
  default), `X402_PENDING_EXISTS`; hints for these and for `X402_INSUFFICIENT_FUNDS`, `X402_UNUSED_EXPIRED`,
  `X402_PAYMENT_REFUSED`, `X402_FETCH_*`, `E2E_TYPE_UNSUPPORTED`. `wallet_request` for `x402_pay` returns at `signed`.
- Wallet errors may carry `detail` (cleaned: plain keys, numbers, short strings); the `X402_OVER_CAP` hint names the
  price and the ceiling. The raw 402 is not kept in the local state (only its hash).

## 0.1.6 — 2026-11-27
- Transfers on two more networks: `evm:56` (BNB Chain: BNB, USDT, USDC) and `evm:43114` (Avalanche: AVAX, USDC,
  USDT). On BNB Chain USDT and USDC have 18 decimals (not 6); BNB and AVAX have 18.
- Optimism: `USDT` is now USDT0; the older bridged USDT is the asset `USDT.e` ("USDT (bridged)", 6 decimals), its
  transfers still work.
- The bridge is unchanged (USDC between `evm:1`, `evm:42161`, `evm:10`, `evm:137`, `evm:8453`), as are refuel and
  swap (TRON only). Tool descriptions, hints and the README name the new networks and decimals.

## 0.1.5 — 2026-11-25
- Local checks in `wallet_preview` and before `wallet_request` (nothing is sent when they fail), with the wallet's
  error codes: `UNSUPPORTED_NETWORK` (a network or an operation the wallet does not serve, an account without an
  address there), `UNSUPPORTED_ASSET`, `BAD_AMOUNT` (more decimals than the asset has: USDT, USDC, TRX 6; ETH, POL 18;
  zero), `INVALID_ADDRESS` (TRON base58check; EVM `0x` + 40 hex with the EIP-55 checksum when the case is mixed),
  `SELF_TRANSFER`. Before 0.1.5 such a request reached the wallet and failed only in the human's window.
- `wallet_preview` warns, never refuses: `INSUFFICIENT_BALANCE` when the balance reported by the Signer (not signed
  by the wallet) is lower than the amount, `NETWORK_NOT_TRUSTED` when the network is not in `networks_trusted`.
- Hints (`hint.do`, `hint.tell_human`) for `INVALID_ADDRESS`, `BAD_AMOUNT`, `UNSUPPORTED_NETWORK`,
  `UNSUPPORTED_ASSET`, `SELF_TRANSFER`, `INSUFFICIENT_BALANCE`, `NOT_CANCELLABLE`, `BAD_REQUEST`.
- README: install from npm (`npx -y dontaskagain-mcp@0.1.5`); the website archive is the fallback.

## 0.1.4 — 2026-11-25
- First version published from the public repository. Source comments no longer point to documents that are not
  public; `prepublishOnly` checks the package before it is published.
- Legacy aliases of the URL and token variables are gone: use `DAA_URL` / `DAA_TOKEN` (or `DAA_CONFIG`).

## 0.1.3 — 2026-11-24
- Hints for the model and for the human on known error codes (`AGENTS_PAUSED`, `BUILD_FAILED` incl. network timeout,
  `INSUFFICIENT_GAS`, `INVITE_REQUIRED`, `RATE_LIMITED`, `DECISION_NOT_ALLOWED`, …): `hint.do` and `hint.tell_human`
  in tool answers and at the end of `summary`. After a final `BUILD_FAILED`, retry with a new `client_request_id`.

## 0.1.2 — 2026-11-23
- The wallet never signs on its own: `wallet_preview` always answers `decision: "human"`; no `auto_signed` status.

## 0.1.1 — 2026-11-20
- Security hardening after an external audit: only data signed by the wallet is trusted, Signer text is kept apart
  and marked unverified, monotonic statuses, strict tool arguments, multi-process safe key and state files, strict
  file permissions, https-only transport without redirects.
- `DAA_CONFIG`: secrets in a mode-600 file instead of the command line. Exact version in the npx command.
- Node ≥ 20.19.

## 0.1.0 — 2026-11-19
- First version: end-to-end encrypted agent side (`daa-e2e-1` envelopes), agent key file, pairing with the wallet,
  Signer mailbox client, stdio MCP tools `wallet_status`, `wallet_preview`, `wallet_request`,
  `wallet_request_status`, `wallet_cancel`, `wallet_history`.
