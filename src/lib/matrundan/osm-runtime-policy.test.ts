import { describe, expect, test } from "bun:test";
import { canUseOsmHybridSearch, osmRequestEnvironment } from "./osm-runtime-policy";

const stagingIssuer = "https://wpihfmwbubvdiaavtpia.supabase.co/auth/v1";
const prodIssuer = "https://wsikirbxqejjwtgxcvjl.supabase.co/auth/v1";
const stagingUrl = "https://staging.matrundan.workers.dev/";
const prodUrl = "https://app.matrundan.workers.dev/";

describe("OSM runtime isolation", () => {
  test("requires a matching build, request and verified project issuer", () => {
    expect(
      osmRequestEnvironment({ environment: "staging", requestUrl: stagingUrl, issuer: stagingIssuer }),
    ).toBe("staging");
    expect(
      osmRequestEnvironment({ environment: "prod", requestUrl: prodUrl, issuer: prodIssuer }),
    ).toBe("prod");
    expect(
      osmRequestEnvironment({
        environment: "staging",
        requestUrl: "https://feature-osm-staging.matrundan.workers.dev/",
        issuer: stagingIssuer,
      }),
    ).toBe("staging");
    for (const [requestUrl, issuer] of [
      [prodUrl, stagingIssuer],
      [stagingUrl, prodIssuer],
      ["https://unknown.example/", stagingIssuer],
      ["http://localhost:3000/", stagingIssuer],
      [stagingUrl, undefined],
      [undefined, stagingIssuer],
    ]) {
      expect(osmRequestEnvironment({ environment: "staging", requestUrl, issuer })).toBeNull();
    }
    expect(
      osmRequestEnvironment({ environment: "prod", requestUrl: stagingUrl, issuer: stagingIssuer }),
    ).toBeNull();
  });

  test("production, demo, example and unknown environments remain ineligible", () => {
    for (const environment of ["prod", "unknown", "local"] as const) {
      expect(canUseOsmHybridSearch({ environment, signedIn: true, liveMode: true })).toBe(false);
    }
    expect(
      canUseOsmHybridSearch({ environment: "staging", signedIn: false, liveMode: true }),
    ).toBe(false);
    expect(
      canUseOsmHybridSearch({ environment: "staging", signedIn: true, liveMode: false }),
    ).toBe(false);
    expect(
      canUseOsmHybridSearch({ environment: "staging", signedIn: true, liveMode: true }),
    ).toBe(true);
  });
});
