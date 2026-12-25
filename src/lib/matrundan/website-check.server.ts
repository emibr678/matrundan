import type { WebsiteCheckStatus } from "./website-check";

const TOTAL_TIMEOUT_MS = 4_000;
const MAX_REDIRECTS = 5;
const DNS_ENDPOINT = "https://cloudflare-dns.com/dns-query";
const DNS_NO_SUCH_NAME = 3;
const DNS_TYPE_A = 1;
const DNS_TYPE_AAAA = 28;
const LOCAL_SUFFIXES = ["localhost", "local", "internal", "lan", "home.arpa"];

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Bara vanliga publika domännamn. IP-adresser och lokala namn provas aldrig. */
function isPublicHostname(hostname: string): boolean {
  const host = hostname.replace(/\.$/, "").toLowerCase();
  if (LOCAL_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) return false;
  return /^([a-z0-9_]([a-z0-9_-]*[a-z0-9_])?\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/.test(host);
}

function isPublicIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
    return false;
  const [a, b, c] = parts;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

/** Bara globala adresser (2000::/3), utan tunnlar och dokumentationsadresser. */
function isPublicIpv6(address: string): boolean {
  const [first, second = ""] = address.toLowerCase().split(":");
  const head = Number.parseInt(first, 16);
  if (!Number.isInteger(head) || head < 0x2000 || head > 0x3fff) return false;
  if (head === 0x2002) return false;
  if (head !== 0x2001) return true;
  // Tomt andra led är "2001::", alltså Teredo.
  return (
    second !== "" && Number.parseInt(second, 16) !== 0 && second !== "db8" && second !== "0db8"
  );
}

interface DnsAnswer {
  type: number;
  data: string;
}

async function resolveHost(
  host: string,
  type: "A" | "AAAA",
  fetcher: Fetch,
  signal: AbortSignal,
): Promise<{ missing: boolean; addresses: DnsAnswer[] }> {
  const response = await fetcher(`${DNS_ENDPOINT}?name=${encodeURIComponent(host)}&type=${type}`, {
    headers: { accept: "application/dns-json" },
    signal,
  });
  if (!response.ok) throw new Error("Namnuppslaget misslyckades.");
  const payload = (await response.json()) as { Status?: unknown; Answer?: unknown };
  if (payload.Status === DNS_NO_SUCH_NAME) return { missing: true, addresses: [] };
  if (payload.Status !== 0) throw new Error("Namnuppslaget gav inget säkert svar.");
  const answers = Array.isArray(payload.Answer) ? (payload.Answer as DnsAnswer[]) : [];
  return {
    missing: false,
    addresses: answers.filter(({ type }) => type === DNS_TYPE_A || type === DNS_TYPE_AAAA),
  };
}

/** Finns domänen, och leder den bara till publika adresser? */
async function hostIsReachable(host: string, fetcher: Fetch, signal: AbortSignal) {
  const results = await Promise.all([
    resolveHost(host, "A", fetcher, signal),
    resolveHost(host, "AAAA", fetcher, signal),
  ]);
  if (results.some(({ missing }) => missing)) return false;
  const addresses = results.flatMap(({ addresses }) => addresses);
  return (
    addresses.length > 0 &&
    addresses.every(({ type, data }) =>
      type === DNS_TYPE_A ? isPublicIpv4(data) : isPublicIpv6(data),
    )
  );
}

/**
 * Provar om en webbplats som en medlem skrivit in verkar fungera. Svaret är
 * `broken` bara när adressen inte finns eller sidan är borta. Många restauranger
 * stoppar automatiska besök, så allt annat osäkert är `unknown` och hindrar
 * ingenting. Inget av sidans innehåll läses, sparas eller loggas.
 */
export async function checkWebsiteReachable(
  website: string,
  fetcher: Fetch = fetch,
  timeoutMs: number = TOTAL_TIMEOUT_MS,
): Promise<WebsiteCheckStatus> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    let url = new URL(website);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      // Varje steg prövas på nytt, så att en vidarebefordran inte leder till ett
      // privat nät.
      if (url.protocol !== "https:" && url.protocol !== "http:") return "unknown";
      if (url.username || url.password || url.port) return "unknown";
      if (!isPublicHostname(url.hostname)) return "broken";
      if (!(await hostIsReachable(url.hostname, fetcher, signal))) return "broken";
      const response = await fetcher(url.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          accept: "text/html,*/*;q=0.8",
          "user-agent": "Mozilla/5.0 (compatible; MatrundanLinkCheck/1.0)",
        },
        signal,
      });
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 404 || response.status === 410) return "broken";
      if (response.ok) return "ok";
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) return "unknown";
      url = new URL(location, url);
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}
