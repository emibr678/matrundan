import type * as React from "react";
import { ExternalLink, type LucideIcon } from "lucide-react";

import { googleMapsDisplayParts } from "@/lib/matrundan/place-links";
import { cn } from "@/lib/utils";

interface PlaceExternalLinkProps extends Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "children" | "prefix"
> {
  icon: LucideIcon;
  prefix?: React.ReactNode;
  tail: React.ReactNode;
  /** Döljer symbolen för extern länk där en intilliggande knapp annars krockar. */
  hideExternalIcon?: boolean;
}

function isGoogleMapsLink(href: string | undefined): boolean {
  if (!href) return false;
  try {
    const url = new URL(href);
    return /(^|\.)google\.[a-z.]+$/i.test(url.hostname) && url.pathname.startsWith("/maps");
  } catch {
    return false;
  }
}

export function PlaceExternalLink({
  icon: Icon,
  prefix,
  tail,
  className,
  hideExternalIcon = false,
  ...props
}: PlaceExternalLinkProps) {
  const mapsDisplay =
    isGoogleMapsLink(props.href) && typeof tail === "string"
      ? googleMapsDisplayParts({
          name: "",
          address: typeof prefix === "string" ? prefix.replace(/,\s*$/, "") : undefined,
          city: tail,
        })
      : null;
  const visiblePrefix = mapsDisplay ? mapsDisplay.prefix : prefix;
  const visibleTail = mapsDisplay ? mapsDisplay.tail : tail;

  return (
    <a
      {...props}
      className={cn(
        "inline-flex min-h-11 max-w-full items-center gap-2 py-0 text-sm font-medium text-primary transition-colors hover:underline",
        className,
      )}
    >
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {visiblePrefix}
        <span
          data-slot="external-link-tail"
          className="inline-flex whitespace-nowrap align-baseline"
        >
          <span data-slot="external-link-tail-text">{visibleTail}</span>
          {hideExternalIcon ? null : (
            <ExternalLink
              aria-hidden="true"
              data-slot="external-link-icon"
              className="ml-1 h-3.5 w-3.5 shrink-0 self-center"
            />
          )}
        </span>
      </span>
    </a>
  );
}
