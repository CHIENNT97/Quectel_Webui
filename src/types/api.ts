// ============================================================================
// Exact CGI Data Contracts for Quectel QManager (/cgi-bin/quecmanager/*)
// ============================================================================

export interface AuthCheckResponse {
  authenticated: boolean;
  setup_required?: boolean;
  rate_limited?: boolean;
  retry_after?: number;
  attempts_remaining?: number;
}

export interface LoginResponse {
  success: boolean;
  error?: "invalid_password" | "rate_limited" | "setup_required" | string;
  detail?: string;
  retry_after?: number;
  attempts_remaining?: number;
}

export interface PublicBandSummary {
  band: string;
  bandwidth_mhz?: number | null;
  pci?: number | null;
  rsrp?: number | null;
  rsrq?: number | null;
  sinr?: number | null;
  technology?: "LTE" | "NR" | string;
  type?: "PCC" | "SCC" | string;
}

export interface PublicOverviewResponse {
  state: "ok" | "unavailable" | "setup_required" | string;
  timestamp?: number;
  modem_reachable?: boolean;
  uptime_seconds?: number | null;
  temperature?: number | null;
  internet_available?: boolean | null;
  connectivity_status?: string;
  latency_ms?: number | null;
  network?: {
    type?: string;
    service_status?: string;
    carrier?: string;
    bands?: PublicBandSummary[];
    lte_state?: string;
    nr_state?: string;
    total_bandwidth_mhz?: number;
  };
  signal?: {
    rsrp?: number | null;
    rsrq?: number | null;
    sinr?: number | null;
  };
  device?: {
    model?: string;
    hostname?: string;
  };
}

export interface CarrierComponent {
  type: "PCC" | "SCC";
  technology: "LTE" | "NR";
  band: string;
  earfcn: number | null;
  bandwidth_mhz: number;
  pci: number | null;
  rsrp: number | null;
  rsrq: number | null;
  rssi: number | null;
  sinr: number | null;
}

export interface ModemStatus {
  timestamp: number;
  mono?: number;
  system_state: string;
  modem_reachable: boolean;
  last_successful_poll: number;
  errors: string[];
  network: {
    cfun?: number;
    type: "LTE" | "5G-NSA" | "5G-SA" | "";
    sim_slot: number;
    carrier: string;
    service_status: string;
    ca_active: boolean;
    ca_count: number;
    nr_ca_active: boolean;
    nr_ca_count: number;
    total_bandwidth_mhz: number;
    bandwidth_details: string;
    apn: string;
    wan_ipv4: string;
    wan_ipv6: string;
    primary_dns: string;
    secondary_dns: string;
    carrier_components: CarrierComponent[];
  };
  lte: {
    state: string;
    band: string;
    earfcn: number | null;
    bandwidth: number | null;
    pci: number | null;
    cell_id: number | null;
    enodeb_id: number | null;
    sector_id: number | null;
    tac: number | null;
    rsrp: number | null;
    rsrq: number | null;
    sinr: number | null;
    rssi: number | null;
    ta: number | null;
  };
  nr: {
    state: string;
    band: string;
    arfcn: number | null;
    pci: number | null;
    cell_id: number | null;
    enodeb_id: number | null;
    sector_id: number | null;
    tac: number | null;
    rsrp: number | null;
    rsrq: number | null;
    sinr: number | null;
    scs: number | null;
    ta: number | null;
  };
  device: {
    temperature: number | null;
    cpu_usage: number;
    memory_used_mb: number;
    memory_total_mb: number;
    uptime_seconds: number;
    conn_uptime_seconds: number;
    firmware: string;
    build_date: string;
    manufacturer: string;
    model: string;
    imei: string;
    imsi: string;
    iccid: string;
    phone_number: string;
    lte_category: string;
    mimo: string;
    supported_lte_bands: string;
    supported_nsa_nr5g_bands: string;
    supported_sa_nr5g_bands: string;
  };
  connectivity: {
    internet_available: boolean | null;
    status: string;
    latency_ms: number | null;
    avg_latency_ms: number | null;
    min_latency_ms: number | null;
    max_latency_ms: number | null;
    jitter_ms: number | null;
    packet_loss_pct: number | null;
    ping_target: string;
    latency_history: (number | null)[];
    history_interval_sec: number;
  };
  signal_per_antenna?: {
    lte_rsrp?: (number | null)[];
    lte_rsrq?: (number | null)[];
    lte_sinr?: (number | null)[];
    nr_rsrp?: (number | null)[];
    nr_rsrq?: (number | null)[];
    nr_sinr?: (number | null)[];
  };
  data_used?: {
    accumulated_rx_bytes: number;
    accumulated_tx_bytes: number;
    selected_counter?: string;
    last_update_ts?: number;
    last_reset_ts?: number;
  };
  sim?: {
    status: string;
    inserted: boolean;
  };
  system_health?: {
    storage?: {
      mount: string;
      total_kb: number;
      used_kb: number;
      available_kb: number;
    } | null;
  };
}

