import os from "os";
import { isPrivateLanIp } from "./policy";
import type { NetworkInterfaceOption } from "./types";

const VIRTUAL_NAME_RE =
  /docker|veth|wsl|vethernet|hyper-v|vmware|vmnet|virtualbox|vbox|hamachi|zerotier|tailscale|utun|tun\d|tap\d|bridge|br-|lo\b|loopback|bluetooth/i;

function scoreInterface(name: string, address: string): { score: number; virtual: boolean } {
  const virtual = VIRTUAL_NAME_RE.test(name);
  let score = 0;

  if (!virtual) score += 100;
  if (address.startsWith("192.168.")) score += 40;
  else if (address.startsWith("10.")) score += 30;
  else if (address.startsWith("172.")) score += 20;
  else if (address.startsWith("169.254.")) score -= 80;

  if (/wi-?fi|wlan|en0\b|wireless/i.test(name)) score += 15;
  else if (/ethernet|eth\d|en\d/i.test(name)) score += 10;

  return { score, virtual };
}

/** Ranks local IPv4 addresses for phone Wi-Fi access (filtering loopback & virtual noise down). */
export function rankLanInterfaces(
  raw: NodeJS.Dict<os.NetworkInterfaceInfo[]>
): NetworkInterfaceOption[] {
  const found: Array<NetworkInterfaceOption & { score: number }> = [];
  const seen = new Set<string>();

  for (const [name, addrs] of Object.entries(raw)) {
    if (!addrs) continue;
    for (const info of addrs) {
      // Node 18+ may report family as "IPv4" or 4
      const family = String(info.family);
      if (family !== "IPv4" && family !== "4") continue;
      if (info.internal) continue;
      if (!info.address || seen.has(info.address)) continue;
      // Also drops Tailscale (100.64.0.0/10): the Wi-Fi gateway only accepts home-network addresses.
      if (!isPrivateLanIp(info.address)) continue;

      seen.add(info.address);
      const { score, virtual } = scoreInterface(name, info.address);
      found.push({
        name,
        address: info.address,
        virtual,
        recommended: false,
        score,
      });
    }
  }

  found.sort((a, b) => b.score - a.score || a.address.localeCompare(b.address));

  return found.map((entry, idx) => ({
    name: entry.name,
    address: entry.address,
    virtual: entry.virtual,
    recommended: idx === 0 && !entry.virtual,
  }));
}

export function listLanInterfaces(): NetworkInterfaceOption[] {
  return rankLanInterfaces(os.networkInterfaces());
}

/** Resolves the best LAN IP to advertise, honoring the user's preferred IP if still present. */
export function pickLanIp(
  interfaces: NetworkInterfaceOption[],
  preferredIp: string | null | undefined
): string | null {
  if (preferredIp && interfaces.some((i) => i.address === preferredIp)) {
    return preferredIp;
  }
  return interfaces.find((i) => i.recommended)?.address ?? interfaces[0]?.address ?? null;
}
