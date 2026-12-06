import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-[10px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer max-w-full';
  const variants: Record<string, string> = {
    primary:
      'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] shadow-[var(--shadow-xs)]',
    secondary:
      'bg-[var(--surface)] text-[var(--foreground)] border border-[var(--border-strong)] hover:bg-[var(--surface-muted)] shadow-[var(--shadow-xs)]',
    danger: 'bg-[var(--danger)] text-white hover:bg-[var(--danger-hover)] shadow-[var(--shadow-xs)]',
    ghost:
      'text-[var(--foreground-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]',
  };
  const sizes: Record<string, string> = {
    sm: 'min-h-[36px] px-3 py-1.5 text-[13px]',
    md: 'min-h-[42px] px-4 py-2 text-sm',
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
}: {
  children: React.ReactNode;
  className?: string;
  muted?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-[16px] border p-4 sm:p-5 ${
        muted
          ? 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
          : 'border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]'
      } ${className}`}
    >
      {children}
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
}: {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
  testId?: string;
  emphasized?: boolean;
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
      className={`flex flex-col justify-between rounded-[16px] border bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] transition-colors duration-150 ${
        emphasized
          ? 'border-[var(--primary-soft-border)] ring-1 ring-[var(--primary-soft)]'
          : 'border-[var(--border)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium text-[var(--foreground-muted)]">{label}</p>
        {toneIndicator}
      </div>
      <p
        className={`mt-2.5 text-2xl font-semibold tracking-[-0.025em] tabular-nums leading-tight break-words ${toneValueClass}`}
      >
        {value}
      </p>
      {sublabel && (
        <p className="mt-2 text-xs leading-relaxed text-[var(--foreground-muted)]">{sublabel}</p>
      )}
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
}: {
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

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex flex-col gap-3 rounded-[12px] border border-l-[3px] p-4 sm:flex-row sm:items-start sm:justify-between ${styles} ${className}`}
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
    <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-10 text-center">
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
      className={`animate-pulse rounded-[10px] bg-[var(--surface-muted)] ${className}`}
    />
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    panelRef.current?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      prevActive?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--backdrop)] p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-[18px] border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-[var(--shadow-modal)] outline-none sm:rounded-[16px]"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-5 py-4">
          <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[9px] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 pb-1 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h1 className="text-[1.5rem] font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-[1.75rem] sm:leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="max-w-3xl text-[13.5px] leading-relaxed text-[var(--foreground-muted)] sm:text-sm">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
