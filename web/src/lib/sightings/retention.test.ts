import { describe, expect, it, vi } from "vitest";
import { rollUpOldSightings } from "./retention";

describe("rollUpOldSightings", () => {
  it("calls the roll-up with 90 days and returns the count", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 4, error: null });
    await expect(rollUpOldSightings({ rpc } as never)).resolves.toBe(4);
    expect(rpc).toHaveBeenCalledWith("roll_up_old_sightings", { p_days: 90 });
  });

  it("returns null instead of throwing when the call fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const failing = vi.fn().mockResolvedValue({ data: null, error: { message: "function does not exist" } });
    await expect(rollUpOldSightings({ rpc: failing } as never)).resolves.toBeNull();
    const throwing = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(rollUpOldSightings({ rpc: throwing } as never)).resolves.toBeNull();
  });
});
