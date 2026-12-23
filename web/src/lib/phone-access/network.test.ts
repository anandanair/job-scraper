import { describe, expect, it } from "vitest";
import type os from "os";
import { pickLanIp, rankLanInterfaces } from "./network";

function iface(address: string, internal = false): os.NetworkInterfaceInfo {
  return {
    address,
    netmask: "255.255.255.0",
    family: "IPv4",
    mac: "00:00:00:00:00:00",
    internal,
    cidr: `${address}/24`,
  };
}

describe("rankLanInterfaces", () => {
  it("prefers Wi-Fi 192.168.* over WSL, Docker, and Tailscale adapters", () => {
    const ranked = rankLanInterfaces({
      lo: [iface("127.0.0.1", true)],
      "vEthernet (WSL)": [iface("172.24.16.1")],
      docker0: [iface("172.17.0.1")],
      Tailscale: [iface("100.88.12.3")],
      "Wi-Fi": [iface("192.168.1.55")],
    });

    expect(ranked[0]).toMatchObject({
      name: "Wi-Fi",
      address: "192.168.1.55",
      recommended: true,
      virtual: false,
    });
    expect(ranked.find((r) => r.address === "172.24.16.1")?.virtual).toBe(true);
    // The Wi-Fi gateway refuses Tailscale addresses, so they are never offered.
    expect(ranked.some((r) => r.address === "100.88.12.3")).toBe(false);
  });

  it("honors preferredIp when still available and falls back otherwise", () => {
    const ranked = rankLanInterfaces({
      Ethernet: [iface("10.0.0.12")],
      "Wi-Fi": [iface("192.168.1.55")],
    });
    expect(pickLanIp(ranked, "10.0.0.12")).toBe("10.0.0.12");
    expect(pickLanIp(ranked, "192.168.99.99")).toBe("192.168.1.55");
  });
});
