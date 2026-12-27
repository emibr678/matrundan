import { describe, expect, mock, test } from "bun:test";

// Databasens beteende prövas i supabase/tests/set-group-place-occasions-if-missing.test.sql.
describe("Issue #577 — Typ av upplevelse sparas bara när den saknas", () => {
  test("klienten anropar bara den smala RPC:n och skriver aldrig hela metadataraden", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    mock.module("@/integrations/supabase/client", () => ({
      supabase: {
        rpc: async (name: string, args: unknown) => {
          calls.push({ name, args });
          return { data: ["avslappnat", "okänd", "snabbt"], error: null };
        },
      },
    }));
    const { setGroupPlaceOccasionsIfMissing } = await import("./live-admin-4b");

    const saved = await setGroupPlaceOccasionsIfMissing("grupp-1", "ställe-1", ["avslappnat"]);

    expect(calls).toEqual([
      {
        name: "set_group_place_occasions_if_missing_v1",
        args: { _group_id: "grupp-1", _place_id: "ställe-1", _occasions: ["avslappnat"] },
      },
    ]);
    // Servern avgör vad som gäller; klienten visar bara giltiga typer.
    expect(saved).toEqual(["snabbt", "avslappnat"]);
  });
});
