// Update notice (0.1.11): is a newer dontaskagain-mcp published? At most once per 24 h, lazily (wallet_status starts
// it and waits for it at most UPDATE_CHECK.timeoutMs), one GET of https://dontaskagain.xyz/dl/latest.json through the
// guarded fetch of this package (https only, redirects only within the same site, bounded answer, no proxies or
// cookies). Any failure is silent. The answer is untrusted: only `mcp.version` is read, it must be a plain x.y.z, and
// the command is built here — no text of the file is ever passed on. Nothing is installed or run: the human updates
// the pinned version in the MCP client configuration. The result is kept in $DAA_HOME/update-check.json (mode 600),
// shared by all agents and processes on this machine. DAA_UPDATE_CHECK=0 turns the check and the notice off.
import fs from 'node:fs';
import path from 'node:path';
import { guardedFetch } from './fetch.js';
import { checkHome, writeFileSecure } from './store.js';

export const UPDATE_CHECK = {
  url: 'https://dontaskagain.xyz/dl/latest.json',
  intervalMs: 24 * 3600_000,
  timeoutMs: 3_000,
  maxBytes: 16 * 1024,
  maxRedirects: 2,
};
export const PACKAGE = 'dontaskagain-mcp';
export const CACHE_FILE = 'update-check.json';

/** A plain version x.y.z: digits only, no leading zeros, each part ≤ 6 digits. */
const VERSION_RE = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
export const isVersion = (v: unknown): v is string => typeof v === 'string' && VERSION_RE.test(v);

/** -1 / 0 / 1; both must be plain versions. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

/** DAA_UPDATE_CHECK: 0 / false / off / no → off; anything else (or unset) → on. */
export function updateCheckEnabled(v: string | undefined): boolean {
  return !/^(0|false|off|no)$/i.test(String(v ?? '').trim());
}

export interface UpdateCache { v: 1; checked_at: string; latest: string | null }
export interface UpdateAvailable {
  current: string; latest: string; command: string;
  hint: { do: string; tell_human: string };
}

export const cachePath = (home: string) => path.join(home, CACHE_FILE);

/** The cache as written by this package; anything else (damaged, foreign, someone else's file) → null. */
export function readUpdateCache(home: string): UpdateCache | null {
  try {
    const f = cachePath(home);
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > 4096) return null;
    if (process.platform !== 'win32' && typeof process.getuid === 'function' && st.uid !== process.getuid()) return null;
    const c = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!c || c.v !== 1 || typeof c.checked_at !== 'string' || !Number.isFinite(Date.parse(c.checked_at))) return null;
    return { v: 1, checked_at: c.checked_at, latest: isVersion(c.latest) ? c.latest : null };
  } catch { return null; }
}

function writeUpdateCache(home: string, c: UpdateCache) {
  try { checkHome(home); writeFileSecure(cachePath(home), JSON.stringify(c) + '\n', 0o600); } catch { /* silent: the next start tries again */ }
}

/** Due when there is no cache, it is older than the interval, or its time is in the future (clock moved back). */
export function checkDue(c: UpdateCache | null, now = Date.now(), intervalMs = UPDATE_CHECK.intervalMs): boolean {
  if (!c) return true;
  const t = Date.parse(c.checked_at);
  return !(t <= now && now - t < intervalMs);
}

/** `mcp.version` of latest.json, or null. Nothing else of the file is read. */
export function latestFromBody(text: string): string | null {
  let j: any;
  try { j = JSON.parse(text); } catch { return null; }
  const v = j && typeof j === 'object' && j.mcp && typeof j.mcp === 'object' ? j.mcp.version : undefined;
  return isVersion(v) ? v : null;
}

export interface CheckOpts {
  home: string;
  url?: string;
  now?: number;
  /** tests only: hosts allowed over http without the address check (as DAA_X402_TEST_ALLOW) */
  allow?: Set<string>;
  timeoutMs?: number;
}

const inflight = new Map<string, Promise<UpdateCache | null>>();

/**
 * Fetches latest.json if the cache is due; returns the cache (fresh or old). Never throws. A failed fetch is recorded
 * as a check (latest kept from before), so a machine without the site asks at most once per interval.
 */
export function checkForUpdate(o: CheckOpts): Promise<UpdateCache | null> {
  const key = o.home;
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    const now = o.now ?? Date.now();
    const old = readUpdateCache(o.home);
    if (!checkDue(old, now)) return old;
    let latest: string | null = null;
    try {
      const timeoutMs = o.timeoutMs ?? UPDATE_CHECK.timeoutMs;
      const r = await guardedFetch({
        url: o.url ?? UPDATE_CHECK.url, method: 'GET', own: { Accept: 'application/json', 'User-Agent': `${PACKAGE}` }, allow: o.allow ?? new Set(),
        limits: { timeoutMs, connectMs: timeoutMs, maxResponse: UPDATE_CHECK.maxBytes, maxRedirects: UPDATE_CHECK.maxRedirects },
      });
      if (r.status === 200 && !r.truncated && !r.redirect_blocked) latest = latestFromBody(r.body.toString('utf8'));
    } catch { /* silent */ }
    const c: UpdateCache = { v: 1, checked_at: new Date(now).toISOString(), latest: latest ?? old?.latest ?? null };
    writeUpdateCache(o.home, c);
    return c;
  })().catch(() => null).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** The notice when the cached latest is newer than `current`; null otherwise. Text and command are ours only. */
export function updateNotice(current: string, c: UpdateCache | null): UpdateAvailable | null {
  if (!c?.latest || !isVersion(current) || !isVersion(c.latest) || compareVersions(c.latest, current) <= 0) return null;
  const latest = c.latest;
  const command = `npx -y ${PACKAGE}@${latest}`;
  return {
    current, latest, command,
    hint: {
      do: `Tell the human once that ${PACKAGE} ${latest} is available (this agent runs ${current}). Do not update, install or run anything yourself; keep working with the current version.`,
      tell_human: `A new version of the wallet connector ${PACKAGE} is available: ${latest} (I run ${current}). To update, change the pinned version in my MCP client configuration from ${PACKAGE}@${current} to ${PACKAGE}@${latest} (the launch becomes: ${command}) and restart the MCP client. Nothing else changes: the key and the connection file stay as they are.`,
    },
  };
}
