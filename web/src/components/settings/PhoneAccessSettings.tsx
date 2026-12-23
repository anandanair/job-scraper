"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Globe,
  Loader2,
  Pencil,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { DemoLock } from "@/components/demo/DemoLock";
import { AppDialog, AppDialogBody, AppDialogFooter, AppDialogHeader } from "@/components/ui/app-dialog";
import { AppSelect } from "@/components/ui/app-select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { copyToClipboard } from "@/lib/clipboard";
import type {
  PairSessionResult,
  PhoneAccessStatus,
  PhoneConnectionMode,
} from "@/lib/phone-access/types";
import {
  SettingsCard,
  SettingsDisclosure,
  SettingsSectionHeader,
} from "./SettingsPrimitives";

const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:pointer-events-none cursor-pointer";
const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 disabled:pointer-events-none cursor-pointer";
const dangerButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-danger-border bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-soft-foreground transition-colors hover:bg-danger/15 disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

const VIA_LABEL: Record<PhoneConnectionMode, string> = {
  wifi: "Home Wi-Fi",
  anywhere: "Anywhere link",
  tailscale: "Tailscale",
};

function formatRelativeTime(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return "Just now";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatCountdown(expiresIso: string, nowMs: number): string {
  const left = Math.max(0, Math.floor((Date.parse(expiresIso) - nowMs) / 1000));
  const m = Math.floor(left / 60);
  const s = left % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Settings -> Phone Access: Wi-Fi QR pairing, Anywhere tunnel, and Tailscale helper. */
export function PhoneAccessSettings() {
  const confirm = useConfirm();

  const [status, setStatus] = useState<PhoneAccessStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [phoneBlocked, setPhoneBlocked] = useState(false);

  const [wifiBusy, setWifiBusy] = useState(false);
  const [anywhereBusy, setAnywhereBusy] = useState(false);
  const [pairBusy, setPairBusy] = useState(false);
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [tailscaleBusy, setTailscaleBusy] = useState(false);

  const [pairModal, setPairModal] = useState<PairSessionResult | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pendingNames, setPendingNames] = useState<Record<string, string>>({});
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [tailscaleInput, setTailscaleInput] = useState("");

  const prevDevicesCountRef = useRef<number | null>(null);
  const tailscalePrefilledRef = useRef(false);
  const autoPairModeRef = useRef<PhoneConnectionMode | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/phone-access/status", { cache: "no-store" });
      if (res.status === 403) {
        setPhoneBlocked(true);
        setLoading(false);
        return;
      }
      if (res.status === 404) {
        setStatus({
          supported: false,
          activeAppPort: 3000,
          wifi: { enabled: false, running: false, port: 3456, selectedIp: null, url: null, error: null },
          interfaces: [],
          anywhere: { phase: "off", url: null, progress: null, message: null, error: null, binaryInstalled: false, binaryPath: null },
          tailscale: { installed: false, running: false, dnsName: null, trustedHost: null, serveCommand: "", listening: false, error: null },
          devices: [],
          pendingRequests: [],
        });
        setLoading(false);
        return;
      }
      const data = (await res.json()) as PhoneAccessStatus & { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't load Phone Access status.");
      setStatus(data);
      setError(null);
      // Prefill once, so clearing the box isn't undone by the next refresh.
      const knownHost = data.tailscale.trustedHost || data.tailscale.dnsName;
      if (knownHost && !tailscalePrefilledRef.current) {
        tailscalePrefilledRef.current = true;
        setTailscaleInput((prev) => prev || knownHost);
      }

      // If a new phone was just approved while the QR dialog is open, close it nicely.
      if (
        prevDevicesCountRef.current !== null &&
        data.devices.length > prevDevicesCountRef.current
      ) {
        setPairModal(null);
      }
      prevDevicesCountRef.current = data.devices.length;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load Phone Access status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // Poll faster while pairing modal is open or Anywhere mode is downloading/starting.
  useEffect(() => {
    if (!status?.supported || phoneBlocked) return;
    const isBusy =
      Boolean(pairModal) ||
      status.anywhere.phase === "downloading" ||
      status.anywhere.phase === "starting" ||
      status.anywhere.phase === "verifying" ||
      status.pendingRequests.length > 0;
    const interval = isBusy ? 1500 : 4000;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void loadStatus();
    }, interval);
    return () => clearInterval(timer);
  }, [status?.supported, status?.anywhere.phase, status?.pendingRequests.length, pairModal, phoneBlocked, loadStatus]);

  useEffect(() => {
    if (!pairModal) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pairModal]);

  const handleRecheckAnywhere = async () => {
    setAnywhereBusy(true);
    autoPairModeRef.current = "anywhere";
    try {
      const res = await fetch("/api/phone-access/anywhere", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "recheck" }),
      });
      const data = (await res.json()) as PhoneAccessStatus & { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't check the link right now.");
      setStatus(data);
    } catch (err) {
      autoPairModeRef.current = null;
      toast.error(err instanceof Error ? err.message : "Couldn't check the link right now.");
    } finally {
      setAnywhereBusy(false);
    }
  };

  const handleStartPair = useCallback(async (mode: PhoneConnectionMode) => {
    setPairBusy(true);
    try {
      const res = await fetch("/api/phone-access/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = (await res.json()) as PairSessionResult & { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't create a pairing code.");
      setNowMs(Date.now());
      setPairModal(data);
      void loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create a pairing code.");
    } finally {
      setPairBusy(false);
    }
  }, [loadStatus]);

  // Auto-open QR dialog once Anywhere mode is verified reachable after the user clicked Turn on.
  useEffect(() => {
    if (autoPairModeRef.current !== "anywhere") return;
    if (status?.anywhere.phase === "ready" && status.anywhere.url) {
      autoPairModeRef.current = null;
      if (status.anywhere.reachable !== false) {
        void handleStartPair("anywhere");
      }
    } else if (status?.anywhere.phase === "error" || status?.anywhere.phase === "off") {
      autoPairModeRef.current = null;
    }
  }, [status?.anywhere.phase, status?.anywhere.url, status?.anywhere.reachable, handleStartPair]);

  const handleToggleWifi = async (enabled: boolean, preferredIp?: string | null) => {
    setWifiBusy(true);
    try {
      const res = await fetch("/api/phone-access/wifi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, preferredIp }),
      });
      const data = (await res.json()) as PhoneAccessStatus & { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't update Wi-Fi access.");
      setStatus(data);
      toast.success(enabled ? "Wi-Fi access is on" : "Wi-Fi access is off");
      // Only auto-open the QR code on a fresh turn-on (not when just switching network adapters).
      if (enabled && preferredIp === undefined && data.wifi.running && data.wifi.url) {
        await handleStartPair("wifi");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update Wi-Fi access.");
    } finally {
      setWifiBusy(false);
    }
  };

  const handleToggleAnywhere = async (enabled: boolean) => {
    setAnywhereBusy(true);
    autoPairModeRef.current = enabled ? "anywhere" : null;
    try {
      const res = await fetch("/api/phone-access/anywhere", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = (await res.json()) as PhoneAccessStatus & { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't update Anywhere mode.");
      setStatus(data);
      if (!enabled) {
        toast.success("Anywhere link closed");
      }
    } catch (err) {
      autoPairModeRef.current = null;
      toast.error(err instanceof Error ? err.message : "Couldn't update Anywhere mode.");
    } finally {
      setAnywhereBusy(false);
    }
  };

  const handlePairDecision = async (id: string, action: "approve" | "deny") => {
    setRequestBusyId(id);
    try {
      const customName = pendingNames[id]?.trim();
      const res = await fetch(`/api/phone-access/requests/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, name: action === "approve" ? customName : undefined }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't update request.");
      toast.success(action === "approve" ? "Phone connected" : "Request declined");
      if (action === "approve") setPairModal(null);
      await loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update request.");
    } finally {
      setRequestBusyId(null);
    }
  };

  const handleRenameDevice = async (id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    try {
      const res = await fetch(`/api/phone-access/devices/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't rename phone.");
      setEditingDeviceId(null);
      toast.success("Phone renamed");
      await loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't rename phone.");
    }
  };

  const handleRevokeDevice = async (id: string, name: string) => {
    const ok = await confirm({
      title: `Remove ${name}?`,
      description: "This phone will be signed out right away. You can pair it again anytime with a new QR code.",
      tone: "warning",
      confirmLabel: "Remove phone",
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/phone-access/devices/${id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't remove phone.");
      toast.success(`${name} removed`);
      await loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove phone.");
    }
  };

  const handleSaveTailscaleHost = async (host: string | null) => {
    setTailscaleBusy(true);
    try {
      const res = await fetch("/api/phone-access/tailscale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ host }),
      });
      const data = (await res.json()) as PhoneAccessStatus & { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't save Tailscale host.");
      setStatus(data);
      toast.success(host ? "Tailscale address saved" : "Tailscale address removed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save Tailscale host.");
    } finally {
      setTailscaleBusy(false);
    }
  };

  const handleCopy = async (value: string, label: string) => {
    const ok = await copyToClipboard(value);
    if (ok) toast.success(`${label} copied`);
    else toast.error("Couldn't copy automatically. Select the text to copy it.");
  };

  const interfaceOptions = useMemo(
    () =>
      (status?.interfaces ?? []).map((iface) => ({
        value: iface.address,
        label: `${iface.address} (${iface.name})`,
        description: iface.recommended
          ? "Recommended"
          : iface.virtual
            ? "Virtual or VPN adapter"
            : undefined,
      })),
    [status?.interfaces]
  );

  if (loading) {
    return (
      <div className="space-y-5">
        <SettingsSectionHeader
          title="Phone Access"
          description="Use Shortlisted from your phone while this computer is on."
        />
        <SettingsCard className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" />
          Loading phone settings...
        </SettingsCard>
      </div>
    );
  }

  if (phoneBlocked) {
    return (
      <div className="space-y-5">
        <SettingsSectionHeader
          title="Phone Access"
          description="Manage which phones can open Shortlisted."
        />
        <SettingsCard className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
            <ShieldCheck className="size-4" />
          </span>
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-foreground">Manage this on your computer</p>
            <p className="text-muted-foreground">
              For your safety, pairing new phones, removing devices, and changing access modes can only be done on your computer.
            </p>
          </div>
        </SettingsCard>
      </div>
    );
  }

  if (!status?.supported) {
    return (
      <div className="space-y-5">
        <SettingsSectionHeader
          title="Phone Access"
          description="Use Shortlisted from your phone while this computer is on."
        />
        <SettingsCard>
          <p className="text-sm text-muted-foreground">
            Phone Access is only available when Shortlisted runs on your own computer. On a cloud deployment, open the site&apos;s web address directly on your phone.
          </p>
        </SettingsCard>
      </div>
    );
  }

  const pairExpired = pairModal ? Date.parse(pairModal.expiresAt) <= nowMs : false;
  const anywhereBusyState =
    status.anywhere.phase === "downloading" ||
    status.anywhere.phase === "starting" ||
    status.anywhere.phase === "verifying";
  const anywhereUnverified =
    status.anywhere.phase === "ready" && status.anywhere.reachable === false;

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title="Phone Access"
        description="Open Shortlisted on your phone by scanning a QR code — no extra apps or accounts needed."
      />

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground">
          {error}
        </div>
      )}

      <DemoLock note="Turn off demo mode to connect a phone to your real Shortlisted.">
        <div className="space-y-5">
          {/* Pending approval requests */}
          {status.pendingRequests.length > 0 && (
            <SettingsCard className="space-y-3 border-primary-border bg-primary-soft/50">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Smartphone className="size-4 text-primary" />
                Waiting for your approval
              </div>
              <div className="space-y-2.5">
                {status.pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{req.deviceName}</span>
                        <span className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {VIA_LABEL[req.via]}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={pendingNames[req.id] ?? req.deviceName}
                        onChange={(e) =>
                          setPendingNames((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        aria-label="Phone name"
                        placeholder="Name this phone"
                        className="w-full max-w-xs rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring/40"
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={requestBusyId === req.id}
                        onClick={() => handlePairDecision(req.id, "deny")}
                        className={secondaryButton}
                      >
                        <X className="size-3.5" />
                        Deny
                      </button>
                      <button
                        type="button"
                        disabled={requestBusyId === req.id}
                        onClick={() => handlePairDecision(req.id, "approve")}
                        className={primaryButton}
                      >
                        {requestBusyId === req.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Check className="size-3.5" />
                        )}
                        Allow
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </SettingsCard>
          )}

          {/* At home (Wi-Fi) */}
          <SettingsCard className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
                  <Wifi className="size-4" />
                </span>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-foreground">At home (Wi-Fi)</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        status.wifi.running
                          ? "bg-success-soft text-success-soft-foreground border border-success-border"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {status.wifi.running ? "On" : "Off"}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Fastest and most private. Your phone and computer stay on your home Wi-Fi, and nothing leaves your network. Stays on when you restart Shortlisted.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={wifiBusy}
                onClick={() => handleToggleWifi(!status.wifi.running)}
                className={status.wifi.running ? secondaryButton : primaryButton}
              >
                {wifiBusy && <Loader2 className="size-3.5 animate-spin" />}
                {status.wifi.running ? "Turn off" : "Turn on Wi-Fi"}
              </button>
            </div>

            {status.wifi.error && (
              <p className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger-soft-foreground">
                {status.wifi.error}
              </p>
            )}

            {status.wifi.running && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-3.5">
                {status.wifi.url ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-muted-foreground">Wi-Fi address</p>
                      <code className="block truncate text-sm font-semibold text-foreground">
                        {status.wifi.url}
                      </code>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(status.wifi.url!, "Wi-Fi address")}
                        className={secondaryButton}
                      >
                        <Copy className="size-3.5" />
                        Copy
                      </button>
                      <button
                        type="button"
                        disabled={pairBusy}
                        onClick={() => handleStartPair("wifi")}
                        className={primaryButton}
                      >
                        {pairBusy ? <Loader2 className="size-3.5 animate-spin" /> : <QrCode className="size-3.5" />}
                        Pair a phone
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    We couldn&apos;t find a home Wi-Fi address. Make sure your computer is connected to Wi-Fi or Ethernet.
                  </p>
                )}

                {interfaceOptions.length > 1 && (
                  <div className="max-w-sm space-y-1">
                    <p className="text-[11px] font-medium text-muted-foreground">Network adapter</p>
                    <AppSelect
                      size="sm"
                      value={status.wifi.selectedIp || ""}
                      onValueChange={(val) => handleToggleWifi(true, val)}
                      options={interfaceOptions}
                    />
                  </div>
                )}

                <p className="text-[11px] text-muted-foreground">
                  If Windows Firewall asks for permission, allow access on <strong>Private networks</strong>. Your computer must stay awake while you use it from your phone.
                </p>
              </div>
            )}
          </SettingsCard>

          {/* Anywhere (5G / away) */}
          <SettingsCard className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
                  <Globe className="size-4" />
                </span>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Anywhere (5G or away)</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        status.anywhere.phase === "ready" && !anywhereUnverified
                          ? "bg-info-soft text-info-soft-foreground border border-info-border"
                          : anywhereUnverified
                            ? "bg-warning-soft text-warning-soft-foreground border border-warning-border"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {status.anywhere.phase === "ready"
                        ? anywhereUnverified
                          ? "Warming up"
                          : "On"
                        : status.anywhere.phase === "verifying"
                          ? "Checking..."
                          : anywhereBusyState
                            ? "Starting..."
                            : "Off"}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Opens a temporary HTTPS link through Cloudflare so you can reach Shortlisted off home Wi-Fi. Still protected by your pairing approval. Turns off automatically when Shortlisted closes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={anywhereBusy}
                onClick={() =>
                  handleToggleAnywhere(
                    status.anywhere.phase === "off" || status.anywhere.phase === "error"
                  )
                }
                className={
                  status.anywhere.phase === "ready" || anywhereBusyState
                    ? secondaryButton
                    : primaryButton
                }
              >
                {(anywhereBusy || anywhereBusyState) && <Loader2 className="size-3.5 animate-spin" />}
                {status.anywhere.phase === "ready" || anywhereBusyState
                  ? "Close link"
                  : "Turn on Anywhere"}
              </button>
            </div>

            {anywhereBusyState && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">
                    {status.anywhere.message || "Preparing temporary link..."}
                  </span>
                  {typeof status.anywhere.progress === "number" && (
                    <span className="text-muted-foreground">{status.anywhere.progress}%</span>
                  )}
                </div>
                {typeof status.anywhere.progress === "number" && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-200"
                      style={{ width: `${status.anywhere.progress}%` }}
                    />
                  </div>
                )}
                <ol className="space-y-1.5 border-t border-border/70 pt-2.5 text-[11px]">
                  {[
                    {
                      label: "Helper ready",
                      state: status.anywhere.phase === "downloading" ? "active" : "done",
                    },
                    {
                      label: "Open temporary HTTPS link",
                      state:
                        status.anywhere.phase === "downloading"
                          ? "pending"
                          : status.anywhere.phase === "starting"
                            ? "active"
                            : "done",
                    },
                    {
                      label: "Wait until your phone can reach it",
                      state: status.anywhere.phase === "verifying" ? "active" : "pending",
                    },
                  ].map((step) => (
                    <li
                      key={step.label}
                      className={`flex items-center gap-2 ${
                        step.state === "active"
                          ? "font-semibold text-foreground"
                          : step.state === "done"
                            ? "text-success-soft-foreground"
                            : "text-muted-foreground"
                      }`}
                    >
                      {step.state === "done" ? (
                        <Check className="size-3.5 shrink-0 text-success" />
                      ) : step.state === "active" ? (
                        <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
                      ) : (
                        <span className="size-3.5 shrink-0 rounded-full border border-border-strong" />
                      )}
                      <span>{step.label}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {status.anywhere.error && (
              <p className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger-soft-foreground">
                {status.anywhere.error}
              </p>
            )}

            {status.anywhere.phase === "ready" && status.anywhere.url && anywhereUnverified && (
              <div className="space-y-2.5 rounded-xl border border-warning-border bg-warning-soft p-3.5">
                <p className="text-xs font-semibold text-warning-soft-foreground">
                  Your link is created, but it isn&apos;t responding yet.
                </p>
                <p className="text-[11px] text-warning-soft-foreground/90">
                  Fresh Cloudflare links sometimes take a minute to show up on your network. Check again in a moment before scanning so your phone doesn&apos;t cache an error.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={anywhereBusy}
                    onClick={handleRecheckAnywhere}
                    className={primaryButton}
                  >
                    {anywhereBusy && <Loader2 className="size-3.5 animate-spin" />}
                    Check again
                  </button>
                  <button
                    type="button"
                    disabled={pairBusy}
                    onClick={() => handleStartPair("anywhere")}
                    className={secondaryButton}
                  >
                    Show QR anyway
                  </button>
                </div>
              </div>
            )}

            {status.anywhere.phase === "ready" && status.anywhere.url && !anywhereUnverified && (
              <div className="space-y-2.5 rounded-xl border border-border bg-muted/40 p-3.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-muted-foreground">Temporary HTTPS link</p>
                    <code className="block truncate text-sm font-semibold text-foreground">
                      {status.anywhere.url}
                    </code>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(status.anywhere.url!, "Link")}
                      className={secondaryButton}
                    >
                      <Copy className="size-3.5" />
                      Copy
                    </button>
                    <button
                      type="button"
                      disabled={pairBusy}
                      onClick={() => handleStartPair("anywhere")}
                      className={primaryButton}
                    >
                      {pairBusy ? <Loader2 className="size-3.5 animate-spin" /> : <QrCode className="size-3.5" />}
                      Pair a phone
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  This link is temporary. Closing it or restarting Shortlisted removes the phones paired through it, so scan a new QR code next time.
                </p>
              </div>
            )}

            {!status.anywhere.binaryInstalled && status.anywhere.phase === "off" && (
              <p className="text-[11px] text-muted-foreground">
                The first time you turn this on, Shortlisted downloads Cloudflare&apos;s official helper and checks its security fingerprint before running it.
              </p>
            )}
          </SettingsCard>

          {/* Paired phones list */}
          <SettingsCard className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Paired phones</h3>
                <p className="text-xs text-muted-foreground">
                  Phones stay signed in for 30 days after their last visit. Phones on an Anywhere link are removed when it closes. Remove one anytime to lock it out right away.
                </p>
              </div>
            </div>

            {status.devices.length === 0 ? (
              <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-xs text-muted-foreground">
                No phones are paired yet. Turn on Wi-Fi or Anywhere mode above, then click Pair a phone.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {status.devices.map((device) => (
                  <li
                    key={device.id}
                    className="flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-foreground-secondary">
                        <Smartphone className="size-4" />
                      </span>
                      <div className="min-w-0">
                        {editingDeviceId === device.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleRenameDevice(device.id);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              className="w-44 rounded-lg border border-input bg-background px-2 py-1 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring/40"
                            />
                            <button type="submit" className={primaryButton}>
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDeviceId(null)}
                              className={secondaryButton}
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <>
                            <p className="truncate text-sm font-semibold text-foreground">{device.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              Added via {VIA_LABEL[device.via]} · Last seen {formatRelativeTime(device.lastSeenAt)}
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    {editingDeviceId !== device.id && (
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDeviceId(device.id);
                            setEditingName(device.name);
                          }}
                          className={secondaryButton}
                        >
                          <Pencil className="size-3.5" />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeDevice(device.id, device.name)}
                          className={dangerButton}
                        >
                          <Trash2 className="size-3.5" />
                          Remove
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SettingsCard>

          {/* What paired phones can and can't do */}
          <SettingsCard className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <ShieldCheck className="size-4" />
            </span>
            <div className="space-y-1 text-xs text-muted-foreground">
              <p className="text-sm font-semibold text-foreground">What paired phones can do</p>
              <p>
                Triage jobs, review matches, copy screening answers, generate cover letters, download resumes, and update application stages.
              </p>
              <p>
                For safety, phones <strong className="text-foreground">cannot</strong> change AI keys, restore or export backups, move your database, run app updates, or pair and remove devices.
              </p>
            </div>
          </SettingsCard>

          {/* Advanced: Tailscale Serve */}
          <SettingsDisclosure
            label="Advanced: Keep the same link with Tailscale"
            hint={status.tailscale.trustedHost ? "Configured" : "Optional"}
          >
            <div className="space-y-3 text-xs text-muted-foreground">
              <p>
                If you already use Tailscale on your computer and phone, you can keep one permanent private HTTPS address that survives restarts. Save your address below, run this command once, then pair your phone. Phones need your approval here too. Use <code className="rounded bg-muted px-1 py-0.5 text-foreground">tailscale serve</code> (private) — never <code className="rounded bg-muted px-1 py-0.5 text-foreground">tailscale funnel</code> (public internet).
              </p>

              <div className="rounded-xl border border-border bg-card p-3 space-y-2">
                <p className="font-medium text-foreground">
                  {status.tailscale.installed
                    ? status.tailscale.running
                      ? `Tailscale is running${status.tailscale.dnsName ? ` (${status.tailscale.dnsName})` : ""}`
                      : "Tailscale is installed, but not running"
                    : "Tailscale wasn't detected on this computer"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded-lg bg-muted px-2.5 py-1.5 font-mono text-[11px] text-foreground">
                    {status.tailscale.serveCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(status.tailscale.serveCommand, "Command")}
                    className={secondaryButton}
                  >
                    <Copy className="size-3.5" />
                    Copy command
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-foreground">
                  Your Tailscale address
                </label>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={tailscaleInput}
                    onChange={(e) => setTailscaleInput(e.target.value)}
                    placeholder="my-laptop.your-name.ts.net"
                    className="w-full max-w-sm rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring/40"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={tailscaleBusy || !tailscaleInput.trim()}
                      onClick={() => handleSaveTailscaleHost(tailscaleInput.trim())}
                      className={primaryButton}
                    >
                      {tailscaleBusy && <Loader2 className="size-3.5 animate-spin" />}
                      Save address
                    </button>
                    {status.tailscale.trustedHost && (
                      <button
                        type="button"
                        disabled={tailscaleBusy}
                        onClick={() => {
                          setTailscaleInput("");
                          void handleSaveTailscaleHost(null);
                        }}
                        className={secondaryButton}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                {status.tailscale.trustedHost && status.tailscale.listening && (
                  <button
                    type="button"
                    disabled={pairBusy}
                    onClick={() => handleStartPair("tailscale")}
                    className={primaryButton}
                  >
                    {pairBusy ? <Loader2 className="size-3.5 animate-spin" /> : <QrCode className="size-3.5" />}
                    Pair a phone
                  </button>
                )}
                {status.tailscale.trustedHost && status.tailscale.error && (
                  <p className="text-[11px] text-danger">{status.tailscale.error}</p>
                )}
              </div>
            </div>
          </SettingsDisclosure>
        </div>
      </DemoLock>

      {/* QR Pairing Dialog */}
      <AppDialog
        open={Boolean(pairModal)}
        onOpenChange={(open) => {
          if (!open) setPairModal(null);
        }}
        size="sm"
      >
        <AppDialogHeader
          title="Scan with your phone camera"
          description={
            pairModal?.mode === "anywhere"
              ? "Works on Wi-Fi or 5G. You'll approve the phone here after scanning."
              : pairModal?.mode === "tailscale"
                ? "Make sure Tailscale is on and connected on your phone."
                : "Make sure your phone is on the same Wi-Fi network."
          }
          icon={<QrCode className="size-4" />}
          tone="brand"
        />
        <AppDialogBody className="flex flex-col items-center gap-4 text-center">
          {pairModal && (
            <>
              <div
                className="light rounded-2xl border border-border bg-card p-3 shadow-sm"
                dangerouslySetInnerHTML={{ __html: pairModal.qrSvg }}
              />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {pairExpired
                    ? "This code expired"
                    : `Code expires in ${formatCountdown(pairModal.expiresAt, nowMs)}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {pairExpired
                    ? "Generate a fresh QR code to pair your phone."
                    : pairModal.mode === "anywhere"
                      ? "After you scan it, click Allow here. If your phone can't open the link right away, wait ~15 seconds and refresh."
                      : "After you scan it, click Allow when your phone appears here."}
                </p>
              </div>

              {status.pendingRequests.length > 0 && (
                <div className="w-full space-y-2 rounded-xl border border-primary-border bg-primary-soft/60 p-3 text-left">
                  {status.pendingRequests.map((req) => (
                    <div key={req.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {req.deviceName} wants to connect
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={requestBusyId === req.id}
                          onClick={() => handlePairDecision(req.id, "deny")}
                          className={secondaryButton}
                        >
                          Deny
                        </button>
                        <button
                          type="button"
                          disabled={requestBusyId === req.id}
                          onClick={() => handlePairDecision(req.id, "approve")}
                          className={primaryButton}
                        >
                          Allow
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => handleCopy(pairModal.url, "Pairing link")}
                className={secondaryButton}
              >
                <Copy className="size-3.5" />
                Copy pairing link
              </button>
            </>
          )}
        </AppDialogBody>
        <AppDialogFooter>
          {pairModal && (
            <button
              type="button"
              disabled={pairBusy}
              onClick={() => handleStartPair(pairModal.mode)}
              className={secondaryButton}
            >
              New code
            </button>
          )}
          <button
            type="button"
            onClick={() => setPairModal(null)}
            className={primaryButton}
          >
            Done
          </button>
        </AppDialogFooter>
      </AppDialog>
    </div>
  );
}
