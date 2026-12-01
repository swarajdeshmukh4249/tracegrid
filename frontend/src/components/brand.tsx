import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** TraceGrid mark: an ember loop closing on itself with an amber node — "close the loop". */
export function Mark({ size = 34, dark = true }: { size?: number; dark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <circle cx="20" cy="20" r="20" fill={dark ? "#161412" : "#ffffff"} />
      <path d="M27.5 14.5a10 10 0 1 0 1.9 8.8" fill="none" stroke="#e8590c" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M24.6 13.2l3.4 1.5-.9 3.6" fill="none" stroke="#e8590c" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="20" cy="20" r="3.4" fill="#f5a524" />
    </svg>
  );
}

export function Wordmark({ sub, dark = false }: { sub?: string; dark?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <Mark />
      <span className="leading-none">
        <span className={`block font-display text-[19px] font-semibold tracking-tight ${dark ? "text-white" : "text-fg"}`}>tracegrid</span>
        {sub && <span className={`mt-1 block text-[10px] font-medium tracking-[0.16em] uppercase ${dark ? "text-white/55" : "text-dim"}`}>{sub}</span>}
      </span>
    </span>
  );
}

/** Fades + lifts children into view once they scroll into the viewport. */
export function Reveal({
  children,
  delay = 0,
  className = "",
  as: Tag = "div",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: "div" | "section" | "li" | "span";
}) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return setShown(true);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const T = Tag as any;
  return (
    <T ref={ref} className={`reveal ${shown ? "in" : ""} ${className}`} style={{ "--d": `${delay}ms` } as CSSProperties}>
      {children}
    </T>
  );
}

/** Animates a number from 0 to `value` (ease-out) whenever value changes. */
export function CountUp({ value, format = (n) => Math.round(n).toLocaleString("en-IN"), duration = 1100 }: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}) {
  const [n, setN] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(a + (value - a) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{format(n)}</>;
}

/** Thin orbit arcs with travelling dots; decorative, sits behind photo circles. */
export function Orbit({ size = 520, className = "", tone = "dark" }: { size?: number; className?: string; tone?: "dark" | "light" }) {
  const stroke = tone === "dark" ? "rgba(22,20,18,0.16)" : "rgba(255,255,255,0.22)";
  return (
    <div className={`pointer-events-none absolute ${className}`} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 200 200" className="animate-orbit absolute inset-0 size-full">
        <circle cx="100" cy="100" r="96" fill="none" stroke={stroke} strokeWidth="0.5" strokeDasharray="1 3" />
        <circle cx="100" cy="4" r="2.4" fill="#e8590c" />
      </svg>
      <svg viewBox="0 0 200 200" className="animate-orbit-rev absolute inset-[12%] size-[76%]">
        <path d="M 100 4 A 96 96 0 0 1 196 100" fill="none" stroke="#e8590c" strokeWidth="0.9" strokeLinecap="round" />
        <circle cx="100" cy="100" r="96" fill="none" stroke={stroke} strokeWidth="0.5" />
        <circle cx="196" cy="100" r="3" fill="#f5a524" />
      </svg>
    </div>
  );
}

export function PhotoCircle({
  src,
  alt,
  size,
  className = "",
  style,
}: {
  src: string;
  alt: string;
  size: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`overflow-hidden rounded-full bg-ink-700 shadow-[0_24px_60px_-24px_rgba(22,20,18,0.45)] ring-[6px] ring-white ${className}`}
      style={{ width: size, height: size, ...style }}
    >
      <img src={src} alt={alt} className="size-full object-cover" loading="lazy" />
    </div>
  );
}

/** Infinite horizontal ticker. Children are rendered twice for a seamless loop. */
export function Marquee({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)] ${className}`}>
      <div className="animate-marquee flex w-max gap-3 hover:[animation-play-state:paused]">
        <div className="flex gap-3">{children}</div>
        <div className="flex gap-3" aria-hidden>
          {children}
        </div>
      </div>
    </div>
  );
}

export const AVATARS: Record<string, string> = {
  "ACC-1001": "/img/acc-1001.jpg",
  "ACC-1002": "/img/acc-1002.jpg",
  "ACC-1003": "/img/acc-1003.jpg",
  "ACC-1004": "/img/acc-1004.jpg",
  "ACC-1005": "/img/acc-1005.jpg",
};

export function Avatar({ id, name, size = 36, className = "" }: { id?: string; name: string; size?: number; className?: string }) {
  const src = id ? AVATARS[id] : undefined;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return src ? (
    <img src={src} alt={name} width={size} height={size} className={`shrink-0 rounded-full object-cover ring-2 ring-white ${className}`} style={{ width: size, height: size }} />
  ) : (
    <span
      className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-signal to-amber font-semibold text-white ring-2 ring-white ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}
