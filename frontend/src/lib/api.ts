const BASE: string = import.meta.env.VITE_API_URL ?? "/api";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type CaseStatus = "Open" | "Investigating" | "Resolved";
export type Pattern = "CIRCULAR_ROUTING" | "STRUCTURING_SMURFING" | "HIGH_VELOCITY_BURST" | "RAPID_FORWARDING";
export type Mode = "UPI" | "IMPS" | "NEFT" | "RTGS";

export interface Account {
  account_id: string;
  customer_name: string;
  login_id?: string;
  email?: string;
  account_type: "SAVINGS" | "CURRENT";
  balance: number;
  risk_score: number;
  risk_level: RiskLevel;
  status: "ACTIVE" | "SUSPENDED" | "FROZEN";
  kyc_status?: string;
  role?: string;
  version: number;
  created_at: string;
}

export interface Transaction {
  transaction_id: string;
  sender_id: string;
  receiver_id: string;
  sender_name?: string;
  receiver_name?: string;
  amount: number;
  mode: Mode;
  status: string;
  flagged: boolean;
  flag_rule?: string;
  case_ids?: string[];
  graph_sync_status: "SYNCED" | "PENDING";
  note?: string | null;
  timestamp: string;
}

export interface AnalystNote {
  analyst: string;
  note: string;
  from_status: CaseStatus;
  to_status: CaseStatus;
  timestamp: string;
}

export interface FraudCase {
  case_id: string;
  case_key: string;
  cycle_fingerprint: string;
  pattern_type: Pattern;
  detection_rule: string;
  accounts: string[];
  transactions: string[];
  ordered_cycle_path: string[];
  cycle_hops: number;
  total_volume: number;
  time_window_hours: number;
  risk_level: RiskLevel;
  status: CaseStatus;
  version: number;
  reason: string;
  analyst_notes: AnalystNote[];
  source: string;
  mule_accounts?: string[];
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  case_id: string | null;
  event: string;
  severity: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface GraphNode {
  id: string;
  label: string;
  risk_score: number;
  risk_level: RiskLevel;
  status: string;
  account_type?: string;
  centrality: number;
  is_focus: boolean;
}
export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  amount: number;
  txn_count: number;
  last_timestamp: string | null;
  suspicious: boolean;
}

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

type Params = Record<string, string | number | boolean | null | undefined>;

function qs(params?: Params) {
  if (!params) return "";
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "" && v !== "ALL") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
}

function errorMessage(data: any, status: number): string {
  const d = data?.detail;
  if (typeof d === "string") return d;
  if (d?.message) return d.message;
  if (Array.isArray(d) && d.length) {
    return d
      .map((e: any) => {
        const field = Array.isArray(e.loc) ? e.loc[e.loc.length - 1] : "";
        return field ? `${field}: ${e.msg}` : e.msg;
      })
      .join(" · ");
  }
  return `Request failed (${status})`;
}

async function request<T>(method: string, path: string, body?: unknown, params?: Params): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${qs(params)}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the TraceGrid API. Is the backend running?", null);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, errorMessage(data, res.status), data);
  return data as T;
}

export const api = {
  get: <T>(path: string, params?: Params) => request<T>("GET", path, undefined, params),
  post: <T>(path: string, body?: unknown, params?: Params) => request<T>("POST", path, body ?? {}, params),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? {}),
};

export const tzOffset = () => new Date().getTimezoneOffset();

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function shiftDate(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}
