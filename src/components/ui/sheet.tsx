"use client";

import * as React from "react";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

import { withLayerFocusReturn, withLayerStartFocus } from "./layer-focus-return";
import {
  LayerBody,
  LayerCloseProvider,
  LayerFooter,
  LayerHeader,
  layerCloseButtonClass,
  layerDimClass,
  layerTitleClass,
} from "./layer-parts";

const Sheet = SheetPrimitive.Root;

const SheetTrigger = SheetPrimitive.Trigger;

const SheetClose = SheetPrimitive.Close;

const SheetPortal = SheetPrimitive.Portal;

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    data-layer-dim=""
    className={cn(layerDimClass, className)}
    {...props}
    ref={ref}
  />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const sheetVariants = cva(
  "fixed z-50 flex flex-col overflow-x-hidden overflow-y-auto bg-background text-foreground shadow-xl outline-none transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=open]:animate-in data-[state=closed]:animate-out",
  {
    variants: {
      side: {
        top: "inset-x-0 top-0 max-h-[85dvh] rounded-b-3xl border-b border-border/70 data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
        bottom:
          "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-3xl border-t border-border/70 data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
        left: "inset-y-0 left-0 h-full w-full border-r border-border/70 data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-md",
        right:
          "inset-y-0 right-0 h-full w-full border-l border-border/70 data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-md",
      },
    },
    defaultVariants: {
      side: "right",
    },
  },
);

interface SheetContentProps
  extends
    React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetVariants> {}

const SheetContent = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(({ side = "right", className, children, ...props }, ref) => (
  <SheetPortal>
    <SheetOverlay />
    <SheetPrimitive.Content
      ref={ref}
      data-side={side}
      className={cn(sheetVariants({ side }), "group/sheet", className)}
      {...withLayerFocusReturn(withLayerStartFocus(props))}
    >
      <LayerCloseProvider
        close={
          <SheetPrimitive.Close className={layerCloseButtonClass}>
            <X className="h-5 w-5" aria-hidden />
            <span className="sr-only">Stäng</span>
          </SheetPrimitive.Close>
        }
      >
        {(fallbackClose) => (
          <>
            {children}
            {fallbackClose ? (
              <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-2 z-10">
                {fallbackClose}
              </div>
            ) : null}
          </>
        )}
      </LayerCloseProvider>
    </SheetPrimitive.Content>
  </SheetPortal>
));
SheetContent.displayName = SheetPrimitive.Content.displayName;

/** Sidoarken når skärmens överkant och lämnar plats för statusraden. */
const SheetHeader = React.forwardRef<HTMLDivElement, React.ComponentProps<typeof LayerHeader>>(
  ({ className, ...props }, ref) => (
    <LayerHeader
      ref={ref}
      className={cn(
        "group-data-[side=left]/sheet:pt-[max(0.5rem,env(safe-area-inset-top))] group-data-[side=right]/sheet:pt-[max(0.5rem,env(safe-area-inset-top))]",
        className,
      )}
      {...props}
    />
  ),
);
SheetHeader.displayName = "SheetHeader";

const SheetBody = LayerBody;
const SheetFooter = LayerFooter;

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    tabIndex={-1}
    data-layer-title=""
    className={cn(layerTitleClass, className)}
    {...props}
  />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
