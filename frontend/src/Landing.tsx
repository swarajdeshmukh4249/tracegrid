import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, ArrowUpRight, Network, RefreshCcw, Repeat2, ScanSearch, Split, Zap } from "lucide-react";
import { api, type Transaction } from "./lib/api";
import { inrCompact } from "./lib/format";
import { CountUp, Marquee, Orbit, PhotoCircle, Reveal, Wordmark } from "./components/brand";

const RULES = [
  { icon: Repeat2, id: "RULE-CIRCULAR-01", name: "Circular routing", stat: "3–6", unit: "hops", desc: "Money that leaves an account and finds its way back inside 72 hours, with at least 75% of it intact." },
  { icon: Split, id: "RULE-SMURFING-02", name: "Structuring", stat: "≥3", unit: "mules", desc: "One origin fans out to mule accounts that quietly consolidate into a single recipient within a day." },
  { icon: Zap, id: "RULE-VELOCITY-03", name: "Velocity burst", stat: ">5", unit: "per hour", desc: "An account suddenly fires off a rapid burst of outbound transfers inside a sixty-minute window." },
  { icon: RefreshCcw, id: "RULE-RAPID-04", name: "Rapid pass-through", stat: "85%", unit: "in 2 h", desc: "Funds land and leave almost immediately — the intermediary is a pipe, not a destination." },
];

const STEPS = [
  { n: "01", img: "/img/card-online.jpg", title: "Every transfer, captured", body: "UPI, IMPS, NEFT and RTGS payments settle into MongoDB as the authoritative ledger — balances move atomically, overdrafts are impossible." },
  { n: "02", img: "/img/servers.jpg", title: "Mirrored into a money graph", body: "Each payment becomes a directed TRANSFERRED edge in Neo4j (or the MongoDB fallback), so relationships are queryable the instant they exist." },
  { n: "03", img: "/img/analyst.jpg", title: "Surfaced to an analyst", body: "Loops, fan-outs and bursts open cases with the full ordered sequence. Analysts triage with version-checked updates — no silent overwrites." },
];

