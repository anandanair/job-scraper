"use client";

import { createClient } from "@/utils/supabase/client";
import { readDemoCookieInBrowser } from "@/lib/demo/cookie";

/**
 * Live table changes for the browser, in either database mode:
 * - Supabase: a Realtime `postgres_changes` channel.
 * - Local: polls /api/local/changes (the local change_log) while the tab is visible.
 * Events keep Realtime's shape ({ eventType, new, old }) so handlers work in both modes.
 * Demo mode always polls: the endpoint then answers from the demo workspace, so changes in
 * the user's real data (e.g. a scheduled run) never show up in a demo.
 */

export type LiveTable = "jobs" | "automation_runs";
export type LiveStatus = "connecting" | "live" | "offline";

export interface TableChangeEvent {
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: Record<string, unknown> | null;
  old: Record<string, unknown> | null;
}

export interface SubscribeOptions {
  table: LiveTable;
  /** Only `<column>=eq.<value>` is supported (Realtime and local both). */
  filter?: string;
  /** Realtime channel name (Supabase mode). */
  channelName: string;
  onChange: (event: TableChangeEvent) => void;
  onStatus?: (status: LiveStatus) => void;
  /** Local mode poll interval. */
  pollIntervalMs?: number;
}

/** Starts a subscription; returns the function that stops it. */
export function subscribeToTable(opts: SubscribeOptions): () => void {
  const mode = typeof window !== "undefined" ? window.__SHORTLISTED_RUNTIME__?.dbMode : undefined;
  return mode === "local" || readDemoCookieInBrowser() ? subscribeLocal(opts) : subscribeSupabase(opts);
}

function subscribeSupabase(opts: SubscribeOptions): () => void {
  let supabase: ReturnType<typeof createClient>;
  try {
    supabase = createClient();
  } catch (err) {
    console.warn(`[live updates] ${opts.table}: Supabase client unavailable:`, err);
    opts.onStatus?.("offline");
    return () => {};
  }
  opts.onStatus?.("connecting");
  const channel = supabase
    .channel(opts.channelName)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: opts.table,
        ...(opts.filter ? { filter: opts.filter } : {}),
      },
      (payload) => {
        opts.onChange({
          eventType: payload.eventType,
          new: (payload.new as Record<string, unknown>) ?? null,
          old: (payload.old as Record<string, unknown>) ?? null,
        });
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") opts.onStatus?.("live");
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn(`[live updates] ${opts.table}: ${status}`);
        opts.onStatus?.("offline");
      }
    });
  return () => {
    channel.unsubscribe();
    supabase.removeChannel(channel);
  };
}

interface ChangesResponse {
  cursor: number;
  more: boolean;
  changes: Array<TableChangeEvent & { id: number }>;
}

function subscribeLocal(opts: SubscribeOptions): () => void {
  const interval = opts.pollIntervalMs ?? 3000;
  let stopped = false;
  let cursor: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let lastStatus: LiveStatus | null = null;

  const setStatus = (status: LiveStatus) => {
    if (status === lastStatus) return;
    lastStatus = status;
    opts.onStatus?.(status);
  };

  const schedule = (delay: number) => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    // Hidden tabs stop polling; the visibility listener resumes from the same cursor.
    if (document.visibilityState !== "visible") {
      timer = null;
      return;
    }
    timer = setTimeout(tick, delay);
  };

  const tick = async () => {
    timer = null;
    if (stopped || inFlight) return;
    inFlight = true;
    let more = false;
    try {
      const qs = new URLSearchParams({ table: opts.table });
      if (cursor !== null) qs.set("after", String(cursor));
      if (opts.filter) qs.set("filter", opts.filter);
      const res = await fetch(`/api/local/changes?${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as ChangesResponse;
      if (stopped) return;
      // The first read only fixes the starting point, as a fresh Realtime channel would.
      if (cursor !== null) {
        for (const change of body.changes) {
          opts.onChange({ eventType: change.eventType, new: change.new, old: change.old });
        }
      }
      cursor = body.cursor;
      more = body.more;
      setStatus("live");
    } catch (err) {
      if (!stopped) {
        console.warn(`[live updates] ${opts.table}: poll failed:`, err);
        setStatus("offline");
      }
    } finally {
      inFlight = false;
    }
    schedule(more ? 0 : interval);
  };

  const onVisibility = () => {
    if (document.visibilityState === "visible" && !timer && !inFlight) tick();
  };

  setStatus("connecting");
  document.addEventListener("visibilitychange", onVisibility);
  tick();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
