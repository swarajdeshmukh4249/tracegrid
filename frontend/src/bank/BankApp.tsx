import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, NavLink, Navigate, Outlet, useNavigate, useOutletContext } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  LogOut,
  ReceiptText,
  Search,
  Send,
  ShieldCheck,
} from "lucide-react";
import { api, type Account, type Mode, type Transaction } from "../lib/api";
import { dateOnly, dateTime, inr } from "../lib/format";
import { Spinner, cx, useAsync, useToast } from "../components/ui";
import { BankMark, bankInput, loadSession, saveSession } from "./BankAuth";
import { Avatar, CountUp, Orbit } from "../components/brand";

interface BankCtx {
  account: Account;
  refresh: () => Promise<void>;
}
const useBank = () => useOutletContext<BankCtx>();

interface TxnPage {
  items: Transaction[];
  total: number;
}

/* ------------------------------------------------------------------ layout */
export function BankLayout() {
  const nav = useNavigate();
  const [account, setAccount] = useState<Account | null>(loadSession());

  const refresh = useCallback(async () => {
    const s = loadSession();
    if (!s) return;
    try {
      const d = await api.get<{ account: Account }>(`/accounts/${s.account_id}`);
      setAccount(d.account);
      saveSession(d.account);
    } catch {
      /* keep cached session if the API is briefly unavailable */
    }
  }, []);

  useEffect(() => {
    document.title = "GridBank NetBanking";
    refresh();
  }, [refresh]);

  if (!account) return <Navigate to="/bank/login" replace />;

  const logout = () => {
    saveSession(null);
    nav("/bank/login");
  };

  const link = ({ isActive }: { isActive: boolean }) =>
    cx("rounded-full px-4 py-1.5 text-sm font-medium transition-colors", isActive ? "bg-bank-900 text-white" : "text-bank-muted hover:text-bank-fg");

  return (
    <div className="bank paper min-h-full text-bank-fg">
      <header className="sticky top-0 z-20 bg-bank-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/bank">
            <BankMark />
          </Link>
          <nav className="ml-4 hidden items-center gap-1 rounded-full bg-white p-1 ring-1 ring-bank-line sm:flex">
            <NavLink to="/bank" end className={link}>
              Overview
            </NavLink>
            <NavLink to="/bank/transfer" className={link}>
              Transfer
            </NavLink>
            <NavLink to="/bank/statement" className={link}>
              Passbook
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm leading-tight font-medium">{account.customer_name}</p>
              <p className="font-mono text-[11px] text-bank-muted">{account.account_id}</p>
            </div>
            <Avatar id={account.account_id} name={account.customer_name} size={38} />
            <button onClick={logout} aria-label="Sign out" className="grid size-9 place-items-center rounded-lg text-bank-muted hover:bg-bank-bg hover:text-bank-fg">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
        <nav className="flex gap-1 px-4 pb-2 sm:hidden">
          <NavLink to="/bank" end className={link}>
            Overview
          </NavLink>
          <NavLink to="/bank/transfer" className={link}>
            Transfer
          </NavLink>
          <NavLink to="/bank/statement" className={link}>
            Passbook
          </NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet context={{ account, refresh } satisfies BankCtx} />
      </main>
    </div>
  );
}

