import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { CopyCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useStore } from "@/lib/matrundan/store";
import { useSession } from "@/lib/matrundan/session";
import { handlePlaceMerge } from "@/lib/matrundan/place-merge.functions";
import {
  placeMergeOptionsSchema,
  type MergeOption,
  type MergeReview,
  type MergeResult,
} from "@/lib/matrundan/place-merge.schemas";
import { PlaceMergeDialog } from "./PlaceMergeDialog";

export function PlaceMergeAction({
  placeIds,
  onMerged,
}: {
  placeIds: string[];
  onMerged?: () => void;
}) {
  const { state, mode } = useStore();
  const { exampleMode, activeGroupId } = useSession();
  const groupId = state.group.id;
  const ids = [...new Set(placeIds)].slice(0, 100).sort().join(",");
  if (
    !ids ||
    state.group.lifecycleStatus === "archived" ||
    (mode === "live" && (activeGroupId !== groupId || exampleMode))
  )
    return null;
  return (
    <ScopedAction
      key={JSON.stringify([groupId, state.currentUserId, mode, ids])}
      groupId={groupId}
      ids={ids}
      example={mode === "demo"}
      onMerged={onMerged}
    />
  );
}

function ScopedAction({
  groupId,
  ids,
  example,
  onMerged,
}: {
  groupId: string;
  ids: string;
  example: boolean;
  onMerged?: () => void;
}) {
  const { state, refreshAfterPlaceMerge } = useStore();
  const navigate = useNavigate();
  const [options, setOptions] = React.useState<MergeOption[]>([]);
  const [review, setReview] = React.useState<MergeReview | null>(null);
  const [busy, setBusy] = React.useState(false);
  const mounted = React.useRef(false);
  const fixture =
    example && ids.split(",").includes("p1") ? state.places.find((p) => p.id === "p1") : undefined;
  React.useEffect(() => {
    mounted.current = true;
    let active = true;
    if (example) {
      if (fixture)
        setOptions([{ manualPlaceId: fixture.id, externalPlaceId: "example", name: fixture.name }]);
    } else {
      void supabase
        .rpc("place_merge_options_v1", { _group: groupId, _places: ids.split(",") })
        .then(({ data, error }) => {
          const parsed = placeMergeOptionsSchema.safeParse(data);
          if (active && !error && parsed.success) setOptions(parsed.data);
        });
    }
    return () => {
      mounted.current = false;
      active = false;
    };
  }, [example, fixture, groupId, ids]);

  async function open(option: MergeOption) {
    if (busy) return;
    if (example) {
      if (!fixture) return;
      const manual = {
        placeId: fixture.id,
        name: fixture.name,
        address: fixture.address,
        city: fixture.city,
        lat: fixture.lat!,
        lng: fixture.lng!,
      };
      setReview({
        status: "ready",
        reviewId: "example",
        version: "demo",
        manual,
        external: { ...manual, placeId: "example" },
        action: "confirm",
        conflicts: ["notes"],
        choices: {
          notes: {
            manual: fixture.notes ?? "Passar för en fredag.",
            external: "Boka gärna bord vid fönstret.",
          },
        },
      });
      return;
    }
    setBusy(true);
    try {
      const result = await handlePlaceMerge({
        data: {
          groupId,
          manualPlaceId: option.manualPlaceId,
          externalPlaceId: option.externalPlaceId,
        },
      });
      if (!mounted.current) return;
      if (result.status === "ready") setReview(result);
      else toast.info("Ställena kunde inte matchas säkert. De ligger kvar var för sig.");
    } catch {
      if (mounted.current) toast.error("Det gick inte att kontrollera ställena. Försök igen.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function finish(result: MergeResult) {
    if (!mounted.current || !(result.status === "merged" || result.status === "already_merged"))
      return;
    setReview(null);
    toast.success("Ställena är sammanslagna. Besök och omdömen finns kvar.");
    onMerged?.();
    await navigate({
      to: "/matstallen/$placeId",
      params: { placeId: result.placeId },
      replace: true,
    });
    await refreshAfterPlaceMerge(groupId);
  }
  if (!options.length) return null;
  return (
    <>
      {options.map((option) => (
        <button
          type="button"
          className="flex min-h-11 w-full min-w-0 items-center gap-2 py-2 text-left text-sm font-medium text-primary [overflow-wrap:anywhere]"
          key={option.manualPlaceId + option.externalPlaceId}
          disabled={busy}
          onClick={() => void open(option)}
        >
          <CopyCheck className="size-4 shrink-0" aria-hidden />
          {busy
            ? "Kontrollerar ställena…"
            : ids.includes(",") || options.length > 1
              ? `Är ${option.name} samma ställe?`
              : "Är det här samma ställe?"}
        </button>
      ))}
      {review && (
        <PlaceMergeDialog
          key={review.version}
          review={review}
          example={example}
          onClose={() => setReview(null)}
          onReload={() => {
            setReview(null);
            const option = options.find(
              (o) =>
                o.manualPlaceId === review.manual.placeId &&
                o.externalPlaceId === review.external.placeId,
            );
            if (option) void open(option);
          }}
          onConfirm={async (decisions) => {
            if (example) return { status: "merged", placeId: review.external.placeId };
            const target = { groupId, reviewId: review.reviewId, version: review.version };
            const result = await handlePlaceMerge({
              data:
                review.action === "suggest"
                  ? { ...target, action: "suggest" }
                  : { ...target, action: "confirm", decisions },
            });
            await finish(result);
            return result;
          }}
        />
      )}
    </>
  );
}
