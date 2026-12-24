import { describe, expect, test } from "bun:test";

const layer = await Bun.file("src/components/ui/flow-layer.tsx").text();
const history = await Bun.file("src/components/ui/flow-layer-history.ts").text();

describe("Issue #577 — flödesskalet", () => {
  test("tryck utanför stänger aldrig och Esc går via utkastskyddet", () => {
    expect(layer).toContain("onPointerDownOutside={(event) => event.preventDefault()}");
    expect(layer).toContain("onInteractOutside={(event) => event.preventDefault()}");
    expect(layer).toContain("onEscapeKeyDown");
    expect(layer).toContain("requestClose()");
    expect(layer).toContain("if (dirty) setDiscardOpen(true);");
  });

  test("frågan Släng utkastet? har Fortsätt skriva och Släng", () => {
    expect(layer).toContain("Släng utkastet?");
    expect(layer).toContain("Fortsätt skriva");
    expect(layer).toContain(">\n                  Släng\n");
  });

  test("rubriken får fokus vid öppning och nytt steg, och öppnaren får tillbaka fokus", () => {
    expect(layer).toContain("onOpenAutoFocus");
    expect(layer).toContain("headingRef.current?.focus");
    expect(layer).toContain("onCloseAutoFocus");
    expect(layer).toContain("opener?.isConnected ? opener : returnFocusRef?.current");
    expect(layer).toContain("target.focus()");
    expect(layer).toContain("[open, stepKey]");
  });

  test("← och ✕ är 44 px med synlig fokusmarkering", () => {
    expect(layer).toContain('aria-label="Tillbaka"');
    expect(layer).toContain('aria-label="Stäng"');
    expect(layer.match(/h-11 w-11/g)?.length).toBeGreaterThanOrEqual(2);
    expect(layer).toContain("focus-visible:ring-2");
  });

  test("systemets bakåt fångas med en egen historikpost som följer routerns index", () => {
    expect(history).toContain("popstate");
    expect(history).toContain("__TSR_index: index + 1");
    expect(history).toContain("window.history.back()");
    expect(history).toContain("export async function flowLayerHistorySettled");
  });

  test("Stäng sitter alltid uppe till höger och Tillbaka till vänster", () => {
    const header = layer.slice(layer.indexOf("<header"), layer.indexOf("</header>"));
    expect(header).toContain('aria-label="Tillbaka"');
    expect(header.trimEnd().endsWith("{closeButton}")).toBe(true);
    expect(header.match(/closeButton/g)).toHaveLength(1);
  });
});
