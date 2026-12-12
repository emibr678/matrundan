import { describe, expect, test } from "bun:test";
import {
  canUseOsmHybridSearch,
  isOsmEnvironmentEnabled,
  osmRequestEnvironment,
} from "./osm-runtime-policy";

const stagingIssuer = "https://wpihfmwbubvdiaavtpia.supabase.co/auth/v1";
const prodIssuer = "https://wsikirbxqejjwtgxcvjl.supabase.co/auth/v1";
const stagingUrl = "https://staging.matrundan.workers.dev/";
const prodUrl = "https://app.matrundan.workers.dev/";

describe("OSM runtime isolation", () => {
  test("requires a matching build, request and verified project issuer", () => {
    const staging = osmRequestEnvironment({
      environment: "staging",
      requestUrl: stagingUrl,
      issuer: stagingIssuer,
    });
    expect(staging).toBe("staging");
    const prod = osmRequestEnvironment({
      environment: "prod",
      requestUrl: prodUrl,
      issuer: prodIssuer,
    });
    expect(prod).toBe("prod");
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
    const mismatch = osmRequestEnvironment({
      environment: "prod",
      requestUrl: stagingUrl,
      issuer: stagingIssuer,
    });
    expect(mismatch).toBeNull();
  });

  test("production requires explicit opt-in after exact origin and issuer validation", () => {
    const verified = osmRequestEnvironment({
      environment: "prod",
      requestUrl: prodUrl,
      issuer: prodIssuer,
    });
    expect(isOsmEnvironmentEnabled(verified)).toBe(false);
    expect(isOsmEnvironmentEnabled(verified, true)).toBe(true);
    expect(isOsmEnvironmentEnabled(null, true)).toBe(false);
    expect(isOsmEnvironmentEnabled("local", true)).toBe(false);
    expect(isOsmEnvironmentEnabled("staging")).toBe(true);
    expect(
      canUseOsmHybridSearch({
        environment: "prod",
        signedIn: true,
        liveMode: true,
        productionEnabled: true,
      }),
    ).toBe(true);
    expect(
      canUseOsmHybridSearch({
        environment: "prod",
        signedIn: true,
        liveMode: false,
        productionEnabled: true,
      }),
    ).toBe(false);
  });

  test("production by default, demo, example and unknown environments remain ineligible", () => {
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
