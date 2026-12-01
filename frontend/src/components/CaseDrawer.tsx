import { useMemo, useState } from "react";
import { AlertOctagon, ArrowRight, Clock, Fingerprint, GitBranch, History, Layers, RefreshCw, ShieldAlert, Wallet } from "lucide-react";
import { ApiError, api, type Account, type CaseStatus, type FraudCase, type Transaction } from "../lib/api";
import { dateTime, hoursLabel, inr, inrCompact, timeOnly } from "../lib/format";
import GraphView, { type VEdge, type VNode } from "./GraphView";
import { Button, Drawer, ErrorBanner, PatternChip, RiskBadge, Spinner, StatusBadge, cx, inputCls, useAsync, useToast } from "./ui";

interface CaseDetail {
  case: FraudCase;
  transactions_detail: Transaction[];
  accounts_detail: Account[];
}

const NEXT: Record<CaseStatus, CaseStatus[]> = {
  Open: ["Investigating", "Resolved"],
  Investigating: ["Resolved", "Open"],
  Resolved: ["Investigating"],
};

export function getAnalyst(): string {
  try {
    return localStorage.getItem("tg_analyst") || "FIU Analyst";
  } catch {
    return "FIU Analyst";
  }
}

export default function CaseDrawer({
  caseId,
  onClose,
  onChanged,
  onOpenAccount,
}: {
  caseId: string | null;
  onClose: () => void;
  onChanged?: () => void;
  onOpenAccount?: (id: string) => void;
}) {
  return (
    <Drawer open={!!caseId} onClose={onClose} width="max-w-4xl">
      {caseId && <CaseBody key={caseId} caseId={caseId} onChanged={onChanged} onOpenAccount={onOpenAccount} />}
    </Drawer>
  );
}

