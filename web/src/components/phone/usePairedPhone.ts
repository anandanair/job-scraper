"use client";

import { useSyncExternalStore } from "react";
import { isPairedPhoneInBrowser } from "@/lib/phone-access/marker";

// Only changes with a full page load: nothing to subscribe to.
const noSubscribe = () => () => {};

/** Whether the app is open on a paired phone (false on the server and the first render). */
export function usePairedPhone(): boolean {
  return useSyncExternalStore(noSubscribe, isPairedPhoneInBrowser, () => false);
}
