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
  neutral: "bg-slate-900 text-white hover:bg-slate-800 focus-visible:ring-slate-900/30",
  brand: "bg-slate-900 text-white hover:bg-slate-800 focus-visible:ring-indigo-600/30",
  success: "bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-emerald-600/30",
  warning: "bg-amber-600 text-white hover:bg-amber-700 focus-visible:ring-amber-600/30",
  danger: "bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-600/30",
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
      ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
      : secondaryAction?.variant === "default"
        ? "border-transparent bg-slate-900 text-white hover:bg-slate-800"
        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50";

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogPortal>
        <AlertDialogOverlay />
        <AlertDialogPrimitive.Popup
          data-slot="confirm-dialog-content"
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden overscroll-contain bg-white text-slate-900 shadow-2xl ring-1 ring-slate-200/90 outline-none",
            "inset-x-0 bottom-0 max-h-[90dvh] w-full rounded-t-2xl rounded-b-none",
            "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
            "duration-200 data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-4 sm:data-open:slide-in-from-bottom-0 sm:data-open:zoom-in-95",
            "data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-4 sm:data-closed:slide-out-to-bottom-0 sm:data-closed:zoom-out-95"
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
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {eyebrow}
                  </p>
                )}
                <AlertDialogTitle className="text-base font-semibold tracking-tight text-slate-900">
                  {title}
                </AlertDialogTitle>
                {description && (
                  <AlertDialogDescription className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {description}
                  </AlertDialogDescription>
                )}
              </div>
            </div>
            {children && <div className="mt-4">{children}</div>}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-200/80 bg-slate-50/80 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            <button
              type="button"
              disabled={isConfirming}
              onClick={handleCancelClick}
              className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 cursor-pointer sm:text-sm"
            >
              {cancelLabel}
            </button>

            {secondaryAction && (
              <button
                type="button"
                disabled={isConfirming || secondaryAction.disabled}
                onClick={secondaryAction.onClick}
                className={cn(
                  "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 cursor-pointer sm:text-sm",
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
                "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 cursor-pointer sm:text-sm",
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
