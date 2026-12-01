import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, Wifi, Zap } from "lucide-react";
import { api, type Account } from "../lib/api";
import { Spinner, cx, useToast } from "../components/ui";
import { Avatar, Mark, Orbit } from "../components/brand";

export const DEMO_USERS = [
  { id: "ACC-1001", name: "Rohan Johnson", email: "rohan.johnson@gmail.com", tint: "#1f8a70" },
  { id: "ACC-1002", name: "Alice Smith", email: "alice.smith@gmail.com", tint: "#3b6fd8" },
  { id: "ACC-1003", name: "Priya Patel", email: "priya.patel@gmail.com", tint: "#c2573a" },
  { id: "ACC-1004", name: "David Wilson", email: "david.wilson@gmail.com", tint: "#7a4fd0" },
  { id: "ACC-1005", name: "Tanvi Sharma", email: "tanvi.sharma@gmail.com", tint: "#c08a12" },
];

const KEY = "tg_bank_session";
export function loadSession(): Account | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}
export function saveSession(a: Account | null) {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify(a));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: session lasts for this page only */
  }
}

export const bankInput =
  "h-12 w-full rounded-2xl border border-bank-line bg-white px-4 text-[15px] text-bank-fg placeholder:text-[#a99f95] outline-none transition focus:border-bank-500 focus:ring-4 focus:ring-bank-500/10";

export function BankMark({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <Mark size={34} dark={!light} />
      <span className={cx("font-display text-[19px] font-semibold tracking-tight", light ? "text-white" : "text-bank-900")}>
        gridbank<span className="text-signal">.</span>
      </span>
    </span>
  );
}

function AuthShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.title = "GridBank NetBanking";
  }, []);
  return (
    <div className="bank paper min-h-full text-bank-fg lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative m-3 hidden overflow-hidden rounded-[32px] bg-bank-900 p-12 text-white lg:flex lg:flex-col">
        <img src="/img/hero-pay.jpg" alt="" className="absolute inset-0 size-full object-cover opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/10" />
        <Orbit size={620} tone="light" className="-top-56 -right-56" />
        <div className="relative"><BankMark light /></div>
        <div className="rise relative mt-10 ml-auto w-[300px] rotate-[-5deg] rounded-[26px] bg-gradient-to-br from-[#2a2521] to-[#161412] p-6 shadow-2xl ring-1 ring-white/10" style={{ animation: "float 7s ease-in-out infinite" }}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] tracking-[0.22em] text-white/60 uppercase">Platinum Debit</span>
            <span className="flex items-center gap-2 text-white/70">
              <Wifi className="size-5 rotate-90" />
              <Mark size={30} />
            </span>
          </div>
          <p className="mt-10 font-mono text-lg tracking-[0.18em] text-white/90">•••• •••• •••• 1001</p>
          <div className="mt-4 flex justify-between text-[11px] text-white/55">
            <span>ROHAN JOHNSON</span>
            <span>12/29</span>
          </div>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-5xl leading-[1.02] font-semibold">
            Banking that keeps
            <br />
            <span className="ember-text italic">an eye out</span> for you.
          </h2>
          <ul className="mt-6 space-y-3 text-[15px] text-white/80">
            <li className="flex items-center gap-2.5">
              <Zap className="size-4 text-amber" /> Instant UPI, IMPS, NEFT & RTGS transfers
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck className="size-4 text-amber" /> Every payment screened in real time
            </li>
            <li className="flex items-center gap-2.5">
              <Lock className="size-4 text-amber" /> Passwords hashed with PBKDF2-SHA256
            </li>
          </ul>
        </div>
      </aside>
      <main className="flex min-h-full flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <span className="lg:hidden">
            <BankMark />
          </span>
          <Link to="/" className="ml-auto flex items-center gap-1.5 text-sm text-bank-muted hover:text-bank-fg">
            <ArrowLeft className="size-4" /> TraceGrid home
          </Link>
        </div>
        <div className="mx-auto my-auto w-full max-w-[420px] py-10">{children}</div>
      </main>
    </div>
  );
}

