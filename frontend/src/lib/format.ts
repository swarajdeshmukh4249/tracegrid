import type { Pattern } from "./api";

const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function inr(n: number | undefined | null, whole = false): string {
  return (whole ? inrWhole : inrFmt).format(n ?? 0);
}

/** Indian short scale: ₹12.4K, ₹3.2L, ₹1.45Cr */
export function inrCompact(n: number | undefined | null): string {
  const v = n ?? 0;
  const abs = Math.abs(v);
  if (abs >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `₹${(v / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `₹${(v / 1e3).toFixed(1)}K`;
  return `₹${v.toFixed(0)}`;
}

export function num(n: number | undefined | null): string {
  return new Intl.NumberFormat("en-IN").format(n ?? 0);
}

export function dateTime(iso?: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function dateOnly(iso?: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function timeOnly(iso?: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function hoursLabel(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} d`;
}

export const PATTERN_META: Record<Pattern, { label: string; short: string; rule: string; color: string }> = {
  CIRCULAR_ROUTING: { label: "Circular Routing", short: "Circular", rule: "RULE-CIRCULAR-01", color: "#cf2a2a" },
  STRUCTURING_SMURFING: { label: "Structuring / Smurfing", short: "Smurfing", rule: "RULE-SMURFING-02", color: "#7a4fd0" },
  HIGH_VELOCITY_BURST: { label: "High-Velocity Burst", short: "Velocity", rule: "RULE-VELOCITY-03", color: "#f5a524" },
  RAPID_FORWARDING: { label: "Rapid Forwarding", short: "Rapid", rule: "RULE-RAPID-04", color: "#2f6fb0" },
};

export const RISK_COLOR: Record<string, string> = {
  LOW: "#2f8a5b",
  MEDIUM: "#d99a0b",
  HIGH: "#e8590c",
  CRITICAL: "#cf2a2a",
};

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}
