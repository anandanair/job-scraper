import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnvCredentials, readEnvKeyFromDisk } from "@/lib/env";

/**
 * The Supabase project a move goes to (or comes from). Keys stay on the server: the connect
 * routes in "move" mode store the target here instead of writing the env files, and the move
 * writes them only after the copy is verified.
 */
export interface SupabaseTarget {
  url: string;
  serviceRoleKey: string;
  anonKey: string | null;
}

const store = globalThis as typeof globalThis & { __shortlistedMoveTarget?: SupabaseTarget | null };

export function setPendingTarget(target: SupabaseTarget): void {
  store.__shortlistedMoveTarget = target;
}

export function getPendingTarget(): SupabaseTarget | null {
  return store.__shortlistedMoveTarget ?? null;
}

export function clearPendingTarget(): void {
  store.__shortlistedMoveTarget = null;
}

/**
 * The Supabase project in the env files: the active one in Supabase mode, or the one used
 * before a move to this computer (its keys are kept for moving back).
 */
export function getEnvSupabaseTarget(): SupabaseTarget | null {
  const { url, serviceKey } = getSupabaseEnvCredentials();
  if (!url || !serviceKey) return null;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || readEnvKeyFromDisk("NEXT_PUBLIC_SUPABASE_ANON_KEY") || null;
  return { url, serviceRoleKey: serviceKey, anonKey };
}

export function targetHost(target: SupabaseTarget): string {
  try {
    return new URL(target.url).host;
  } catch {
    return target.url;
  }
}

export function createTargetClient(target: SupabaseTarget): SupabaseClient {
  return createClient(target.url, target.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
