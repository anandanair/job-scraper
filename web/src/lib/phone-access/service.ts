import QRCode from "qrcode";
import { cleanupStaleCloudflared, getCloudflaredManager } from "./cloudflared";
import { getPhoneGateway } from "./gateway";
import { listLanInterfaces, pickLanIp } from "./network";
import { createPairSession, listPendingPairRequests } from "./pairing";
import {
  loadPhoneAccessConfig,
  pruneExpiredDevices,
  removeDevicesVia,
  savePhoneAccessConfig,
  setTailscaleHost,
  TAILSCALE_GATEWAY_PORT,
  toPublicDevice,
} from "./store";
import { detectTailscale } from "./tailscale";
import type {
  PairSessionResult,
  PhoneAccessStatus,
  PhoneConnectionMode,
  PhonePairingAlertStatus,
} from "./types";

export function isPhoneAccessSupported(): boolean {
  return process.env.VERCEL !== "1" && !process.env.VERCEL;
}

/** What the pairing alert needs on every desktop page: in-memory state only, no disk or processes. */
export function getPairingAlertStatus(hostHeader?: string | null): PhonePairingAlertStatus {
  const gateway = getPhoneGateway();
  gateway.noteAppPortFromHost(hostHeader);
  return {
    active:
      gateway.isLanRunning() ||
      gateway.isTailscaleRunning() ||
      getCloudflaredManager().getUrl() !== null,
    pendingRequests: listPendingPairRequests(),
  };
}

export async function getPhoneAccessStatus(hostHeader?: string | null): Promise<PhoneAccessStatus> {
  const gateway = getPhoneGateway();
  gateway.noteAppPortFromHost(hostHeader);

  const cloudflared = getCloudflaredManager();
  const rawConfig = loadPhoneAccessConfig();
  const config = pruneExpiredDevices(rawConfig);
  if (config.devices.length !== rawConfig.devices.length) {
    savePhoneAccessConfig(config);
  }

  const interfaces = listLanInterfaces();
  const selectedIp = pickLanIp(interfaces, config.preferredIp);
  const activeAppPort = gateway.getActiveAppPort();
  const lanRunning = gateway.isLanRunning();
  const lanPort = gateway.getLanPort();
  const lanUrl = lanRunning && selectedIp ? `http://${selectedIp}:${lanPort}` : null;

  const tailscale = await detectTailscale();

  return {
    supported: isPhoneAccessSupported(),
    activeAppPort,
    wifi: {
      enabled: config.wifiEnabled,
      running: lanRunning,
      port: lanPort,
      selectedIp,
      url: lanUrl,
      error: gateway.getLanError(),
    },
    interfaces,
    anywhere: cloudflared.getState(),
    tailscale: {
      ...tailscale,
      error: gateway.getTailscaleError() ?? tailscale.error,
      trustedHost: config.tailscaleHost,
      serveCommand: `tailscale serve --bg ${TAILSCALE_GATEWAY_PORT}`,
      listening: gateway.isTailscaleRunning(),
    },
    devices: config.devices.map(toPublicDevice),
    pendingRequests: listPendingPairRequests(),
  };
}

export async function setWifiAccess(input: {
  enabled: boolean;
  preferredIp?: string | null;
  port?: number;
  hostHeader?: string | null;
}): Promise<PhoneAccessStatus> {
  const gateway = getPhoneGateway();
  gateway.noteAppPortFromHost(input.hostHeader);

  const current = loadPhoneAccessConfig();
  const nextPort =
    typeof input.port === "number" &&
    Number.isInteger(input.port) &&
    input.port >= 1024 &&
    input.port <= 65535
      ? input.port
      : current.lanPort;
  const nextPreferredIp =
    input.preferredIp !== undefined ? input.preferredIp : current.preferredIp;

  if (input.enabled) {
    const started = await gateway.startLan(nextPort);
    savePhoneAccessConfig({
      ...current,
      wifiEnabled: true,
      lanPort: started.port,
      preferredIp: nextPreferredIp,
    });
  } else {
    await gateway.stopLan();
    savePhoneAccessConfig({
      ...current,
      wifiEnabled: false,
      lanPort: nextPort,
      preferredIp: nextPreferredIp,
    });
  }

  return getPhoneAccessStatus(input.hostHeader);
}

