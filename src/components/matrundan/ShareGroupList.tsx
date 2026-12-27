import * as React from "react";
import { ChevronDown } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { orderShareTargets, visibleShareTargets } from "@/lib/matrundan/sharing-selection";
import { cn } from "@/lib/utils";

export interface ShareGroupOption {
  groupId: string;
  name: string;
  emoji?: string | null;
  placeExistsInGroup: boolean;
  /** Ersätter raden om stället, till exempel när besöket redan finns. */
  hint?: string;
  /** Visas när gruppen är vald, till exempel vad gruppen får se. */
  detail?: string | null;
  disabled?: boolean;
}

/**
 * Grupper att lägga till ett besök i, som kryssrutor (Issue #597). Samma lista
 * används på kvittot och i Lägg i grupp på besökssidan. Grupper där
 * stället finns kommer först; med fler än fyra visas tre tills listan fälls ut.
 */
export function ShareGroupList({
  groups,
  selectedIds,
  onToggle,
  disabled = false,
  idPrefix,
}: {
  groups: readonly ShareGroupOption[];
  selectedIds: readonly string[];
  onToggle: (groupId: string) => void;
  disabled?: boolean;
  idPrefix: string;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const ordered = React.useMemo(() => orderShareTargets(groups), [groups]);
  const { visible, collapsed } = visibleShareTargets(ordered, selectedIds, expanded);

  return (
    <div className="space-y-1.5">
      {visible.map((group) => {
        const checked = selectedIds.includes(group.groupId);
        const rowDisabled = disabled || group.disabled === true;
        const hintId = `${idPrefix}-${group.groupId}-hint`;
        const detail = checked ? group.detail : null;
        const detailId = `${idPrefix}-${group.groupId}-detail`;
        return (
          <label
            key={group.groupId}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-xl bg-secondary/40 px-3 py-2 text-sm",
              group.disabled ? "opacity-60" : "cursor-pointer",
            )}
          >
            <Checkbox
              checked={checked}
              onCheckedChange={() => onToggle(group.groupId)}
              disabled={rowDisabled}
              aria-label={`Lägg till besöket i ${group.name}`}
              aria-describedby={detail ? `${hintId} ${detailId}` : hintId}
            />
            <span aria-hidden>{group.emoji || "🍽️"}</span>
            <span className="min-w-0 flex-1">
              <span className="block [overflow-wrap:anywhere]">{group.name}</span>
              <span id={hintId} className="mt-0.5 block text-xs text-muted-foreground">
                {group.hint ??
                  (group.placeExistsInGroup ? "Stället finns i gruppen" : "Stället läggs till")}
              </span>
              {detail ? (
                <span id={detailId} className="mt-1 block text-xs text-foreground/75">
                  {detail}
                </span>
              ) : null}
            </span>
          </label>
        );
      })}
      {collapsed ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Visa alla {ordered.length} grupper
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
