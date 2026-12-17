import * as React from "react";
import { toast } from "sonner";
import type { Visit } from "@/lib/matrundan/types";
import { savePhotoChanges, type PhotoChange } from "@/lib/matrundan/visit-photo";
export function usePhotoDraft(context: string) {
  const [changes, set] = React.useState<PhotoChange[]>([]);
  const [preparing, setPreparing] = React.useState(false);
  const generation = React.useRef(0);
  const reset = React.useCallback(() => {
    generation.current++;
    set([]);
    setPreparing(false);
  }, []);
  React.useEffect(() => {
    reset();
    const active = generation;
    return () => {
      active.current++;
    };
  }, [context, reset]);
  return { changes, set, preparing, setPreparing, generation, reset };
}
export type Draft = ReturnType<typeof usePhotoDraft>;

export async function saveDraft(
  draft: Draft,
  visit: Visit,
  save: (
    id: string,
    prepared: Extract<PhotoChange, { prepared: unknown }>["prepared"],
    visit: Visit,
    replace?: string,
  ) => Promise<string>,
  remove?: (id: string, key: string) => Promise<void>,
) {
  const result = await savePhotoChanges(draft.changes, async (change) => {
    if ("remove" in change) {
      if (!remove) throw new Error("Bilden kunde inte tas bort.");
      await remove(visit.id, change.remove);
      return change.remove;
    }
    return save(visit.id, change.prepared, visit, change.replace);
  });
  draft.set(result.failures.map((f) => f.change));
  return result;
}

export function reportPhotoErrors(
  { saved, failures }: Awaited<ReturnType<typeof savePhotoChanges>>,
  prefix: string,
) {
  if (!failures.length) return false;
  toast.warning(
    prefix +
      " " +
      saved.length +
      " av " +
      (saved.length + failures.length) +
      " bildändringar sparades.",
    {
      duration: 10000,
      description: failures.map((f) => f.message).join(" ") + " Öppna besöket för att komplettera.",
    },
  );
  return true;
}
