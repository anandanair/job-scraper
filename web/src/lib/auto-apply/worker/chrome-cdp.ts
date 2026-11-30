import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { chromium, Browser, BrowserContext, Page } from "playwright-core";
import { TabBinding } from "@/types";

export interface DetectedChromiumBrowser {
  slug: string;
  displayName: string;
  executablePath: string;
}

const DEFAULT_CDP_PORT = Number(process.env.JOBTRACK_CDP_PORT || "9222");

function getBrowserCandidates(): Array<{ slug: string; displayName: string; paths: string[] }> {
  const platform = process.platform;
  if (platform === "win32") {
    const pf = process.env.PROGRAMFILES || "C:\\Program Files";
    const pf86 = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return [
      {
        slug: "chrome",
        displayName: "Google Chrome",
        paths: [
          path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
          path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
          path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
        ],
      },
      {
        slug: "edge",
        displayName: "Microsoft Edge",
        paths: [
          path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
          path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
          path.join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"),
        ],
      },
      {
        slug: "brave",
        displayName: "Brave Browser",
        paths: [
          path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
          path.join(pf86, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
          path.join(localAppData, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
        ],
      },
      {
        slug: "vivaldi",
        displayName: "Vivaldi",
        paths: [path.join(localAppData, "Vivaldi", "Application", "vivaldi.exe")],
      },
      {
        slug: "chromium",
        displayName: "Chromium",
        paths: [path.join(localAppData, "Chromium", "Application", "chrome.exe")],
      },
    ];
  }

  if (platform === "darwin") {
    return [
      {
        slug: "chrome",
        displayName: "Google Chrome",
        paths: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
      },
      {
        slug: "edge",
        displayName: "Microsoft Edge",
        paths: ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
      },
      {
        slug: "brave",
        displayName: "Brave Browser",
        paths: ["/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"],
      },
      {
        slug: "arc",
        displayName: "Arc Browser",
        paths: ["/Applications/Arc.app/Contents/MacOS/Arc"],
      },
      {
        slug: "chromium",
        displayName: "Chromium",
        paths: ["/Applications/Chromium.app/Contents/MacOS/Chromium"],
      },
    ];
  }

  return [
    {
      slug: "chrome",
      displayName: "Google Chrome",
      paths: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"],
    },
    {
      slug: "edge",
      displayName: "Microsoft Edge",
      paths: ["/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable"],
    },
    {
      slug: "brave",
      displayName: "Brave Browser",
      paths: ["/usr/bin/brave-browser", "/usr/bin/brave"],
    },
    {
      slug: "chromium",
      displayName: "Chromium",
      paths: ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"],
    },
  ];
}

function inferBrowserSlugFromPath(execPath: string): { slug: string; displayName: string } {
  const lower = execPath.toLowerCase();
  if (lower.includes("msedge") || lower.includes("microsoft edge")) {
    return { slug: "edge", displayName: "Microsoft Edge" };
  }
  if (lower.includes("brave")) {
    return { slug: "brave", displayName: "Brave Browser" };
  }
  if (lower.includes("vivaldi")) {
    return { slug: "vivaldi", displayName: "Vivaldi" };
  }
  if (lower.includes("arc")) {
    return { slug: "arc", displayName: "Arc Browser" };
  }
  if (lower.includes("chromium")) {
    return { slug: "chromium", displayName: "Chromium" };
  }
  return { slug: "chrome", displayName: "Google Chrome" };
}

/**
 * Discovers any installed Chromium-based desktop browser (Chrome, Edge, Brave, Vivaldi, or Chromium).
 */
export function detectInstalledChromiumBrowser(): DetectedChromiumBrowser {
  const envOverride = (
    process.env.JOBTRACK_BROWSER_PATH ||
    process.env.JOBTRACK_CHROME_PATH ||
    ""
  ).trim();

  if (envOverride) {
    if (!fs.existsSync(envOverride)) {
      throw new Error(
        `Configured JOBTRACK_BROWSER_PATH does not exist: ${envOverride}`
      );
    }
    const inferred = inferBrowserSlugFromPath(envOverride);
    return {
      slug: inferred.slug,
      displayName: inferred.displayName,
      executablePath: envOverride,
    };
  }

  for (const candidate of getBrowserCandidates()) {
    for (const p of candidate.paths) {
      if (fs.existsSync(p)) {
        return {
          slug: candidate.slug,
          displayName: candidate.displayName,
          executablePath: p,
        };
      }
    }
  }

  throw new Error(
    "No Chromium-based desktop browser (Google Chrome, Microsoft Edge, Brave, or Chromium) was found. Please install Chrome or Edge, or set JOBTRACK_BROWSER_PATH."
  );
}

async function isCdpEndpointAlive(port: number): Promise<string | null> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.Browser === "string" ? data.Browser : "Chromium";
  } catch {
    return null;
  }
}

