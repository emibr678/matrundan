import { createFileRoute } from "@tanstack/react-router";

// Statisk import: en dynamisk import av den här delade modulen ger en
// importcykel i Cloudflare-bygget (namnrymdsobjekt i serverentryns chunk).
import { APP_ENVIRONMENT } from "@/lib/app-environment";

import type { RpcCall } from "@/lib/matrundan/place-reverification.server";

/**
 * Nattlig återverifiering av använda ställen (#557). Kan bara startas av
 * workflowen place-reverification i det här repot, med en GitHub OIDC-token
 * för Workerns egen miljö. Inga delade hemligheter.
 */
export const Route = createFileRoute("/api/public/hooks/place-reverification")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const [oidc, reverification] = await Promise.all([
          import("@/lib/matrundan/github-oidc.server"),
          import("@/lib/matrundan/place-reverification.server"),
        ]);
        const policy = reverification.placeReverificationPolicy(APP_ENVIRONMENT);
        if (!policy) return Response.json({ ok: false, error: "not_available" }, { status: 404 });

        const authorization = request.headers.get("authorization") ?? "";
        const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
        if (!token) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
        try {
          await oidc.verifyGithubOidcToken(token, policy);
        } catch (error) {
          const reason = error instanceof oidc.OidcRejectedError ? error.message : "invalid";
          console.warn("[Matrundan] återverifiering avvisad:", reason);
          return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "invalid_request" }, { status: 400 });
        }
        const parsed = reverification.placeReverificationRequestSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ ok: false, error: "invalid_request" }, { status: 400 });
        }

        const [{ supabaseAdmin }, provider] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("@/lib/matrundan/place-details-provider.server"),
        ]);
        try {
          const result = await reverification.handlePlaceReverificationRequest(parsed.data, {
            rpc: supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as RpcCall,
            fetchDetails: provider.fetchProviderPlaceDetails,
          });
          return Response.json({ ok: true, ...result });
        } catch (error) {
          console.error(
            "[Matrundan] återverifieringen misslyckades:",
            error instanceof Error ? error.message : error,
          );
          return Response.json({ ok: false, error: "failed" }, { status: 500 });
        }
      },
    },
  },
});
