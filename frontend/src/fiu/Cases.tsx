import { useState } from "react";
import { Clock, GitBranch, Search, Sparkles, Users, Wallet } from "lucide-react";
import { api, localToday, tzOffset, type FraudCase } from "../lib/api";
import { PATTERN_META, dateTime, hoursLabel, inrCompact } from "../lib/format";
import {
  Button,
  DateFilter,
  Empty,
  ErrorBanner,
  PatternChip,
  RiskBadge,
  Segmented,
  Select,
  Spinner,
  StatusBadge,
  cx,
  dateParams,
  inputCls,
  useAsync,
  useToast,
  type DateFilterValue,
} from "../components/ui";
import { useFiu } from "./FiuLayout";

interface CaseList {
  items: FraudCase[];
  total: number;
  status_counts: Record<string, number>;
}

export default function Cases() {
  const { openCase, refreshKey, bump } = useFiu();
  const toast = useToast();
  const [range, setRange] = useState<DateFilterValue>({ mode: "single", date: localToday() });
  const [status, setStatus] = useState("ALL");
  const [risk, setRisk] = useState("ALL");
  const [pattern, setPattern] = useState("ALL");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [generating, setGenerating] = useState(false);

  const { data, error, loading, reload } = useAsync(
    () =>
      api.get<CaseList>("/fraud-cases", {
        ...dateParams(range),
        tz_offset: tzOffset(),
        status,
        risk_level: risk,
        pattern_type: pattern,
        search: query,
      }),
    [JSON.stringify(range), status, risk, pattern, query, refreshKey],
    30000,
  );

  const simulate = async () => {
    setGenerating(true);
    try {
      const r = await api.post<{ case: FraudCase }>("/fraud-cases/generate");
      toast({ tone: "alert", title: `Simulated ${r.case.case_id}`, body: r.case.reason });
      setRange({ mode: "single", date: localToday() });
      bump();
      openCase(r.case.case_id);
    } catch (e) {
      toast({ tone: "error", title: "Simulation failed", body: (e as Error).message });
    } finally {
      setGenerating(false);
    }
  };

  const counts = data?.status_counts ?? {};

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateFilter value={range} onChange={setRange} />
        <Button variant="primary" onClick={simulate} disabled={generating}>
          {generating ? <Spinner /> : <Sparkles className="size-4" />}
          Simulate case
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-ink-900 p-2.5">
        <Segmented
          value={status}
          onChange={setStatus}
          options={["ALL", "Open", "Investigating", "Resolved"].map((s) => ({
            value: s,
            label: (
              <span className="flex items-center gap-1.5">
                {s === "ALL" ? "All" : s}
                <span className="font-mono text-[10px] text-dim">{counts[s] ?? 0}</span>
              </span>
            ),
          }))}
        />
        <Select
          value={risk}
          onChange={setRisk}
          options={[
            { value: "ALL", label: "All risk levels" },
            { value: "CRITICAL", label: "Critical" },
            { value: "HIGH", label: "High" },
            { value: "MEDIUM", label: "Medium" },
          ]}
        />
        <Select
          value={pattern}
          onChange={setPattern}
          options={[{ value: "ALL", label: "All patterns" }, ...Object.entries(PATTERN_META).map(([k, v]) => ({ value: k, label: v.label }))]}
        />
        <form
          className="relative ml-auto w-full sm:w-72"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!e.target.value) setQuery("");
            }}
            placeholder="Case ID, account, txn, fingerprint…"
            className={cx(inputCls, "w-full pl-9")}
          />
        </form>
      </div>

      {error && <ErrorBanner message={error} onRetry={reload} />}

      <div className="flex items-center justify-between text-xs text-muted">
        <span>
          {data ? `${data.total} case${data.total === 1 ? "" : "s"}` : "Loading…"}
          {query && ` matching “${query}”`}
        </span>
        {loading && <Spinner />}
      </div>

      {data && data.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong">
          <Empty title="No cases match these filters" hint="Widen the date period, clear filters, or simulate a case to exercise the workflow." />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {data?.items.map((c) => <CaseCard key={c.case_id} c={c} onOpen={() => openCase(c.case_id)} />)}
        </div>
      )}
    </div>
  );
}

function CaseCard({ c, onOpen }: { c: FraudCase; onOpen: () => void }) {
  const meta = PATTERN_META[c.pattern_type];
  return (
    <button
      onClick={onOpen}
      className="group relative overflow-hidden rounded-xl border border-line bg-ink-900 p-4 text-left transition-colors hover:border-line-strong hover:bg-ink-850"
    >
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: meta.color }} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-mono text-[13px] font-semibold text-fg">{c.case_id}</div>
          <div className="mt-1">
            <PatternChip pattern={c.pattern_type} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <RiskBadge level={c.risk_level} />
          <StatusBadge status={c.status} />
        </div>
      </div>

      {c.pattern_type === "CIRCULAR_ROUTING" && c.ordered_cycle_path.length > 0 ? (
        <p className="mt-3 truncate font-mono text-[11px] text-muted">{c.ordered_cycle_path.join(" → ")}</p>
      ) : (
        <p className="mt-3 line-clamp-1 text-[12px] text-muted">{c.reason}</p>
      )}

      <div className="mt-4 grid grid-cols-4 gap-2 border-t border-line pt-3 text-[11px]">
        <Fact icon={<Users className="size-3" />} label="Accounts" value={c.accounts.length} />
        <Fact icon={<Wallet className="size-3" />} label="Volume" value={inrCompact(c.total_volume)} />
        <Fact icon={<Clock className="size-3" />} label="Window" value={hoursLabel(c.time_window_hours)} />
        <Fact icon={<GitBranch className="size-3" />} label="Hops" value={c.cycle_hops} />
      </div>
      <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-dim">
        <span>{dateTime(c.created_at)}</span>
        <span>
          {c.source === "REALTIME" ? "⚡ real-time" : c.source === "ENGINE" ? "engine" : "simulated"} · v{c.version}
        </span>
      </div>
    </button>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-1 text-dim">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 font-mono tabular text-fg">{value}</div>
    </div>
  );
}
