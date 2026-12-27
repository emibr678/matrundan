import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { handleVisitPhotoDelivery } from "./visit-photo-delivery.server";

// Appens bildväg lämnar bara över användarens egen session och en
// leveranstoken till edge-funktionen. Den rå lagringssökvägen löses först där,
// efter att databasen har prövat behörigheten (se supabase/tests/visit-photos.test.sql).

const TOKEN = "3f1c2b8e-6a7d-4c5e-9b1a-2d3e4f5a6b7c";
const SESSION = "Bearer användarens-session";

type Upstream = { status: number; body?: string; headers?: Record<string, string> };
let upstream: Upstream = { status: 200, body: "jpeg", headers: { "content-type": "image/jpeg" } };
const requests: Array<{ url: string; init?: RequestInit }> = [];
const originalFetch = globalThis.fetch;
const originalEnv = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

beforeAll(() => {
  process.env.SUPABASE_URL = "https://exempel.supabase.co/";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_exempel";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "serverhemlighet";
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    requests.push({ url: String(input), init });
    return new Response(upstream.body ?? null, {
      status: upstream.status,
      headers: upstream.headers,
    });
  }) as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

beforeEach(() => {
  requests.length = 0;
  upstream = { status: 200, body: "jpeg", headers: { "content-type": "image/jpeg" } };
});

function request(authorization?: string) {
  return new Request(`https://staging.matrundan.workers.dev/api/visit-photo/${TOKEN}`, {
    headers: authorization ? { authorization } : {},
  });
}

describe("leverans av besöksbilder", () => {
  test("utan inloggning eller med ogiltig token frågas ingen backend", async () => {
    const withoutSession = await handleVisitPhotoDelivery(request(), TOKEN);
    expect(withoutSession.status).toBe(401);
    expect(withoutSession.headers.get("cache-control")).toBe("private, no-store");

    const invalidToken = await handleVisitPhotoDelivery(request(SESSION), "bilder/grupp/besök.jpg");
    expect(invalidToken.status).toBe(404);
    expect(requests).toEqual([]);
  });

  test("skickar bara användarens session och leveranstoken till edge-funktionen", async () => {
    const response = await handleVisitPhotoDelivery(request(SESSION), TOKEN);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("jpeg");
    expect(requests).toHaveLength(1);
    const [{ url, init }] = requests;
    expect(url).toBe("https://exempel.supabase.co/functions/v1/visit-photo-delivery");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe(SESSION);
    expect(headers.get("apikey")).toBe("sb_publishable_exempel");
    expect(JSON.stringify([...headers.entries()])).not.toContain("serverhemlighet");
    expect(JSON.parse(String(init?.body))).toEqual({ deliveryToken: TOKEN });
  });

  test("bilden levereras privat och utan cache", async () => {
    const response = await handleVisitPhotoDelivery(request(SESSION), TOKEN);

    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("en bild som användaren inte får se avslöjar inte att den finns", async () => {
    for (const status of [403, 404]) {
      upstream = { status, body: "detaljer om gruppen" };
      const response = await handleVisitPhotoDelivery(request(SESSION), TOKEN);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe("Not found");
    }
    upstream = { status: 401 };
    expect((await handleVisitPhotoDelivery(request(SESSION), TOKEN)).status).toBe(401);
  });
});
