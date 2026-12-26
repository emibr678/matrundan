import * as React from "react";

import {
  classificationConflictNotice,
  normalizeOccasionClassification,
} from "@/lib/matrundan/occasions";
import { useStore } from "@/lib/matrundan/store";
import type { Occasion } from "@/lib/matrundan/types";

/**
 * Sparar valet direkt för stället i gruppen, oavsett om personen sedan
 * betygsätter. Den som väljer först gäller; svaret är den typ som faktiskt gäller.
 */
export function useOccasionClassification(placeId: string | undefined) {
  const { setPlaceOccasionsIfMissing } = useStore();
  const [selected, setSelected] = React.useState<Occasion[]>([]);
  const [saved, setSaved] = React.useState<Occasion[] | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const reset = React.useCallback(() => {
    setSelected([]);
    setSaved(null);
    setNotice(null);
    setSaving(false);
  }, []);

  /** Kastar vid fel så att flödet kan visa det och stanna kvar i steget. */
  async function save(): Promise<Occasion[]> {
    const choice = normalizeOccasionClassification(selected);
    if (choice.length === 0) throw new Error("Välj minst ett alternativ.");
    if (!placeId) throw new Error("Kunde inte hitta matstället.");
    setSaving(true);
    try {
      const effective = await setPlaceOccasionsIfMissing(placeId, choice);
      setSaved(effective);
      setNotice(classificationConflictNotice(choice, effective));
      return effective;
    } finally {
      setSaving(false);
    }
  }

  return { selected, setSelected, saved, notice, saving, save, reset };
}
