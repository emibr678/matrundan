"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

import { withLayerFocusReturn, withLayerStartFocus } from "./layer-focus-return";
import {
  LayerBody,
  LayerCloseProvider,
  LayerFooter,
  LayerHeader,
  layerCloseButtonClass,
  layerTitleClass,
} from "./layer-parts";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";

/**
 * Ett val som hör till en knapp på sidan, som Filter eller dagsvaren
 * (Issue #578, B2/L10).
 *
 * På mobil och mellanbredd är det ett bottenark. På bred skärm öppnas en ruta
 * vid knappen, utan dämpning, så att listan bakom syns medan urvalet ändras.
 * Båda formerna har samma rubrikrad, scrollyta och fasta knapprad som andra
 * lager, samma fokus vid öppning och stängning, och Esc stänger.
 *
 *   <ContextPanel open={open} onOpenChange={setOpen}>
 *     <ContextPanelTrigger asChild><Button>Filter</Button></ContextPanelTrigger>
 *     <ContextPanelContent>
 *       <ContextPanelHeader>
 *         <ContextPanelTitle>…</ContextPanelTitle>
 *       </ContextPanelHeader>
 *       <ContextPanelBody>…</ContextPanelBody>
 *       <ContextPanelFooter>…</ContextPanelFooter>
 *     </ContextPanelContent>
 *   </ContextPanel>
 *
 * Öppnas ytan utan egen knapp, till exempel från en meny, märks det element
 * som ytan ska stå vid med `ContextPanelAnchor`.
 */

/** Från den här bredden står ytan vid knappen. Samma gräns som kartan i Matställen. */
const WIDE_QUERY = "(min-width: 1024px)";

function useWide() {
  const [wide, setWide] = React.useState(false);
  React.useLayoutEffect(() => {
    const media = window.matchMedia(WIDE_QUERY);
    const update = () => setWide(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return wide;
}

interface PanelContext {
  wide: boolean;
  titleId: string;
  descriptionId: string;
}

const ContextPanelContext = React.createContext<PanelContext | null>(null);

function usePanel(name: string) {
  const context = React.useContext(ContextPanelContext);
  if (!context) throw new Error(`${name} måste ligga i ContextPanel.`);
  return context;
}

function ContextPanel({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const wide = useWide();
  const id = React.useId();
  const value = React.useMemo(
    () => ({ wide, titleId: `${id}-rubrik`, descriptionId: `${id}-beskrivning` }),
    [wide, id],
  );
  return (
    <ContextPanelContext.Provider value={value}>
      {wide ? (
        <PopoverPrimitive.Root modal open={open} onOpenChange={onOpenChange}>
          {children}
        </PopoverPrimitive.Root>
      ) : (
        <Sheet open={open} onOpenChange={onOpenChange}>
          {children}
        </Sheet>
      )}
    </ContextPanelContext.Provider>
  );
}

const ContextPanelTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<typeof SheetTrigger>
>((props, ref) => {
  const { wide } = usePanel("ContextPanelTrigger");
  return wide ? (
    <PopoverPrimitive.Trigger ref={ref} {...props} />
  ) : (
    <SheetTrigger ref={ref} {...props} />
  );
});
ContextPanelTrigger.displayName = "ContextPanelTrigger";

/** Elementet som ytan står vid på bred skärm, när den saknar egen knapp. */
function ContextPanelAnchor({ children }: { children: React.ReactElement }) {
  const { wide } = usePanel("ContextPanelAnchor");
  return wide ? <PopoverPrimitive.Anchor asChild>{children}</PopoverPrimitive.Anchor> : children;
}

type ContentProps = React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>;

const ContextPanelContent = React.forwardRef<HTMLDivElement, ContentProps>(
  ({ className, children, align = "end", ...props }, ref) => {
    const { wide, titleId, descriptionId } = usePanel("ContextPanelContent");
    if (!wide) {
      const { side: _side, sideOffset: _offset, alignOffset: _alignOffset, ...sheetProps } = props;
      return (
        <SheetContent
          ref={ref}
          side="bottom"
          className={cn("sm:mx-auto sm:max-w-lg", className)}
          {...sheetProps}
        >
          {children}
        </SheetContent>
      );
    }
    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={ref}
          align={align}
          sideOffset={8}
          collisionPadding={16}
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          className={cn(
            "z-50 flex w-[min(28rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-border/70 bg-background text-foreground shadow-xl outline-none",
            // Rubrik och knapprad står kvar, bara mitten scrollar, även vid låg höjd.
            "max-h-[min(var(--radix-popover-content-available-height),85dvh)]",
            "origin-(--radix-popover-content-transform-origin) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
            className,
          )}
          {...withLayerFocusReturn(withLayerStartFocus(props))}
        >
          <LayerCloseProvider
            close={
              <PopoverPrimitive.Close className={layerCloseButtonClass}>
                <X className="h-5 w-5" aria-hidden />
                <span className="sr-only">Stäng</span>
              </PopoverPrimitive.Close>
            }
          >
            {(fallbackClose) => (
              <>
                {children}
                {fallbackClose ? (
                  <div className="absolute top-2 right-2 z-10">{fallbackClose}</div>
                ) : null}
              </>
            )}
          </LayerCloseProvider>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    );
  },
);
ContextPanelContent.displayName = "ContextPanelContent";

const ContextPanelHeader = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<typeof LayerHeader>
>((props, ref) => {
  const { wide } = usePanel("ContextPanelHeader");
  return wide ? <LayerHeader ref={ref} {...props} /> : <SheetHeader ref={ref} {...props} />;
});
ContextPanelHeader.displayName = "ContextPanelHeader";

const ContextPanelTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => {
  const { wide, titleId } = usePanel("ContextPanelTitle");
  if (!wide) return <SheetTitle ref={ref} className={className} {...props} />;
  return (
    <h2
      ref={ref}
      id={titleId}
      tabIndex={-1}
      data-layer-title=""
      className={cn(layerTitleClass, className)}
      {...props}
    />
  );
});
ContextPanelTitle.displayName = "ContextPanelTitle";

const ContextPanelDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => {
  const { wide, descriptionId } = usePanel("ContextPanelDescription");
  if (!wide) {
    return <SheetDescription ref={ref} className={className} {...props} />;
  }
  return (
    <p
      ref={ref}
      id={descriptionId}
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
});
ContextPanelDescription.displayName = "ContextPanelDescription";

const ContextPanelBody = LayerBody;
const ContextPanelFooter = LayerFooter;

export {
  ContextPanel,
  ContextPanelAnchor,
  ContextPanelBody,
  ContextPanelContent,
  ContextPanelDescription,
  ContextPanelFooter,
  ContextPanelHeader,
  ContextPanelTitle,
  ContextPanelTrigger,
};
