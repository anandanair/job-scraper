import { describe, expect, it } from "vitest";
import {
  isPhoneRouteBlocked,
  isPrivateLanIp,
  isTailscaleIp,
  normalizeTailscaleHost,
  parseDeviceLabel,
  sanitizeDeviceName,
} from "./policy";

describe("isPhoneRouteBlocked", () => {
  it("blocks sensitive host routes", () => {
    expect(isPhoneRouteBlocked("GET", "/api/phone-access/status")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/phone-access/wifi")).toBe(true);
    expect(isPhoneRouteBlocked("DELETE", "/api/phone-access/devices/123")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/data/restore")).toBe(true);
    expect(isPhoneRouteBlocked("GET", "/api/data/export")).toBe(true);
    expect(isPhoneRouteBlocked("GET", "/api/data/info")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/data/move")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/setup/ai")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/settings/test-llm")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/settings/test-sorter")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/system/app-update")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/system/fork-sync")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/system/local-schedule")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/system/schema-status")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/system/trigger-workflow")).toBe(true);
    expect(isPhoneRouteBlocked("DELETE", "/api/system/trigger-workflow")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/demo")).toBe(true);
  });

  it("lets a phone start and stop a job search, but never pick a task or skip the limits", () => {
    expect(isPhoneRouteBlocked("GET", "/api/job-search")).toBe(false);
    expect(isPhoneRouteBlocked("POST", "/api/job-search")).toBe(false);
    expect(isPhoneRouteBlocked("DELETE", "/api/job-search")).toBe(false);
    expect(isPhoneRouteBlocked("POST", "/api/system/trigger-workflow?workflow_id=scrape_jobs")).toBe(true);
    expect(isPhoneRouteBlocked("POST", "/api/system/trigger-workflow/")).toBe(true);
  });

  it("allows everyday job-hunt routes", () => {
    expect(isPhoneRouteBlocked("GET", "/")).toBe(false);
    expect(isPhoneRouteBlocked("GET", "/jobs/tailored")).toBe(false);
    expect(isPhoneRouteBlocked("GET", "/api/jobs/list")).toBe(false);
    expect(isPhoneRouteBlocked("PATCH", "/api/jobs/abc123")).toBe(false);
    expect(isPhoneRouteBlocked("POST", "/api/home/habit")).toBe(false);
    expect(isPhoneRouteBlocked("GET", "/api/customized_resumes/1/pdf")).toBe(false);
    expect(isPhoneRouteBlocked("POST", "/api/jobs/1/cover-letter")).toBe(false);
    expect(isPhoneRouteBlocked("GET", "/api/setup/locations")).toBe(false);
    expect(isPhoneRouteBlocked("GET", "/api/system/schema-status")).toBe(false);
    expect(isPhoneRouteBlocked("GET", "/api/system/automation-runs")).toBe(false);
  });
});

describe("isPrivateLanIp & isTailscaleIp", () => {
  it("accepts RFC1918, loopback, link-local, and IPv4-mapped IPv6", () => {
    expect(isPrivateLanIp("192.168.1.42")).toBe(true);
    expect(isPrivateLanIp("::ffff:192.168.1.42")).toBe(true);
    expect(isPrivateLanIp("10.0.0.5")).toBe(true);
    expect(isPrivateLanIp("172.16.0.1")).toBe(true);
    expect(isPrivateLanIp("172.31.255.254")).toBe(true);
    expect(isPrivateLanIp("127.0.0.1")).toBe(true);
    expect(isPrivateLanIp("::1")).toBe(true);
  });

  it("rejects public IPv4 addresses", () => {
    expect(isPrivateLanIp("8.8.8.8")).toBe(false);
    expect(isPrivateLanIp("172.32.0.1")).toBe(false);
    expect(isPrivateLanIp("172.15.255.255")).toBe(false);
    expect(isPrivateLanIp("1.1.1.1")).toBe(false);
    expect(isPrivateLanIp("")).toBe(false);
  });

  it("detects Tailscale CGNAT range", () => {
    expect(isTailscaleIp("100.64.0.1")).toBe(true);
    expect(isTailscaleIp("100.100.100.100")).toBe(true);
    expect(isTailscaleIp("100.63.0.1")).toBe(false);
    expect(isTailscaleIp("192.168.1.1")).toBe(false);
  });
});

describe("parseDeviceLabel", () => {
  it("identifies common phones and browsers", () => {
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"
      )
    ).toBe("iPhone · Safari");
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36"
      )
    ).toBe("Android phone · Chrome");
    expect(parseDeviceLabel("")).toBe("Phone browser");
  });
});

describe("normalizeTailscaleHost", () => {
  it("accepts clean MagicDNS hostnames and strips trailing dot", () => {
    expect(normalizeTailscaleHost("My-Laptop.Tail123.ts.net.")).toBe("my-laptop.tail123.ts.net");
    expect(normalizeTailscaleHost("box.tailnet.ts.net")).toBe("box.tailnet.ts.net");
  });

  it("rejects schemes, paths, ports, and wildcards", () => {
    expect(normalizeTailscaleHost("https://box.tailnet.ts.net")).toBeNull();
    expect(normalizeTailscaleHost("box.tailnet.ts.net:3000")).toBeNull();
    expect(normalizeTailscaleHost("box.tailnet.ts.net/app")).toBeNull();
    expect(normalizeTailscaleHost("*.ts.net")).toBeNull();
  });
});

describe("sanitizeDeviceName", () => {
  it("trims whitespace and caps length", () => {
    expect(sanitizeDeviceName("  Anand's\nPhone  ")).toBe("Anand's Phone");
    expect(sanitizeDeviceName("   ", "Fallback")).toBe("Fallback");
    expect(sanitizeDeviceName("a".repeat(100)).length).toBe(60);
  });
});