export default function Landing() {
  const [stats, setStats] = useState<{ today: number; total: number; open: number } | null>(null);
  const [feed, setFeed] = useState<Transaction[]>([]);

  useEffect(() => {
    document.title = "TraceGrid — follow the money";
    api
      .get<{ today: { total: number }; total: { total: number; Open: number } }>("/fraud-cases/daily-stats", { tz_offset: new Date().getTimezoneOffset() })
      .then((d) => setStats({ today: d.today.total, total: d.total.total, open: d.total.Open }))
      .catch(() => {});
    api
      .get<{ items: Transaction[] }>("/transactions", { page_size: 16 })
      .then((d) => setFeed(d.items))
      .catch(() => {});
  }, []);

  return (
    <div className="paper min-h-full overflow-x-hidden text-fg">
      {/* nav */}
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 pt-6 sm:px-8">
        <Wordmark />
        <nav className="hidden items-center gap-1 rounded-full border border-line bg-white/70 p-1 text-sm backdrop-blur md:flex">
          <a href="#how" className="rounded-full px-4 py-1.5 text-muted hover:text-fg">How it works</a>
          <a href="#rules" className="rounded-full px-4 py-1.5 text-muted hover:text-fg">Detection</a>
          <a href="#portals" className="rounded-full px-4 py-1.5 text-muted hover:text-fg">Portals</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/bank/login" className="hidden rounded-full border border-fg/15 px-4 py-2 text-sm font-medium hover:bg-white sm:inline-block">
            NetBanking
          </Link>
          <Link to="/fiu" className="rounded-full bg-fg px-4 py-2 text-sm font-semibold text-white hover:bg-black">
            Investigator login
          </Link>
        </div>
      </header>

      {/* hero */}
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 pt-14 pb-10 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <p className="rise inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-muted shadow-sm ring-1 ring-line">
            <span className="pulse-dot size-2 rounded-full bg-signal" /> Real-time anti-money-laundering intelligence
          </p>
          <h1 className="rise mt-6 text-[44px] leading-[0.98] font-semibold sm:text-[68px] lg:text-[80px]" style={{ "--d": "80ms" } as React.CSSProperties}>
            Every rupee
            <br />
            leaves a <span className="ember-text italic">trail.</span>
          </h1>
          <p className="rise mt-6 max-w-lg text-[17px] leading-relaxed text-muted" style={{ "--d": "160ms" } as React.CSSProperties}>
            TraceGrid writes each payment to a ledger and a living money graph, then checks it against laundering patterns the
            moment it lands — so a loop of four transfers becomes a case before the fourth one settles.
          </p>
          <div className="rise mt-8 flex flex-wrap gap-3" style={{ "--d": "240ms" } as React.CSSProperties}>
            <Link to="/fiu" className="group inline-flex items-center gap-2 rounded-full bg-fg px-6 py-3.5 text-[15px] font-semibold text-white hover:bg-black">
              Open the FIU console <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link to="/bank/login" className="inline-flex items-center gap-2 rounded-full border border-fg/20 bg-white/60 px-6 py-3.5 text-[15px] font-semibold hover:bg-white">
              Try NetBanking
            </Link>
          </div>
          <dl className="rise mt-12 grid max-w-md grid-cols-3 gap-6" style={{ "--d": "320ms" } as React.CSSProperties}>
            <Stat label="cases today" value={stats?.today} />
            <Stat label="cases on file" value={stats?.total} />
            <Stat label="awaiting triage" value={stats?.open} />
          </dl>
        </div>

        {/* photo constellation */}
        <div className="relative mx-auto h-[440px] w-full max-w-[560px] sm:h-[540px]">
          <Orbit size={560} className="top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 scale-[0.8] sm:scale-100" />
          <PhotoCircle src="/img/hero-pay.jpg" alt="Customer paying by phone at a shop counter" size={340} className="rise absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 max-sm:!size-[260px]" />
          <PhotoCircle src="/img/analyst.jpg" alt="Analyst working on a laptop" size={150} className="rise animate-float absolute top-2 right-4 max-sm:!size-[110px]" style={{ "--d": "200ms" } as React.CSSProperties} />
          <PhotoCircle src="/img/card-online.jpg" alt="Paying online with a card" size={120} className="rise absolute bottom-6 left-0 max-sm:!size-[90px]" style={{ "--d": "300ms", animation: "float 7s ease-in-out infinite" } as React.CSSProperties} />

          <div className="rise absolute bottom-16 right-0 w-64 rounded-2xl bg-white p-3.5 shadow-[0_20px_50px_-20px_rgba(22,20,18,0.35)] ring-1 ring-line sm:right-[-12px]" style={{ "--d": "500ms" } as React.CSSProperties}>
            <div className="flex items-center gap-2 text-xs font-semibold text-critical">
              <AlertTriangle className="size-4" /> Cycle closed · CRITICAL
            </div>
            <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-muted">ACC-1001 → 1002 → 1004 → 1005 → 1001</p>
            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span className="text-dim">95% capital retained</span>
              <span className="rounded-full bg-critical/10 px-2 py-0.5 font-semibold text-critical">risk 90</span>
            </div>
          </div>
          <div className="rise absolute top-24 left-0 flex items-center gap-2 rounded-full bg-fg px-3.5 py-2 text-xs font-medium text-white shadow-xl sm:left-2" style={{ "--d": "650ms" } as React.CSSProperties}>
            <span className="size-1.5 rounded-full bg-amber" /> ₹95,000 · IMPS · screened instantly
          </div>
        </div>
      </section>

      {/* live ticker */}
      {feed.length > 0 && (
        <div className="border-y border-line bg-white/50 py-3">
          <Marquee>
            {feed.map((t) => (
              <span key={t.transaction_id} className="flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs whitespace-nowrap ring-1 ring-line">
                <span className={`size-1.5 rounded-full ${t.flagged ? "bg-critical" : "bg-low"}`} />
                <span className="font-mono text-dim">{t.transaction_id}</span>
                <span className="font-mono">{t.sender_id}</span>
                <ArrowRight className="size-3 text-dim" />
                <span className="font-mono">{t.receiver_id}</span>
                <span className="font-semibold">{inrCompact(t.amount)}</span>
                <span className="text-dim">{t.mode}</span>
                {t.flagged && <span className="font-semibold text-critical">flagged</span>}
              </span>
            ))}
          </Marquee>
        </div>
      )}

      {/* how it works */}
      <section id="how" className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-semibold text-signal">How it works</p>
          <h2 className="mt-3 text-4xl font-semibold sm:text-5xl">From payment to case file in one heartbeat.</h2>
        </Reveal>
        <div className="mt-14 grid gap-10 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <Reveal key={s.n} delay={i * 120}>
              <div className="relative">
                <PhotoCircle src={s.img} alt="" size={200} className="max-sm:!size-[160px]" />
                <span className="absolute top-2 left-[164px] grid size-12 place-items-center rounded-full bg-fg font-display text-sm font-semibold text-white ring-4 ring-ink-950 max-sm:left-[128px]">
                  {s.n}
                </span>
              </div>
              <h3 className="mt-7 text-2xl font-semibold">{s.title}</h3>
              <p className="mt-2 leading-relaxed text-muted">{s.body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* rules — dark band */}
      <section id="rules" className="relative overflow-hidden bg-fg py-24 text-white">
        <Orbit size={760} tone="light" className="-top-64 -right-64 opacity-60" />
        <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-amber">The detection engine</p>
              <h2 className="mt-3 text-4xl font-semibold sm:text-5xl">Four patterns launderers can't hide.</h2>
            </div>
            <p className="max-w-sm text-white/60">
              Circular routing fires in real time on every transfer. All four rules sweep the network every fifteen minutes.
            </p>
          </Reveal>
          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {RULES.map((r, i) => (
              <Reveal key={r.id} delay={i * 100}>
                <div className="group h-full rounded-[28px] bg-white/[0.06] p-6 ring-1 ring-white/10 transition hover:bg-white/[0.1]">
                  <div className="flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-full bg-gradient-to-br from-signal to-amber">
                      <r.icon className="size-5 text-white" />
                    </span>
                    <span className="font-mono text-[10px] text-white/40">{r.id}</span>
                  </div>
                  <p className="mt-8 font-display text-5xl font-semibold">
                    {r.stat}
                    <span className="ml-1.5 text-base font-medium text-white/50">{r.unit}</span>
                  </p>
                  <h3 className="mt-4 text-xl font-semibold">{r.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-white/60">{r.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* portals */}
      <section id="portals" className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-semibold text-signal">Two portals, one graph</p>
          <h2 className="mt-3 text-4xl font-semibold sm:text-5xl">Step into either side of the story.</h2>
        </Reveal>
        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <Reveal>
            <PortalCard
              to="/fiu"
              img="/img/team.jpg"
              eyebrow="Financial Intelligence Unit"
              title="The investigator console"
              body="Dashboard, case triage with optimistic locking, ordered cycle reconstruction and an interactive money graph."
              icon={<ScanSearch className="size-5" />}
            />
          </Reveal>
          <Reveal delay={120}>
            <PortalCard
              to="/bank/login"
              img="/img/hero-pay.jpg"
              eyebrow="GridBank NetBanking"
              title="The customer's bank"
              body="Open an account, move money across four rails and keep a passbook — then try routing funds around a loop."
              icon={<Network className="size-5" />}
            />
          </Reveal>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-dim sm:px-8">
          <Wordmark />
          <p>Demonstration platform · synthetic data · photography via Unsplash</p>
        </div>
      </footer>
    </div>
  );
}

function Stat({ label, value }: { label: string; value?: number }) {
  return (
    <div>
      <dd className="font-display text-4xl font-semibold tabular">{value === undefined ? "—" : <CountUp value={value} />}</dd>
      <dt className="mt-1 text-xs text-muted">{label}</dt>
    </div>
  );
}

function PortalCard({ to, img, eyebrow, title, body, icon }: { to: string; img: string; eyebrow: string; title: string; body: string; icon: React.ReactNode }) {
  return (
    <Link to={to} className="group relative block h-[440px] overflow-hidden rounded-[32px] bg-fg">
      <img src={img} alt="" className="absolute inset-0 size-full object-cover opacity-80 transition duration-700 group-hover:scale-105 group-hover:opacity-70" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-8 text-white">
        <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium backdrop-blur">
          {icon} {eyebrow}
        </span>
        <h3 className="mt-4 text-3xl font-semibold sm:text-4xl">{title}</h3>
        <p className="mt-2 max-w-md text-white/75">{body}</p>
      </div>
      <span className="absolute top-6 right-6 grid size-14 place-items-center rounded-full bg-white text-fg transition group-hover:rotate-45 group-hover:bg-amber">
        <ArrowUpRight className="size-6" />
      </span>
    </Link>
  );
}
