/**
 * Verifierar GitHub Actions OIDC-token (RS256) utan delade hemligheter.
 * Används av schemalagda hooks som bara GitHub Actions i det här repot får
 * starta. Allt som inte uttryckligen matchar avvisas.
 */

export const GITHUB_OIDC_ISSUER = "https://token.actions.githubusercontent.com";
const JWKS_URL = `${GITHUB_OIDC_ISSUER}/.well-known/jwks`;
const CLOCK_SKEW_SECONDS = 60;
const MAX_TOKEN_LIFETIME_SECONDS = 60 * 60;

export interface GithubOidcClaims {
  iss: string;
  aud: string | string[];
  sub: string;
  repository: string;
  repository_owner?: string;
  ref: string;
  environment?: string;
  job_workflow_ref?: string;
  workflow_ref?: string;
  event_name?: string;
  exp: number;
  iat: number;
  nbf?: number;
}

export interface GithubOidcPolicy {
  audience: string;
  repository: string;
  environment: string;
  /** Sökvägen till den enda workflow som får starta hooken. */
  workflowPath: string;
  /** Tillåtna ref. `null` tillåter valfri ref i repot (endast staging). */
  allowedRefs: string[] | null;
}

interface Jwk {
  kid?: string;
  kty?: string;
  alg?: string;
  n?: string;
  e?: string;
  use?: string;
}

export type JwksFetcher = () => Promise<Jwk[]>;

export class OidcRejectedError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "OidcRejectedError";
  }
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function decodeJson<T>(segment: string): T {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment))) as T;
}

let cachedJwks: { keys: Jwk[]; fetchedAt: number } | null = null;

export const fetchGithubJwks: JwksFetcher = async () => {
  if (cachedJwks && Date.now() - cachedJwks.fetchedAt < 10 * 60 * 1000) return cachedJwks.keys;
  const response = await fetch(JWKS_URL, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new OidcRejectedError("jwks_unavailable");
  const payload = (await response.json()) as { keys?: Jwk[] };
  if (!Array.isArray(payload.keys)) throw new OidcRejectedError("jwks_malformed");
  cachedJwks = { keys: payload.keys, fetchedAt: Date.now() };
  return payload.keys;
};

function expectedWorkflowRef(policy: GithubOidcPolicy, claims: GithubOidcClaims): boolean {
  const reference = claims.job_workflow_ref ?? claims.workflow_ref ?? "";
  const prefix = `${policy.repository}/${policy.workflowPath}@`;
  if (!reference.startsWith(prefix)) return false;
  if (policy.allowedRefs === null) return true;
  return policy.allowedRefs.includes(reference.slice(prefix.length));
}

export async function verifyGithubOidcToken(
  token: string,
  policy: GithubOidcPolicy,
  options: { jwks?: JwksFetcher; nowSeconds?: number } = {},
): Promise<GithubOidcClaims> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new OidcRejectedError("malformed");
  let header: { alg?: string; kid?: string; typ?: string };
  let claims: GithubOidcClaims;
  try {
    header = decodeJson(parts[0]);
    claims = decodeJson(parts[1]);
  } catch {
    throw new OidcRejectedError("malformed");
  }
  if (header.alg !== "RS256" || !header.kid) throw new OidcRejectedError("algorithm");

  const keys = await (options.jwks ?? fetchGithubJwks)();
  const jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk?.n || !jwk.e) throw new OidcRejectedError("unknown_key");
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64UrlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw new OidcRejectedError("signature");

  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (claims.iss !== GITHUB_OIDC_ISSUER) throw new OidcRejectedError("issuer");
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(policy.audience)) throw new OidcRejectedError("audience");
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_SECONDS < now) {
    throw new OidcRejectedError("expired");
  }
  if (typeof claims.iat !== "number" || claims.iat - CLOCK_SKEW_SECONDS > now) {
    throw new OidcRejectedError("not_yet_valid");
  }
  if (typeof claims.nbf === "number" && claims.nbf - CLOCK_SKEW_SECONDS > now) {
    throw new OidcRejectedError("not_yet_valid");
  }
  if (claims.exp - claims.iat > MAX_TOKEN_LIFETIME_SECONDS) {
    throw new OidcRejectedError("lifetime");
  }
  if (claims.repository !== policy.repository) throw new OidcRejectedError("repository");
  if (claims.environment !== policy.environment) throw new OidcRejectedError("environment");
  if (policy.allowedRefs !== null && !policy.allowedRefs.includes(claims.ref)) {
    throw new OidcRejectedError("ref");
  }
  if (!expectedWorkflowRef(policy, claims)) throw new OidcRejectedError("workflow");
  return claims;
}
