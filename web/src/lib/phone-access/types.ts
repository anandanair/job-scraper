export type PhoneConnectionMode = "wifi" | "anywhere" | "tailscale";

export interface PairedDevice {
  id: string;
  name: string;
  tokenHash: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  via: PhoneConnectionMode;
}

/** Public representation returned to the UI (never includes tokenHash). */
export type PairedDevicePublic = Omit<PairedDevice, "tokenHash">;

export interface PhoneAccessConfig {
  version: 1;
  wifiEnabled: boolean;
  lanPort: number;
  preferredIp: string | null;
  tailscaleHost: string | null;
  devices: PairedDevice[];
}

export interface NetworkInterfaceOption {
  name: string;
  address: string;
  recommended: boolean;
  virtual: boolean;
}

export interface PendingPairRequestPublic {
  id: string;
  deviceName: string;
  ip: string;
  via: PhoneConnectionMode;
  createdAt: string;
  expiresAt: string;
}

export interface PairSessionResult {
  pairId: string;
  mode: PhoneConnectionMode;
  url: string;
  qrSvg: string;
  expiresAt: string;
}

export type TunnelPhase = "off" | "downloading" | "starting" | "verifying" | "ready" | "error";

export interface TunnelState {
  phase: TunnelPhase;
  url: string | null;
  progress: number | null; // 0..100 during download
  message: string | null;
  error: string | null;
  reachable?: boolean;
  binaryInstalled: boolean;
  binaryPath: string | null;
}

export interface TailscaleStatus {
  installed: boolean;
  running: boolean;
  dnsName: string | null;
  trustedHost: string | null;
  serveCommand: string;
  /** True while the gateway port that `tailscale serve` forwards to is open. */
  listening: boolean;
  error: string | null;
}

export interface WifiState {
  enabled: boolean;
  running: boolean;
  port: number;
  selectedIp: string | null;
  url: string | null;
  error: string | null;
}

/** Small payload the pairing alert polls on every desktop page. */
export interface PhonePairingAlertStatus {
  active: boolean;
  pendingRequests: PendingPairRequestPublic[];
}

export interface PhoneAccessStatus {
  supported: boolean;
  activeAppPort: number;
  wifi: WifiState;
  interfaces: NetworkInterfaceOption[];
  anywhere: TunnelState;
  tailscale: TailscaleStatus;
  devices: PairedDevicePublic[];
  pendingRequests: PendingPairRequestPublic[];
}
