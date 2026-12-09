"use client";

/**
 * Farmer-scoped primitives. These deliberately do not reuse the operator
 * console's micro-typography: the field product needs 16 px actions and 14 px
 * secondary text, and no tracked uppercase labels on critical information.
 */

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "@/components/ui";

export const FOCUS = "farmer-focus";

export function Section({
  title,
  hint,
  aside,
  children,
  className,
  as: As = "section",
}: {
  title?: ReactNode;
  hint?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "section" | "div";
}) {
  return (
    <As className={cx("farmer-card min-w-0 p-4", className)}>
      {(title || aside) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b border-farmer-divider/70 pb-2">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[21px] font-semibold leading-7 tracking-[-0.01em] text-farmer-ink">{title}</h2>
            )}
            {hint && (
              <p className="mt-0.5 text-[14px] leading-[22px] text-farmer-ink-soft">{hint}</p>
            )}
          </div>
          {aside && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">{aside}</div>}
        </div>
      )}
      {children}
    </As>
  );
}

type TagTone = "neutral" | "emulated" | "sim" | "positive" | "danger" | "attention";

const TAG_TONES: Record<TagTone, string> = {
  neutral: "border-farmer-divider bg-farmer-canvas text-farmer-ink-soft",
  emulated: "border-farmer-ink-soft/40 bg-farmer-surface text-farmer-ink-soft",
  sim: "border-farmer-attention/40 bg-farmer-attention-soft text-farmer-attention",
  positive: "border-farmer-action/30 bg-farmer-positive text-farmer-action",
  danger: "border-farmer-danger/40 bg-farmer-danger-soft text-farmer-danger",
  attention: "border-farmer-attention/40 bg-farmer-attention-soft text-farmer-attention",
};

export function Tag({
  tone = "neutral",
  children,
  className,
}: {
  tone?: TagTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border px-2.5 py-0.5 text-[12px] font-medium leading-[18px] [overflow-wrap:anywhere]",
        TAG_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

type NoteTone = "muted" | "attention" | "danger" | "positive";

const NOTE_TONES: Record<NoteTone, string> = {
  muted: "text-farmer-ink-soft",
  attention: "border-farmer-attention/30 bg-farmer-attention-soft/60 text-farmer-attention",
  danger: "border-farmer-danger/30 bg-farmer-danger-soft text-farmer-danger",
  positive: "border-farmer-action/25 bg-farmer-positive text-farmer-action",
};

export function Note({
  tone = "muted",
  children,
  className,
  as: As = "p",
}: {
  tone?: NoteTone;
  children: ReactNode;
  className?: string;
  as?: "p" | "div";
}) {
  if (tone === "muted") {
    return (
      <As className={cx("text-[14px] leading-[22px] text-farmer-ink-soft", className)}>
        {children}
      </As>
    );
  }
  return (
    <As
      className={cx(
        "rounded-md border px-3 py-2 text-[14px] leading-[22px]",
        NOTE_TONES[tone],
        className,
      )}
    >
      {children}
    </As>
  );
}

export function ValueRow({
  label,
  value,
  hint,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-farmer-divider/70 py-1.5 last:border-0">
      <dt className="min-w-0 flex-1 text-[14px] leading-[22px] text-farmer-ink-soft [overflow-wrap:anywhere]">{label}</dt>
      <dd className="tabular min-w-0 flex-1 text-right text-[16px] font-medium leading-6 text-farmer-ink [overflow-wrap:anywhere]">
        {value}
        {hint && <span className="ml-1 text-[12px] font-normal text-farmer-ink-soft">{hint}</span>}
      </dd>
    </div>
  );
}

export function ActionButton({
  children,
  onClick,
  tone = "secondary",
  size = "md",
  disabled,
  className,
  ariaLabel,
  describedBy,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "primary" | "secondary" | "danger" | "quiet";
  size?: "md" | "sm";
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  describedBy?: string;
}) {
  const tones = {
    primary: "border-farmer-action bg-farmer-action text-white shadow-xs hover:bg-farmer-action-deep",
    secondary:
      "border-farmer-divider bg-farmer-surface text-farmer-ink hover:bg-farmer-surface-2",
    danger: "border-farmer-danger bg-farmer-danger text-white hover:brightness-105",
    quiet: "border-transparent bg-farmer-positive text-farmer-action hover:bg-[#d7e6d5]",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      className={cx(
        FOCUS,
        "inline-flex min-w-0 max-w-full items-center justify-center gap-2 rounded-[10px] border font-medium transition-colors [overflow-wrap:anywhere] disabled:cursor-not-allowed disabled:border-farmer-divider disabled:bg-farmer-surface-2 disabled:text-farmer-ink-soft disabled:shadow-none",
        size === "md" ? "min-h-12 px-4 text-[16px] leading-6" : "min-h-11 px-3 text-[14px] leading-5",
        tones[tone],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[10px] border border-dashed border-farmer-divider bg-farmer-canvas/60 px-4 py-6 text-center">
      <p className="text-[16px] font-medium leading-6 text-farmer-ink">{title}</p>
      {children && (
        <div className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">{children}</div>
      )}
    </div>
  );
}

/** Static skeleton: no shimmer, no motion, with a text status next to it. */
export function Skeleton({ label }: { label: string }) {
  return (
    <div>
      <p className="text-[16px] leading-6 text-farmer-ink">{label}</p>
      <div className="mt-4 space-y-3" aria-hidden>
        <div className="h-24 rounded-[10px] bg-farmer-divider/50" />
        <div className="h-4 w-2/3 rounded bg-farmer-divider/50" />
        <div className="h-4 w-1/2 rounded bg-farmer-divider/50" />
        <div className="h-24 rounded-[10px] bg-farmer-divider/40" />
      </div>
    </div>
  );
}

/**
 * Bottom sheet on phones, centred dialog from 640 px. Focus moves into the
 * sheet, Escape closes it, Tab stays inside, and focus returns to the opener.
 */
export function Sheet({
  open,
  title,
  closeLabel,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  const restoreTo = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    restoreTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusable = () =>
      Array.from(
        panel.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
        ) ?? [],
      );

    const first = focusable()[0];
    first?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && (!panel.current?.contains(document.activeElement) || document.activeElement === firstItem)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && (!panel.current?.contains(document.activeElement) || document.activeElement === lastItem)) {
        event.preventDefault();
        firstItem.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreTo.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        aria-label={closeLabel}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-farmer-ink/45"
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="farmer-sheet relative z-10 max-h-[86dvh] w-full overflow-y-auto p-4 sm:max-w-lg"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-[20px] font-semibold leading-7 text-farmer-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={cx(
              FOCUS,
              "min-h-11 rounded-md px-2 text-[14px] font-medium text-farmer-ink-soft hover:bg-farmer-canvas",
            )}
          >
            {closeLabel}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
