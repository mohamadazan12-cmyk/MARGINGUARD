import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';

export function BrandMark({
  size = 'md',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const dims =
    size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  return (
    <img
      src="/marginguard-logo.png"
      alt="Logo MarginGuard"
      width={40}
      height={40}
      decoding="async"
      className={`inline-block shrink-0 select-none object-contain ${dims} ${className}`}
    />
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ink' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer max-w-full';
  const variants: Record<string, string> = {
    primary:
      'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] shadow-[var(--shadow-xs)]',
    ink: 'bg-[var(--nav-active-bg)] text-[var(--nav-active-fg)] hover:opacity-90 shadow-[var(--shadow-xs)]',
    secondary:
      'bg-[var(--surface)] text-[var(--foreground)] border border-[var(--border-strong)] hover:bg-[var(--surface-muted)] shadow-[var(--shadow-xs)]',
    danger:
      'bg-[var(--danger)] text-white hover:bg-[var(--danger-hover)] shadow-[var(--shadow-xs)]',
    ghost:
      'text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]',
  };
  const sizes: Record<string, string> = {
    sm: 'min-h-[36px] px-3.5 py-1.5 text-[12.5px]',
    md: 'min-h-[42px] px-4.5 py-2 text-sm',
  };
  return (
    <button
      type={type}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
}

export function Card({
  children,
  className = '',
  muted = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  children: React.ReactNode;
  className?: string;
  muted?: boolean;
}) {
  return (
    <div
      {...props}
      className={`min-w-0 rounded-[20px] border p-4 sm:p-5 ${
        muted
          ? 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
          : 'border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function CardCornerLink({
  to,
  label,
}: {
  to: string;
  label: string;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      title={label}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--foreground-secondary)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
    >
      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

/**
 * Oritics-inspired segmented vertical pill-tick progress gauge (0 KB asset, 0 CLS, WCAG/theme safe).
 * Renders exact proportional fill; negative/zero values render 0 active ticks without broken widths.
 */
export function TickMeter({
  percent,
  ticks = 26,
  tone = 'primary',
  inverted = false,
  targetPct,
  heightClass = 'h-4',
  ariaLabel,
}: {
  percent: number | null;
  ticks?: number;
  tone?: 'primary' | 'positive' | 'warning' | 'danger' | 'neutral';
  inverted?: boolean;
  targetPct?: number | null;
  heightClass?: string;
  ariaLabel?: string;
}) {
  const hasValue = percent !== null && Number.isFinite(percent);
  const clamped = hasValue ? Math.max(0, Math.min(100, percent)) : 0;
  const activeCount = clamped > 0 ? Math.max(1, Math.round((clamped / 100) * ticks)) : 0;
  const targetIndex =
    targetPct != null && Number.isFinite(targetPct)
      ? Math.max(0, Math.min(ticks - 1, Math.round((Math.max(0, Math.min(100, targetPct)) / 100) * (ticks - 1))))
      : null;

  const activeColor = inverted
    ? '#ffffff'
    : {
        primary: 'var(--primary)',
        positive: 'var(--success)',
        warning: 'var(--warning)',
        danger: 'var(--danger)',
        neutral: 'var(--foreground-secondary)',
      }[tone];

  const inactiveColor = inverted ? 'var(--tick-inactive-dark)' : 'var(--tick-inactive)';

  return (
    <div
      className={`flex w-full items-center gap-[3px] ${heightClass}`}
      role={ariaLabel ? 'progressbar' : undefined}
      aria-label={ariaLabel}
      aria-valuemin={ariaLabel ? 0 : undefined}
      aria-valuemax={ariaLabel ? 100 : undefined}
      aria-valuenow={ariaLabel && hasValue ? Math.round(clamped) : undefined}
      aria-hidden={ariaLabel ? undefined : 'true'}
    >
      {Array.from({ length: ticks }).map((_, idx) => {
        const isActive = idx < activeCount;
        const isTarget = targetIndex !== null && idx === targetIndex;
        return (
          <span
            key={idx}
            className={`h-full flex-1 rounded-full transition-colors duration-200 ${
              isTarget ? 'scale-y-125' : ''
            }`}
            style={{
              backgroundColor: isTarget
                ? inverted
                  ? '#fbbf24'
                  : 'var(--foreground)'
                : isActive
                  ? activeColor
                  : inactiveColor,
            }}
          />
        );
      })}
    </div>
  );
}

/**
 * Oritics Payment-Channels-style proportional split vertical tick bar for multi-part cost/margin allocation.
 */
export function SplitTickBar({
  segments,
  ticks = 48,
}: {
  segments: Array<{
    key: string;
    label: string;
    sharePct: number;
    color: string;
  }>;
  ticks?: number;
}) {
  const normalized = segments.map((s) => ({
    ...s,
    pct: Math.max(0, Number.isFinite(s.sharePct) ? s.sharePct : 0),
  }));
  const total = normalized.reduce((sum, s) => sum + s.pct, 0) || 1;

  const tickColors: string[] = [];
  normalized.forEach((seg, segIdx) => {
    const remaining = ticks - tickColors.length;
    if (remaining <= 0) return;
    const count =
      segIdx === normalized.length - 1
        ? remaining
        : Math.min(remaining, Math.round((seg.pct / total) * ticks));
    for (let i = 0; i < count; i++) {
      tickColors.push(seg.color);
    }
  });
  while (tickColors.length < ticks) {
    tickColors.push('var(--tick-inactive)');
  }

  return (
    <div className="flex h-6 w-full items-end gap-[2.5px]" aria-hidden="true">
      {tickColors.map((color, idx) => (
        <span
          key={idx}
          className="h-full flex-1 rounded-full"
          style={{ backgroundColor: color, opacity: color === 'var(--tick-inactive)' ? 0.5 : 0.9 }}
        />
      ))}
    </div>
  );
}

/**
 * Compact decorative dot-matrix equalizer inspired by Oritics Risk Monitoring header.
 */
export function MiniEqualizer({
  tone = 'primary',
}: {
  tone?: 'primary' | 'danger' | 'warning';
}) {
  const cols = [1, 2, 1, 4, 2, 3, 1];
  const activeColor =
    tone === 'danger'
      ? 'var(--danger)'
      : tone === 'warning'
        ? 'var(--warning)'
        : 'var(--primary)';

  return (
    <div className="flex items-end gap-[3px]" aria-hidden="true">
      {cols.map((level, colIdx) => (
        <div key={colIdx} className="flex flex-col-reverse gap-[2.5px]">
          {[1, 2, 3, 4].map((row) => {
            const filled = row <= level;
            return (
              <span
                key={row}
                className="h-[5px] w-[5px] rounded-[1.5px]"
                style={{
                  backgroundColor: filled ? activeColor : 'var(--tick-inactive)',
                  opacity: filled ? (row === level ? 1 : 0.65) : 0.45,
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  tone = 'neutral',
  testId,
  emphasized = false,
  meterPct,
  meterLabel,
  meterValue,
}: {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
  testId?: string;
  emphasized?: boolean;
  meterPct?: number | null;
  meterLabel?: string;
  meterValue?: string;
}) {
  const toneValueClass = {
    neutral: 'text-[var(--foreground)]',
    positive: 'text-[var(--success-text)]',
    warning: 'text-[var(--warning-text)]',
    danger: 'text-[var(--danger-text)]',
  }[tone];

  const toneIndicator =
    tone === 'positive' ? (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--success-text)]">
        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        Positif
      </span>
    ) : tone === 'danger' ? (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger-text)]">
        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
        Perhatian
      </span>
    ) : tone === 'warning' ? (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning-text)]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Pantau
      </span>
    ) : null;

  return (
    <div
      data-testid={testId}
      className={`flex flex-col justify-between rounded-[20px] border bg-[var(--surface)] p-4 sm:p-5 shadow-[var(--shadow-sm)] transition-colors duration-150 ${
        emphasized
          ? 'border-[var(--primary-soft-border)] ring-1 ring-[var(--primary-soft)]'
          : 'border-[var(--border)]'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <p className="text-[12.5px] font-medium text-[var(--foreground-muted)]">{label}</p>
          {toneIndicator}
        </div>
        <p
          className={`mg-kpi-num mt-2.5 text-[1.7rem] font-normal break-words sm:text-[1.9rem] ${toneValueClass}`}
        >
          {value}
        </p>
      </div>

      {meterPct !== undefined && meterPct !== null ? (
        <div className="mt-4 space-y-2">
          {(meterLabel || meterValue) && (
            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
              <span className="truncate text-[var(--foreground-muted)]">{meterLabel}</span>
              <span className="shrink-0 font-semibold text-[var(--foreground-secondary)]">
                {meterValue}
              </span>
            </div>
          )}
          <TickMeter
            percent={meterPct}
            ticks={24}
            tone={tone === 'neutral' ? 'primary' : tone}
            heightClass="h-3.5"
          />
          {sublabel && (
            <p className="text-[11.5px] leading-relaxed text-[var(--foreground-muted)]">
              {sublabel}
            </p>
          )}
        </div>
      ) : sublabel ? (
        <p className="mt-2.5 text-xs leading-relaxed text-[var(--foreground-muted)]">{sublabel}</p>
      ) : null}
    </div>
  );
}

export function StatusBadge({
  tone = 'neutral',
  children,
  className = '',
  'data-testid': testId,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'demo' | 'accent';
  children: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}) {
  const styles: Record<string, string> = {
    neutral:
      'bg-[var(--surface-muted)] text-[var(--foreground-secondary)] border-[var(--border)]',
    success:
      'bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]',
    warning:
      'bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]',
    danger: 'bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]',
    info: 'bg-[var(--info-bg)] text-[var(--info-text)] border-[var(--info-border)]',
    demo: 'bg-[var(--demo-bg)] text-[var(--demo-text)] border-[var(--demo-border)]',
    accent:
      'bg-[var(--primary-soft)] text-[var(--primary-text)] border-[var(--primary-soft-border)]',
  };
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium leading-tight ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function InlineAlert({
  tone = 'info',
  title,
  children,
  action,
  className = '',
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const styles = {
    info: 'bg-[var(--info-bg)] border-[var(--info-border)] border-l-[var(--info)] text-[var(--info-text)]',
    warning:
      'bg-[var(--warning-bg)] border-[var(--warning-border)] border-l-[var(--warning)] text-[var(--warning-text)]',
    danger:
      'bg-[var(--danger-bg)] border-[var(--danger-border)] border-l-[var(--danger)] text-[var(--danger-text)]',
    success:
      'bg-[var(--success-bg)] border-[var(--success-border)] border-l-[var(--success)] text-[var(--success-text)]',
  }[tone];

  const Icon = {
    info: Info,
    warning: AlertTriangle,
    danger: AlertCircle,
    success: CheckCircle2,
  }[tone];

  const alertRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tone === 'danger' && alertRef.current && typeof alertRef.current.scrollIntoView === 'function') {
      alertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [tone, children]);

  return (
    <div
      ref={alertRef}
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex flex-col gap-3 rounded-[14px] border border-l-[3px] p-4 sm:flex-row sm:items-start sm:justify-between ${styles} ${className}`}
      {...rest}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-1 text-sm">
          {title && <p className="font-semibold leading-snug">{title}</p>}
          <div className="text-[13px] leading-relaxed opacity-95">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-10 text-center">
      <p className="text-base font-semibold text-[var(--foreground)]">{title}</p>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--foreground-muted)]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-[12px] bg-[var(--surface-muted)] ${className}`}
    />
  );
}

let activeOverlayLocks = 0;
let savedBodyOverflow = '';

function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (activeOverlayLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeOverlayLocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeOverlayLocks = Math.max(0, activeOverlayLocks - 1);
    if (activeOverlayLocks === 0) {
      document.body.style.overflow = savedBodyOverflow;
    }
  };
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-xl',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const unlockScroll = lockBodyScroll();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) {
          event.preventDefault();
          panelRef.current.focus();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement as HTMLElement | null;
        if (event.shiftKey) {
          if (!active || active === first || !panelRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !panelRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
      panelRef.current.focus();
    }

    return () => {
      unlockScroll();
      window.removeEventListener('keydown', onKeyDown);
      if (prevActive && document.contains(prevActive)) {
        prevActive.focus?.();
      }
    };
  }, [open]);

  if (!open) return null;

  const modalNode = (
    <div
      data-testid="modal-backdrop"
      className="fixed inset-0 z-[100] flex h-dvh w-screen items-end justify-center bg-[var(--backdrop)] p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`flex max-h-[92dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-t-[24px] border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-[var(--shadow-modal)] outline-none sm:max-h-[90dvh] sm:rounded-[20px]`}
      >
        <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 sm:px-5 sm:py-4">
          <h2 className="text-[15px] font-semibold tracking-tight text-[var(--foreground)] sm:text-base">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Tutup dialog"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mg-scrollbar-none min-h-0 flex-1 overflow-y-auto p-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:p-5">
          {children}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}

export function PageHeader({
  title,
  subtitle,
  chips,
  actions,
}: {
  title: string;
  subtitle?: string;
  chips?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 pb-1 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[1.35rem] leading-snug font-semibold tracking-[-0.03em] text-[var(--foreground)] sm:text-[1.75rem] sm:leading-tight">
            {title}
          </h1>
          {chips && <div className="flex flex-wrap items-center gap-1.5">{chips}</div>}
        </div>
        {subtitle && (
          <p className="max-w-3xl text-[13px] leading-relaxed text-[var(--foreground-muted)] sm:text-sm">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">{actions}</div>
      )}
    </header>
  );
}
