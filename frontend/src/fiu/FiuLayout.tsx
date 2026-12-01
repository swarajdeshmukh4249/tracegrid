import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useOutletContext } from "react-router-dom";
import { ArrowUpRight, Banknote, Cpu, FolderKanban, LayoutDashboard, Network, Pencil, Users } from "lucide-react";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";
import AccountDrawer from "../components/AccountDrawer";
import CaseDrawer, { getAnalyst } from "../components/CaseDrawer";
import { Button, Spinner, cx, useToast } from "../components/ui";
import { Mark, Wordmark } from "../components/brand";

export interface FiuCtx {
  openCase: (id: string) => void;
  openAccount: (id: string) => void;
  refreshKey: number;
  bump: () => void;
}
export const useFiu = () => useOutletContext<FiuCtx>();

const NAV = [
  { to: "/fiu", label: "Dashboard", icon: LayoutDashboard, end: true, blurb: "Today's exposure at a glance" },
  { to: "/fiu/cases", label: "Fraud Cases", icon: FolderKanban, blurb: "Triage, investigate, resolve" },
  { to: "/fiu/graph", label: "Graph Intelligence", icon: Network, blurb: "Follow money across the network" },
  { to: "/fiu/transactions", label: "Transactions", icon: Banknote, blurb: "Every transfer on the ledger" },
  { to: "/fiu/accounts", label: "Accounts & Entities", icon: Users, blurb: "Risk-ranked account directory" },
];

interface Health {
  graph_backend: string;
  pending_graph_sync: number;
  daemon_alive: boolean;
  daemon_last_tick: string | null;
}

