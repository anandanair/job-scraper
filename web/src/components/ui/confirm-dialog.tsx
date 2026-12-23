"use client";

import * as React from "react";
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DIALOG_TONE_ICON_STYLES,
  type DialogTone,
} from "@/components/ui/app-dialog";

const CONFIRM_BUTTON_STYLES: Record<DialogTone, string> = {
  neutral: "bg-inverse text-inverse-foreground hover:bg-inverse-hover focus-visible:ring-inverse/30",
  brand: "bg-inverse text-inverse-foreground hover:bg-inverse-hover focus-visible:ring-primary/30",
  success: "bg-success text-success-foreground hover:bg-success/90 focus-visible:ring-success/30",
  warning: "bg-warning text-warning-foreground hover:bg-warning/90 focus-visible:ring-warning/30",
  danger: "bg-danger text-danger-foreground hover:bg-danger/90 focus-visible:ring-danger/30",
};

function defaultToneIcon(tone: DialogTone) {
  switch (tone) {
    case "danger":
      return <Trash2 className="size-5" />;
    case "warning":
      return <AlertTriangle className="size-5" />;
    case "success":
      return <CheckCircle2 className="size-5" />;
    case "brand":
    case "neutral":
    default:
      return <Info className="size-5" />;
  }
}

export interface ConfirmSecondaryAction {
  label: string;
  onClick: () => void | Promise<void>;
  variant?: "default" | "outline" | "danger";
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: string;
  tone?: DialogTone;
  icon?: React.ReactNode;
  confirmLabel?: string;
  confirmIcon?: React.ReactNode;
  cancelLabel?: string;
  isConfirming?: boolean;
  secondaryAction?: ConfirmSecondaryAction;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  children?: React.ReactNode;
}

/**
 * Accessible confirmation dialog built on shadcn AlertDialog primitives.
 * Supports 2-button confirmations and optional 3-button workflows (e.g. Keep editing / Save & close / Discard).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  eyebrow,
  tone = "neutral",
  icon,
  confirmLabel = "Confirm",
  confirmIcon,
  cancelLabel = "Cancel",
  isConfirming = false,
  secondaryAction,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  const handleOpenChange = React.useCallback(
    (
      nextOpen: boolean,
      eventDetails: AlertDialogPrimitive.Root.ChangeEventDetails
    ) => {
      if (!nextOpen && isConfirming) {
        eventDetails.cancel();
        return;
      }
      if (!nextOpen) {
        onCancel?.();
      }
      onOpenChange(nextOpen);
    },
    [isConfirming, onCancel, onOpenChange]
  );

  const handleCancelClick = () => {
    if (isConfirming) return;
    onCancel?.();
    onOpenChange(false);
  };

  const secondaryVariantClass =
    secondaryAction?.variant === "danger"
      ? "border-danger-border bg-danger-soft text-danger-soft-foreground hover:bg-danger/12"
      : secondaryAction?.variant === "default"
        ? "border-transparent bg-inverse text-inverse-foreground hover:bg-inverse-hover"
        : "border-border bg-card text-foreground-secondary hover:bg-muted";

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogPortal>
        <AlertDialogOverlay />
        <AlertDialogPrimitive.Popup
          data-slot="confirm-dialog-content"
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden overscroll-contain bg-card text-foreground shadow-2xl ring-1 ring-border/90 outline-none",
            "inset-x-0 bottom-0 max-h-[90dvh] w-full rounded-t-2xl rounded-b-none max-sm:pb-(--safe-bottom)",
            "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
            "transition-[opacity,transform] duration-150 ease-out data-[starting-style]:opacity-0 data-[starting-style]:translate-y-4 sm:data-[starting-style]:translate-y-0 sm:data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:translate-y-4 sm:data-[ending-style]:translate-y-0 sm:data-[ending-style]:scale-95"
          )}
        >
          <div className="p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                  DIALOG_TONE_ICON_STYLES[tone]
                )}
              >
                {icon ?? defaultToneIcon(tone)}
              </div>
              <div className="min-w-0 flex-1">
                {eyebrow && (
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {eyebrow}
                  </p>
                )}
                <AlertDialogTitle className="text-base font-semibold tracking-tight text-foreground">
                  {title}
                </AlertDialogTitle>
                {description && (
                  <AlertDialogDescription className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </AlertDialogDescription>
                )}
              </div>
            </div>
            {children && <div className="mt-4">{children}</div>}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border/80 bg-muted/80 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            <button
              type="button"
              disabled={isConfirming}
              onClick={handleCancelClick}
              className="inline-flex h-9 max-md:h-11 max-md:text-sm items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer sm:text-sm"
            >
              {cancelLabel}
            </button>

            {secondaryAction && (
              <button
                type="button"
                disabled={isConfirming || secondaryAction.disabled}
                onClick={secondaryAction.onClick}
                className={cn(
                  "inline-flex h-9 max-md:h-11 max-md:text-sm items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer sm:text-sm",
                  secondaryVariantClass
                )}
              >
                {secondaryAction.icon}
                <span>{secondaryAction.label}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isConfirming}
              onClick={onConfirm}
              className={cn(
                "inline-flex h-9 max-md:h-11 max-md:text-sm items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 cursor-pointer sm:text-sm",
                CONFIRM_BUTTON_STYLES[tone]
              )}
            >
              {isConfirming ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                confirmIcon
              )}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </AlertDialogPrimitive.Popup>
      </AlertDialogPortal>
    </AlertDialog>
  );
}

export interface ConfirmOptions {
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: string;
  tone?: DialogTone;
  icon?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmDialogContext = React.createContext<ConfirmFn | null>(null);

interface PendingConfirmRequest {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
}

/**
 * Mounts one global ConfirmDialog instance in `app/layout.tsx` so any client
 * component can call `const ok = await confirm(...)` without per-page modal state.
 */
export function ConfirmDialogProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [request, setRequest] = React.useState<PendingConfirmRequest | null>(
    null
  );
  const requestRef = React.useRef<PendingConfirmRequest | null>(null);

  const confirm = React.useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      if (requestRef.current) {
        requestRef.current.resolve(false);
      }
      const nextRequest: PendingConfirmRequest = { options, resolve };
      requestRef.current = nextRequest;
      setRequest(nextRequest);
    });
  }, []);

  const handleOpenChange = React.useCallback((nextOpen: boolean) => {
    if (!nextOpen && requestRef.current) {
      const current = requestRef.current;
      requestRef.current = null;
      setRequest(null);
      current.resolve(false);
    }
  }, []);

  const handleConfirm = React.useCallback(() => {
    if (!requestRef.current) return;
    const current = requestRef.current;
    requestRef.current = null;
    setRequest(null);
    current.resolve(true);
  }, []);

  return (
    <ConfirmDialogContext.Provider value={confirm}>
      {children}
      {request && (
        <ConfirmDialog
          open={true}
          onOpenChange={handleOpenChange}
          title={request.options.title}
          description={request.options.description}
          eyebrow={request.options.eyebrow}
          tone={request.options.tone ?? "neutral"}
          icon={request.options.icon}
          confirmLabel={request.options.confirmLabel ?? "Confirm"}
          cancelLabel={request.options.cancelLabel ?? "Cancel"}
          onConfirm={handleConfirm}
        />
      )}
    </ConfirmDialogContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = React.useContext(ConfirmDialogContext);
  if (!ctx) {
    return async () => {
      console.error("useConfirm must be used within ConfirmDialogProvider.");
      return false;
    };
  }
  return ctx;
}
