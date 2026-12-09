import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cx(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export type BadgeKind = "real" | "sim" | "emulated" | "ok" | "warn" | "danger" | "neutral";

const BADGE: Record<BadgeKind, string> = {
  real: "border-green-600/25 bg-green-100 text-green-900",
  sim: "border-amber/35 bg-amber-soft text-[#854d0e]",
  emulated: "border-sky/30 bg-sky-soft text-[#0369a1]",
  ok: "border-green-600/25 bg-green-100 text-green-800",
  warn: "border-amber/40 bg-amber-soft text-[#92400e]",
  danger: "border-rust/30 bg-rust-soft text-rust",
  neutral: "border-[#dce4df] bg-paper-2 text-ink-soft",
};

export function Badge({
  kind = "neutral",
  children,
  className,
}: {
  kind?: BadgeKind;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-4",
        BADGE[kind],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Panel({
  title,
  subtitle,
  badge,
  actions,
  children,
  className,
  bodyClassName,
  dense,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  dense?: boolean;
}) {
  return (
    <section className={cx("panel flex min-w-0 flex-col", className)}>
      {(title || badge || actions) && (
        <header className={cx("flex flex-wrap items-start justify-between gap-2.5", dense ? "p-3.5 pb-2.5" : "p-4 pb-3")}>
          <div className="min-w-0">
            {title && (
              <h2 className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-[12px] leading-snug text-ink-soft">{subtitle}</p>
            )}
          </div>
          {(badge || actions) && (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {badge}
              {actions}
            </div>
          )}
        </header>
      )}
      <div className={cx("hairline min-w-0 flex-1", dense ? "p-3.5" : "p-4", bodyClassName)}>
        {children}
      </div>
    </section>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
  tone = "ink",
  className,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: React.ReactNode;
  tone?: "ink" | "green" | "rust" | "amber";
  className?: string;
}) {
  const toneClass =
    tone === "green" ? "text-green-800" : tone === "rust" ? "text-rust" : tone === "amber" ? "text-[#b45309]" : "text-ink";
  return (
    <div className={cx("min-w-0", className)}>
      <div className="text-[11.5px] font-medium text-ink-soft">{label}</div>
      <div className={cx("tabular mt-1 flex items-baseline gap-1", toneClass)}>
        <span className="text-[24px] font-semibold leading-none tracking-[-0.025em]">{value}</span>
        {unit && <span className="text-[12px] font-medium text-ink-faint">{unit}</span>}
      </div>
      {hint && <div className="mt-1 text-[11.5px] leading-snug text-ink-faint">{hint}</div>}
    </div>
  );
}

export function Meter({
  value,
  max = 100,
  threshold,
  tone = "green",
  height = 8,
  label,
  className,
}: {
  value: number;
  max?: number;
  threshold?: number;
  tone?: "green" | "amber" | "rust" | "sky";
  height?: number;
  label?: React.ReactNode;
  className?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const thresholdPct = threshold !== undefined && max > 0 ? Math.max(0, Math.min(100, (threshold / max) * 100)) : null;
  const fill =
    tone === "rust"
      ? "bg-rust"
      : tone === "amber"
        ? "bg-amber"
        : tone === "sky"
          ? "bg-sky"
          : "bg-green-700";
  return (
    <div className={cx("w-full", className)}>
      {label && <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[11.5px]">{label}</div>}
      <div
        className="relative w-full overflow-hidden rounded-full bg-paper-2"
        style={{ height }}
        role="meter"
        aria-valuenow={Math.round(value)}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <div className={cx("h-full rounded-full transition-[width] duration-500", fill)} style={{ width: `${pct}%` }} />
        {thresholdPct !== null && (
          <div
            className="absolute top-0 h-full w-[2px] bg-ink/70"
            style={{ left: `${thresholdPct}%` }}
            title="Action threshold"
          />
        )}
      </div>
    </div>
  );
}

export function Sparkline({
  points,
  width = 160,
  height = 40,
  tone = "#0b6e4f",
  fill = true,
  min,
  max,
  className,
}: {
  points: number[];
  width?: number;
  height?: number;
  tone?: string;
  fill?: boolean;
  min?: number;
  max?: number;
  className?: string;
}) {
  if (points.length < 2) {
    return <div className={cx("text-[11px] text-ink-faint", className)}>Waiting for frames</div>;
  }
  const lo = min ?? Math.min(...points);
  const hi = max ?? Math.max(...points);
  const span = hi - lo || 1;
  const step = width / (points.length - 1);
  const coords = points.map((p, i) => {
    const x = i * step;
    const y = height - ((p - lo) / span) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const path = `M${coords.join("L")}`;
  const area = `${path}L${width},${height}L0,${height}Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={cx("w-full", className)} preserveAspectRatio="none" aria-hidden>
      {fill && <path d={area} fill={tone} opacity={0.12} />}
      <path d={path} fill="none" stroke={tone} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={width} cy={height - ((points[points.length - 1] - lo) / span) * (height - 4) - 2} r={2.2} fill={tone} />
    </svg>
  );
}

export function Chip({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "green" | "amber" | "rust" | "sky";
  className?: string;
}) {
  const tones = {
    neutral: "bg-paper-2 text-ink-soft border-[#dce4df]",
    green: "bg-green-100 text-green-900 border-green-600/25",
    amber: "bg-amber-soft text-[#92400e] border-amber/35",
    rust: "bg-rust-soft text-rust border-rust/30",
    sky: "bg-sky-soft text-[#0369a1] border-sky/30",
  };
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function KeyValue({
  rows,
  className,
}: {
  rows: { k: string; v: React.ReactNode }[];
  className?: string;
}) {
  return (
    <dl className={cx("grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[12px]", className)}>
      {rows.map((r) => (
        <div key={r.k} className="contents">
          <dt className="text-[12px] text-ink-soft">{r.k}</dt>
          <dd className="tabular text-right font-medium text-ink">{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Button({
  children,
  onClick,
  tone = "default",
  size = "md",
  disabled,
  className,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  tone?: "default" | "primary" | "danger" | "ghost";
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
  title?: string;
}) {
  const tones = {
    default: "border-[#ced9d2] bg-white text-ink hover:bg-paper-2 shadow-xs",
    primary: "border-green-800 bg-green-800 text-white hover:bg-green-700 shadow-xs",
    danger: "border-rust bg-rust text-white hover:brightness-105 shadow-xs",
    ghost: "border-transparent bg-transparent text-ink-soft hover:bg-paper-2 hover:text-ink",
  };
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition disabled:cursor-not-allowed disabled:opacity-45",
        size === "sm" ? "px-2.5 py-1.5 text-[12px]" : "px-3.5 py-2 text-[13px]",
        tones[tone],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Divider({ label }: { label?: string }) {
  if (!label) return <div className="hairline my-3" />;
  return (
    <div className="my-3 flex items-center gap-2.5">
      <div className="hairline flex-1" />
      <span className="text-[11px] font-medium text-ink-faint">{label}</span>
      <div className="hairline flex-1" />
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-[#cfd9d3] bg-paper/50 p-5 text-center text-[12.5px] leading-relaxed text-ink-soft">
      {children}
    </div>
  );
}
