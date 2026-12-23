import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  approvePairRequest,
  claimPairCode,
  consumeClaimStatus,
  createPairSession,
  denyPairRequest,
  listPendingPairRequests,
  PAIR_CODE_TTL_MS,
  resetPairingStateForTests,
} from "./pairing";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-phone-pair-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  resetPairingStateForTests();
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("phone pairing manager", () => {
  it("enforces single-use QR codes, desktop approval, and one-time token handoff", () => {
    const dir = makeTempDir();
    const { code } = createPairSession("wifi");

    const claimed = claimPairCode(code, "192.168.1.20", "iPhone Safari");
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;

    // Second scan of the same QR code must fail.
    const replay = claimPairCode(code, "192.168.1.21", "Android Chrome");
    expect(replay.ok).toBe(false);

    expect(consumeClaimStatus(claimed.claimToken).status).toBe("pending");
    expect(listPendingPairRequests()).toHaveLength(1);

    const approved = approvePairRequest(claimed.request.id, "Anand's iPhone", dir);
    expect(approved.ok).toBe(true);

    const firstPoll = consumeClaimStatus(claimed.claimToken);
    expect(firstPoll.status).toBe("approved");
    if (firstPoll.status === "approved") {
      expect(firstPoll.deviceToken.length).toBeGreaterThan(20);
    }

    // Second poll cannot retrieve the raw token again.
    expect(consumeClaimStatus(claimed.claimToken).status).toBe("expired");
  });

  it("handles denied and expired codes cleanly", () => {
    const now = Date.now();
    const expired = createPairSession("wifi", now);
    expect(claimPairCode(expired.code, "192.168.1.5", "iPhone", now + PAIR_CODE_TTL_MS + 1).ok).toBe(false);

    const fresh = createPairSession("anywhere", now);
    const claimed = claimPairCode(fresh.code, "192.168.1.6", "Android", now);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(denyPairRequest(claimed.request.id, now)).toBe(true);
    expect(consumeClaimStatus(claimed.claimToken, now).status).toBe("denied");
  });

  it("rate limits excessive claim attempts from the same IP", () => {
    let lastStatus = 0;
    for (let i = 0; i < 12; i++) {
      const res = claimPairCode("bad-code-value-1234567890", "192.168.1.99", "iPhone");
      if (!res.ok) lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