export interface SignalHistoryEntry {
  ts: number;
  lte_rsrp: (number | null)[];
  lte_rsrq: (number | null)[];
  lte_sinr: (number | null)[];
  nr_rsrp: (number | null)[];
  nr_rsrq: (number | null)[];
  nr_sinr: (number | null)[];
}

export interface NetworkEvent {
  timestamp: number;
  type: string;
  message: string;
  severity: "info" | "warning" | "error";
}

// --- Band Locking ---
export interface BandCurrentResponse {
  success: boolean;
  current?: {
    lte_bands: string;
    nsa_nr5g_bands: string;
    sa_nr5g_bands: string;
  };
  failover?: {
    enabled: boolean;
    activated: boolean;
    watcher_running?: boolean;
  };
  error?: string;
  detail?: string;
}

// --- Tower Locking ---
export interface LteLockCell {
  earfcn: number;
  pci: number;
}

export interface NrSaLockCell {
  pci: number;
  arfcn: number;
  scs: number;
  band: number;
}

export interface TowerStatusResponse {
  success: boolean;
  modem_state?: {
    lte_locked: boolean;
    lte_cells: LteLockCell[];
    nr_locked: boolean;
    nr_cell: NrSaLockCell | null;
    persist_lte?: boolean;
    persist_nr?: boolean;
  };
  config?: {
    persist: boolean;
    failover: {
      enabled: boolean;
      threshold: number;
    };
  };
  failover_state?: {
    enabled: boolean;
    activated: boolean;
    watcher_running?: boolean;
  };
  error?: string;
  detail?: string;
}

// --- Cell & Neighbour Scanner ---
export type ScanStatus = "idle" | "running" | "complete" | "error";

export interface CellScanResult {
  id: string;
  networkType: string;
  earfcn: number;
  pci: number;
  band: number;
  bandwidth: number;
  cellID: number;
  tac: number;
  signalStrength: number;
  mcc: number;
  mnc: number;
  provider: string;
  scs?: number | null;
}

export interface NeighbourCellResult {
  id: string;
  networkType: string;
  cellType: "intra" | "inter" | "nr5g" | string;
  frequency: number;
  pci: number;
  signalStrength: number;
  rsrq: number | null;
  rssi: number | null;
  sinr: number | null;
}

// --- Cellular Settings ---
export interface CellularSettingsResponse {
  success: boolean;
  settings?: {
    sim_slot: number;
    cfun: number;
    mode_pref: string;
    nr5g_mode: number;
    roam_pref: number;
    sim_detect?: number;
    sim_detect_level?: number;
  };
  dual_slot?: Array<{
    slot: number;
    active: boolean;
    iccid?: string;
    present?: boolean;
  }>;
  error?: string;
  detail?: string;
}

// --- APN ---
export interface ApnCidEntry {
  cid: number;
  apn: string;
  apn_type?: string;
  pdp_type?: string;
  is_internet?: boolean;
}

export interface ApnResponse {
  success: boolean;
  active?: number;
  active_cid?: number;
  internet_cid?: number;
  apn?: {
    apn: string;
    pdp_type: string;
    cid: number;
  };
  cids?: ApnCidEntry[];
  error?: string;
  detail?: string;
}

// --- IMEI ---
export interface ImeiResponse {
  success: boolean;
  current_imei?: string;
  backup?: {
    enabled: boolean;
    imei: string;
  };
  error?: string;
  detail?: string;
}

// --- SMS ---
export interface SmsMessage {
  indexes: number[];
  index?: number;
  sender: string;
  addr?: string;
  display_name?: string;
  identity?: string;
  content: string;
  timestamp: string;
  time?: number;
  direction?: "inbound" | "outbound";
  status?: "success" | "failed";
  type?: number;
  storage: "ME" | "SM" | "SENT";
}

