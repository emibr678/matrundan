import { describe, expect, test } from "bun:test";

const draft = await Bun.file("src/components/matrundan/useVisitRegistrationDraft.ts").text();

describe("registrering + delning för Issue #214", () => {
  test("fortsätter till precis gästkoppling först efter sparat och delat besök", () => {
    expect(draft).toContain("const continueToGuestLink");
    expect(draft).toContain('mode === "live"');
    expect(draft).toContain("guests.length > 0");
    expect(draft).toContain("sharedCount > 0");
    expect(draft).toContain("!!created?.id");
    expect(draft).toContain("{ visitId: created.id, sourceGroupId: activeGroupId }");
  });

  test("gästkopplingen tar över först när kvittot stängs med Klar (#577)", () => {
    const finish = draft.slice(draft.indexOf("function finish()"));
    expect(finish).toContain("onOpenChange(false)");
    expect(finish).toContain("setGuestLinkPayload(continuation)");
    expect(finish.indexOf("onOpenChange(false)")).toBeLessThan(
      finish.indexOf("setGuestLinkPayload(continuation)"),
    );
    // Kvittot ersätter toasten (#577, beslut 3).
    expect(draft).not.toContain('toast.success("Besök registrerat"');
  });
});
