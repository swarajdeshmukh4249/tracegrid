import { ArrowDownLeft, ArrowUpRight, Users } from "lucide-react";
import { api, type Account, type FraudCase, type Transaction } from "../lib/api";
import { PATTERN_META, RISK_COLOR, dateOnly, dateTime, inr, inrCompact, num } from "../lib/format";
import { AccountStatusBadge, Drawer, Empty, ErrorBanner, PatternChip, RiskBadge, Spinner, StatusBadge, useAsync } from "./ui";

interface AccountDetail {
  account: Account;
  stats: { inflow: number; outflow: number; txn_in: number; txn_out: number; flagged_txns: number; counterparties: number };
  mode_breakdown: { mode: string; count: number; volume: number }[];
  risk_factors: { case_id: string; rule: string; pattern: keyof typeof PATTERN_META; penalty: number; kind: string; status: string; created_at: string }[];
  cases: FraudCase[];
  recent_transactions: Transaction[];
}

export default function AccountDrawer({
  accountId,
  onClose,
  onOpenCase,
}: {
  accountId: string | null;
  onClose: () => void;
  onOpenCase?: (id: string) => void;
}) {
  return (
    <Drawer open={!!accountId} onClose={onClose} width="max-w-2xl">
      {accountId && <Body key={accountId} accountId={accountId} onOpenCase={onOpenCase} />}
    </Drawer>
  );
}

