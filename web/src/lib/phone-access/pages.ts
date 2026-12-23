/**
 * Self-contained HTML pages served directly by the Phone Gateway before a device is paired.
 * Zero Next.js assets, zero external URLs, zero database calls.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function shell(title: string, body: string, script = ""): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${escapeHtml(title)} · Shortlisted</title>
  <style>
    :root {
      --bg: #f6f8f7;
      --card: #ffffff;
      --fg: #14211b;
      --muted: #5a6c64;
      --border: #dfe7e3;
      --accent: #0f766e;
      --accent-soft: #e6f4f1;
      --danger: #b91c1c;
      --danger-soft: #fef2f2;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0f1613;
        --card: #17211d;
        --fg: #edf3f0;
        --muted: #9eb0a7;
        --border: #26352e;
        --accent: #2dd4bf;
        --accent-soft: #132d29;
        --danger: #f87171;
        --danger-soft: #311515;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .card {
      width: 100%;
      max-width: 400px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.06);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 52px;
      height: 52px;
      border-radius: 16px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 24px;
      margin-bottom: 16px;
    }
    .badge.danger {
      background: var(--danger-soft);
      color: var(--danger);
    }
    h1 {
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    p {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      color: var(--muted);
    }
    .hint {
      margin-top: 16px;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 13px;
      color: var(--muted);
    }
    .spinner {
      width: 24px;
      height: 24px;
      border: 3px solid var(--border);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: spin 0.9s linear infinite;
      margin: 0 auto 16px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .hidden { display: none; }
    strong { color: var(--fg); }
  </style>
</head>
<body>
  <main class="card">${body}</main>
  ${script ? `<script>${script}</script>` : ""}
</body>
</html>`;
}

/**
 * The page a scanned QR code opens. Loading it changes nothing: its script claims the code with a
 * POST, so link previews in chat apps can't use up a single-use code.
 */
export function renderPairingPage(): string {
  return shell(
    "Connect this phone",
    `
      <noscript><p>Turn on JavaScript in this browser to connect your phone.</p></noscript>
      <div id="state-connecting">
        <div class="spinner" aria-hidden="true"></div>
        <h1>Connecting...</h1>
      </div>
      <div id="state-waiting" class="hidden">
        <div class="spinner" aria-hidden="true"></div>
        <h1>Approve this phone on your computer</h1>
        <p>Click <strong>Allow</strong> on Shortlisted to connect this phone.</p>
        <div class="hint">Keep this tab open. Shortlisted opens here as soon as you allow it.</div>
      </div>
      <div id="state-error" class="hidden">
        <div class="badge danger" aria-hidden="true">!</div>
        <h1>Couldn&apos;t pair this phone</h1>
        <p id="error-text"></p>
        <div class="hint">Open <strong>Settings &rarr; Phone Access</strong> on your computer and scan a new QR code.</div>
      </div>
    `,
    `
      (function () {
        function show(id) {
          ["state-connecting", "state-waiting", "state-error"].forEach(function (k) {
            document.getElementById(k).classList.toggle("hidden", k !== id);
          });
        }
        function fail(message) {
          document.getElementById("error-text").textContent = message;
          show("state-error");
        }
        function poll() {
          fetch("/__shortlisted_pair/status", { credentials: "same-origin", cache: "no-store" })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (data.status === "approved") { window.location.replace("/"); return; }
              if (data.status === "denied") { fail("This request was declined on your computer."); return; }
              if (data.status === "expired") { fail("This request timed out."); return; }
              setTimeout(poll, 1500);
            })
            .catch(function () { setTimeout(poll, 2500); });
        }
        var code = new URLSearchParams(window.location.search).get("code") || "";
        fetch("/__shortlisted_pair/claim?code=" + encodeURIComponent(code), {
          method: "POST", credentials: "same-origin", cache: "no-store"
        })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (data.status === "paired") { window.location.replace("/"); return; }
            if (data.status === "pending") { show("state-waiting"); setTimeout(poll, 1000); return; }
            fail(data.error || "Something went wrong.");
          })
          .catch(function () { fail("Couldn't reach your computer. Check your connection and refresh this page."); });
      })();
    `
  );
}

export function renderUnauthorizedPage(): string {
  return shell(
    "Not paired",
    `
      <div class="badge" aria-hidden="true">&#128241;</div>
      <h1>This phone isn&apos;t paired yet</h1>
      <p>For your privacy, Shortlisted only opens on phones you approve from your computer.</p>
      <div class="hint">On your computer, open <strong>Settings &rarr; Phone Access</strong>, click <strong>Pair a phone</strong>, and scan the QR code.</div>
    `
  );
}
