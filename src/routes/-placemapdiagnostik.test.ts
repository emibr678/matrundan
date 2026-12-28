// Routeträdets typer registrerar sökvägen för createFileRoute.
import type {} from "../routeTree.gen";
import { afterEach, describe, expect, test } from "bun:test";
import { isNotFound } from "@tanstack/react-router";
import { Route } from "./placemapdiagnostik";

// Diagnostiksidan är ett verktyg för Playwright och utveckling och ska inte
// finnas i ett produktionsbygge.
const original = {
  PROD: process.env.PROD,
  VITE_MATRUNDAN_E2E_HARNESS: process.env.VITE_MATRUNDAN_E2E_HARNESS,
};
afterEach(() => {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function beforeLoad() {
  return (Route.options.beforeLoad as () => unknown)();
}

describe("PlaceMap-diagnostiken", () => {
  test("svarar 404 i ett produktionsbygge", () => {
    process.env.PROD = "true";
    let thrown: unknown;
    try {
      beforeLoad();
    } catch (error) {
      thrown = error;
    }
    expect(isNotFound(thrown)).toBe(true);
  });

  test("öppnas i e2e-bygget", () => {
    process.env.PROD = "true";
    process.env.VITE_MATRUNDAN_E2E_HARNESS = "1";
    expect(() => beforeLoad()).not.toThrow();
  });

  test("öppnas i utveckling och i Playwright", () => {
    delete process.env.PROD;
    expect(() => beforeLoad()).not.toThrow();
  });
});
