import { useState } from "react";
import { Search } from "lucide-react";
import { api, type Account } from "../lib/api";
import { inr } from "../lib/format";
import { AccountStatusBadge, Empty, ErrorBanner, Pager, RiskBadge, RiskMeter, Select, Spinner, cx, inputCls, useAsync } from "../components/ui";
import { useFiu } from "./FiuLayout";

interface AccountPage {
  items: Account[];
  total: number;
}

export default function Accounts() {
  const { openAccount, refreshKey } = useFiu();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [risk, setRisk] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 30;

  const { data, error, loading, reload } = useAsync(
    () => api.get<AccountPage>("/accounts", { search: query, risk_level: risk, status, page, page_size: pageSize }),
    [query, risk, status, page, refreshKey],
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-ink-900 p-2.5">
        <Select
          value={risk}
          onChange={(v) => (setRisk(v), setPage(1))}
          options={[
            { value: "ALL", label: "All tiers" },
            { value: "CRITICAL", label: "Critical (86–100)" },
            { value: "HIGH", label: "High (61–85)" },
            { value: "MEDIUM", label: "Medium (31–60)" },
            { value: "LOW", label: "Low (0–30)" },
          ]}
        />
        <Select
          value={status}
          onChange={(v) => (setStatus(v), setPage(1))}
          options={[
            { value: "ALL", label: "All statuses" },
            { value: "ACTIVE", label: "Active" },
            { value: "SUSPENDED", label: "Suspended" },
            { value: "FROZEN", label: "Frozen" },
          ]}
        />
        <form
          className="relative ml-auto w-full sm:w-80"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
            setPage(1);
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!e.target.value) setQuery("");
            }}
            placeholder="Account ID, name or login"
            className={cx(inputCls, "w-full pl-9")}
          />
        </form>
      </div>

      {error && <ErrorBanner message={error} onRetry={reload} />}

      <div className="overflow-hidden rounded-xl border border-line bg-ink-900">
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead className="bg-ink-850 text-[11px] tracking-wider text-dim uppercase">
              <tr>
                <th className="px-4 py-2.5 font-medium">Account</th>
                <th className="px-4 py-2.5 font-medium">Holder</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Risk score</th>
                <th className="px-4 py-2.5 font-medium">Tier</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data?.items.map((a) => {
                const customer = a.account_id.startsWith("ACC-");
                return (
                  <tr key={a.account_id} onClick={() => openAccount(a.account_id)} className="cursor-pointer hover:bg-ink-850/70">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-fg">{a.account_id}</span>
                        {customer && <span className="rounded bg-signal/10 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-signal">CUSTOMER</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-fg">{a.customer_name}</div>
                      {a.login_id && <div className="text-[11px] text-dim">@{a.login_id}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted">{a.account_type}</td>
                    <td className="px-4 py-2.5">
                      <RiskMeter score={a.risk_score} />
                    </td>
                    <td className="px-4 py-2.5">
                      <RiskBadge level={a.risk_level} />
                    </td>
                    <td className="px-4 py-2.5">
                      <AccountStatusBadge status={a.status} />
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular">{inr(a.balance)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && data.items.length === 0 && <Empty title="No accounts match" />}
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
