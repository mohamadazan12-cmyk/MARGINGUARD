import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandMark, Button } from '../../components/ui';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-dvh flex-col bg-transparent text-[var(--foreground)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex cursor-pointer items-center gap-2.5 text-left"
          >
            <BrandMark size="sm" />
            <div>
              <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                MarginGuard
              </p>
              <p className="text-[11px] text-[var(--foreground-muted)]">Jaga Untung Usaha</p>
            </div>
          </button>
          <Button size="sm" variant="secondary" onClick={() => navigate('/')}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Kembali
          </Button>
        </div>
      </header>

      <main className="mg-page-enter flex flex-1 items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-5">
          <div className="space-y-1.5 text-center">
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)]">
              {title}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">{subtitle}</p>
          </div>

          <div className="rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
            {children}
          </div>

          {footer && (
            <div className="text-center text-xs text-[var(--foreground-muted)]">{footer}</div>
          )}
        </div>
      </main>
    </div>
  );
}
