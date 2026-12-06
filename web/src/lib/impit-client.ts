/**
 * Lazy, resilient browser HTTP client wrapper around `impit`.
 *
 * Defers loading `impit` native bindings until the first actual HTTP request
 * so Next.js production builds (`next build`) never fail during page-data
 * collection if native bindings are missing or blocked. If `impit` cannot load
 * at runtime (e.g. blocked by Windows Security or missing Visual C++
 * Redistributable), it logs a one-time warning and falls back to Node's
 * built-in `fetch()`.
 */

export interface BrowserHttpResponse {
  status: number;
  ok: boolean;
  text(): Promise<string>;
  json(): Promise<any>;
}

export interface BrowserHttpRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

export interface BrowserHttpClient {
  fetch(url: string, init?: BrowserHttpRequestInit): Promise<BrowserHttpResponse>;
}

const DEFAULT_FALLBACK_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

let fallbackWarned = false;

/**
 * Creates a lazily initialized HTTP client that prefers `impit` for Chrome TLS
 * impersonation and transparently falls back to `globalThis.fetch` on load failure.
 */
export function createBrowserHttpClient(options?: {
  label?: string;
  onImpitReady?: () => void;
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
        if (!fallbackWarned) {
          fallbackWarned = true;
          const label = options?.label || "HttpClient";
          const reason = err?.message?.split("\n").find((l: string) => l.trim()) || String(err);
          console.warn(
            `[${label}] Native impit bindings unavailable (${reason}); falling back to standard fetch().` +
              (process.platform === "win32"
                ? " On Windows, installing Microsoft Visual C++ Redistributable or allowing the native module in Windows Security restores Chrome TLS impersonation."
                : "")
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
