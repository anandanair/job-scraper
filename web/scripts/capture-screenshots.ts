/**
 * Captures the README screenshots, hero GIF and social preview from demo mode.
 *
 *   npm run build          (the script runs the production build)
 *   npm run screenshots    (all of it; or pass any of: shots gif social)
 *
 * Starts the app on a temporary data folder and a free port, turns on demo mode, resets the
 * sample data and captures each page with ?capture=1 (no demo banner). Nothing from your own
 * data folder or database is used. Writes to docs/images/:
 *   <shot>-light.png / <shot>-dark.png   1440Ã—900 at 2Ã— (README <picture> pairs)
 *   demo.gif                             ~25 s tour (Playwright video â†’ ffmpeg palette GIF)
 *   social-preview.png                   1280Ã—640 card for the GitHub repo settings
 *
 * Needs Playwright's Chromium once: npx playwright install chromium
 */
import { spawn, spawnSync, type ChildProcess } from "child_process";
import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import ffmpegPath from "ffmpeg-static";
import { DEMO_COOKIE } from "../src/lib/demo/cookie";
import { buildDemoFixture } from "../src/lib/demo/fixture";

const WEB_DIR = path.resolve(__dirname, "..");
const OUT_DIR = path.resolve(WEB_DIR, "..", "docs", "images");
const VIEWPORT = { width: 1440, height: 900 };
const TIMEZONE = "Asia/Singapore"; // matches the demo fixture
/** The top match (Harborline Pay); its tailored resume page is one of the shots. */
const HERO_JOB_ID = "demo-gh-4417021";

/** Fixture ids are deterministic, so the tailored resume's page can be worked out here. */
function heroResumeRoute(): string {
  const job = buildDemoFixture().jobs.find((j) => j.job_id === HERO_JOB_ID) as { customized_resume_id?: string | null } | undefined;
  if (!job?.customized_resume_id) throw new Error(`The demo job ${HERO_JOB_ID} has no tailored resume.`);
  return `/jobs/${HERO_JOB_ID}/resumes/${job.customized_resume_id}`;
}

type Scheme = "light" | "dark";

interface Shot {
  name: string;
  /** Opens the page and gets it into the state to capture. */
  prepare: (page: Page, base: string) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

async function startServer(dataDir: string, port: number): Promise<ChildProcess> {
  if (!fs.existsSync(path.join(WEB_DIR, ".next", "BUILD_ID"))) {
    throw new Error("No production build found. Run `npm run build` first.");
  }
  const nextBin = path.join(WEB_DIR, "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: WEB_DIR,
    env: {
      ...process.env,
      SHORTLISTED_DATA_DIR: dataDir,
      SHORTLISTED_DB_MODE: "local",
      SHORTLISTED_DB_HOST_IDLE_MS: "15000",
      // Don't touch the user's hourly task or start runs from this throwaway server.
      SHORTLISTED_SKIP_STARTUP_TASKS: "1",
      PORT: String(port),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr?.on("data", (d) => process.stderr.write(`[app] ${d}`));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null) throw new Error(`The app exited with code ${server.exitCode}.`);
    try {
      if ((await fetch(`${base}/api/demo`)).ok) return server;
    } catch {
      // not up yet
    }
    await sleep(1000);
  }
  server.kill();
  throw new Error("The app didn't start within 90 seconds.");
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function demoAction(page: Page, base: string, action: "enable" | "reset" | "disable") {
  const res = await page.request.post(`${base}/api/demo`, { data: { action }, headers: { origin: base } });
  if (!res.ok()) throw new Error(`Demo ${action} failed: ${res.status()} ${await res.text()}`);
}

// ---------------------------------------------------------------------------
// Page helpers
// ---------------------------------------------------------------------------

async function open(page: Page, base: string, route: string) {
  await page.goto(`${base}${route}`, { waitUntil: "networkidle" });
  await settle(page);
}

/** Waits for fonts, images and client data to finish. */
async function settle(page: Page, extraMs = 800) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(extraMs);
}

async function newContext(browser: Browser, scheme: Scheme, extra: Parameters<Browser["newContext"]>[0] = {}) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    colorScheme: scheme,
    timezoneId: TIMEZONE,
    locale: "en-US",
    ...extra,
  });
  return context;
}

/**
 * Each browser context is its own browser session, so it needs the demo cookie (the switch is
 * per browser). The first visit sets the capture flag for the tab (hides the demo banner).
 */
async function startTab(context: BrowserContext, base: string): Promise<Page> {
  await context.addCookies([{ name: DEMO_COOKIE, value: "1", url: base, sameSite: "Lax" }]);
  const page = await context.newPage();
  await page.goto(`${base}/?capture=1`, { waitUntil: "networkidle" });
  return page;
}

