import { describe, expect, it, vi } from "vitest";
import { openTestDb } from "@/lib/queue/test-db";
import { applyPassReasonRules, DatabaseUpdateNeededError, saveWithPassReason } from "./pass-reason";

describe("applyPassReasonRules", () => {
  it("accepts known reasons and null, refuses others", () => {
    expect(applyPassReasonRules({ pass_reason: "too_senior" })).toBeNull();
    expect(applyPassReasonRules({ pass_reason: null })).toBeNull();
    expect(applyPassReasonRules({ pass_reason: "boring" })).toBe("Unknown pass reason");
  });

  it("clears the reason when interest changes away from passed", () => {
    const undo: { is_interested: boolean | null; pass_reason?: unknown } = { is_interested: null };
    applyPassReasonRules(undo);
    expect(undo.pass_reason).toBeNull();
    const pass: { is_interested: boolean; pass_reason?: unknown } = { is_interested: false };
    applyPassReasonRules(pass);
    expect(pass).not.toHaveProperty("pass_reason");
  });
});

describe("saveWithPassReason before the database update", () => {
  const missing = new Error("Could not find the 'pass_reason' column of 'jobs' in the schema cache");

  it("saves Keep and Undo without the reason", async () => {
    const save = vi.fn().mockRejectedValueOnce(missing).mockResolvedValueOnce("saved");
    expect(await saveWithPassReason({ is_interested: true, pass_reason: null }, save)).toBe("saved");
    expect(save).toHaveBeenLastCalledWith({ is_interested: true });
  });

  it("asks for the update when the user picked a reason", async () => {
    const save = vi.fn().mockRejectedValue(missing);
    await expect(saveWithPassReason({ pass_reason: "salary" }, save)).rejects.toBeInstanceOf(DatabaseUpdateNeededError);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("passes other errors through without saving again", async () => {
    const save = vi.fn().mockRejectedValue(new Error("connection lost"));
    await expect(saveWithPassReason({ pass_reason: null, is_interested: true }, save)).rejects.toThrow("connection lost");
    expect(save).toHaveBeenCalledTimes(1);
  });
});

it("saves on a real database before and after its update", async () => {
  const { db, supabase } = await openTestDb();
  try {
    const save = (updates: Record<string, unknown>) =>
      saveWithPassReason(updates, async (u) => {
        const { data, error } = await supabase.from("jobs").update(u).eq("job_id", "a").select().single();
        if (error) throw new Error(error.message);
        return data;
      });
    await db.exec("INSERT INTO jobs (job_id, company, job_title) VALUES ('a', 'Acme', 'Nurse')");
    expect(await save({ pass_reason: "salary" })).toMatchObject({ pass_reason: "salary" });
    await db.exec("ALTER TABLE jobs DROP COLUMN pass_reason");
    expect(await save({ is_interested: true, pass_reason: null })).toMatchObject({ is_interested: true });
    await expect(save({ pass_reason: "salary" })).rejects.toThrow(/database update/);
  } finally {
    await db.close();
  }
}, 60_000);