/* ---------------------------------------------------------------- overview */
export function BankOverview() {
  const { account, refresh } = useBank();
  const toast = useToast();
  const { data } = useAsync(
    () => api.get<TxnPage>("/transactions", { account_id: account.account_id, page_size: 6 }),
    [account.account_id, account.balance],
  );
  useEffect(() => {
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-bank-muted">{greet},</p>
        <h1 className="rise text-[44px] leading-tight font-semibold">{account.customer_name.split(" ")[0]}<span className="text-signal">.</span></h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="relative overflow-hidden rounded-[32px] bg-bank-900 p-8 text-white shadow-[0_30px_60px_-30px_rgba(22,20,18,0.7)]">
          <Orbit size={460} tone="light" className="-top-40 -right-40" />
          <div className="pointer-events-none absolute -right-10 -bottom-24 size-64 rounded-full bg-signal/50 blur-[80px]" />
          <div className="pointer-events-none absolute right-24 -bottom-28 size-56 rounded-full bg-amber/40 blur-[80px]" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <span className="text-xs tracking-[0.18em] text-white/60 uppercase">Available balance</span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium">{account.account_type}</span>
            </div>
            <p className="mt-4 font-display text-[44px] leading-none font-semibold tracking-tight tabular">
              <CountUp value={account.balance} format={(n) => inr(n).replace(/\.\d+$/, "")} />
              <span className="text-2xl text-white/50">{inr(account.balance).match(/\.\d+$/)?.[0] ?? ".00"}</span>
            </p>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(account.account_id).catch(() => {});
                toast({ tone: "info", title: "Account number copied" });
              }}
              className="mt-3 inline-flex items-center gap-1.5 font-mono text-sm text-white/70 hover:text-white"
            >
              {account.account_id} <Copy className="size-3.5" />
            </button>
            <div className="mt-8 flex flex-wrap gap-2">
              <Link to="/bank/transfer" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-bank-900 transition hover:bg-amber">
                <Send className="size-4" /> Send money
              </Link>
              <Link to="/bank/statement" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm font-medium ring-1 ring-white/15 hover:bg-white/15">
                <ReceiptText className="size-4" /> Passbook
              </Link>
            </div>
          </div>
        </div>

        <div className="rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)] p-6">
          <h2 className="text-sm font-semibold">Account details</h2>
          <dl className="mt-4 divide-y divide-bank-line text-sm">
            <Row label="Account holder" value={account.customer_name} />
            <Row label="Account number" value={<span className="font-mono">{account.account_id}</span>} />
            <Row label="Account type" value={account.account_type === "SAVINGS" ? "Savings" : "Current"} />
            <Row
              label="KYC status"
              value={
                <span className={cx("inline-flex items-center gap-1", account.kyc_status === "VERIFIED" ? "text-bank-500" : "text-amber-600")}>
                  {account.kyc_status === "VERIFIED" ? <BadgeCheck className="size-4" /> : <AlertTriangle className="size-4" />}
                  {account.kyc_status ?? "PENDING"}
                </span>
              }
            />
            <Row label="Login ID" value={<span className="font-mono">{account.login_id ?? "—"}</span>} />
            <Row label="Email" value={account.email ?? "—"} />
            <Row label="Customer since" value={dateOnly(account.created_at)} />
          </dl>
        </div>
      </div>

      <div className="rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)]">
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <h2 className="text-sm font-semibold">Recent activity</h2>
          <Link to="/bank/statement" className="text-sm font-medium text-bank-700 hover:underline">
            View passbook
          </Link>
        </div>
        <TxnList items={data?.items ?? []} me={account.account_id} loading={!data} />
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-bank-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function TxnList({ items, me, loading }: { items: Transaction[]; me: string; loading?: boolean }) {
  if (loading)
    return (
      <div className="grid h-32 place-items-center text-bank-muted">
        <Spinner />
      </div>
    );
  if (!items.length) return <p className="px-6 pb-6 text-sm text-bank-muted">No transactions yet.</p>;
  return (
    <ul className="divide-y divide-bank-line">
      {items.map((t) => {
        const credit = t.receiver_id === me;
        const party = credit ? t.sender_name ?? t.sender_id : t.receiver_name ?? t.receiver_id;
        const partyId = credit ? t.sender_id : t.receiver_id;
        return (
          <li key={t.transaction_id} className="flex items-center gap-4 px-6 py-3.5">
            <span className={cx("grid size-10 shrink-0 place-items-center rounded-full", credit ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-600")}>
              {credit ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{credit ? `From ${party}` : `To ${party}`}</p>
              <p className="truncate font-mono text-[11px] text-bank-muted">
                {partyId} · {t.mode} · {t.transaction_id} · {dateTime(t.timestamp)}
              </p>
            </div>
            <span className={cx("font-mono text-sm font-semibold tabular", credit ? "text-emerald-600" : "text-slate-700")}>
              {credit ? "+" : "−"}
              {inr(t.amount)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------------------------------- transfer */
const MODES: { mode: Mode; label: string; hint: string }[] = [
  { mode: "UPI", label: "UPI", hint: "Instant · 24×7" },
  { mode: "IMPS", label: "IMPS", hint: "Instant · 24×7" },
  { mode: "NEFT", label: "NEFT", hint: "Half-hourly batches" },
  { mode: "RTGS", label: "RTGS", hint: "Real-time, high value" },
];
const PRESETS = [500, 1000, 5000, 10000, 25000];

interface DirEntry {
  account_id: string;
  customer_name: string;
  account_type: string;
}
interface TransferResult {
  transaction: Transaction;
  balance: number;
  receiver_name: string;
  fraud_alert: { case_id: string; reason: string } | null;
}

export function BankTransfer() {
  const { account, refresh } = useBank();
  const toast = useToast();
  const { data: dir } = useAsync(() => api.get<{ items: DirEntry[] }>("/accounts/directory"), []);
  const [q, setQ] = useState("");
  const [recipient, setRecipient] = useState<DirEntry | null>(null);
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<Mode>("UPI");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<TransferResult | null>(null);

  const list = useMemo(() => {
    const all = (dir?.items ?? []).filter((d) => d.account_id !== account.account_id);
    const s = q.trim().toLowerCase();
    const hits = s ? all.filter((d) => d.account_id.toLowerCase().includes(s) || d.customer_name.toLowerCase().includes(s)) : all;
    return {
      customers: hits.filter((d) => d.account_id.startsWith("ACC-")),
      network: hits.filter((d) => !d.account_id.startsWith("ACC-")).slice(0, s ? 40 : 15),
    };
  }, [dir, q, account.account_id]);

  const amt = Number(amount);
  const over = amt > account.balance;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!recipient) return setErr("Choose a recipient.");
    if (!(amt > 0)) return setErr("Enter an amount greater than zero.");
    if (over) return setErr("Amount exceeds your available balance.");
    setBusy(true);
    try {
      const r = await api.post<TransferResult>("/transactions", {
        sender_id: account.account_id,
        receiver_id: recipient.account_id,
        amount: Math.round(amt * 100) / 100,
        mode,
        note: note.trim() || null,
      });
      setResult(r);
      await refresh();
      if (r.fraud_alert) toast({ tone: "alert", title: "Transfer referred for compliance review", body: `Reference ${r.fraud_alert.case_id}` });
      else toast({ tone: "success", title: `${inr(r.transaction.amount)} sent to ${r.receiver_name}` });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (result)
    return (
      <div className="mx-auto max-w-lg">
        <div className="overflow-hidden rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)] text-center shadow-sm">
          <div className="relative overflow-hidden bg-bank-900 px-8 pt-10 pb-8 text-white">
            <span className="mx-auto grid size-16 place-items-center rounded-full bg-gradient-to-br from-signal to-amber text-white">
              <Check className="size-7" strokeWidth={3} />
            </span>
            <p className="mt-4 text-sm text-white/70">Payment successful</p>
            <p className="mt-1 font-display text-4xl font-semibold tabular">{inr(result.transaction.amount)}</p>
            <p className="mt-2 text-sm text-white/80">
              to {result.receiver_name} · <span className="font-mono">{result.transaction.receiver_id}</span>
            </p>
          </div>
          <dl className="divide-y divide-bank-line px-8 py-3 text-left text-sm">
            <Row label="Transaction ID" value={<span className="font-mono">{result.transaction.transaction_id}</span>} />
            <Row label="Mode" value={result.transaction.mode} />
            <Row label="Date & time" value={dateTime(result.transaction.timestamp)} />
            <Row label="Remaining balance" value={<span className="font-mono">{inr(result.balance)}</span>} />
          </dl>
          {result.fraud_alert && (
            <div className="mx-6 mb-4 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-sm text-amber-900">
              <ShieldCheck className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="font-semibold">Referred to our compliance team</p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-800">
                  This payment matched a pattern our monitoring systems review automatically. No action is needed from you. Reference{" "}
                  <span className="font-mono">{result.fraud_alert.case_id}</span>.
                </p>
              </div>
            </div>
          )}
          <div className="flex gap-2 px-6 pb-6">
            <button
              onClick={() => {
                setResult(null);
                setAmount("");
                setNote("");
              }}
              className="h-11 flex-1 rounded-full bg-bank-900 text-sm font-semibold text-white hover:bg-black"
            >
              New transfer
            </button>
            <Link to="/bank/statement" className="grid h-11 flex-1 place-items-center rounded-full border border-bank-line text-sm font-semibold hover:bg-bank-bg">
              View passbook
            </Link>
          </div>
        </div>
      </div>
    );

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <div>
          <h1 className="rise text-[40px] leading-tight font-semibold">Send money.</h1>
          <p className="mt-1 text-sm text-bank-muted">Transfers are screened in real time before funds settle.</p>
        </div>

        <section className="rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)] p-6">
          <h2 className="text-sm font-semibold">1 · Recipient</h2>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-bank-muted" />
            <input className={cx(bankInput, "pl-10")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or account number" />
          </div>
          <div className="mt-3 max-h-72 overflow-y-auto rounded-2xl border border-bank-line">
            {!dir && (
              <div className="grid h-24 place-items-center text-bank-muted">
                <Spinner />
              </div>
            )}
            {list.customers.length > 0 && <GroupLabel>GridBank customers</GroupLabel>}
            {list.customers.map((d) => (
              <Recipient key={d.account_id} d={d} active={recipient?.account_id === d.account_id} onPick={() => setRecipient(d)} />
            ))}
            {list.network.length > 0 && <GroupLabel>Network accounts</GroupLabel>}
            {list.network.map((d) => (
              <Recipient key={d.account_id} d={d} active={recipient?.account_id === d.account_id} onPick={() => setRecipient(d)} />
            ))}
            {dir && !list.customers.length && !list.network.length && <p className="p-4 text-sm text-bank-muted">No matching accounts.</p>}
          </div>
        </section>

        <section className="rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)] p-6">
          <h2 className="text-sm font-semibold">2 · Amount</h2>
          <div className="relative mt-3">
            <span className="absolute top-1/2 left-4 -translate-y-1/2 font-display text-2xl text-bank-muted">₹</span>
            <input
              className={cx(bankInput, "h-16 pl-10 font-display text-3xl font-semibold tabular", over && "border-red-400 focus:border-red-400 focus:ring-red-100")}
              type="number"
              inputMode="decimal"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => setAmount(String(p))}
                className={cx(
                  "rounded-full border px-3.5 py-1.5 text-sm font-medium",
                  amt === p ? "border-bank-900 bg-bank-900 text-white" : "border-bank-line hover:border-bank-500/50",
                )}
              >
                {inr(p, true)}
              </button>
            ))}
          </div>
          <p className={cx("mt-3 text-xs", over ? "text-red-600" : "text-bank-muted")}>Available: {inr(account.balance)}</p>
        </section>

        <section className="rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)] p-6">
          <h2 className="text-sm font-semibold">3 · Payment mode</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {MODES.map((m) => (
              <button
                type="button"
                key={m.mode}
                onClick={() => setMode(m.mode)}
                className={cx(
                  "rounded-2xl border px-3 py-3 text-left transition",
                  mode === m.mode ? "border-bank-500 bg-bank-500/5 ring-4 ring-bank-500/10" : "border-bank-line hover:border-bank-500/40",
                )}
              >
                <span className="block font-mono text-sm font-semibold">{m.label}</span>
                <span className="text-[11px] text-bank-muted">{m.hint}</span>
              </button>
            ))}
          </div>
          <input className={cx(bankInput, "mt-4")} value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder="Add a note (optional)" />
        </section>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)] p-6">
          <h2 className="text-sm font-semibold">Review</h2>
          <dl className="mt-3 divide-y divide-bank-line text-sm">
            <Row label="From" value={<span className="font-mono">{account.account_id}</span>} />
            <Row label="To" value={recipient ? <span className="font-mono">{recipient.account_id}</span> : <span className="text-bank-muted">—</span>} />
            {recipient && <Row label="Payee" value={recipient.customer_name} />}
            <Row label="Mode" value={mode} />
            <Row label="Amount" value={<span className="font-mono">{amt > 0 ? inr(amt) : "—"}</span>} />
            <Row label="Balance after" value={<span className={cx("font-mono", over && "text-red-600")}>{amt > 0 ? inr(account.balance - amt) : "—"}</span>} />
          </dl>
          {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          <button
            disabled={busy || !recipient || !(amt > 0) || over}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-bank-900 text-sm font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Spinner /> : <Send className="size-4" />}
            {amt > 0 ? `Pay ${inr(amt)}` : "Pay"}
          </button>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-bank-muted">
            <ShieldCheck className="size-3.5" /> Protected by TraceGrid real-time monitoring
          </p>
        </div>
      </aside>
    </form>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <p className="sticky top-0 z-10 bg-bank-bg/95 px-4 py-1.5 text-[11px] font-semibold tracking-wider text-bank-muted uppercase backdrop-blur">{children}</p>;
}

function Recipient({ d, active, onPick }: { d: DirEntry; active: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={cx("flex w-full items-center gap-3 px-4 py-2.5 text-left", active ? "bg-bank-500/8" : "hover:bg-bank-bg")}
    >
      <Avatar id={d.account_id} name={d.customer_name} size={38} className={active ? "!ring-signal" : ""} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{d.customer_name}</span>
        <span className="block font-mono text-[11px] text-bank-muted">
          {d.account_id} · {d.account_type}
        </span>
      </span>
      {active && <Check className="size-4 text-bank-500" />}
    </button>
  );
}

/* --------------------------------------------------------------- passbook */
export function BankStatement() {
  const { account } = useBank();
  const [direction, setDirection] = useState<"ALL" | "SENT" | "RECEIVED">("ALL");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const size = 15;

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, loading } = useAsync(
    () =>
      api.get<TxnPage>("/transactions", {
        account_id: account.account_id,
        direction,
        search: query,
        page,
        page_size: size,
      }),
    [account.account_id, direction, query, page, account.balance],
  );
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / size));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="rise text-[40px] leading-tight font-semibold">Passbook.</h1>
          <p className="mt-1 text-sm text-bank-muted">
            {account.account_id} · Closing balance <span className="font-mono font-medium text-bank-fg">{inr(account.balance)}</span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border border-bank-line bg-white p-1">
          {(["ALL", "SENT", "RECEIVED"] as const).map((d) => (
            <button
              key={d}
              onClick={() => {
                setDirection(d);
                setPage(1);
              }}
              className={cx("rounded-full px-4 py-1.5 text-sm font-medium", direction === d ? "bg-bank-900 text-white" : "text-bank-muted hover:text-bank-fg")}
            >
              {d === "ALL" ? "All" : d === "SENT" ? "Sent" : "Received"}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:ml-auto sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-bank-muted" />
          <input className={cx(bankInput, "h-10 pl-10")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Transaction ID or counterparty" />
        </div>
      </div>

      <div className="overflow-hidden rounded-[28px] border border-bank-line/80 bg-white shadow-[0_12px_32px_-24px_rgba(22,20,18,0.25)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-bank-line bg-bank-bg/60 text-[11px] tracking-wider text-bank-muted uppercase">
              <tr>
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-5 py-3 font-medium">Description</th>
                <th className="px-5 py-3 font-medium">Mode</th>
                <th className="px-5 py-3 font-medium">Reference</th>
                <th className="px-5 py-3 text-right font-medium">Debit</th>
                <th className="px-5 py-3 text-right font-medium">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bank-line">
              {data?.items.map((t) => {
                const credit = t.receiver_id === account.account_id;
                return (
                  <tr key={t.transaction_id} className="hover:bg-bank-bg/50">
                    <td className="px-5 py-3 whitespace-nowrap">
                      <div className="font-medium">{dateOnly(t.timestamp)}</div>
                      <div className="font-mono text-[11px] text-bank-muted">{new Date(t.timestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        {credit ? <ArrowDownLeft className="size-4 text-emerald-600" /> : <ArrowUpRight className="size-4 text-slate-500" />}
                        <span className="font-medium">{credit ? `From ${t.sender_name}` : `To ${t.receiver_name}`}</span>
                      </div>
                      <div className="pl-6 font-mono text-[11px] text-bank-muted">
                        {credit ? t.sender_id : t.receiver_id}
                        {t.note ? ` · ${t.note}` : ""}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span className="rounded-md bg-bank-bg px-2 py-0.5 font-mono text-[11px]">{t.mode}</span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-bank-muted">{t.transaction_id}</td>
                    <td className="px-5 py-3 text-right font-mono tabular text-slate-700">{credit ? "" : `−${inr(t.amount)}`}</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular text-emerald-600">{credit ? `+${inr(t.amount)}` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {loading && !data && (
          <div className="grid h-32 place-items-center text-bank-muted">
            <Spinner />
          </div>
        )}
        {data && data.items.length === 0 && <p className="p-8 text-center text-sm text-bank-muted">No transactions match.</p>}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-bank-line px-5 py-3 text-sm text-bank-muted">
            <span>{data.total} transactions</span>
            <div className="flex items-center gap-2">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page" className="grid size-8 place-items-center rounded-lg hover:bg-bank-bg disabled:opacity-40">
                <ChevronLeft className="size-4" />
              </button>
              <span className="font-mono text-xs">
                {page} / {pages}
              </span>
              <button disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page" className="grid size-8 place-items-center rounded-lg hover:bg-bank-bg disabled:opacity-40">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