// ---------------------------------------------------------------------------
// Shots
// ---------------------------------------------------------------------------

const SHOTS: Shot[] = [
  {
    name: "daily-apply",
    prepare: async (page, base) => open(page, base, "/"),
  },
  {
    name: "apply-kit",
    prepare: async (page, base) => {
      await open(page, base, "/");
      await page.getByRole("button", { name: /^Sprint/ }).first().click();
      await settle(page);
    },
  },
  {
    name: "top-matches",
    prepare: async (page, base) => open(page, base, "/jobs/top-matches"),
  },
  {
    name: "company-intel",
    prepare: async (page, base) => {
      await open(page, base, "/jobs/top-matches");
      await page.getByTitle("About this company").first().click();
      await page.getByRole("dialog").waitFor();
      await settle(page, 1200);
    },
  },
  {
    name: "tailored-resume",
    prepare: async (page, base) => {
      await open(page, base, heroResumeRoute());
      // Editor beside the live PDF preview.
      await page.getByRole("button", { name: /^Edit$/ }).first().click();
      await settle(page, 2000); // PDF preview renders after load
    },
  },
  {
    name: "applied",
    prepare: async (page, base) => {
      await open(page, base, "/jobs/applied");
      await page.getByText("Senior React Engineer").first().click();
      await settle(page);
    },
  },
  {
    name: "analytics",
    prepare: async (page, base) => open(page, base, "/analytics"),
  },
];

async function captureShots(browser: Browser, base: string, only: string[]) {
  const shots = only.length ? SHOTS.filter((s) => only.includes(s.name)) : SHOTS;
  for (const scheme of ["light", "dark"] as const) {
    const context = await newContext(browser, scheme, { reducedMotion: "reduce" });
    const page = await startTab(context, base);
    for (const shot of shots) {
      await shot.prepare(page, base);
      const file = path.join(OUT_DIR, `${shot.name}-${scheme}.png`);
      await page.screenshot({ path: file, animations: "disabled", caret: "hide" });
      console.log(`  ${path.relative(process.cwd(), file)}`);
    }
    await context.close();
  }
}

// ---------------------------------------------------------------------------
// Hero GIF
// ---------------------------------------------------------------------------

async function captureGif(browser: Browser, base: string) {
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-capture-video-"));
  const context = await browser.newContext({
    viewport: VIEWPORT,
    colorScheme: "light",
    timezoneId: TIMEZONE,
    locale: "en-US",
    recordVideo: { dir: videoDir, size: VIEWPORT },
  });
  const page = await startTab(context, base);
  const pause = (ms: number) => page.waitForTimeout(ms);

  // 1. Daily Apply: triage today's matches, then the sprint with the Apply Kit.
  await open(page, base, "/");
  await pause(2200);
  await page.getByRole("button", { name: /^Sprint/ }).first().click();
  await settle(page);
  await pause(2500);

  // 2. Top Matches: scores, skill gaps and steps to apply; then the company.
  await open(page, base, "/jobs/top-matches");
  await pause(2000);
  const second = page.locator("main").getByText("Staff Frontend Engineer, Editor").first();
  if (await second.count()) {
    await second.click();
    await settle(page);
    await pause(1800);
  }
  await page.getByTitle("About this company").first().click();
  await page.getByRole("dialog").waitFor();
  await settle(page);
  await pause(1200);
  await page.getByRole("dialog").evaluate((el) => {
    const scroller = [el, ...el.querySelectorAll("*")].find(
      (n) => n.scrollHeight > n.clientHeight + 40 && getComputedStyle(n).overflowY !== "visible",
    );
    scroller?.scrollBy({ top: 420, behavior: "smooth" });
  });
  await pause(2200);
  await page.keyboard.press("Escape");
  await pause(500);

  // 3. Tailored resume with the live PDF preview.
  await open(page, base, heroResumeRoute());
  await pause(3000);

  // 4. Applied tracker and analytics.
  await open(page, base, "/jobs/applied");
  await page.getByText("Senior React Engineer").first().click();
  await pause(2500);
  await open(page, base, "/analytics");
  await pause(2500);

  const video = page.video();
  await context.close(); // flushes the video
  const webm = video ? await video.path() : null;
  if (!webm || !fs.existsSync(webm)) throw new Error("No video was recorded.");

  if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
  const gif = path.join(OUT_DIR, "demo.gif");
  // Skip the first frames (blank tab before the first page paints), 10 fps, 960 px wide,
  // one palette for the whole clip so colors stay stable.
  const filters =
    "fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle";
  const res = spawnSync(ffmpegPath, ["-y", "-ss", "1.2", "-i", webm, "-vf", filters, "-loop", "0", gif], {
    stdio: ["ignore", "ignore", "pipe"],
    encoding: "utf-8",
  });
  if (res.status !== 0) throw new Error(`ffmpeg failed: ${res.stderr?.slice(-800)}`);
  fs.rmSync(videoDir, { recursive: true, force: true });
  const mb = fs.statSync(gif).size / 1024 / 1024;
  console.log(`  ${path.relative(process.cwd(), gif)} (${mb.toFixed(1)} MB)`);
}

