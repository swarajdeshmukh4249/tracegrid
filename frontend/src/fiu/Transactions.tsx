import { useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Search } from "lucide-react";
import { api, type Transaction } from "../lib/api";
import { dateTime, inr } from "../lib/format";
import { Empty, ErrorBanner, Pager, Segmented, Select, Spinner, cx, inputCls, useAsync } from "../components/ui";
import { useFiu } from "./FiuLayout";

interface TxnPage {
  items: Transaction[];
  total: number;
  page: number;
  page_size: number;
}

export default function Transactions() {
  const { openAccount, openCase, refreshKey } = useFiu();
  const [status, setStatus] = useState("ALL");
  const [mode, setMode] = useState("ALL");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const { data, error, loading, reload } = useAsync(
    () => api.get<TxnPage>("/transactions", { status, mode, search: query, page, page_size: pageSize }),
    [status, mode, query, page, refreshKey],
    20000,
  );

  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-ink-900 p-2.5">
        <Segmented
          value={status}
          onChange={(v) => reset(() => setStatus(v))}
          options={[
            { value: "ALL", label: "All" },
            { value: "FLAGGED", label: "Cyclic / flagged" },
            { value: "CLEAN", label: "Clean" },
          ]}
        />
        <Select
          value={mode}
          onChange={(v) => reset(() => setMode(v))}
          options={[{ value: "ALL", label: "All channels" }, ...["UPI", "IMPS", "NEFT", "RTGS"].map((m) => ({ value: m, label: m }))]}
        />
        <form
          className="relative ml-auto w-full sm:w-80"
          onSubmit={(e) => {
            e.preventDefault();
            reset(() => setQuery(search.trim()));
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!e.target.value) reset(() => setQuery(""));
            }}
            placeholder="Txn ID, account ID or customer name"
            className={cx(inputCls, "w-full pl-9")}
          />
        </form>
      </div>

      {error && <ErrorBanner message={error} onRetry={reload} />}

      <div className="overflow-hidden rounded-xl border border-line bg-ink-900">
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-[13px]">
            <thead className="bg-ink-850 text-[11px] tracking-wider text-dim uppercase">
              <tr>
                <th className="px-4 py-2.5 font-medium">Transaction</th>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Sender → Receiver</th>
                <th className="px-4 py-2.5 font-medium">Mode</th>
                <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Graph sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data?.items.map((t) => (
                <tr key={t.transaction_id} className={cx("hover:bg-ink-850/70", t.flagged && "bg-critical/[0.035]")}>
                  <td className="px-4 py-2.5 font-mono text-xs text-fg">{t.transaction_id}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-muted">{dateTime(t.timestamp)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2 text-xs">
                      <button onClick={() => openAccount(t.sender_id)} className="text-left hover:text-signal">
                        <div className="font-mono">{t.sender_id}</div>
                        <div className="max-w-36 truncate text-[11px] text-dim">{t.sender_name}</div>
                      </button>
                      <ArrowRight className={cx("size-3.5 shrink-0", t.flagged ? "text-critical" : "text-dim")} />
                      <button onClick={() => openAccount(t.receiver_id)} className="text-left hover:text-signal">
                        <div className="font-mono">{t.receiver_id}</div>
                        <div className="max-w-36 truncate text-[11px] text-dim">{t.receiver_name}</div>
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-ink-700 px-1.5 py-0.5 font-mono text-[10px]">{t.mode}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular">{inr(t.amount)}</td>
                  <td className="px-4 py-2.5">
                    {t.flagged ? (
                      <button
                        onClick={() => t.case_ids?.[0] && openCase(t.case_ids[0])}
                        title={t.flag_rule}
                        className="inline-flex items-center gap-1.5 rounded-md bg-critical/12 px-2 py-1 text-[10px] font-bold tracking-wider text-critical ring-1 ring-critical/30 ring-inset hover:bg-critical/20"
                      >
                        <AlertTriangle className="size-3" />
                        {t.flag_rule === "RULE-CIRCULAR-01" || !t.flag_rule ? "CYCLIC RING" : t.flag_rule.replace("RULE-", "").replace(/-\d+$/, "")}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-low/80">
                        <CheckCircle2 className="size-3" /> Normal Clean
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {t.graph_sync_status === "SYNCED" ? (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-signal">
                        <span className="size-1.5 rounded-full bg-signal" /> SYNCED
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1.5 font-mono text-[10px] text-medium"
                        title="Stored in the MongoDB graph mirror; awaiting Neo4j replication"
                      >
                        <CircleDashed className="size-3" /> PENDING
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && data.items.length === 0 && <Empty title="No transactions" hint="Try a different filter or search term." />}
        {loading && !data && (
          <div className="grid h-40 place-items-center text-muted">
            <Spinner />
          </div>
        )}
        {data && <Pager page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </div>
    </div>
  );
}