export async function connectOrLaunchChromiumCdp(port = DEFAULT_CDP_PORT): Promise<{
  browser: Browser;
  context: BrowserContext;
  page: Page;
  browserInfo: { name: string; executablePath: string | null; profileDir: string };
}> {
  let aliveBanner = await isCdpEndpointAlive(port);
  let browserName = "Chromium CDP";
  let executablePath: string | null = null;
  let profileDir = path.join(os.homedir(), ".jobtrack", "browser-profiles", "chrome");

  if (!aliveBanner) {
    const detected = detectInstalledChromiumBrowser();
    browserName = detected.displayName;
    executablePath = detected.executablePath;
    profileDir = path.join(os.homedir(), ".jobtrack", "browser-profiles", detected.slug);
    fs.mkdirSync(profileDir, { recursive: true });

    console.log(
      `[AutoApply:CDP] Launching ${detected.displayName} (${detected.executablePath}) with profile ${profileDir} on 127.0.0.1:${port}...`
    );

    const child = spawn(
      detected.executablePath,
      [
        `--remote-debugging-port=${port}`,
        "--remote-debugging-address=127.0.0.1",
        `--user-data-dir=${profileDir}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-blink-features=AutomationControlled",
      ],
      {
        detached: true,
        stdio: "ignore",
      }
    );
    child.unref();

    const deadline = Date.now() + 18000;
    while (Date.now() < deadline) {
      aliveBanner = await isCdpEndpointAlive(port);
      if (aliveBanner) break;
      await new Promise((r) => setTimeout(r, 400));
    }

    if (!aliveBanner) {
      throw new Error(
        `Timed out waiting for ${detected.displayName} remote debugging port 127.0.0.1:${port}. If another instance using the same profile is hung, close it and retry.`
      );
    }
  } else {
    browserName = aliveBanner;
    console.log(`[AutoApply:CDP] Attached to existing browser on 127.0.0.1:${port} (${aliveBanner}).`);
  }

  // Always connect to 127.0.0.1 (never localhost) to avoid Windows IPv6 ::1 resolution issues
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0] || (await browser.newContext({ viewport: null }));
  const page = await context.newPage();

  return {
    browser,
    context,
    page,
    browserInfo: {
      name: browserName,
      executablePath,
      profileDir,
    },
  };
}

export function buildTabBinding(params: {
  browserName: string;
  browserPath?: string | null;
  profileDir: string;
  targetUrl: string;
  currentPageUrl?: string | null;
}): TabBinding {
  let expectedHost = "";
  try {
    expectedHost = new URL(params.targetUrl).hostname.toLowerCase();
  } catch {}
  return {
    browserName: params.browserName,
    browserPath: params.browserPath ?? null,
    profileDir: params.profileDir,
    targetUrl: params.targetUrl,
    expectedHost,
    pageUrl: params.currentPageUrl ?? params.targetUrl,
    boundAt: new Date().toISOString(),
  };
}

function rootAtsDomain(host: string): string {
  const parts = host.toLowerCase().split(".").filter(Boolean);
  return parts.length >= 2 ? parts.slice(-2).join(".") : host.toLowerCase();
}

export function assertSameTab(page: Page, binding: TabBinding | null | undefined): {
  ok: boolean;
  reason?: string;
} {
  if (!page || page.isClosed()) {
    return { ok: false, reason: "The target browser tab was closed." };
  }
  if (!binding?.expectedHost) return { ok: true };

  try {
    const currentHost = new URL(page.url()).hostname.toLowerCase();
    const expectedRoot = rootAtsDomain(binding.expectedHost);
    const currentRoot = rootAtsDomain(currentHost);
    if (
      currentHost === binding.expectedHost ||
      currentRoot === expectedRoot ||
      // Allow LinkedIn -> External ATS handoff or SSO login hops that land back on ATS
      currentHost.includes("greenhouse.io") ||
      currentHost.includes("lever.co") ||
      currentHost.includes("ashbyhq.com")
    ) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: `Tab drifted to "${currentHost}" (expected "${binding.expectedHost}"). Focus the application tab and retry.`,
    };
  } catch {
    return { ok: true };
  }
}
