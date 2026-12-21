/**
 * Lazy, resilient browser HTTP client wrapper around `impit`.
 *
 * Defers loading `impit` native bindings until the first actual HTTP request
 * so Next.js production builds (`next build`) never fail during page-data
 * collection if native bindings are missing or blocked. If `impit` cannot load
 * at runtime (e.g. blocked by Windows Security or missing Visual C++
 * Redistributable), it logs a one-time warning and falls back to Node's
 * built-in `fetch()` — unless the caller sets `requireImpersonation`, in which
 * case every request throws `ImpersonationUnavailableError` instead (LinkedIn
 * uses this: plain Node TLS with a Chrome user agent gets blocked fast).
 */

export interface BrowserHttpResponse {
  status: number;
  ok: boolean;
  /** Final URL after redirects (when the underlying client reports it). */
  url?: string;
  headers?: { get(name: string): string | null };
  text(): Promise<string>;
  json(): Promise<any>;
}

export interface BrowserHttpRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  /** Request timeout in milliseconds (impit only; ignored by the fetch fallback). */
  timeout?: number;
}

export interface BrowserHttpClient {
  fetch(url: string, init?: BrowserHttpRequestInit): Promise<BrowserHttpResponse>;
}

/** Thrown by a `requireImpersonation` client when impit's native bindings can't load. */
export class ImpersonationUnavailableError extends Error {
  constructor(public readonly reason: string) {
    super(`Browser impersonation (impit) is unavailable: ${reason}`);
    this.name = "ImpersonationUnavailableError";
  }
}

const DEFAULT_FALLBACK_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** How to get impit working again, for logs and warnings. */
export const IMPIT_FIX_HINT =
  process.platform === "win32"
    ? "On Windows, installing the Microsoft Visual C++ Redistributable or allowing the native module in Windows Security restores it."
    : "Reinstalling the app's dependencies usually restores it.";

let fallbackWarned = false;

function loadErrorReason(err: any): string {
  return err?.message?.split("\n").find((l: string) => l.trim()) || String(err);
}

/**
 * Creates a lazily initialized HTTP client that prefers `impit` for Chrome TLS
 * impersonation. On load failure it falls back to `globalThis.fetch`, or with
 * `requireImpersonation` throws `ImpersonationUnavailableError` on every request.
 */
export function createBrowserHttpClient(options?: {
  label?: string;
  onImpitReady?: () => void;
  requireImpersonation?: boolean;
}): BrowserHttpClient {
  let resolvedClient: BrowserHttpClient | null = null;
  let initPromise: Promise<BrowserHttpClient> | null = null;

  const getOrInitClient = async (): Promise<BrowserHttpClient> => {
    if (resolvedClient) return resolvedClient;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      try {
        const mod = await import("impit");
        const impitInstance = new mod.Impit({ browser: "chrome" });
        options?.onImpitReady?.();
        resolvedClient = impitInstance as unknown as BrowserHttpClient;
        return resolvedClient;
      } catch (err: any) {
        const reason = loadErrorReason(err);
        const label = options?.label || "HttpClient";

        if (options?.requireImpersonation) {
          const failingClient: BrowserHttpClient = {
            async fetch() {
              throw new ImpersonationUnavailableError(reason);
            },
          };
          resolvedClient = failingClient;
          return failingClient;
        }

        if (!fallbackWarned) {
          fallbackWarned = true;
          console.warn(
            `[${label}] Native impit bindings unavailable (${reason}); falling back to standard fetch(). ${IMPIT_FIX_HINT}`
          );
        }

        const fallbackClient: BrowserHttpClient = {
          async fetch(url, init) {
            const headers = new Headers(init?.headers);
            if (!headers.has("user-agent")) {
              headers.set("User-Agent", DEFAULT_FALLBACK_UA);
            }
            return globalThis.fetch(url, {
              method: init?.method,
              headers,
              body: init?.body,
              signal: init?.signal,
            });
          },
        };
        resolvedClient = fallbackClient;
        return fallbackClient;
      }
    })();

    return initPromise;
  };

  return {
    async fetch(url: string, init?: BrowserHttpRequestInit): Promise<BrowserHttpResponse> {
      const client = await getOrInitClient();
      return client.fetch(url, init);
    },
  };
}
