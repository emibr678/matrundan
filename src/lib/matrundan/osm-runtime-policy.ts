import type { AppEnvironment } from "@/lib/app-environment";
import { environmentForRequestUrl } from "@/lib/observability";

const STAGING_ISSUER = "https://wpihfmwbubvdiaavtpia.supabase.co/auth/v1";
const PRODUCTION_ISSUER = "https://wsikirbxqejjwtgxcvjl.supabase.co/auth/v1";

/** The verified auth issuer, request origin and build must agree. */
export function osmRequestEnvironment({
  environment,
  requestUrl,
  issuer,
}: {
  environment: AppEnvironment;
  requestUrl: string | undefined;
  issuer: unknown;
}): "staging" | "prod" | null {
  if (!requestUrl || environmentForRequestUrl(requestUrl) !== environment) return null;
  if (environment === "staging" && issuer === STAGING_ISSUER) return "staging";
  if (environment === "prod" && issuer === PRODUCTION_ISSUER) return "prod";
  return null;
}

/** Client eligibility is a presentation hint, never a server authorization check. */
export function canUseOsmHybridSearch({
  environment,
  signedIn,
  liveMode,
}: {
  environment: AppEnvironment;
  signedIn: boolean;
  liveMode: boolean;
}): boolean {
  // Production remains disabled until its index and distribution contract is verified.
  return environment === "staging" && signedIn && liveMode;
}
