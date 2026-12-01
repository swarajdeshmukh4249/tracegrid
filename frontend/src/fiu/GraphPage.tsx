import { useMemo, useState } from "react";
import { ArrowRight, Crosshair, Expand, Globe2, Search } from "lucide-react";
import { api, type GraphEdge, type GraphNode } from "../lib/api";
import { RISK_COLOR, dateTime, inr, inrCompact } from "../lib/format";
import GraphView, { type VEdge, type VNode } from "../components/GraphView";
import { AccountStatusBadge, Button, ErrorBanner, Panel, RiskBadge, Segmented, Spinner, cx, inputCls, useAsync } from "../components/ui";
import { useFiu } from "./FiuLayout";

interface Subgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  backend: string;
}

export default function GraphPage() {
  const { openAccount, refreshKey } = useFiu();
  const [input, setInput] = useState("");
  const [focus, setFocus] = useState<string | null>(null);
  const [hops, setHops] = useState("2");
  const [corridors, setCorridors] = useState("25");
  const [onlySuspicious, setOnlySuspicious] = useState(true);
  const [selected, setSelected] = useState<{ kind: "node" | "edge"; id: string } | null>(null);

  const { data, error, loading, reload } = useAsync(
    () => api.get<Subgraph>("/graph/subgraph", { account_id: focus ?? undefined, hops, limit: focus ? 160 : Number(corridors) * 2 }),
    [focus, hops, corridors, refreshKey],
  );

  const { nodes, edges } = useMemo(() => {
    if (!data) return { nodes: [] as VNode[], edges: [] as VEdge[] };
    let es = data.edges;
    if (onlySuspicious) es = es.filter((e) => e.suspicious);
    const keep = new Set<string>(focus ? [focus] : []);
    es.forEach((e) => (keep.add(e.source), keep.add(e.target)));
    const maxC = Math.max(0.0001, ...data.nodes.map((n) => n.centrality));
    return {
      nodes: data.nodes
        .filter((n) => keep.has(n.id))
        .map((n) => ({
          id: n.id,
          label: n.label,
          risk_level: n.risk_level,
          risk_score: n.risk_score,
          status: n.status,
          focus: n.is_focus,
          size: 20 + Math.sqrt(n.centrality / maxC) * 26 + (n.is_focus ? 12 : 0),
        })),
      edges: es.map((e) => ({ id: e.id, source: e.source, target: e.target, amount: e.amount, suspicious: e.suspicious })),
    };
  }, [data, onlySuspicious, focus]);

  const selNode = selected?.kind === "node" ? data?.nodes.find((n) => n.id === selected.id) : undefined;
  const selEdge = selected?.kind === "edge" ? data?.edges.find((e) => e.id === selected.id) : undefined;
  const neighbours = selNode && data ? data.edges.filter((e) => e.source === selNode.id || e.target === selNode.id) : [];
  const suspiciousCount = data?.edges.filter((e) => e.suspicious).length ?? 0;

  const isolate = (id: string) => {
    setOnlySuspicious(false);
    setFocus(id.toUpperCase());
    setInput(id.toUpperCase());
    setSelected({ kind: "node", id: id.toUpperCase() });
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-ink-900 p-2.5">
        <form
          className="relative w-full sm:w-72"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) isolate(input.trim());
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Isolate account, e.g. ACC-1001"
            className={cx(inputCls, "w-full pl-9 font-mono")}
          />
        </form>
        <Segmented
          size="sm"
          value={hops}
          onChange={setHops}
          options={[
            { value: "1", label: "1st degree" },
            { value: "2", label: "2nd degree" },
            { value: "3", label: "3rd degree" },
          ]}
        />
        {!focus && (
          <Segmented
            size="sm"
            value={corridors}
            onChange={setCorridors}
            options={[
              { value: "25", label: "25 corridors" },
              { value: "50", label: "50" },
              { value: "100", label: "100" },
            ]}
          />
        )}
        <label className="flex items-center gap-2 px-2 text-xs text-muted">
          <input type="checkbox" checked={onlySuspicious} onChange={(e) => setOnlySuspicious(e.target.checked)} className="accent-[#e11d48]" />
          Suspicious corridors only
        </label>
        <div className="ml-auto flex items-center gap-2">
          {loading && <Spinner className="text-muted" />}
          {focus && (
            <Button
              variant="ghost"
              onClick={() => {
                setFocus(null);
                setOnlySuspicious(true);
                setInput("");
                setSelected(null);
              }}
            >
              <Globe2 className="size-4" /> Network overview
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={reload} />}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="overflow-hidden rounded-xl border border-line bg-ink-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 text-xs">
            <span className="text-muted">
              {focus ? (
                <>
                  Subgraph of <span className="font-mono text-fg">{focus}</span> · {hops}-hop
                </>
              ) : (
                "Network overview — flagged corridors + heaviest flows"
              )}
              <span className="ml-2 text-dim">
                {nodes.length} nodes · {edges.length} edges · <span className="text-critical">{suspiciousCount} suspicious</span>
              </span>
            </span>
            <span className="flex items-center gap-3 text-[11px] text-dim">
              {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const).map((t) => (
                <span key={t} className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ background: RISK_COLOR[t] }} />
                  {t.toLowerCase()}
                </span>
              ))}
              <span className="flex items-center gap-1">
                <span className="h-0.5 w-3 bg-critical" /> flagged
              </span>
            </span>
          </div>
          <GraphView
            nodes={nodes}
            edges={edges}
            layout={focus ? "concentric" : "cose"}
            height="min(68vh, 640px)"
            showEdgeLabels
            onNodeClick={(id) => setSelected({ kind: "node", id })}
            onEdgeClick={(id) => setSelected({ kind: "edge", id })}
          />
          <p className="border-t border-line px-4 py-2 font-mono text-[10px] text-dim">
            source: {data?.backend ?? "—"} · node size = weighted PageRank
          </p>
        </div>

        <Panel title="Inspector" subtitle="Click a node or edge">
          {!selected && (
            <div className="space-y-3 text-xs leading-relaxed text-muted">
              <p>
                <Crosshair className="mr-1 inline size-3.5" />
                Search an account to isolate its neighbourhood, then expand outward from any node.
              </p>
              <p>Red edges carry at least one transaction that a detection rule flagged.</p>
            </div>
          )}
          {selNode && (
            <div className="space-y-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold">{selNode.id}</span>
                  <AccountStatusBadge status={selNode.status} />
                </div>
                <p className="text-sm text-muted">{selNode.label}</p>
                <div className="mt-2">
                  <RiskBadge level={selNode.risk_level} score={selNode.risk_score} />
                </div>
              </div>
              <div className="flex gap-2">
                <Button onClick={() => isolate(selNode.id)}>
                  <Expand className="size-4" /> Expand
                </Button>
                <Button variant="primary" onClick={() => openAccount(selNode.id)}>
                  Account profile
                </Button>
              </div>
              <div>
                <p className="mb-2 text-[11px] tracking-wider text-dim uppercase">Connections ({neighbours.length})</p>
                <ul className="scroll-thin max-h-72 space-y-1 overflow-y-auto">
                  {neighbours.map((e) => {
                    const out = e.source === selNode.id;
                    const other = out ? e.target : e.source;
                    return (
                      <li key={e.id}>
                        <button
                          onClick={() => setSelected({ kind: "node", id: other })}
                          className={cx(
                            "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-ink-800",
                            e.suspicious && "text-critical",
                          )}
                        >
                          <span className="font-mono">
                            {out ? "→" : "←"} {other}
                          </span>
                          <span className="font-mono tabular">{inrCompact(e.amount)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
          {selEdge && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center gap-2 font-mono text-sm">
                <button className="hover:text-signal" onClick={() => setSelected({ kind: "node", id: selEdge.source })}>
                  {selEdge.source}
                </button>
                <ArrowRight className={cx("size-4", selEdge.suspicious ? "text-critical" : "text-dim")} />
                <button className="hover:text-signal" onClick={() => setSelected({ kind: "node", id: selEdge.target })}>
                  {selEdge.target}
                </button>
              </div>
              {selEdge.suspicious && (
                <span className="inline-block rounded bg-critical/15 px-2 py-0.5 text-[10px] font-bold text-critical">SUSPICIOUS CORRIDOR</span>
              )}
              <dl className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-dim">Total transferred</dt>
                  <dd className="font-mono text-fg">{inr(selEdge.amount)}</dd>
                </div>
                <div>
                  <dt className="text-dim">Transfers</dt>
                  <dd className="font-mono text-fg">{selEdge.txn_count}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-dim">Last transfer</dt>
                  <dd className="font-mono text-fg">{dateTime(selEdge.last_timestamp)}</dd>
                </div>
              </dl>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