function Body({ accountId, onOpenCase }: { accountId: string; onOpenCase?: (id: string) => void }) {
  const { data, error, loading, reload } = useAsync(() => api.get<AccountDetail>(`/accounts/${accountId}`), [accountId]);
  if (loading && !data)
    return (
      <div className="grid h-64 place-items-center text-muted">
        <Spinner className="size-5" />
      </div>
    );
  if (error || !data) return <div className="p-6"><ErrorBanner message={error ?? "Not found"} onRetry={reload} /></div>;

  const a = data.account;
  const s = data.stats;
  const maxMode = Math.max(1, ...data.mode_breakdown.map((m) => m.volume));
  const ringColor = RISK_COLOR[a.risk_level];

  return (
    <div>
      <div className="border-b border-line bg-[radial-gradient(600px_220px_at_90%_-20%,rgba(245,165,36,0.18),transparent),linear-gradient(to_bottom,#faf7f2,#fff)] px-6 pt-6 pb-5">
        <div className="flex items-start gap-5 pr-10">
          <div
            className="grid size-20 shrink-0 place-items-center rounded-full"
            style={{ background: `conic-gradient(${ringColor} ${a.risk_score * 3.6}deg, #e2e8f0 0deg)` }}
            aria-label={`Risk score ${a.risk_score}`}
          >
            <div className="grid size-[68px] place-items-center rounded-full bg-ink-900">
              <div className="text-center">
                <div className="font-display text-xl font-semibold tabular" style={{ color: ringColor }}>
                  {a.risk_score}
                </div>
                <div className="text-[9px] tracking-wider text-dim uppercase">risk</div>
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-lg font-semibold text-fg">{a.account_id}</h2>
              <AccountStatusBadge status={a.status} />
              {a.account_id.startsWith("ACC-") && (
                <span className="rounded bg-signal/10 px-1.5 py-0.5 text-[10px] font-semibold text-signal">CUSTOMER</span>
              )}
            </div>
            <p className="mt-0.5 text-[15px] text-fg/90">{a.customer_name}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <RiskBadge level={a.risk_level} />
              <span>{a.account_type}</span>
              <span className="text-dim">·</span>
              <span>KYC {a.kyc_status ?? "—"}</span>
              <span className="text-dim">·</span>
              <span>since {dateOnly(a.created_at)}</span>
            </div>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Box label="Balance" value={inrCompact(a.balance)} />
          <Box label="Inflow" value={inrCompact(s.inflow)} sub={`${s.txn_in} credits`} icon={<ArrowDownLeft className="size-3.5 text-low" />} />
          <Box label="Outflow" value={inrCompact(s.outflow)} sub={`${s.txn_out} debits`} icon={<ArrowUpRight className="size-3.5 text-high" />} />
          <Box label="Counterparties" value={num(s.counterparties)} sub={`${s.flagged_txns} flagged txns`} icon={<Users className="size-3.5" />} />
        </div>
      </div>

      <div className="space-y-6 px-6 py-6">
        <section>
          <Title>Volume by channel</Title>
          <div className="space-y-2">
            {data.mode_breakdown.map((m) => (
              <div key={m.mode} className="flex items-center gap-3 text-xs">
                <span className="w-12 font-mono text-muted">{m.mode}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-800">
                  <div className="h-full rounded-full bg-signal/70" style={{ width: `${(m.volume / maxMode) * 100}%` }} />
                </div>
                <span className="w-20 text-right font-mono tabular text-fg">{inrCompact(m.volume)}</span>
                <span className="w-10 text-right font-mono tabular text-dim">{m.count}</span>
              </div>
            ))}
            {data.mode_breakdown.length === 0 && <p className="text-xs text-dim">No transactions yet.</p>}
          </div>
        </section>

        <section>
          <Title>Risk penalty factors</Title>
          {data.risk_factors.length === 0 ? (
            <p className="text-xs text-dim">No detection rule has fired on this account. Score reflects baseline profiling.</p>
          ) : (
            <div className="divide-y divide-line rounded-lg border border-line">
              {data.risk_factors.map((f) => (
                <button
                  key={f.case_id}
                  onClick={() => onOpenCase?.(f.case_id)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-xs hover:bg-ink-850"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-fg">{f.rule}</div>
                    <div className="text-dim">
                      {f.case_id} · {dateTime(f.created_at)} · {f.status}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-critical/10 px-2 py-1 font-mono text-critical">
                    {f.kind === "floor" ? `floor ${f.penalty}` : `+${f.penalty}`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <Title>Associated fraud cases ({data.cases.length})</Title>
          {data.cases.length === 0 ? (
            <Empty title="No cases" hint="This account has not appeared in any investigation." />
          ) : (
            <div className="space-y-2">
              {data.cases.map((c) => (
                <button
                  key={c.case_id}
                  onClick={() => onOpenCase?.(c.case_id)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-ink-850 px-3 py-2.5 text-left hover:border-line-strong"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-fg">{c.case_id}</span>
                    <PatternChip pattern={c.pattern_type} compact />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted">{inrCompact(c.total_volume)}</span>
                    <StatusBadge status={c.status} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <Title>Recent activity</Title>
          <div className="divide-y divide-line rounded-lg border border-line">
            {data.recent_transactions.map((t) => {
              const out = t.sender_id === a.account_id;
              return (
                <div key={t.transaction_id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    {out ? <ArrowUpRight className="size-3.5 shrink-0 text-high" /> : <ArrowDownLeft className="size-3.5 shrink-0 text-low" />}
                    <span className="font-mono text-fg/90">{out ? t.receiver_id : t.sender_id}</span>
                    <span className="hidden text-dim sm:inline">{dateTime(t.timestamp)}</span>
                    {t.flagged && <span className="rounded bg-critical/15 px-1 text-[9px] font-bold text-critical">FLAG</span>}
                  </div>
                  <span className={`font-mono tabular ${out ? "text-fg" : "text-low"}`}>
                    {out ? "−" : "+"}
                    {inr(t.amount)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function Box({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-ink-900 px-3 py-2.5">
      <div className="flex items-center justify-between text-[10px] tracking-wider text-dim uppercase">
        {label}
        {icon}
      </div>
      <div className="mt-1 font-display text-lg font-semibold tabular text-fg">{value}</div>
      {sub && <div className="text-[11px] text-dim">{sub}</div>}
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return <h4 className="mb-3 text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">{children}</h4>;
}
