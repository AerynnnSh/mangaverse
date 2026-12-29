import { isIPv4, type LookupFunction } from "node:net";
import { Agent } from "undici";

// Only the two fixed MangaDex origins need an alternate resolver. Keep the URL,
// Host and TLS server name intact. Never send paths, tokens or queries to DNS.
const origins = new Set(["api.mangadex.org", "uploads.mangadex.org"]);
function dnsState() {
  return {
    addresses: new Map<string, { expires: number; ips: Promise<string[]> }>(),
    retrySystemAt: new Map<string, number>(),
  };
}
const runtime = globalThis as typeof globalThis & { mvDns?: ReturnType<typeof dnsState> };
const { addresses, retrySystemAt } = (runtime.mvDns ??= dnsState());

async function resolveIPv4(host: string) {
  const response = await fetch(`https://dns.google/resolve?name=${host}&type=A`, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(3500),
  });
  if (!response.ok) throw new Error(`DNS HTTP ${response.status}`);
  const data: { Answer?: { type: number; data: string; TTL: number }[] } = await response.json();
  const records = data.Answer?.filter((r) => r.type === 1 && isIPv4(r.data));
  if (!records?.length) throw new Error(`No IPv4 address for ${host}`);
  const ttl = Math.min(300, ...records.map((r) => r.TTL));
  const ips = records.map((r) => r.data);
  addresses.set(host, { expires: Date.now() + ttl * 1000, ips: Promise.resolve(ips) });
  return ips;
}

const lookup: LookupFunction = (host, options, done) => {
  if (!origins.has(host)) return done(new Error("Unexpected DNS host"), "");
  let entry = addresses.get(host);
  if (!entry || entry.expires <= Date.now()) {
    entry = { expires: Infinity, ips: resolveIPv4(host) };
    addresses.set(host, entry);
  }
  entry.ips.then(
    (ips) => options.all
      ? done(null, ips.map((address) => ({ address, family: 4 })))
      : done(null, ips[0], 4),
    (error) => {
      addresses.delete(host);
      retrySystemAt.delete(host);
      done(error, "");
    },
  );
};

const direct = new Agent({ connections: 6, connect: { timeout: 1200 } });
const alternate = new Agent({ connections: 6, connect: { lookup, timeout: 8000 } });
const connectionErrors = new Set([
  "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT",
]);

export function connectionCode(error: unknown) {
  if (!(error instanceof Error)) return;
  return (error.cause as NodeJS.ErrnoException | undefined)?.code;
}

export async function fetchMangaDex(url: string, accept: string, timeout = 10000) {
  const { hostname } = new URL(url);
  const send = async (dispatcher?: Agent) => {
    const options: RequestInit & { dispatcher?: Agent } = {
      dispatcher,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
      headers: { Accept: accept, "User-Agent": "Mangaverse/1.0 (English manga reader)" },
    };
    try {
      return await fetch(url, options);
    } catch (error) {
      // A reused socket can close before the response. Retry this GET once
      // on the same resolver. Never retry an HTTP response or a TLS rejection.
      const code = connectionCode(error);
      if (code === "UND_ERR_SOCKET" || code === "ECONNRESET" || code === "EPIPE")
        return fetch(url, options);
      throw error;
    }
  };
  if (!origins.has(hostname)) return send();
  // Both origins use MangaDex's edge. After an API connection failure,
  // resolve uploads independently via DoH without waiting for a second timeout.
  const apiFallback = retrySystemAt.get("api.mangadex.org") ?? 0;
  if (Math.max(retrySystemAt.get(hostname) ?? 0, apiFallback) > Date.now()) return send(alternate);
  try {
    return await send(direct);
  } catch (error) {
    const code = connectionCode(error);
    if (!code || !connectionErrors.has(code)) throw error;
    if ((retrySystemAt.get(hostname) ?? 0) <= Date.now()) {
      retrySystemAt.set(hostname, Date.now() + 600_000);
      console.warn(`[MangaDex] ${hostname} ${code}, retrying with DNS over HTTPS`);
    }
    return send(alternate);
  }
}
