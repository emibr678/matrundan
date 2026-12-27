// Routeträdets typer registrerar sökvägen för createFileRoute.
import type {} from "../routeTree.gen";
import { afterEach, describe, expect, test } from "bun:test";
import { isNotFound } from "@tanstack/react-router";
import { Route } from "./placemapdiagnostik";

// Diagnostiksidan är ett verktyg för Playwright och utveckling och ska inte
// finnas i ett produktionsbygge.
const originalProd = process.env.PROD;
afterEach(() => {
  if (originalProd === undefined) delete process.env.PROD;
  else process.env.PROD = originalProd;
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

  test("öppnas i utveckling och i Playwright", () => {
    delete process.env.PROD;
    expect(() => beforeLoad()).not.toThrow();
  });
});
