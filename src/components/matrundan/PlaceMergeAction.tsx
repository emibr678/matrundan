import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRight, CopyCheck } from "lucide-react";
import { toast } from "sonner";
import { listPlaceMergeOptions } from "@/lib/matrundan/place-merge.repository";
import { useStore } from "@/lib/matrundan/store";
import { useSession } from "@/lib/matrundan/session";
import { handlePlaceMerge } from "@/lib/matrundan/place-merge.functions";
import {
  type MergeOption,
  type MergeReview,
  type MergeResult,
} from "@/lib/matrundan/place-merge.schemas";
import { PlaceMergeDialog } from "./PlaceMergeDialog";

export function PlaceMergeAction({
  placeIds,
  onMerged,
  layout = "link",
}: {
  placeIds: string[];
  onMerged?: () => void;
  /** `row` är platsdetaljens förklarande rad; `link` är sökningens kompakta länk. */
  layout?: "link" | "row";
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
      layout={layout}
    />
  );
}

function ScopedAction({
  groupId,
  ids,
  example,
  onMerged,
  layout,
}: {
  groupId: string;
  ids: string;
  example: boolean;
  onMerged?: () => void;
  layout: "link" | "row";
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
      void listPlaceMergeOptions(groupId, ids.split(",")).then((matches) => {
        if (active) setOptions(matches);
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
      {options.map((option) =>
        layout === "row" ? (
          <button
            type="button"
            className="mt-2 flex min-h-12 w-full min-w-0 items-center gap-2 rounded-2xl bg-background/70 px-3 py-2.5 text-left transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
            key={option.manualPlaceId + option.externalPlaceId}
            disabled={busy}
            onClick={() => void open(option)}
          >
            <CopyCheck className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="block text-sm font-medium">
                {busy
                  ? "Kontrollerar ställena…"
                  : // Det här stället är gruppens eget: en motsvarighet finns i kartan.
                    // Annars är det kartans ställe och gruppen har ett eget som liknar det.
                    option.manualPlaceId === ids
                    ? "Ett liknande ställe finns i kartan"
                    : "Gruppen har ett liknande ställe"}
              </span>
              <span className="block text-xs text-muted-foreground">
                Jämför och avgör om det är samma. Besöken följer med.
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-primary" aria-hidden />
          </button>
        ) : (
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
        ),
      )}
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
