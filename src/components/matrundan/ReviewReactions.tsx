import * as React from "react";
import { SmilePlus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { persistDemoState } from "@/lib/matrundan/demo-state";
import {
  loadVisitReviewReactions,
  setOwnReviewReaction,
} from "@/lib/matrundan/live-review-reactions";
import {
  getDemoReviewReactionStates,
  REVIEW_REACTION_OPTIONS,
  setOwnDemoReviewReaction,
  type ReviewReactionBucket,
  type ReviewReactionKey,
  type ReviewReactionState,
} from "@/lib/matrundan/review-reactions";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import type { Visit } from "@/lib/matrundan/types";
import { possessiveName } from "@/lib/matrundan/visit-people";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "./MemberAvatar";

interface ReactionContextValue {
  byReview: ReadonlyMap<string, ReviewReactionState>;
  currentUserId: string;
  writable: boolean;
  loading: boolean;
  savingReviewId: string | null;
  saveReaction: (reviewId: string, reaction: ReviewReactionKey | null) => Promise<void>;
}

const ReactionContext = React.createContext<ReactionContextValue | null>(null);

function toReactionMap(states: ReviewReactionState[]): Map<string, ReviewReactionState> {
  return new Map(states.map((state) => [state.reviewId, state]));
}

export function VisitReviewReactionsProvider({
  visit,
  groupArchived,
  demoReadOnly,
  children,
}: {
  visit: Visit;
  groupArchived: boolean;
  demoReadOnly: boolean;
  children: React.ReactNode;
}) {
  const { state } = useStore();
  const { mode, activeGroupId, exampleMode } = useSession();
  const [byReview, setByReview] = React.useState<Map<string, ReviewReactionState>>(() =>
    mode === "demo" ? toReactionMap(getDemoReviewReactionStates(state, visit.id)) : new Map(),
  );
  const [loading, setLoading] = React.useState(mode === "live");
  const [error, setError] = React.useState<string | null>(null);
  const [savingReviewId, setSavingReviewId] = React.useState<string | null>(null);
  const writable = !groupArchived && !demoReadOnly && (mode === "demo" || Boolean(activeGroupId));

  const loadLive = React.useCallback(async () => {
    if (mode !== "live" || !activeGroupId) return;
    setLoading(true);
    setError(null);
    try {
      const reactions = await loadVisitReviewReactions(activeGroupId, visit.id);
      setByReview(toReactionMap(reactions));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Kunde inte läsa reaktionerna.");
    } finally {
      setLoading(false);
    }
  }, [activeGroupId, mode, visit.id]);

  React.useEffect(() => {
    if (mode === "live") {
      void loadLive();
      return;
    }
    setByReview(toReactionMap(getDemoReviewReactionStates(state, visit.id)));
    setLoading(false);
    setError(null);
  }, [loadLive, mode, state, visit.id, visit.visibleReviews]);

  const saveReaction = React.useCallback(
    async (reviewId: string, reaction: ReviewReactionKey | null) => {
      if (!writable) return;
      setSavingReviewId(reviewId);
      try {
        if (mode === "live") {
          if (!activeGroupId) throw new Error("Ingen aktiv grupp.");
          await setOwnReviewReaction(activeGroupId, visit.id, reviewId, reaction);
          const reactions = await loadVisitReviewReactions(activeGroupId, visit.id);
          setByReview(toReactionMap(reactions));
        } else {
          const nextState = setOwnDemoReviewReaction(state, visit.id, reviewId, reaction);
          setByReview(toReactionMap(getDemoReviewReactionStates(nextState, visit.id)));
          persistDemoState(nextState, exampleMode, { preserveView: true });
        }
      } catch (saveError) {
        toast.error(
          saveError instanceof Error ? saveError.message : "Kunde inte spara reaktionen.",
        );
      } finally {
        setSavingReviewId(null);
      }
    },
    [activeGroupId, exampleMode, mode, state, visit.id, writable],
  );

  const contextValue = React.useMemo<ReactionContextValue>(
    () => ({
      byReview,
      currentUserId: state.currentUserId,
      writable,
      loading,
      savingReviewId,
      saveReaction,
    }),
    [byReview, loading, saveReaction, savingReviewId, state.currentUserId, writable],
  );

  return (
    <ReactionContext.Provider value={contextValue}>
      {children}
      {error ? (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
          <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={loadLive}>
            Försök igen
          </Button>
        </div>
      ) : null}
    </ReactionContext.Provider>
  );
}

/**
 * Synlig pill på 28 px inuti en tryckyta på 44 px. Tryckytan sticker ut över
 * luften runt raden, så att den inte lägger till någon höjd.
 */
const REACTION_HIT =
  "group shrink-0 -my-1 rounded-full py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const REACTION_PILL =
  "flex h-7 items-center rounded-full border text-[13px] font-medium transition-colors";

function useReviewReactions(reviewId: string) {
  const context = React.useContext(ReactionContext);
  if (!context) {
    throw new Error("Reaktioner måste användas inuti VisitReviewReactionsProvider.");
  }
  const reactionState = context.byReview.get(reviewId);
  return { context, reactionState, saving: context.savingReviewId === reviewId };
}

/**
 * Reagera ligger på namnraden. Där står knappen still oavsett kommentarens längd
 * och hur många som reagerat, och en kommentar utan reaktioner får ingen tom rad.
 */
export function ReviewReactButton({
  reviewId,
  authorName,
}: {
  reviewId: string;
  authorName: string;
}) {
  const { context, reactionState, saving } = useReviewReactions(reviewId);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const loading = context.loading && !reactionState;

  if (!context.writable) return null;

  return (
    <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="group -my-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          disabled={saving || loading}
          aria-label={`Lägg till reaktion på ${possessiveName(authorName)} omdöme`}
          aria-expanded={pickerOpen}
        >
          <span
            className={cn(
              "grid h-8 w-8 place-items-center rounded-full transition-colors",
              pickerOpen
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground group-hover:bg-secondary/60 group-hover:text-foreground",
            )}
          >
            <SmilePlus className="h-5 w-5" aria-hidden="true" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={0}
        collisionPadding={12}
        className="w-auto max-w-[calc(100vw-1.5rem)] rounded-full p-1"
        role="group"
        aria-label="Välj reaktion"
        data-reaction-picker="popover"
      >
        <div className="flex items-center gap-0.5">
          {REVIEW_REACTION_OPTIONS.map((option) => {
            const selected = reactionState?.myReaction === option.key;
            return (
              <button
                key={option.key}
                type="button"
                className={`grid h-11 w-11 place-items-center rounded-full text-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                  selected ? "bg-primary/12 ring-1 ring-primary/25" : "hover:bg-secondary/60"
                }`}
                aria-label={`${option.label}${
                  selected ? ", vald – tryck igen för att ta bort" : ""
                }`}
                aria-pressed={selected}
                disabled={saving}
                onClick={() => {
                  setPickerOpen(false);
                  void context.saveReaction(reviewId, selected ? null : option.key);
                }}
              >
                <span aria-hidden="true">{option.emoji}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Mottagna reaktioner under kommentaren. Raden finns bara när någon har reagerat. */
export function ReviewReactionChips({ reviewId }: { reviewId: string }) {
  const { context, reactionState, saving } = useReviewReactions(reviewId);
  const buckets = (reactionState?.reactions ?? []).filter((bucket) => bucket.count > 0);
  if (buckets.length === 0) return null;

  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-1.5 pt-0.5"
      data-review-reactions={reviewId}
    >
      {buckets.map((bucket) => (
        <ReactionCountChip
          key={bucket.reaction}
          bucket={bucket}
          currentUserId={context.currentUserId}
          selected={reactionState?.myReaction === bucket.reaction}
          saving={saving}
          onRemove={() => void context.saveReaction(reviewId, null)}
        />
      ))}
    </div>
  );
}

function ReactionCountChip({
  bucket,
  currentUserId,
  selected,
  saving,
  onRemove,
}: {
  bucket: ReviewReactionBucket;
  currentUserId: string;
  selected: boolean;
  saving: boolean;
  onRemove: () => void;
}) {
  const option = REVIEW_REACTION_OPTIONS.find((item) => item.key === bucket.reaction);
  const firstReactor = bucket.reactors[0];
  if (!option || bucket.count <= 0 || !firstReactor) return null;

  const additionalCount = Math.max(0, bucket.count - 1);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(REACTION_HIT, "max-w-full min-w-0")}
          aria-label={`${option.label}: ${bucket.count} ${
            bucket.count === 1 ? "reaktion" : "reaktioner"
          }. Visa vilka som reagerat.`}
        >
          <span
            className={cn(
              REACTION_PILL,
              "gap-1 px-2",
              selected
                ? "border-primary/35 bg-primary/10 text-foreground"
                : "border-transparent bg-secondary/70 text-foreground group-hover:bg-secondary",
            )}
          >
            <span className="shrink-0 text-sm" aria-hidden="true">
              {option.emoji}
            </span>
            <span className="min-w-0 truncate">
              {firstReactor.userId === currentUserId ? "Du" : firstReactor.name}
            </span>
            {additionalCount > 0 ? <span className="shrink-0">+{additionalCount}</span> : null}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={0}
        className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-3"
      >
        <div className="text-sm font-medium">
          {option.emoji} {option.label}
        </div>
        <div className="mt-2 space-y-2">
          {bucket.reactors.map((person) => {
            const ownReaction = selected && person.userId === currentUserId;
            return (
              <div key={person.userId} className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <MemberAvatar
                    member={{
                      name: person.name,
                      avatar: person.avatar,
                      avatarImage: person.avatarImage,
                    }}
                    size={28}
                  />
                  <div className="min-w-0 text-xs">
                    <div className="truncate font-medium">
                      {person.name}
                      {ownReaction ? (
                        <span className="font-normal text-muted-foreground"> (Du)</span>
                      ) : null}
                    </div>
                    {person.status === "left" ? (
                      <div className="text-[11px] text-muted-foreground">Tidigare medlem</div>
                    ) : null}
                  </div>
                </div>
                {ownReaction ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-9 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground"
                    disabled={saving}
                    aria-label={`Ta bort din ${option.label.toLowerCase()}-reaktion`}
                    onClick={onRemove}
                  >
                    Ta bort
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
