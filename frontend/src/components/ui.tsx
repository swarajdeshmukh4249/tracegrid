import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Info, Loader2, X } from "lucide-react";
import type { CaseStatus, Pattern, RiskLevel } from "../lib/api";
import { localToday, shiftDate } from "../lib/api";
import { PATTERN_META } from "../lib/format";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ badges */
const RISK_STYLE: Record<RiskLevel, string> = {
  CRITICAL: "bg-critical/12 text-critical ring-critical/30",
  HIGH: "bg-high/12 text-high ring-high/30",
  MEDIUM: "bg-medium/12 text-medium ring-medium/30",
  LOW: "bg-low/12 text-low ring-low/30",
};

export function RiskBadge({ level, score }: { level: RiskLevel; score?: number }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-inset", RISK_STYLE[level])}>
      <span className="size-1.5 rounded-full bg-current" />
      {level}
      {score !== undefined && <span className="font-mono opacity-80">{score}</span>}
    </span>
  );
}

const STATUS_STYLE: Record<CaseStatus, string> = {
  Open: "bg-signal/10 text-signal ring-signal/25",
  Investigating: "bg-info/10 text-info ring-info/30",
  Resolved: "bg-low/10 text-low ring-low/25",
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", STATUS_STYLE[status])}>
      {status}
    </span>
  );
}

export function PatternChip({ pattern, compact }: { pattern: Pattern; compact?: boolean }) {
  const meta = PATTERN_META[pattern];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-fg/90">
      <span className="size-2 rounded-sm" style={{ background: meta.color }} />
      {compact ? meta.short : meta.label}
    </span>
  );
}

export function AccountStatusBadge({ status }: { status: string }) {
  const style =
    status === "ACTIVE" ? "text-low bg-low/10" : status === "FROZEN" ? "text-info bg-info/10" : "text-high bg-high/10";
  return <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wider", style)}>{status}</span>;
}

