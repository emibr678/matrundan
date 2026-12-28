import type { Page } from "@playwright/test";

// En påhittad Supabase-session för live-läget. Backend mockas i varje spec, så
// token behöver bara se ut som en JWT för klienten.
export const SUPABASE_AUTH_STORAGE_KEY = "sb-127-auth-token";

export function liveSession(
  userId: string,
  { email = "test@example.com", fullName = "Testanvändare" } = {},
) {
  const now = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
  const claims = {
    sub: userId,
    aud: "authenticated",
    role: "authenticated",
    email,
    exp: expiresAt,
  };
  return {
    access_token: `test.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: "test-refresh-token",
    user: {
      id: userId,
      aud: "authenticated",
      role: "authenticated",
      email,
      email_confirmed_at: now,
      phone: "",
      confirmed_at: now,
      last_sign_in_at: now,
      app_metadata: { provider: "google", providers: ["google"] },
      user_metadata: { full_name: fullName },
      identities: [],
      created_at: now,
      updated_at: now,
      is_anonymous: false,
    },
  };
}

export const ACTIVE_GROUP_STORAGE_KEY = "matrundan.activeGroup.v1";

/**
 * Lägger sessionen, och vid behov den aktiva gruppen, i webbläsaren innan
 * sidan laddas, så att appen startar inloggad.
 */
export async function seedLiveSession(
  page: Page,
  userId: string,
  {
    activeGroupId,
    ...identity
  }: NonNullable<Parameters<typeof liveSession>[1]> & { activeGroupId?: string } = {},
) {
  await page.addInitScript(
    ({ storageKey, session, activeGroupKey, activeGroupId }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(session));
      if (activeGroupId) window.localStorage.setItem(activeGroupKey, activeGroupId);
    },
    {
      storageKey: SUPABASE_AUTH_STORAGE_KEY,
      session: liveSession(userId, identity),
      activeGroupKey: ACTIVE_GROUP_STORAGE_KEY,
      activeGroupId: activeGroupId ?? null,
    },
  );
}
