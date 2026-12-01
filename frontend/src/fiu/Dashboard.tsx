import { useState } from "react";
import { AlertTriangle, ArrowRightLeft, Banknote, Flag, FolderCheck, FolderOpen, Repeat2, ShieldAlert, Users } from "lucide-react";
import { api, localToday, tzOffset, type AuditLog, type FraudCase, type Pattern } from "../lib/api";
import { PATTERN_META, RISK_COLOR, dateTime, hoursLabel, inrCompact, num, timeAgo } from "../lib/format";
import {
  DateFilter,
  Empty,
  ErrorBanner,
  Metric,
  Panel,
  PatternChip,
  RiskBadge,
  Spinner,
  StatusBadge,
  cx,
  dateParams,
  useAsync,
  type DateFilterValue,
} from "../components/ui";
import { useFiu } from "./FiuLayout";
import { CountUp, Orbit } from "../components/brand";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

interface Summary {
  metrics: Record<string, number>;
  case_triage: Record<"Open" | "Investigating" | "Resolved", number>;
  pattern_distribution: { pattern: Pattern; rule: string; count: number; volume: number }[];
  risk_brackets: { tier: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; count: number }[];
  trend: { date: string; cases: number; critical: number }[];
  recent_cases: FraudCase[];
  audit_logs: AuditLog[];
}