export function RiskMeter({ score }: { score: number }) {
  const color = score >= 86 ? "bg-critical" : score >= 61 ? "bg-high" : score >= 31 ? "bg-medium" : "bg-low";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-ink-700">
        <div className={cx("h-full rounded-full", color)} style={{ width: `${Math.min(100, score)}%` }} />
      </div>
      <span className="font-mono text-xs tabular text-fg/90">{score}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ layout */
export function Panel({
  title,
  subtitle,
  action,
  children,
  className,
  bodyClass,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={cx("rounded-[26px] border border-line/80 bg-ink-900 shadow-[0_1px_0_rgba(22,20,18,0.03),0_12px_32px_-24px_rgba(22,20,18,0.25)]", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-1">
          <div className="min-w-0">
            <h3 className="text-[17px] font-semibold text-fg">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cx("p-5", bodyClass)}>{children}</div>
    </section>
  );
}

export function Metric({
  label,
  value,
  sub,
  icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: "default" | "critical" | "signal" | "warn";
}) {
  const accent =
    tone === "critical" ? "text-critical" : tone === "signal" ? "text-signal" : tone === "warn" ? "text-medium" : "text-muted";
  return (
    <div className="group relative overflow-hidden rounded-[26px] border border-line/80 bg-ink-900 p-5 shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-22px_rgba(22,20,18,0.3)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <span className={cx("grid size-9 shrink-0 place-items-center rounded-full bg-ink-850 ring-1 ring-line", accent)}>{icon}</span>
      </div>
      <p className="mt-3 font-display text-[34px] leading-none font-semibold tabular text-fg">{value}</p>
      {sub && <p className="mt-2 text-xs text-dim">{sub}</p>}
      {tone === "critical" && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-critical/60 to-transparent" />}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx("size-4 animate-spin", className)} aria-label="Loading" />;
}

export function Empty({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <div className="text-dim">{icon ?? <Info className="size-6" />}</div>
      <p className="text-sm font-medium text-fg/90">{title}</p>
      {hint && <p className="max-w-sm text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-critical/30 bg-critical/8 px-4 py-3 text-sm text-[#9f1239]">
      <span className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" />
        {message}
      </span>
      {onRetry && (
        <button onClick={onRetry} className="rounded-md border border-critical/30 px-2.5 py-1 text-xs hover:bg-critical/10">
          Retry
        </button>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- controls */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = "md",
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex rounded-full border border-line bg-ink-850 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "rounded-full font-medium transition-colors",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-[13px]",
            value === o.value ? "bg-fg text-white shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const inputCls =
  "h-10 rounded-2xl border border-line bg-white px-3.5 text-[14px] text-fg placeholder:text-dim outline-none transition focus:border-signal/60 focus:ring-4 focus:ring-signal/10";

export function Select({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label?: string;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      {label && <span className="hidden sm:inline">{label}</span>}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputCls, "pr-8")}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Button({
  children,
  onClick,
  variant = "secondary",
  disabled,
  type = "button",
  className,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  title?: string;
}) {
  const styles = {
    primary: "bg-fg text-white hover:bg-black font-semibold",
    secondary: "border border-fg/15 bg-white text-fg hover:bg-ink-800",
    ghost: "text-muted hover:text-fg hover:bg-ink-800",
    danger: "bg-critical text-white hover:bg-[#be123c] font-semibold",
  }[variant];
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "inline-flex h-10 items-center justify-center gap-2 rounded-full px-4.5 text-[14px] transition-all active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50",
        styles,
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------- date filter */
export type DateFilterValue = { mode: "single"; date: string } | { mode: "range"; start: string; end: string };

export function dateParams(v: DateFilterValue) {
  return v.mode === "single" ? { date: v.date } : { start_date: v.start, end_date: v.end };
}

export function DateFilter({ value, onChange }: { value: DateFilterValue; onChange: (v: DateFilterValue) => void }) {
  const today = localToday();
  const dateInput = cx(inputCls, "w-[9.5rem] font-mono text-xs");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        size="sm"
        value={value.mode}
        onChange={(m) =>
          onChange(m === "single" ? { mode: "single", date: today } : { mode: "range", start: shiftDate(today, -6), end: today })
        }
        options={[
          { value: "single", label: "Single date" },
          { value: "range", label: "Period" },
        ]}
      />
      {value.mode === "single" ? (
        <div className="flex items-center gap-1">
          <button
            aria-label="Previous day"
            className="grid size-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-fg"
            onClick={() => onChange({ mode: "single", date: shiftDate(value.date, -1) })}
          >
            <ChevronLeft className="size-4" />
          </button>
          <input
            type="date"
            className={dateInput}
            max={today}
            value={value.date}
            onChange={(e) => e.target.value && onChange({ mode: "single", date: e.target.value > today ? today : e.target.value })}
          />
          <button
            aria-label="Next day"
            disabled={value.date >= today}
            className="grid size-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-fg disabled:opacity-40"
            onClick={() => onChange({ mode: "single", date: shiftDate(value.date, 1) })}
          >
            <ChevronRight className="size-4" />
          </button>
          {value.date !== today && (
            <button className="ml-1 text-xs text-signal hover:underline" onClick={() => onChange({ mode: "single", date: today })}>
              Today
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <CalendarDays className="size-4 text-dim" />
          <input
            type="date"
            className={dateInput}
            max={value.end || today}
            value={value.start}
            onChange={(e) => e.target.value && onChange({ ...value, start: e.target.value })}
          />
          <span className="text-dim">→</span>
          <input
            type="date"
            className={dateInput}
            min={value.start}
            max={today}
            value={value.end}
            onChange={(e) => e.target.value && onChange({ ...value, end: e.target.value > today ? today : e.target.value })}
          />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ drawer */
export function Drawer({
  open,
  onClose,
  children,
  width = "max-w-3xl",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-[#161412]/35 backdrop-blur-[3px]" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        className={cx("animate-drawer relative flex h-full w-full flex-col overflow-hidden bg-ink-900 shadow-2xl shadow-black/20 sm:rounded-l-[32px]", width)}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 z-10 grid size-10 place-items-center rounded-full bg-white text-muted shadow-sm ring-1 ring-line hover:text-fg"
        >
          <X className="size-4" />
        </button>
        <div className="scroll-thin flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>
  );
}

/* --------------------------------------------------------------- pagination */
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-muted">
      <span className="tabular">
        {from}–{Math.min(total, page * pageSize)} of {total.toLocaleString("en-IN")}
      </span>
      <div className="flex items-center gap-1">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-md px-2 py-1 hover:bg-ink-800 disabled:opacity-40">
          <ChevronLeft className="size-4" />
        </button>
        <span className="px-2 font-mono tabular">
          {page} / {pages}
        </span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded-md px-2 py-1 hover:bg-ink-800 disabled:opacity-40">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- toasts */
type Toast = { id: number; tone: "success" | "error" | "info" | "alert"; title: string; body?: string };
const ToastCtx = createContext<(t: Omit<Toast, "id">) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((xs) => [...xs, { ...t, id }]);
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), t.tone === "alert" ? 9000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cx(
              "animate-drawer pointer-events-auto flex gap-3 rounded-2xl border p-4 shadow-xl shadow-slate-900/10 backdrop-blur",
              t.tone === "error" || t.tone === "alert"
                ? "border-critical/30 bg-white/95 text-[#9f1239]"
                : t.tone === "success"
                  ? "border-low/30 bg-white/95 text-[#166534]"
                  : "border-line-strong bg-white/95 text-fg",
            )}
          >
            {t.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : t.tone === "info" ? (
              <Info className="mt-0.5 size-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t.title}</p>
              {t.body && <p className="mt-0.5 text-xs leading-relaxed opacity-85">{t.body}</p>}
            </div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/* -------------------------------------------------------------- data hook */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], intervalMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fn()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e.message ?? String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  useEffect(() => {
    if (!intervalMs) return;
    const id = setInterval(() => {
      fn().then(setData).catch(() => {});
    }, intervalMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, intervalMs]);

  return { data, error, loading, reload, setData };
}