function CaseBody({ caseId, onChanged, onOpenAccount }: { caseId: string; onChanged?: () => void; onOpenAccount?: (id: string) => void }) {
  const { data, error, loading, reload, setData } = useAsync(() => api.get<CaseDetail>(`/fraud-cases/${caseId}`), [caseId]);
  const toast = useToast();

  const graph = useMemo(() => {
    if (!data) return { nodes: [] as VNode[], edges: [] as VEdge[] };
    const nodes: VNode[] = data.accounts_detail.map((a) => ({
      id: a.account_id,
      label: a.customer_name,
      risk_level: a.risk_level,
      status: a.status,
      size: 40,
      focus: data.case.ordered_cycle_path[0] === a.account_id,
    }));
    const edges: VEdge[] = data.transactions_detail.map((t, i) => ({
      id: t.transaction_id,
      source: t.sender_id,
      target: t.receiver_id,
      amount: t.amount,
      label: `${data.case.pattern_type === "CIRCULAR_ROUTING" ? `#${i + 1} ` : ""}${inrCompact(t.amount)}`,
      suspicious: true,
    }));
    return { nodes, edges };
  }, [data]);

  if (loading && !data)
    return (
      <div className="grid h-64 place-items-center text-muted">
        <Spinner className="size-5" />
      </div>
    );
  if (error || !data) return <div className="p-6"><ErrorBanner message={error ?? "Case not found"} onRetry={reload} /></div>;

  const c = data.case;
  const first = data.transactions_detail[0];
  const last = data.transactions_detail[data.transactions_detail.length - 1];
  const retention =
    c.pattern_type === "CIRCULAR_ROUTING" && first && last ? Math.min(100, (last.amount / first.amount) * 100) : null;
  const names = Object.fromEntries(data.accounts_detail.map((a) => [a.account_id, a.customer_name]));

  return (
    <div>
      {/* header */}
      <div className="border-b border-line bg-[radial-gradient(600px_220px_at_90%_-20%,rgba(245,165,36,0.18),transparent),linear-gradient(to_bottom,#faf7f2,#fff)] px-6 pt-5 pb-5">
        <div className="flex flex-wrap items-center gap-2 pr-10 text-xs text-muted">
          <span className="font-mono">{c.detection_rule}</span>
          <span className="text-dim">·</span>
          <span>{c.source === "REALTIME" ? "Real-time hook" : c.source === "ENGINE" ? "Batch engine" : "Simulation daemon"}</span>
          <span className="text-dim">·</span>
          <span>opened {dateTime(c.created_at)}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="font-mono text-xl font-semibold tracking-tight text-fg">{c.case_id}</h2>
          <RiskBadge level={c.risk_level} />
          <StatusBadge status={c.status} />
          <span className="rounded bg-ink-700 px-1.5 py-0.5 font-mono text-[10px] text-muted">v{c.version}</span>
        </div>
        <div className="mt-2">
          <PatternChip pattern={c.pattern_type} />
        </div>
        <p className="mt-3 max-w-3xl rounded-lg border border-critical/20 bg-critical/[0.06] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#881337]">
          <AlertOctagon className="mr-1.5 -mt-0.5 inline size-4 text-critical" />
          {c.reason}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Stat icon={<Layers className="size-3.5" />} label="Accounts" value={c.accounts.length} />
          <Stat icon={<Wallet className="size-3.5" />} label="Volume" value={inrCompact(c.total_volume)} />
          <Stat icon={<Clock className="size-3.5" />} label="Time window" value={hoursLabel(c.time_window_hours)} />
          <Stat icon={<GitBranch className="size-3.5" />} label="Hops" value={c.cycle_hops} />
          <Stat
            icon={<ShieldAlert className="size-3.5" />}
            label={retention !== null ? "Capital retained" : "Transactions"}
            value={retention !== null ? `${retention.toFixed(1)}%` : c.transactions.length}
          />
        </div>
      </div>

      <div className="space-y-6 px-6 py-6">
        {/* flow graph */}
        <section>
          <SectionTitle>Fund flow</SectionTitle>
          {c.ordered_cycle_path.length > 0 && c.pattern_type === "CIRCULAR_ROUTING" && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {c.ordered_cycle_path.map((a, i) => (
                <span key={i} className="flex items-center gap-1.5">
                  <button
                    onClick={() => onOpenAccount?.(a)}
                    className={cx(
                      "rounded-md border px-2 py-1 font-mono text-xs",
                      i === 0 || i === c.ordered_cycle_path.length - 1
                        ? "border-critical/40 bg-critical/10 text-critical"
                        : "border-line-strong bg-white text-fg hover:border-signal/40",
                    )}
                  >
                    {a}
                  </button>
                  {i < c.ordered_cycle_path.length - 1 && <ArrowRight className="size-3.5 text-critical" />}
                </span>
              ))}
            </div>
          )}
          <div className="overflow-hidden rounded-lg border border-line">
            <GraphView
              nodes={graph.nodes}
              edges={graph.edges}
              layout={c.pattern_type === "CIRCULAR_ROUTING" ? "circle" : "breadthfirst"}
              height={340}
              alwaysLabels
              onNodeClick={(id) => onOpenAccount?.(id)}
            />
          </div>
        </section>

        {/* ordered sequence */}
        <section>
          <SectionTitle>{c.pattern_type === "CIRCULAR_ROUTING" ? "Ordered cycle sequence" : "Transaction sequence"}</SectionTitle>
          <div className="scroll-thin overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="bg-ink-850 text-[11px] tracking-wider text-muted uppercase">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Transaction</th>
                  <th className="px-3 py-2 font-medium">Flow</th>
                  <th className="px-3 py-2 font-medium">Mode</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.transactions_detail.map((t, i) => {
                  const prev = data.transactions_detail[i - 1];
                  const gap = prev ? (new Date(t.timestamp).getTime() - new Date(prev.timestamp).getTime()) / 3600000 : null;
                  return (
                    <tr key={t.transaction_id} className="hover:bg-ink-850/60">
                      <td className="px-3 py-2.5 font-mono text-xs text-dim">{String(i + 1).padStart(2, "0")}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-xs text-fg">{dateTime(t.timestamp)}</div>
                        <div className="font-mono text-[10px] text-dim">
                          {timeOnly(t.timestamp)}
                          {gap !== null && ` · +${hoursLabel(gap)}`}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted">{t.transaction_id}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          <span title={names[t.sender_id]}>{t.sender_id}</span>
                          <ArrowRight className="size-3 text-critical" />
                          <span title={names[t.receiver_id]}>{t.receiver_id}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="rounded bg-ink-700 px-1.5 py-0.5 font-mono text-[10px] text-fg/80">{t.mode}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular text-fg">{inr(t.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* accounts */}
        <section>
          <SectionTitle>Involved accounts</SectionTitle>
          <div className="grid gap-2 sm:grid-cols-2">
            {data.accounts_detail.map((a) => (
              <button
                key={a.account_id}
                onClick={() => onOpenAccount?.(a.account_id)}
                className="flex items-center justify-between gap-3 rounded-lg border border-line bg-ink-850 px-3 py-2.5 text-left hover:border-line-strong"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs text-fg">{a.account_id}</div>
                  <div className="truncate text-xs text-muted">{a.customer_name}</div>
                </div>
                <RiskBadge level={a.risk_level} score={a.risk_score} />
              </button>
            ))}
          </div>
          <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-dim">
            <Fingerprint className="size-3.5" />
            {c.cycle_fingerprint} · {c.case_key}
          </p>
        </section>

        {/* status workflow */}
        <StatusUpdater
          c={c}
          onUpdated={(updated) => {
            setData({ ...data, case: updated });
            onChanged?.();
            toast({ tone: "success", title: `${updated.case_id} → ${updated.status}`, body: `Saved as version ${updated.version}.` });
          }}
          onConflict={reload}
        />

        {/* notes timeline */}
        <section>
          <SectionTitle>
            <History className="mr-1.5 inline size-3.5" />
            Analyst notes & audit trail
          </SectionTitle>
          {c.analyst_notes.length === 0 ? (
            <p className="text-xs text-dim">No analyst activity yet.</p>
          ) : (
            <ol className="relative space-y-4 border-l border-line pl-5">
              {[...c.analyst_notes].reverse().map((n, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1 -left-[25px] size-2.5 rounded-full border-2 border-ink-900 bg-signal" />
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-medium text-fg">{n.analyst}</span>
                    <span className="text-dim">{dateTime(n.timestamp)}</span>
                    {n.from_status !== n.to_status && (
                      <span className="text-muted">
                        {n.from_status} → <span className="text-fg">{n.to_status}</span>
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-fg/85">{n.note}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function StatusUpdater({
  c,
  onUpdated,
  onConflict,
}: {
  c: FraudCase;
  onUpdated: (c: FraudCase) => void;
  onConflict: () => void;
}) {
  const [status, setStatus] = useState<CaseStatus>(NEXT[c.status][0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ message: string; version: number } | null>(null);
  const options: CaseStatus[] = [...NEXT[c.status], c.status];

  const submit = async () => {
    if (note.trim().length < 3) {
      setErr("Analyst notes are mandatory for every status change.");
      return;
    }
    setBusy(true);
    setErr(null);
    setConflict(null);
    try {
      const res = await api.patch<{ case: FraudCase }>(`/fraud-cases/${c.case_id}/status`, {
        status,
        note: note.trim(),
        analyst: getAnalyst(),
        current_version: c.version,
      });
      setNote("");
      onUpdated(res.case);
      setStatus(NEXT[res.case.status][0]);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict({ message: e.message, version: e.data?.detail?.current_version });
      } else setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-line bg-ink-850 p-4">
      <div className="flex items-center justify-between">
        <SectionTitle className="mb-0">Case workflow</SectionTitle>
        <span className="font-mono text-[11px] text-dim">
          editing v{c.version} as {getAnalyst()}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={cx(
              "rounded-lg border px-3 py-1.5 text-xs font-medium",
              status === s ? "border-signal/60 bg-signal/10 text-signal" : "border-line-strong text-muted hover:text-fg",
            )}
          >
            {s === c.status ? `Keep ${s} (add note)` : `Move to ${s}`}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        placeholder="Mandatory analyst note — evidence reviewed, next steps, disposition rationale…"
        className={cx(inputCls, "mt-3 h-auto w-full resize-y py-2 leading-relaxed")}
      />
      {err && <p className="mt-2 text-xs text-critical">{err}</p>}
      {conflict && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-medium/30 bg-medium/10 px-3 py-2 text-xs text-medium">
          <span>{conflict.message}</span>
          <button onClick={onConflict} className="flex items-center gap-1 rounded-md border border-medium/40 px-2 py-1 hover:bg-medium/10">
            <RefreshCw className="size-3" /> Load v{conflict.version}
          </button>
        </div>
      )}
      <div className="mt-3 flex justify-end">
        <Button variant="primary" onClick={submit} disabled={busy}>
          {busy && <Spinner />}
          {status === c.status ? "Add note" : `Update to ${status}`}
        </Button>
      </div>
    </section>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-ink-900 px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] tracking-wider text-dim uppercase">
        {icon}
        {label}
      </div>
      <div className="mt-1 font-display text-base font-semibold tabular text-fg">{value}</div>
    </div>
  );
}

function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h4 className={cx("mb-3 text-[11px] font-semibold tracking-[0.1em] text-muted uppercase", className)}>{children}</h4>;
}
