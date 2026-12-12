import { describe, expect, test } from "bun:test";
import * as policy from "./osm-runtime-policy";

const stagingIssuer = "https://wpihfmwbubvdiaavtpia.supabase.co/auth/v1";
const prodIssuer = "https://wsikirbxqejjwtgxcvjl.supabase.co/auth/v1";
const stagingUrl = "https://staging.matrundan.workers.dev/";
const prodUrl = "https://app.matrundan.workers.dev/";
const previewUrl = "https://feature-osm-staging.matrundan.workers.dev/";

describe("OSM runtime isolation", () => {
  test("requires a matching build, request and verified project issuer", () => {
    const staging = policy.osmRequestEnvironment({
      environment: "staging",
      requestUrl: stagingUrl,
      issuer: stagingIssuer,
    });
    const prod = policy.osmRequestEnvironment({
      environment: "prod",
      requestUrl: prodUrl,
      issuer: prodIssuer,
    });
    const preview = policy.osmRequestEnvironment({
      environment: "staging",
      requestUrl: previewUrl,
      issuer: stagingIssuer,
    });
    expect(staging).toBe("staging");
    expect(prod).toBe("prod");
    expect(preview).toBe("staging");
    for (const [requestUrl, issuer] of [
      [prodUrl, stagingIssuer],
      [stagingUrl, prodIssuer],
      ["https://unknown.example/", stagingIssuer],
      ["http://localhost:3000/", stagingIssuer],
      [stagingUrl, undefined],
      [undefined, stagingIssuer],
    ]) {
      const result = policy.osmRequestEnvironment({ environment: "staging", requestUrl, issuer });
      expect(result).toBeNull();
    }
    const mismatch = policy.osmRequestEnvironment({
      environment: "prod",
      requestUrl: stagingUrl,
      issuer: stagingIssuer,
    });
    expect(mismatch).toBeNull();
  });

  test("production requires explicit opt-in after exact origin and issuer validation", () => {
    const verified = policy.osmRequestEnvironment({
      environment: "prod",
      requestUrl: prodUrl,
      issuer: prodIssuer,
    });
    expect(policy.isOsmEnvironmentEnabled(verified)).toBe(false);
    expect(policy.isOsmEnvironmentEnabled(verified, true)).toBe(true);
    expect(policy.isOsmEnvironmentEnabled(null, true)).toBe(false);
    expect(policy.isOsmEnvironmentEnabled("local", true)).toBe(false);
    expect(policy.isOsmEnvironmentEnabled("staging")).toBe(true);
    const enabled = policy.canUseOsmHybridSearch({
      environment: "prod",
      signedIn: true,
      liveMode: true,
      productionEnabled: true,
    });
    const demo = policy.canUseOsmHybridSearch({
      environment: "prod",
      signedIn: true,
      liveMode: false,
      productionEnabled: true,
    });
    expect(enabled).toBe(true);
    expect(demo).toBe(false);
  });

  test("production by default, demo, example and unknown environments remain ineligible", () => {
    for (const environment of ["prod", "unknown", "local"] as const) {
      const result = policy.canUseOsmHybridSearch({
        environment,
        signedIn: true,
        liveMode: true,
      });
      expect(result).toBe(false);
    }
    const anonymous = policy.canUseOsmHybridSearch({
      environment: "staging",
      signedIn: false,
      liveMode: true,
    });
    const demo = policy.canUseOsmHybridSearch({
      environment: "staging",
      signedIn: true,
      liveMode: false,
    });
    const live = policy.canUseOsmHybridSearch({
      environment: "staging",
      signedIn: true,
      liveMode: true,
    });
    expect(anonymous).toBe(false);
    expect(demo).toBe(false);
    expect(live).toBe(true);
  });
});
