// HTTP for wallet_x402_fetch (0.1.7), made by this package on the agent's machine. The wallet itself never calls a
// seller. Server-side request forgery guard: https only; the host name and every address it resolves to are checked
// (loopback, private, link-local, cloud metadata, NAT64, 6to4, Teredo, multicast and reserved ranges are refused);
// the connection goes to the address that was checked (the lookup of each connection is ours — a DNS rebinding answer
// is checked again), and the address is checked once more when the socket connects; redirects ≤ 3, same origin only;
// no proxies from the environment, no cookies, bounded request and answer, a timeout. The answer body is never logged.
// DAA_X402_TEST_ALLOW=host:port,… lets those exact hosts skip the address check and use http (tests only).
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { E2EError } from './util.js';

export const FETCH_LIMITS = { maxRedirects: 3, maxResponse: 1024 * 1024, maxText: 64 * 1024, maxBinary: 48 * 1024, maxBody: 64 * 1024, maxHeaders: 20, maxHeaderBytes: 8 * 1024, timeoutMs: 30_000, connectMs: 10_000 };
export const FETCH_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const FORBIDDEN_HEADERS = new Set(['host', 'cookie', 'cookie2', 'connection', 'keep-alive', 'transfer-encoding', 'content-length', 'te', 'trailer', 'upgrade', 'expect', 'payment-signature', 'x-payment']);

