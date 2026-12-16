// ============================================================================
// Lightweight CGI API Client for /cgi-bin/quecmanager/*
// ============================================================================

export const UNAUTHORIZED_EVENT = "qmv2:unauthorized";

export interface ApiError extends Error {
  status?: number;
  code?: string;
  detail?: string;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean; timeoutMs?: number } = {},
): Promise<T> {
  const { skipAuthRedirect, timeoutMs = 20000, ...init } = options;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      signal: init.signal ?? controller.signal,
    });

    if (resp.status === 401 && !skipAuthRedirect) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      const err: ApiError = new Error("Unauthorized");
      err.status = 401;
      throw err;
    }

    const text = await resp.text();
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        if (!resp.ok) {
          const err: ApiError = new Error(`HTTP ${resp.status}`);
          err.status = resp.status;
          throw err;
        }
        return text as unknown as T;
      }
    }

    if (!resp.ok) {
      const obj = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
      const err: ApiError = new Error(
        String(obj.detail || obj.error || `HTTP ${resp.status}`),
      );
      err.status = resp.status;
      if (typeof obj.error === "string") err.code = obj.error;
      if (typeof obj.detail === "string") err.detail = obj.detail;
      throw err;
    }

    return json as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export function apiPost<T = unknown>(
  path: string,
  body?: unknown,
  options: { skipAuthRedirect?: boolean; timeoutMs?: number } = {},
): Promise<T> {
  return apiFetch<T>(path, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...options,
  });
}

export const CGI = {
  // Public
  publicOverview: "/cgi-bin/quecmanager/public/overview.sh",
  publicHostname: "/cgi-bin/quecmanager/public/hostname.sh",

  // Auth
  authCheck: "/cgi-bin/quecmanager/auth/check.sh",
  authLogin: "/cgi-bin/quecmanager/auth/login.sh",
  authLogout: "/cgi-bin/quecmanager/auth/logout.sh",
  authPassword: "/cgi-bin/quecmanager/auth/password.sh",
  authSshPassword: "/cgi-bin/quecmanager/auth/ssh_password.sh",

  // Live Telemetry
  fetchData: "/cgi-bin/quecmanager/at_cmd/fetch_data.sh",
  signalHistory: "/cgi-bin/quecmanager/at_cmd/fetch_signal_history.sh",
  pingHistory: "/cgi-bin/quecmanager/at_cmd/fetch_ping_history.sh",
  events: "/cgi-bin/quecmanager/at_cmd/fetch_events.sh",
  dataUsed: "/cgi-bin/quecmanager/network/data_used.sh",

  // Bands & Tower
  bandsCurrent: "/cgi-bin/quecmanager/bands/current.sh",
  bandsLock: "/cgi-bin/quecmanager/bands/lock.sh",
  bandsFailoverToggle: "/cgi-bin/quecmanager/bands/failover_toggle.sh",
  bandsFailoverStatus: "/cgi-bin/quecmanager/bands/failover_status.sh",
  towerStatus: "/cgi-bin/quecmanager/tower/status.sh",
  towerLock: "/cgi-bin/quecmanager/tower/lock.sh",
  towerSettings: "/cgi-bin/quecmanager/tower/settings.sh",

  // Scanners
  cellScanStart: "/cgi-bin/quecmanager/at_cmd/cell_scan_start.sh",
  cellScanStatus: "/cgi-bin/quecmanager/at_cmd/cell_scan_status.sh",
  neighbourScanStart: "/cgi-bin/quecmanager/at_cmd/neighbour_scan_start.sh",
  neighbourScanStatus: "/cgi-bin/quecmanager/at_cmd/neighbour_scan_status.sh",

  // Cellular & Modem
  cellularSettings: "/cgi-bin/quecmanager/cellular/settings.sh",
  apn: "/cgi-bin/quecmanager/cellular/apn.sh",
  imei: "/cgi-bin/quecmanager/cellular/imei.sh",
  sms: "/cgi-bin/quecmanager/cellular/sms.sh",
  reboot: "/cgi-bin/quecmanager/system/reboot.sh",

  // Network
  ethernet: "/cgi-bin/quecmanager/network/ethernet.sh",
  lanConfig: "/cgi-bin/quecmanager/network/lan_config.sh",
  lanDevices: "/cgi-bin/quecmanager/network/lan_devices.sh",
  ttl: "/cgi-bin/quecmanager/network/ttl.sh",
  mtu: "/cgi-bin/quecmanager/network/mtu.sh",
  customDns: "/cgi-bin/quecmanager/network/custom_dns.sh",

  // Tools
  speedtestCheck: "/cgi-bin/quecmanager/at_cmd/speedtest_check.sh",
  speedtestServers: "/cgi-bin/quecmanager/at_cmd/speedtest_servers.sh",
  speedtestStart: "/cgi-bin/quecmanager/at_cmd/speedtest_start.sh",
  speedtestStatus: "/cgi-bin/quecmanager/at_cmd/speedtest_status.sh",
  atCommand: "/cgi-bin/quecmanager/at_cmd/send_command.sh",
  logs: "/cgi-bin/quecmanager/system/logs.sh",
  about: "/cgi-bin/quecmanager/device/about.sh",
  webPort: "/cgi-bin/quecmanager/system/web_port.sh",
  update: "/cgi-bin/quecmanager/system/update.sh",
  rebootAck: "/cgi-bin/quecmanager/system/update.sh?action=reboot_ack",
} as const;