export async function setAnywhereAccess(input: {
  enabled: boolean;
  hostHeader?: string | null;
  wait?: boolean;
}): Promise<PhoneAccessStatus> {
  const gateway = getPhoneGateway();
  gateway.noteAppPortFromHost(input.hostHeader);
  const cloudflared = getCloudflaredManager();

  if (input.enabled) {
    // Every link has a new address, so phones paired through an earlier one can never return.
    const { phase } = cloudflared.getState();
    if (phase === "off" || phase === "error") removeDevicesVia("anywhere");
    const tunnelPort = await gateway.ensureTunnelListener();
    const startPromise = cloudflared.start(tunnelPort).then(async (state) => {
      if (state.phase === "error") {
        await gateway.stopTunnelListener();
      }
      return state;
    });
    if (input.wait) {
      await startPromise;
    } else {
      // Yield one microtask so the state flips to "downloading" / "starting" before responding.
      await Promise.race([startPromise, new Promise((r) => setTimeout(r, 30))]);
    }
  } else {
    await cloudflared.stop();
    await gateway.stopTunnelListener();
    removeDevicesVia("anywhere");
  }

  return getPhoneAccessStatus(input.hostHeader);
}

export async function setTailscaleAccess(
  host: string | null,
  hostHeader?: string | null
): Promise<PhoneAccessStatus> {
  const gateway = getPhoneGateway();
  gateway.noteAppPortFromHost(hostHeader);
  if (setTailscaleHost(host)) await gateway.startTailscale();
  else await gateway.stopTailscale();
  return getPhoneAccessStatus(hostHeader);
}

export async function recheckAnywhereAccess(hostHeader?: string | null): Promise<PhoneAccessStatus> {
  const cloudflared = getCloudflaredManager();
  void cloudflared.recheck();
  await new Promise((r) => setTimeout(r, 30));
  return getPhoneAccessStatus(hostHeader);
}

export async function createPhonePairSession(
  mode: PhoneConnectionMode,
  hostHeader?: string | null
): Promise<PairSessionResult> {
  const gateway = getPhoneGateway();
  gateway.noteAppPortFromHost(hostHeader);

  let baseUrl: string | null = null;
  if (mode === "anywhere") {
    baseUrl = getCloudflaredManager().getUrl();
    if (!baseUrl) {
      throw new Error("Turn on Anywhere mode first so we have a link to share.");
    }
  } else if (mode === "tailscale") {
    const host = loadPhoneAccessConfig().tailscaleHost;
    if (!host || !gateway.isTailscaleRunning()) {
      throw new Error("Save your Tailscale address first.");
    }
    baseUrl = `https://${host}`;
  } else {
    if (!gateway.isLanRunning()) {
      const cfg = loadPhoneAccessConfig();
      await gateway.startLan(cfg.lanPort);
    }
    const cfg = loadPhoneAccessConfig();
    baseUrl = gateway.getLanUrl(cfg.preferredIp);
    if (!baseUrl) {
      throw new Error("Couldn't find a local Wi-Fi address on this computer.");
    }
  }

  const { pairId, code, expiresAt } = createPairSession(mode);
  const url = `${baseUrl}/__shortlisted_pair?code=${encodeURIComponent(code)}`;
  const qrSvg = await QRCode.toString(url, {
    type: "svg",
    margin: 2,
    width: 220,
    errorCorrectionLevel: "M",
  });

  return { pairId, mode, url, qrSvg, expiresAt };
}

/**
 * Runs at server start: clears what an unclean exit left of the last Anywhere link, then turns
 * Wi-Fi and Tailscale access back on if the user left them on.
 */
export async function resumePhoneAccessOnStartup(): Promise<void> {
  if (!isPhoneAccessSupported()) return;
  await cleanupStaleCloudflared();
  removeDevicesVia("anywhere");

  const config = loadPhoneAccessConfig();
  const gateway = getPhoneGateway();
  const results = await Promise.allSettled([
    config.wifiEnabled ? gateway.startLan(config.lanPort) : null,
    config.tailscaleHost ? gateway.startTailscale() : null,
  ]);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}