// ---- addresses ----
const v4num = (ip: string) => ip.split('.').reduce((a, x) => a * 256 + Number(x), 0);
// [a, b, c, d, prefix length]: this host, private, CGNAT, loopback, link-local (cloud metadata), IETF, documentation,
// 6to4 relay, benchmarking, multicast, reserved
const V4_BLOCKED: [number, number, number, number, number][] = [
  [0, 0, 0, 0, 8], [10, 0, 0, 0, 8], [100, 64, 0, 0, 10], [127, 0, 0, 0, 8], [169, 254, 0, 0, 16], [172, 16, 0, 0, 12], [192, 0, 0, 0, 24],
  [192, 0, 2, 0, 24], [192, 88, 99, 0, 24], [192, 168, 0, 0, 16], [198, 18, 0, 0, 15], [198, 51, 100, 0, 24], [203, 0, 113, 0, 24], [224, 0, 0, 0, 4], [240, 0, 0, 0, 4],
];
function v4Blocked(ip: string): boolean {
  const n = v4num(ip);
  return V4_BLOCKED.some(([a, b, c, d, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor((((a * 256 + b) * 256 + c) * 256 + d) / 2 ** (32 - bits)));
}
/** IPv6 → 8 groups of 16 bits (null when not IPv6). */
function v6groups(ip: string): number[] | null {
  if (!net.isIPv6(ip)) return null;
  let s = ip.toLowerCase();
  const m = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (m) { const n = v4num(m[1]); s = s.slice(0, -m[1].length) + ((n >>> 16) & 0xffff).toString(16) + ':' + (n & 0xffff).toString(16); }
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [], t = tail !== undefined ? (tail ? tail.split(':') : []) : [];
  const g = tail !== undefined ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return g.length === 8 ? g.map((x) => parseInt(x, 16)) : null;
}
function v6Blocked(ip: string): boolean {
  const g = v6groups(ip);
  if (!g) return true;
  const z = (n: number) => g.slice(0, n).every((x) => x === 0);
  if (z(8)) return true;                                              // ::
  if (z(7) && g[7] === 1) return true;                                // ::1
  if (z(5) && g[5] === 0xffff) return true;                          // ::ffff:0:0/96 IPv4-mapped: refused whatever it maps to
  if (z(6)) return true;                                              // ::/96 IPv4-compatible (deprecated)
  if (g[0] === 0x64 && g[1] === 0xff9b) return true;                  // 64:ff9b::/96 and 64:ff9b:1::/48 NAT64
  if (g[0] === 0x100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 discard
  if (g[0] === 0x2001 && g[1] < 0x200) return true;                   // 2001::/23 (Teredo 2001::/32 and others)
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true;                 // documentation
  if (g[0] === 0x2002) return true;                                   // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return true;                        // fc00::/7 unique local (incl. fd00:ec2::254)
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true; // link-local, site-local
  if ((g[0] & 0xff00) === 0xff00) return true;                        // multicast
  return false;
}
/** True when the address must not be reached. */
export function ipBlocked(ip: string): boolean {
  const h = ip.replace(/^\[|\]$/g, '');
  if (net.isIPv4(h)) return v4Blocked(h);
  if (net.isIPv6(h)) return v6Blocked(h);
  return true;
}

const BLOCKED_NAMES = /(^|\.)(localhost|local|internal|home\.arpa|localdomain|lan|intranet|corp)$/;
/** A host name that is a number in disguise (decimal, octal, hex, short IPv4 forms). */
const NUMERIC_HOST = /^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+)){0,3}$/i;

export function parseTestAllow(v: string | undefined): Set<string> {
  return new Set(String(v ?? '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z0-9.\-[\]:]+:\d{1,5}$/.test(x)));
}

export interface Target { url: URL; host: string; port: number; testAllowed: boolean }

/** Checks a URL before any connection: scheme, credentials, the host name or literal address. */
export function checkTarget(raw: string | URL, allow: Set<string>): Target {
  let u: URL;
  try { u = typeof raw === 'string' ? new URL(raw) : new URL(raw.href); } catch { throw blocked('the URL is not valid', 'url'); }
  if (u.username || u.password) throw blocked('the URL must not contain a user name or password', 'credentials');
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  const port = u.port ? Number(u.port) : u.protocol === 'https:' ? 443 : 80;
  const hp = `${net.isIPv6(host) ? `[${host}]` : host}:${port}`;
  const testAllowed = allow.has(hp);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && testAllowed)) throw blocked('only https:// URLs are fetched', 'scheme');
  if (!host || host.includes('%')) throw blocked('bad host', 'host');
  if (testAllowed) return { url: u, host, port, testAllowed };
  if (net.isIP(host)) { if (ipBlocked(host)) throw blocked(`the address ${host} is loopback, private, link-local or reserved`, 'address'); }
  else {
    if (NUMERIC_HOST.test(host)) throw blocked('a numeric host name is refused', 'host');
    if (BLOCKED_NAMES.test(host) || host === 'metadata' || host === 'metadata.google.internal' || !host.includes('.')) throw blocked(`the host ${host} is local or internal`, 'host');
  }
  return { url: u, host, port, testAllowed };
}

function blocked(message: string, reason: string): E2EError { return new E2EError('X402_FETCH_BLOCKED', `refused to fetch: ${message}`, { reason }); }

type LookupAll = (host: string, cb: (err: Error | null, addrs: { address: string; family: number }[]) => void) => void;
const sysLookup: LookupAll = (host, cb) => dns.lookup(host, { all: true, verbatim: true }, (e, a) => cb(e, (a ?? []) as any));

/** The lookup of every connection: all addresses are checked, one bad address refuses the name. */
export function guardedLookup(resolve: LookupAll = sysLookup) {
  return (hostname: string, options: any, cb: any) => {
    if (typeof options === 'function') { cb = options; options = {}; }
    resolve(hostname, (err, addrs) => {
      if (err) return cb(err);
      if (!addrs.length) return cb(Object.assign(new Error('no address'), { code: 'ENOTFOUND' }));
      const bad = addrs.find((a) => ipBlocked(a.address));
      if (bad) return cb(blocked(`${hostname} resolves to ${bad.address} (loopback, private, link-local or reserved)`, 'resolved_address'));
      const fam = options?.family === 4 || options?.family === 6 ? addrs.filter((a) => a.family === options.family) : addrs;
      if (!fam.length) return cb(Object.assign(new Error('no address of that family'), { code: 'ENOTFOUND' }));
      if (options?.all) return cb(null, fam);
      return cb(null, fam[0].address, fam[0].family);
    });
  };
}

export interface FetchIn { url: string; method: string; headers?: Record<string, string>; /** set by this package only (the payment header) */ own?: Record<string, string>; body?: string; allow: Set<string>; resolve?: LookupAll; limits?: Partial<typeof FETCH_LIMITS> }
export interface FetchOut { status: number; headers: Record<string, string>; body: Buffer; truncated: boolean; url: string; redirect_blocked?: boolean; location?: string; redirects: number }

/** Request headers of the agent: bounded, no hop-by-hop, no cookies, no payment headers (only the package sets those). */
export function cleanHeaders(h: unknown): Record<string, string> {
  if (h === undefined || h === null) return {};
  if (typeof h !== 'object' || Array.isArray(h)) throw new E2EError('BAD_REQUEST', 'headers must be an object of strings', { field: 'headers' });
  const out: Record<string, string> = {};
  let n = 0, size = 0;
  for (const [k, v] of Object.entries(h as Record<string, unknown>)) {
    if (++n > FETCH_LIMITS.maxHeaders) throw new E2EError('BAD_REQUEST', `at most ${FETCH_LIMITS.maxHeaders} headers`, { field: 'headers' });
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/.test(k) || typeof v !== 'string' || /[\r\n\0]/.test(v)) throw new E2EError('BAD_REQUEST', `bad header ${JSON.stringify(k.slice(0, 40))}`, { field: 'headers' });
    const lk = k.toLowerCase();
    if (FORBIDDEN_HEADERS.has(lk) || lk.startsWith('proxy-')) throw new E2EError('BAD_REQUEST', `header ${k} may not be set (cookies, hop-by-hop and payment headers are refused)`, { field: 'headers' });
    size += k.length + v.length;
    if (size > FETCH_LIMITS.maxHeaderBytes) throw new E2EError('BAD_REQUEST', `headers are larger than ${FETCH_LIMITS.maxHeaderBytes} bytes`, { field: 'headers' });
    out[k] = v;
  }
  return out;
}