export default function Dashboard() {
  const { openCase, refreshKey } = useFiu();
  const [range, setRange] = useState<DateFilterValue>({ mode: "single", date: localToday() });
  const { data, error, loading, reload } = useAsync(
    () => api.get<Summary>("/dashboard/summary", { ...dateParams(range), tz_offset: tzOffset() }),
    [JSON.stringify(range), refreshKey],
    30000,
  );

  const m = data?.metrics;
  const label =
    range.mode === "single" ? (range.date === localToday() ? "Today" : range.date) : `${range.start} → ${range.end}`;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">Showing activity for</p>
          <p className="font-display text-xl font-semibold">{label}</p>
        </div>
        <div className="flex items-center gap-3">
          {loading && <Spinner className="text-muted" />}
          <DateFilter value={range} onChange={setRange} />
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={reload} />}

      <Hero label={label} m={m} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Total transactions" value={m ? <CountUp value={m.total_transactions} /> : "—"} icon={<ArrowRightLeft className="size-4" />} sub="in selected window" />
        <Metric
          label="Suspicious cycles"
          value={m ? <CountUp value={m.suspicious_cycles} /> : "—"}
          icon={<Repeat2 className="size-4" />}
          tone="critical"
          sub={m ? `${num(m.accounts_in_cycles)} accounts in cycles` : undefined}
        />
        <Metric label="Laundering volume" value={m ? <CountUp value={m.total_laundering_volume} format={inrCompact} /> : "—"} icon={<Banknote className="size-4" />} tone="warn" sub="across all cases" />
        <Metric
          label="Flagged transactions"
          value={m ? <CountUp value={m.flagged_transactions} /> : "—"}
          icon={<Flag className="size-4" />}
          sub={m && m.total_transactions ? `${((m.flagged_transactions / m.total_transactions) * 100).toFixed(1)}% of volume` : undefined}
        />
        <Metric label="Open cases" value={m ? <CountUp value={m.open_cases} /> : "—"} icon={<FolderOpen className="size-4" />} tone="critical" sub={m ? `${num(m.investigating_cases)} investigating` : undefined} />
        <Metric label="Resolved cases" value={m ? <CountUp value={m.resolved_cases} /> : "—"} icon={<FolderCheck className="size-4" />} tone="signal" sub={m ? `of ${num(m.total_cases)} in window` : undefined} />
        <Metric label="Accounts in cycles" value={m ? <CountUp value={m.accounts_in_cycles} /> : "—"} icon={<Users className="size-4" />} sub="distinct ring members" />
        <Metric
          label="High / critical accounts"
          value={m ? <CountUp value={m.high_critical_accounts} /> : "—"}
          icon={<ShieldAlert className="size-4" />}
          tone="critical"
          sub={m ? `of ${num(m.total_accounts)} monitored` : undefined}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Case triage" subtitle={label}>
          <Triage triage={data?.case_triage} />
        </Panel>
        <Panel title="Detection trend" subtitle="Cases opened per day, last 14 days" className="xl:col-span-2">
          <Trend data={data?.trend ?? []} />
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Pattern distribution" subtitle="Cases by detection rule">
          <Patterns rows={data?.pattern_distribution ?? []} />
        </Panel>
        <Panel title="Risk brackets" subtitle="All monitored accounts by risk score">
          <Brackets rows={data?.risk_brackets ?? []} />
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="Recent fraud cases" className="xl:col-span-3" bodyClass="p-0">
          {data && data.recent_cases.length === 0 ? (
            <Empty title="No cases in this window" hint="Pick another date, or wait for the simulation daemon's next 3-hour slot." />
          ) : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[13px]">
                <thead className="text-[11px] tracking-wider text-dim uppercase">
                  <tr className="border-b border-line">
                    <th className="px-4 py-2.5 font-medium">Case</th>
                    <th className="px-4 py-2.5 font-medium">Pattern</th>
                    <th className="px-4 py-2.5 font-medium">Risk</th>
                    <th className="px-4 py-2.5 text-right font-medium">Volume</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data?.recent_cases.map((c) => (
                    <tr key={c.case_id} onClick={() => openCase(c.case_id)} className="cursor-pointer hover:bg-ink-850">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-xs text-fg">{c.case_id}</div>
                        <div className="text-[11px] text-dim">
                          {timeAgo(c.created_at)} · {c.accounts.length} accts · {hoursLabel(c.time_window_hours)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <PatternChip pattern={c.pattern_type} compact />
                      </td>
                      <td className="px-4 py-2.5">
                        <RiskBadge level={c.risk_level} />
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular">{inrCompact(c.total_volume)}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={c.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Audit log" subtitle="fraud_logs · live" className="xl:col-span-2" bodyClass="p-0">
          <AuditFeed logs={data?.audit_logs ?? []} onCase={openCase} />
        </Panel>
      </div>
    </div>
  );
}

function Triage({ triage }: { triage?: Summary["case_triage"] }) {
  const items = [
    { k: "Open" as const, color: "bg-critical", text: "text-critical" },
    { k: "Investigating" as const, color: "bg-info", text: "text-info" },
    { k: "Resolved" as const, color: "bg-low", text: "text-low" },
  ];
  const total = triage ? triage.Open + triage.Investigating + triage.Resolved : 0;
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-ink-800">
        {items.map((i) =>
          triage && total ? <div key={i.k} className={i.color} style={{ width: `${(triage[i.k] / total) * 100}%` }} /> : null,
        )}
      </div>
      <div className="mt-5 grid grid-cols-3 gap-3">
        {items.map((i) => (
          <div key={i.k}>
            <p className={cx("font-display text-3xl font-semibold tabular", i.text)}>{triage ? triage[i.k] : "—"}</p>
            <p className="mt-1 text-xs text-muted">{i.k}</p>
          </div>
        ))}
      </div>
      <p className="mt-5 text-xs leading-relaxed text-dim">
        The simulation daemon opens one case per 3-hour slot (8 per day); live transfers and the batch engine add real detections on top.
      </p>
    </div>
  );
}

function Trend({ data }: { data: Summary["trend"] }) {
  const max = Math.max(1, ...data.map((d) => d.cases));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div className="relative flex h-44 items-end gap-1.5">
        {data.map((d, i) => (
          <div
            key={d.date}
            className="group relative flex h-full flex-1 flex-col justify-end"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div className="flex flex-col justify-end overflow-hidden rounded-full" style={{ height: `${(d.cases / max) * 100}%` }}>
              <div className="bg-signal" style={{ height: `${d.cases ? (d.critical / d.cases) * 100 : 0}%` }} />
              <div className={cx("flex-1 transition-colors", hover === i ? "bg-amber" : "bg-amber/45")} />
            </div>
            {hover === i && (
              <div className="absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-md border border-line-strong bg-ink-800 px-2 py-1 text-[11px] whitespace-nowrap shadow-xl">
                <div className="font-mono text-dim">{d.date}</div>
                <div className="text-fg">
                  {d.cases} cases · <span className="text-critical">{d.critical} critical</span>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10px] text-dim">
        <span>{data[0]?.date.slice(5)}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-amber/60" /> all cases
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-signal" /> critical
          </span>
        </span>
        <span>{data[data.length - 1]?.date.slice(5)}</span>
      </div>
    </div>
  );
}

function Patterns({ rows }: { rows: Summary["pattern_distribution"] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const total = rows.reduce((a, r) => a + r.count, 0);
  return (
    <div className="space-y-4">
      {rows.map((r) => {
        const meta = PATTERN_META[r.pattern];
        return (
          <div key={r.pattern}>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-fg">
                <span className="size-2 rounded-sm" style={{ background: meta.color }} />
                {meta.label}
                <span className="font-mono text-[10px] text-dim">{r.rule}</span>
              </span>
              <span className="font-mono tabular text-muted">
                <span className="text-fg">{r.count}</span>
                {total ? ` · ${Math.round((r.count / total) * 100)}%` : ""} · {inrCompact(r.volume)}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-ink-800">
              <div className="h-full rounded-full transition-[width] duration-1000" style={{ width: `${(r.count / max) * 100}%`, background: meta.color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Brackets({ rows }: { rows: Summary["risk_brackets"] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const ranges: Record<string, string> = { LOW: "0–30", MEDIUM: "31–60", HIGH: "61–85", CRITICAL: "86–100" };
  return (
    <div className="flex h-[188px] items-end gap-4">
      {rows.map((r) => (
        <div key={r.tier} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
          <span className="font-display text-lg font-semibold tabular" style={{ color: RISK_COLOR[r.tier] }}>
            {r.count}
          </span>
          <div
            className="w-full max-w-16 rounded-t-full"
            style={{ height: `${Math.max(3, (r.count / max) * 100)}%`, background: `${RISK_COLOR[r.tier]}cc` }}
          />
          <div className="text-center">
            <div className="text-[11px] font-semibold text-fg">{r.tier}</div>
            <div className="font-mono text-[10px] text-dim">{ranges[r.tier]}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function AuditFeed({ logs, onCase }: { logs: AuditLog[]; onCase: (id: string) => void }) {
  if (!logs.length) return <Empty title="No audit events" hint="Events appear as cases open, statuses change and the engine runs." />;
  const sev: Record<string, string> = {
    CRITICAL: "text-critical",
    HIGH: "text-high",
    WARNING: "text-medium",
    INFO: "text-info",
  };
  return (
    <ul className="scroll-thin max-h-[420px] divide-y divide-line overflow-y-auto">
      {logs.map((l, i) => {
        const d = l.details as Record<string, any>;
        const detail =
          l.event === "FRAUD_CASE_GENERATED"
            ? `${PATTERN_META[d.pattern as Pattern]?.short ?? d.pattern} · ${(d.accounts ?? []).length} accounts · ${inrCompact(d.total_volume)}`
            : l.event === "CASE_STATUS_UPDATED"
              ? `${d.from} → ${d.to} by ${d.analyst}`
              : l.event === "HIGH_VALUE_TRANSFER"
                ? `${d.sender} → ${d.receiver} · ${inrCompact(d.amount)}`
                : l.event === "DETECTION_ENGINE_RUN"
                  ? `${num(d.transactions_scanned)} txns scanned`
                  : l.event === "ACCOUNT_REGISTERED"
                    ? `${d.account_id} onboarded`
                    : l.event === "CASE_UPDATE_CONFLICT"
                      ? `${d.analyst} hit stale v${d.attempted_version} (now v${d.current_version})`
                      : "";
        return (
          <li key={i} className="flex gap-3 px-4 py-2.5">
            <AlertTriangle className={cx("mt-0.5 size-3.5 shrink-0", sev[l.severity] ?? "text-muted")} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 text-xs">
                <span className="font-mono font-medium text-fg">{l.event}</span>
                {l.case_id && (
                  <button onClick={() => onCase(l.case_id!)} className="font-mono text-signal hover:underline">
                    {l.case_id}
                  </button>
                )}
              </div>
              <p className="truncate text-[11px] text-muted">{detail}</p>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-dim" title={dateTime(l.timestamp)}>
              {timeAgo(l.timestamp)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Hero({ label, m }: { label: string; m?: Record<string, number> }) {
  const h = new Date().getHours();
  const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const open = m?.open_cases ?? 0;
  return (
    <section className="relative overflow-hidden rounded-[32px] bg-fg p-7 text-white sm:p-9">
      <Orbit size={520} tone="light" className="-top-40 right-[-140px] opacity-70" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 size-80 rounded-full bg-signal/30 blur-[90px]" />
      <div className="relative flex flex-wrap items-center justify-between gap-8">
        <div className="max-w-xl">
          <p className="text-sm text-white/60">{greet} · {label}</p>
          <h2 className="mt-2 text-[34px] leading-[1.05] font-semibold sm:text-[44px]">
            {m ? (
              <>
                <span className="ember-text"><CountUp value={open} /></span> open case{open === 1 ? "" : "s"} need{open === 1 ? "s" : ""} your eyes.
              </>
            ) : (
              "Loading today's exposure…"
            )}
          </h2>
          <p className="mt-3 text-white/60">
            {m
              ? `${m.suspicious_cycles} circular loop${m.suspicious_cycles === 1 ? "" : "s"} · ${inrCompact(m.total_laundering_volume)} under review · ${m.high_critical_accounts} high-risk accounts on watch.`
              : "Pulling cases, cycles and risk brackets."}
          </p>
          <Link to="/fiu/cases" className="group mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-fg hover:bg-amber">
            Start triage <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
        <div className="relative hidden h-44 w-72 md:block">
          <img src="/img/analyst.jpg" alt="" className="absolute top-0 right-16 size-40 rounded-full object-cover ring-[6px] ring-white/10" />
          <img src="/img/chart.jpg" alt="" className="animate-float absolute right-0 bottom-0 size-24 rounded-full object-cover ring-[5px] ring-fg" />
          <img src="/img/portrait-lead.jpg" alt="" className="absolute bottom-2 left-6 size-16 rounded-full object-cover ring-4 ring-fg" style={{ animation: "float 7s ease-in-out infinite" }} />
        </div>
      </div>
    </section>
  );
}