export interface SmsThread {
  addr: string;
  sender?: string;
  display_name?: string;
  latestMessage: string;
  content?: string;
  timestamp: string;
  timestampSec: number;
  unreadCount?: number;
  latestIndex?: number;
  direction?: "inbound" | "outbound";
}

export interface SmsInboxResponse {
  success: boolean;
  messages: SmsMessage[];
  threads?: SmsThread[];
  storage?: {
    used: number;
    total: number;
    me?: { used: number; total: number };
    sm?: { used: number; total: number };
  };
  smsc?: { addr: string } | null;
  error?: string;
  detail?: string;
}

// --- Local Network ---
export interface EthernetStatusResponse {
  success: boolean;
  link_status: string;
  speed: string;
  duplex: string;
  auto_negotiation: string;
  speed_limit: string;
  supports_2500?: boolean;
  interface_present?: boolean;
  disconnect_window_seconds?: number;
  error?: string;
  detail?: string;
}

export interface LanDevice {
  mac: string;
  ip: string;
  hostname: string;
}

export interface LanConfigResponse {
  success: boolean;
  ipaddr?: string;
  prefix?: number;
  apply_in_progress?: boolean;
  new_ipaddr?: string;
  disconnect_window_seconds?: number;
  carrier_bounce?: boolean;
  error?: string;
  detail?: string;
}

export interface WebPortResponse {
  success: boolean;
  http_port?: number;
  https_port?: number;
  apply_in_progress?: boolean;
  listening?: { http?: boolean; https?: boolean };
  error?: string;
  detail?: string;
}

export interface TtlResponse {
  success: boolean;
  is_enabled: boolean;
  ttl: number;
  hl: number;
  autostart?: boolean;
  error?: string;
  detail?: string;
}

export interface MtuResponse {
  success: boolean;
  is_enabled: boolean;
  current_value: number;
  error?: string;
  detail?: string;
}

export interface CustomDnsResponse {
  success?: boolean;
  enabled: boolean;
  ignoreCarrier?: boolean;
  ignore_carrier?: boolean;
  servers: string[];
  dnsMode?: string;
  available?: boolean;
  currentUpstream?: string[];
  currentSource?: string;
  passthroughBypass?: boolean;
  error?: string;
  detail?: string;
}

// --- Speedtest ---
export interface SpeedtestServerEntry {
  id: number;
  host: string;
  port: number;
  name: string;
  location: string;
  country: string;
}

export interface SpeedtestFinalResult {
  timestamp: string;
  ping: { jitter: number; latency: number; low: number; high: number };
  download: { bandwidth: number; bytes: number; elapsed: number };
  upload: { bandwidth: number; bytes: number; elapsed: number };
  packetLoss?: number;
  isp: string;
  server: SpeedtestServerEntry & { ip?: string };
  result?: { id: string; url: string };
}

export interface SpeedtestStatusResponse {
  status: "idle" | "running" | "complete" | "error";
  phase?: string;
  progress?: {
    type?: string;
    ping?: { latency: number; jitter: number; progress: number };
    download?: { bandwidth: number; bytes: number; progress: number };
    upload?: { bandwidth: number; bytes: number; progress: number };
  };
  result?: SpeedtestFinalResult;
  error?: string;
  detail?: string;
}

// --- System Logs ---
export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  component: string;
  pid: string;
  message: string;
}

export interface LogsResponse {
  success: boolean;
  entries: LogEntry[];
  stats?: {
    current_size_kb: number;
    current_lines: number;
    rotated_files: number;
  };
  available_components?: string[];
  error?: string;
  detail?: string;
}

// --- About Device ---
export interface AboutDeviceResponse {
  success: boolean;
  device: {
    model: string;
    manufacturer: string;
    firmware: string;
    build_date: string;
    imei: string;
  };
  "3gpp_release": {
    lte: string;
    nr5g: string;
  };
  network: {
    device_ip: string;
    lan_gateway: string;
    wan_ipv4: string;
    wan_ipv6: string;
    public_ipv4: string;
    public_ipv6: string;
  };
  system: {
    hostname: string;
    kernel_version: string;
    openwrt_version: string;
  };
}
