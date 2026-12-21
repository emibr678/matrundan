import { describe, expect, test } from "bun:test";

import { practicalInfoSaveMessage } from "./practical-info-save-message";

const live = { canShare: true, websiteFallback: false, openingHoursFallback: false };

describe("practicalInfoSaveMessage", () => {
  test("blandat utfall visas per fält", () => {
    const message = practicalInfoSaveMessage(
      { website: "shared", openingHours: "local_insufficient", updatedAt: null },
      live,
    );
    expect(message.title).toBe("Sparat och delat");
    expect(message.description).toContain("Webbplatsen delas nu med andra grupper.");
    expect(message.description).toContain("Öppettiderna sparades bara för gruppen.");
  });

  test("återgång till gemensam uppgift skiljs från borttagning", () => {
    expect(
      practicalInfoSaveMessage(
        { website: "cleared", openingHours: "unchanged", updatedAt: null },
        { ...live, websiteFallback: true },
      ).description,
    ).toBe("Gruppen visar nu den gemensamma webbplatsen.");
    expect(
      practicalInfoSaveMessage(
        { website: "cleared", openingHours: "unchanged", updatedAt: null },
        live,
      ).description,
    ).toBe("Gruppens webbplats är borttagen.");
  });

  test("lokalt läge säger att ändringen stannar i webbläsaren", () => {
    const message = practicalInfoSaveMessage(
      { website: "unchanged", openingHours: "local", updatedAt: null },
      { ...live, canShare: false },
    );
    expect(message.title).toBe("Sparat");
    expect(message.description).toContain("bara i webbläsaren");
  });

  test("inget ändrat", () => {
    expect(
      practicalInfoSaveMessage(
        { website: "unchanged", openingHours: "unchanged", updatedAt: null },
        live,
      ).title,
    ).toBe("Inga ändringar att spara.");
  });
});
