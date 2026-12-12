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

/** Production is opt-in in the reviewed build, with a separate database ACL gate. */
export function isOsmEnvironmentEnabled(
  environment: AppEnvironment | null,
  productionEnabled = false,
): boolean {
  return environment === "staging" || (environment === "prod" && productionEnabled === true);
}

/** Client eligibility is a presentation hint, never a server authorization check. */
export function canUseOsmHybridSearch({
  environment,
  signedIn,
  liveMode,
  productionEnabled = false,
}: {
  environment: AppEnvironment;
  signedIn: boolean;
  liveMode: boolean;
  productionEnabled?: boolean;
}): boolean {
  return isOsmEnvironmentEnabled(environment, productionEnabled) && signedIn && liveMode;
}
