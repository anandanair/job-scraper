"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PhonePairingAlertStatus } from "@/lib/phone-access/types";

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

/**
 * Desktop-only background listener that surfaces a Sonner toast when a phone scans a
 * pairing QR code while the user isn't looking at Settings -> Phone Access.
 */
export function PhonePairingBanner() {
  const pathname = usePathname();
  const router = useRouter();
  const shownIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isLoopbackHost(window.location.hostname)) return;
    if (pathname?.startsWith("/setup")) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (cancelled) return;
      if (document.visibilityState !== "visible") {
        timer = setTimeout(tick, 10_000);
        return;
      }
      let nextDelay = 12_000;
      try {
        const res = await fetch("/api/phone-access/requests", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as PhonePairingAlertStatus;
        nextDelay = data.active ? 3500 : 15_000;

        const pendingIds = new Set(data.pendingRequests.map((r) => r.id));
        for (const id of Array.from(shownIdsRef.current)) {
          if (!pendingIds.has(id)) {
            shownIdsRef.current.delete(id);
            toast.dismiss(`phone-pair-${id}`);
          }
        }

        // Settings -> Phone Access already renders inline approval buttons; other tabs don't.
        const tab = new URLSearchParams(window.location.search).get("tab");
        if (pathname?.startsWith("/settings") && tab === "phone") return;

        for (const req of data.pendingRequests) {
          if (shownIdsRef.current.has(req.id)) continue;
          shownIdsRef.current.add(req.id);
          toast(`${req.deviceName} wants to connect`, {
            id: `phone-pair-${req.id}`,
            duration: 60_000,
            description:
              req.via === "anywhere"
                ? "Scanned your Anywhere pairing link."
                : req.via === "tailscale"
                  ? "Scanned your Tailscale pairing QR code."
                  : "Scanned your Wi-Fi pairing QR code.",
            action: {
              label: "Allow",
              onClick: () => {
                void fetch(`/api/phone-access/requests/${req.id}`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "approve" }),
                }).then((r) => {
                  if (r.ok) toast.success(`${req.deviceName} connected`);
                  else toast.error("That pairing request already expired.");
                });
              },
            },
            cancel: {
              label: "Review",
              onClick: () => {
                router.push("/settings?tab=phone");
              },
            },
          });
        }
      } catch {
        nextDelay = 15_000;
      } finally {
        if (!cancelled) timer = setTimeout(tick, nextDelay);
      }
    };

    timer = setTimeout(tick, 2500);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [pathname, router]);

  return null;
}