// ---------------------------------------------------------------------------
// Social preview
// ---------------------------------------------------------------------------

async function captureSocial(browser: Browser) {
  const shot = path.join(OUT_DIR, "top-matches-dark.png");
  if (!fs.existsSync(shot)) throw new Error("Capture the screenshots first (top-matches-dark.png is missing).");
  const logo = path.join(WEB_DIR, "public", "logo-mark.png");
  const logoTag = fs.existsSync(logo)
    ? `<img class="logo" src="data:image/png;base64,${fs.readFileSync(logo).toString("base64")}" />`
    : "";
  const img = `data:image/png;base64,${fs.readFileSync(shot).toString("base64")}`;
  const html = `<!doctype html><html><head><style>
    * { box-sizing: border-box; margin: 0; }
    body { width: 1280px; height: 640px; overflow: hidden; font-family: "Segoe UI", system-ui, sans-serif;
      background: radial-gradient(circle at 15% 20%, #134e4a 0%, #0b1416 55%); color: #f1f5f4; }
    .copy { position: absolute; left: 72px; top: 0; bottom: 0; width: 470px; display: flex; flex-direction: column; justify-content: center; gap: 22px; }
    .brand { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 700; }
    .logo { width: 48px; height: 48px; }
    h1 { font-size: 50px; line-height: 1.08; font-weight: 800; letter-spacing: -0.02em; }
    p { font-size: 21px; line-height: 1.45; color: #b6c6c2; }
    .tags { display: flex; gap: 10px; flex-wrap: wrap; }
    .tags span { font-size: 15px; padding: 6px 12px; border-radius: 999px; background: rgba(255,255,255,0.08); color: #d9e5e2; }
    .shot { position: absolute; left: 600px; top: 70px; width: 900px; border-radius: 14px; box-shadow: 0 30px 80px rgba(0,0,0,0.55); border: 1px solid rgba(255,255,255,0.12); }
  </style></head><body>
    <div class="copy">
      <div class="brand">${logoTag}Shortlisted</div>
      <h1>Your AI job search agent</h1>
      <p>Finds jobs, scores them against your resume, tailors each application and tracks every step.</p>
      <div class="tags"><span>Desktop app</span><span>Runs on your computer</span><span>Bring your own AI</span></div>
    </div>
    <img class="shot" src="${img}" />
  </body></html>`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: "load" });
  const file = path.join(OUT_DIR, "social-preview.png");
  await page.screenshot({ path: file });
  await page.close();
  console.log(`  ${path.relative(process.cwd(), file)}`);
}

// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  const parts = new Set(args.filter((a) => ["shots", "gif", "social"].includes(a)));
  const onlyShots = args.filter((a) => SHOTS.some((s) => s.name === a));
  if (onlyShots.length) parts.add("shots");
  if (parts.size === 0) ["shots", "gif", "social"].forEach((p) => parts.add(p));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-capture-"));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  console.log(`Starting the app on ${base} (data: ${dataDir})`);
  const server = await startServer(dataDir, port);
  const browser = await chromium.launch();
  try {
    const setup = await browser.newPage();
    await demoAction(setup, base, "enable");
    await demoAction(setup, base, "reset");

    if (parts.has("shots")) {
      console.log("Screenshots:");
      await captureShots(browser, base, onlyShots);
    }
    if (parts.has("gif")) {
      console.log("Hero GIF:");
      await demoAction(setup, base, "reset");
      await captureGif(browser, base);
    }
    if (parts.has("social")) {
      console.log("Social preview:");
      await captureSocial(browser);
    }
    await demoAction(setup, base, "disable"); // stops the demo database
    await setup.close();
  } finally {
    await browser.close();
    server.kill();
    // The database hosts exit on their own after 15 s idle; then the folder can go.
    await sleep(20_000);
    try {
      fs.rmSync(dataDir, { recursive: true, force: true });
    } catch {
      console.log(`Couldn't remove ${dataDir} yet; delete it later if it's still there.`);
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