function once(t: Target, method: string, headers: Record<string, string>, body: Buffer | undefined, L: typeof FETCH_LIMITS, resolve?: LookupAll): Promise<FetchOut> {
  return new Promise((resolveP, reject) => {
    const mod = t.url.protocol === 'https:' ? https : http;
    let done = false;
    const fail = (e: unknown) => { if (!done) { done = true; clearTimeout(timer); reject(e); } };
    const req = mod.request({
      protocol: t.url.protocol, hostname: t.host, port: t.port, path: t.url.pathname + t.url.search, method, agent: false,
      headers: { ...headers, Host: t.url.host, 'Accept-Encoding': 'identity', ...(body ? { 'Content-Length': String(body.length) } : {}) },
      ...(t.testAllowed ? {} : { lookup: guardedLookup(resolve) as any }),
      timeout: L.connectMs,
      ...(t.url.protocol === 'https:' && !net.isIP(t.host) ? { servername: t.host } : {}),
    });
    const timer = setTimeout(() => { req.destroy(); fail(new E2EError('X402_FETCH_FAILED', `no answer in ${Math.round(L.timeoutMs / 1000)} s`, { reason: 'timeout' })); }, L.timeoutMs);
    req.on('socket', (s) => {
      const check = () => { const ra = s.remoteAddress; if (!t.testAllowed && ra && ipBlocked(ra)) { req.destroy(); fail(blocked(`connected to ${ra}`, 'connected_address')); } };
      s.once('connect', check); s.once('secureConnect', check);
    });
    req.on('timeout', () => { req.destroy(); fail(new E2EError('X402_FETCH_FAILED', 'connection timeout', { reason: 'timeout' })); });
    req.on('error', (e: any) => fail(e instanceof E2EError ? e : new E2EError('X402_FETCH_FAILED', `the request failed (${String(e?.code ?? 'network error').slice(0, 40)})`, { reason: 'network' })));
    req.on('response', (res) => {
      const chunks: Buffer[] = [];
      let size = 0, truncated = false;
      res.on('data', (c: Buffer) => {
        if (truncated) return;
        size += c.length;
        if (size > L.maxResponse) { truncated = true; chunks.push(c.subarray(0, c.length - (size - L.maxResponse))); res.destroy(); finish(); return; }
        chunks.push(c);
      });
      const finish = () => {
        if (done) return;
        done = true; clearTimeout(timer);
        const h: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) if (k !== 'set-cookie' && v !== undefined) h[k] = Array.isArray(v) ? v.join(', ') : String(v);
        resolveP({ status: res.statusCode ?? 0, headers: h, body: Buffer.concat(chunks), truncated, url: t.url.href, redirects: 0 });
      };
      res.on('end', finish);
      res.on('error', (e) => (truncated ? finish() : fail(new E2EError('X402_FETCH_FAILED', `the answer broke off (${String((e as any)?.code ?? 'error').slice(0, 40)})`, { reason: 'network' }))));
    });
    if (body) req.write(body);
    req.end();
  });
}