export default function FiuLayout() {
  const [caseId, setCaseId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [health, setHealth] = useState<Health | null>(null);
  const [analyst, setAnalyst] = useState(getAnalyst());
  const [editing, setEditing] = useState(false);
  const [running, setRunning] = useState(false);
  const toast = useToast();
  const loc = useLocation();
  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    const load = () => api.get<Health>("/system/health").then(setHealth).catch(() => setHealth(null));
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    document.title = "TraceGrid · FIU";
  }, []);

  const saveAnalyst = (v: string) => {
    setAnalyst(v);
    try {
      localStorage.setItem("tg_analyst", v || "FIU Analyst");
    } catch {
      /* storage unavailable */
    }
  };

  const runEngine = async () => {
    setRunning(true);
    try {
      const r = await api.post<{ result: Record<string, number> }>("/engine/run");
      const found = r.result.circular_routing + r.result.structuring_smurfing + r.result.high_velocity_burst + r.result.rapid_forwarding;
      toast({
        tone: found ? "alert" : "success",
        title: found ? `Detection engine opened ${found} new case${found > 1 ? "s" : ""}` : "Detection engine: no new patterns",
        body: `Scanned ${r.result.transactions_scanned.toLocaleString("en-IN")} transactions across 4 rules.`,
      });
      bump();
    } catch (e) {
      toast({ tone: "error", title: "Engine run failed", body: (e as Error).message });
    } finally {
      setRunning(false);
    }
  };

  const current = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to))) ?? NAV[0];

  return (
    <div className="paper min-h-full text-fg">
      {/* sidebar */}
      <aside className="fixed inset-y-3 left-3 z-30 hidden w-64 flex-col rounded-[28px] bg-fg text-white lg:flex">
        <NavLink to="/" className="px-6 pt-6 pb-8">
          <Wordmark dark sub="FIU console" />
        </NavLink>
        <nav className="flex flex-col gap-1 px-3">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cx(
                  "group flex items-center gap-3 rounded-full px-4 py-2.5 text-[14px] transition-all",
                  isActive ? "bg-white font-semibold text-fg" : "text-white/65 hover:bg-white/10 hover:text-white",
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cx("grid size-7 place-items-center rounded-full", isActive ? "bg-gradient-to-br from-signal to-amber text-white" : "")}>
                    <n.icon className="size-4" />
                  </span>
                  {n.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mx-3 mt-6 rounded-[22px] bg-white/[0.06] p-4 text-[12px] ring-1 ring-white/10">
          <SystemRow ok={!!health?.daemon_alive} label="Simulation daemon" value={health?.daemon_alive ? timeAgo(health.daemon_last_tick) : "offline"} />
          <SystemRow
            ok={health?.graph_backend === "neo4j"}
            warn={health?.graph_backend === "mongodb-fallback"}
            label="Graph store"
            value={health ? (health.graph_backend === "neo4j" ? "Neo4j" : "Mongo fallback") : "—"}
          />
          {health && health.pending_graph_sync > 0 && (
            <p className="mt-2 text-white/40">{health.pending_graph_sync.toLocaleString("en-IN")} edges awaiting Neo4j</p>
          )}
        </div>

        <div className="mt-auto p-3">
          <div className="flex items-center gap-3 rounded-[22px] bg-white/[0.06] p-3 ring-1 ring-white/10">
            <img src="/img/portrait-analyst.jpg" alt="" className="size-11 rounded-full object-cover ring-2 ring-amber/70" />
            <div className="min-w-0 flex-1">
              {editing ? (
                <input
                  autoFocus
                  aria-label="Analyst name"
                  value={analyst}
                  onChange={(e) => saveAnalyst(e.target.value)}
                  onBlur={() => setEditing(false)}
                  onKeyDown={(e) => e.key === "Enter" && setEditing(false)}
                  className="w-full rounded-md bg-white/10 px-2 py-1 text-sm text-white outline-none"
                />
              ) : (
                <button onClick={() => setEditing(true)} className="group flex w-full items-center gap-1.5 text-left">
                  <span className="truncate text-sm font-semibold">{analyst}</span>
                  <Pencil className="size-3 text-white/40 group-hover:text-white" />
                </button>
              )}
              <p className="text-[11px] text-white/50">Signed in · analyst</p>
            </div>
          </div>
          <NavLink to="/bank/login" className="mt-2 flex items-center justify-between rounded-full px-4 py-2.5 text-[13px] text-white/60 hover:bg-white/10 hover:text-white">
            NetBanking portal <ArrowUpRight className="size-4" />
          </NavLink>
        </div>
      </aside>

      <div className="lg:pl-[17.5rem]">
        {/* top bar */}
        <header className="sticky top-0 z-20 bg-ink-950/80 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3 px-4 pt-5 pb-4 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <NavLink to="/" className="lg:hidden">
                <Mark size={36} />
              </NavLink>
              <div className="min-w-0">
                <h1 key={current.to} className="rise truncate text-[26px] leading-tight font-semibold sm:text-[30px]">
                  {current.label}
                </h1>
                <p className="hidden text-sm text-muted sm:block">{current.blurb}</p>
              </div>
            </div>
            <Button onClick={runEngine} disabled={running} title="Run all four detection rules over the last 14 days">
              {running ? <Spinner /> : <Cpu className="size-4" />}
              <span className="hidden sm:inline">Run detection</span>
            </Button>
          </div>
          <nav className="scroll-thin flex gap-1.5 overflow-x-auto px-4 pb-3 lg:hidden">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  cx("flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium", isActive ? "bg-fg text-white" : "bg-white text-muted ring-1 ring-line")
                }
              >
                <n.icon className="size-3.5" />
                {n.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main key={loc.pathname} className="rise px-4 pt-2 pb-10 sm:px-8">
          <Outlet context={{ openCase: setCaseId, openAccount: setAccountId, refreshKey, bump } satisfies FiuCtx} />
        </main>
      </div>

      <CaseDrawer caseId={caseId} onClose={() => setCaseId(null)} onChanged={bump} onOpenAccount={setAccountId} />
      <AccountDrawer
        accountId={accountId}
        onClose={() => setAccountId(null)}
        onOpenCase={(id) => {
          setAccountId(null);
          setCaseId(id);
        }}
      />
    </div>
  );
}

function SystemRow({ ok, warn, label, value }: { ok: boolean; warn?: boolean; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className="flex items-center gap-2 text-white/70">
        <span className={cx("size-1.5 rounded-full", ok ? "pulse-dot bg-low" : warn ? "bg-amber" : "bg-critical")} />
        {label}
      </span>
      <span className="font-mono text-[11px] text-white/45">{value}</span>
    </div>
  );
}

/** Kept for older imports: the TraceGrid mark. */
export function Logo({ size = 32 }: { size?: number }) {
  return <Mark size={size} />;
}