export function BankLogin() {
  const nav = useNavigate();
  const toast = useToast();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (loadSession()) nav("/bank", { replace: true });
  }, [nav]);

  const done = (a: Account) => {
    saveSession(a);
    toast({ tone: "success", title: `Welcome back, ${a.customer_name.split(" ")[0]}` });
    nav("/bank");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("form");
    setErr(null);
    try {
      const r = await api.post<{ account: Account }>("/auth/login", { login_id: loginId.trim(), password });
      done(r.account);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const demo = async (u: (typeof DEMO_USERS)[number]) => {
    setBusy(u.id);
    setErr(null);
    try {
      const r = await api.post<{ account: Account }>("/auth/google", { email: u.email, customer_name: u.name });
      done(r.account);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <AuthShell>
      <h1 className="rise text-[40px] leading-tight font-semibold">Welcome back.</h1>
      <p className="mt-1.5 text-bank-muted">Sign in to NetBanking with your Login ID, Account ID or email.</p>

      <form onSubmit={submit} className="mt-8 space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium">Login ID / Account ID</span>
          <input className={bankInput} value={loginId} onChange={(e) => setLoginId(e.target.value)} placeholder="rohan.johnson or ACC-1001" autoComplete="username" required />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium">Password</span>
          <div className="relative">
            <input
              className={cx(bankInput, "pr-11")}
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
            <button type="button" onClick={() => setShow(!show)} aria-label="Toggle password visibility" className="absolute top-1/2 right-3 -translate-y-1/2 text-bank-muted">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </label>
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button disabled={!!busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-bank-900 text-[15px] font-semibold text-white hover:bg-black disabled:opacity-60">
          {busy === "form" && <Spinner />} Sign in
        </button>
      </form>

      <div className="my-7 flex items-center gap-3 text-xs text-bank-muted">
        <span className="h-px flex-1 bg-bank-line" /> Instant demo access <span className="h-px flex-1 bg-bank-line" />
      </div>
      <div className="grid gap-2">
        {DEMO_USERS.map((u) => (
          <button
            key={u.id}
            onClick={() => demo(u)}
            disabled={!!busy}
            className="group flex items-center gap-3 rounded-full border border-bank-line bg-white py-1.5 pr-5 pl-1.5 text-left transition hover:-translate-y-0.5 hover:border-bank-500/40 hover:shadow-[0_12px_30px_-18px_rgba(22,20,18,0.4)] disabled:opacity-60"
          >
            <Avatar id={u.id} name={u.name} size={42} />
            <span className="flex-1">
              <span className="block text-sm font-medium">{u.name}</span>
              <span className="block font-mono text-[11px] text-bank-muted">
                {u.id} · {u.email}
              </span>
            </span>
            {busy === u.id ? <Spinner className="text-bank-muted" /> : <span className="rounded-full bg-bank-bg px-3 py-1 text-xs font-semibold text-bank-fg transition group-hover:bg-fg group-hover:text-white">Sign in</span>}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-bank-muted">
        Demo password for all five: <span className="font-mono">demo123</span>
      </p>

      <p className="mt-8 text-center text-sm text-bank-muted">
        New to GridBank?{" "}
        <Link to="/bank/register" className="font-semibold text-bank-700 hover:underline">
          Open an account
        </Link>
      </p>
    </AuthShell>
  );
}

export function BankRegister() {
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ full_name: "", login_id: "", email: "", account_type: "SAVINGS", initial_deposit: "10000", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<Account | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const deposit = Number(f.initial_deposit);
    if (!(deposit >= 1000)) return setErr("Initial deposit must be at least ₹1,000.");
    if (f.password.length < 6) return setErr("Password must be at least 6 characters.");
    if (f.password !== f.confirm) return setErr("Passwords do not match.");
    setBusy(true);
    try {
      const r = await api.post<{ account: Account }>("/accounts", {
        full_name: f.full_name,
        login_id: f.login_id.trim(),
        email: f.email.trim() || null,
        account_type: f.account_type,
        initial_deposit: deposit,
        password: f.password,
      });
      setCreated(r.account);
      saveSession(r.account);
      toast({ tone: "success", title: `Account ${r.account.account_id} opened` });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (created)
    return (
      <AuthShell>
        <div className="rounded-[32px] border border-bank-line bg-white p-8 text-center shadow-[0_20px_50px_-30px_rgba(22,20,18,0.4)]">
          <CheckCircle2 className="mx-auto size-12 text-bank-500" />
          <h1 className="mt-4 font-display text-2xl font-semibold">Welcome to GridBank</h1>
          <p className="mt-1 text-sm text-bank-muted">Your {created.account_type.toLowerCase()} account is live.</p>
          <p className="mt-6 text-xs tracking-wider text-bank-muted uppercase">Account number</p>
          <p className="font-mono text-3xl font-semibold tracking-tight text-bank-900">{created.account_id}</p>
          <p className="mt-1 text-sm text-bank-muted">Login ID: <span className="font-mono">{created.login_id}</span></p>
          <button onClick={() => nav("/bank")} className="mt-8 h-11 w-full rounded-full bg-bank-900 text-[15px] font-semibold text-white hover:bg-black">
            Go to my dashboard
          </button>
        </div>
      </AuthShell>
    );

  return (
    <AuthShell>
      <h1 className="rise text-[40px] leading-tight font-semibold">Open an account.</h1>
      <p className="mt-1.5 text-sm text-bank-muted">Takes under a minute. Your account number is generated instantly.</p>
      <form onSubmit={submit} className="mt-7 space-y-4">
        <Field label="Full name">
          <input className={bankInput} value={f.full_name} onChange={set("full_name")} required minLength={2} placeholder="As per PAN" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Login ID">
            <input className={bankInput} value={f.login_id} onChange={set("login_id")} required minLength={3} pattern="[a-zA-Z0-9._\-]+" placeholder="e.g. meera.n" />
          </Field>
          <Field label="Email (optional)">
            <input className={bankInput} type="email" value={f.email} onChange={set("email")} placeholder="you@mail.com" />
          </Field>
        </div>
        <Field label="Account type">
          <div className="grid grid-cols-2 gap-2">
            {(["SAVINGS", "CURRENT"] as const).map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setF({ ...f, account_type: t })}
                className={cx(
                  "rounded-2xl border px-4 py-3 text-left text-sm transition",
                  f.account_type === t ? "border-bank-500 bg-bank-500/5 ring-4 ring-bank-500/10" : "border-bank-line bg-white",
                )}
              >
                <span className="block font-semibold">{t === "SAVINGS" ? "Savings" : "Current"}</span>
                <span className="text-xs text-bank-muted">{t === "SAVINGS" ? "3.5% p.a. interest" : "For business payments"}</span>
              </button>
            ))}
          </div>
        </Field>
        <Field label="Initial deposit (min ₹1,000)">
          <div className="relative">
            <span className="absolute top-1/2 left-3.5 -translate-y-1/2 text-bank-muted">₹</span>
            <input className={cx(bankInput, "pl-8 font-mono")} type="number" min={1000} step="1" value={f.initial_deposit} onChange={set("initial_deposit")} required />
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password">
            <input className={bankInput} type="password" value={f.password} onChange={set("password")} required minLength={6} autoComplete="new-password" />
          </Field>
          <Field label="Confirm password">
            <input className={bankInput} type="password" value={f.confirm} onChange={set("confirm")} required autoComplete="new-password" />
          </Field>
        </div>
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-bank-900 text-[15px] font-semibold text-white hover:bg-black disabled:opacity-60">
          {busy && <Spinner />} Create account
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-bank-muted">
        Already banking with us?{" "}
        <Link to="/bank/login" className="font-semibold text-bank-700 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium">{label}</span>
      {children}
    </label>
  );
}