/** One guarded fetch with same-origin redirects. */
export async function guardedFetch(i: FetchIn): Promise<FetchOut> {
  const L = { ...FETCH_LIMITS, ...(i.limits ?? {}) };
  const method = String(i.method).toUpperCase();
  if (!FETCH_METHODS.includes(method)) throw new E2EError('BAD_REQUEST', `method must be one of ${FETCH_METHODS.join(', ')}`, { field: 'method' });
  const headers = { ...cleanHeaders(i.headers), ...(i.own ?? {}) };
  let body: Buffer | undefined;
  if (i.body !== undefined && i.body !== null) {
    if (typeof i.body !== 'string') throw new E2EError('BAD_REQUEST', 'body must be a string', { field: 'body' });
    if (method === 'GET') throw new E2EError('BAD_REQUEST', 'a GET request has no body', { field: 'body' });
    body = Buffer.from(i.body, 'utf8');
    if (body.length > L.maxBody) throw new E2EError('X402_FETCH_LIMIT', `the request body is larger than ${L.maxBody} bytes`, { reason: 'request_body' });
  }
  let t = checkTarget(i.url, i.allow);
  const origin = t.url.origin;
  for (let hop = 0; ; hop++) {
    const r = await once(t, method, headers, body, L, i.resolve);
    if (r.status < 300 || r.status >= 400 || r.status === 304 || !r.headers.location) return { ...r, redirects: hop };
    let next: URL;
    try { next = new URL(r.headers.location, t.url); } catch { return { ...r, redirects: hop, redirect_blocked: true }; }
    if (next.origin !== origin) return { ...r, redirects: hop, redirect_blocked: true, location: next.href.slice(0, 2048) };
    if (hop + 1 > L.maxRedirects) throw new E2EError('X402_FETCH_LIMIT', `more than ${L.maxRedirects} redirects`, { reason: 'redirects' });
    t = checkTarget(next, i.allow);
  }
}

const TEXT_TYPE = /^(text\/|application\/(json|[a-z0-9.+-]*\+json|xml|[a-z0-9.+-]*\+xml|javascript|x-www-form-urlencoded|problem\+json))/i;
/** The answer body for the agent: text ≤ 64 KiB, otherwise base64 of the first 48 KiB. */
export function bodyForAgent(r: FetchOut): { body: string; body_encoding?: 'base64'; body_truncated: boolean } {
  const ct = r.headers['content-type'] ?? '';
  const textual = TEXT_TYPE.test(ct) || (!ct && !r.body.subarray(0, 4096).includes(0));
  if (textual) {
    const cut = r.body.length > FETCH_LIMITS.maxText;
    return { body: r.body.subarray(0, FETCH_LIMITS.maxText).toString('utf8'), body_truncated: cut || r.truncated };
  }
  return { body: r.body.subarray(0, FETCH_LIMITS.maxBinary).toString('base64'), body_encoding: 'base64', body_truncated: r.body.length > FETCH_LIMITS.maxBinary || r.truncated };
}
