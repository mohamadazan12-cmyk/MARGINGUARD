import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Calculator, ChefHat, ShieldCheck, Wallet } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { BrandMark, Button, Card, StatusBadge, TickMeter } from '../components/ui';
import { AiTermsModal, PrivacyPolicyModal } from '../components/LegalModals';

export function LandingPage() {
  const { selectDemoProfile, activeBusiness } = useApp();
  const navigate = useNavigate();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [aiTermsOpen, setAiTermsOpen] = useState(false);

  const handleDemo = (key: 'putra' | 'rani') => {
    if (selectDemoProfile(key)) {
      navigate('/app');
    }
  };

  return (
    <div className="min-h-dvh bg-transparent text-[var(--foreground)]">
      {/* Crisp Editorial Top Navigation */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <div>
              <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                MarginGuard 2.0
              </p>
              <p className="text-[11px] text-[var(--foreground-muted)]">
                Jaga Untung Usaha • TECHCOMFEST 2027
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {activeBusiness && (
              <Button size="sm" variant="secondary" onClick={() => navigate('/app')}>
                Buka {activeBusiness.name}
              </Button>
            )}
            <Button size="sm" onClick={() => handleDemo('putra')}>
              Coba Demo
            </Button>
          </div>
        </div>
      </header>

      <main className="mg-page-enter mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
        {/* Compact Editorial Hero — Hybrid Oritics Midnight Spotlight + MarginGuard Editorial */}
        <section className="rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-7">
              <StatusBadge tone="accent">Know your costs. Protect your profits.</StatusBadge>
              <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[var(--foreground)] sm:text-[2.25rem] sm:leading-[1.16]">
                Ketahui produk mana yang berisiko kehilangan laba, mengapa itu terjadi, dan langkah
                terbaik sebelum mengambil keputusan.
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-[var(--foreground-muted)] sm:text-[15px]">
                MarginGuard membantu pemilik UMKM kuliner menghitung HPP per porsi secara transparan,
                menelusuri dampak kenaikan harga bahan ke setiap resep, memisahkan estimasi laba dari
                arus kas, dan menguji skenario harga jual sebelum diterapkan.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button onClick={() => handleDemo('putra')} data-testid="cta-demo-putra">
                  Coba Demo Putra (Mi Ayam)
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => handleDemo('rani')}
                  data-testid="cta-demo-rani"
                >
                  Coba Demo Bu Rani (Es Teh — Laba vs Kas)
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => navigate('/onboarding')}
                  data-testid="cta-start-local"
                >
                  Mulai Usaha Sendiri (Profil Kosong)
                </Button>
              </div>
              <p className="text-xs text-[var(--foreground-subtle)]">
                Tanpa login. Data demo bersifat simulasi dan tersimpan lokal di perangkat Anda —
                dapat direset kapan saja.
              </p>
            </div>

            {/* Structured Spotlight Rail mirroring Oritics Deep Midnight Spotlight */}
            <div className="mg-spotlight-card space-y-3.5 rounded-[18px] p-5 sm:p-6 lg:col-span-5">
              <div className="space-y-2 border-b border-white/15 pb-3.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                  <span className="font-semibold tracking-wider uppercase">
                    Tiga Pertanyaan Utama Pemilik UMKM
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10.5px] font-medium text-white">
                    Pantau Margin
                  </span>
                </div>
                <TickMeter inverted percent={64} targetPct={45} ticks={28} heightClass="h-3" />
              </div>
              <ol className="space-y-2.5 text-xs leading-relaxed">
                <li className="rounded-[14px] border border-white/15 bg-white/10 p-3.5">
                  <p className="font-semibold text-white">1. Apa yang sedang terjadi?</p>
                  <p className="mt-0.5 text-[var(--spotlight-muted)]">
                    Deteksi perubahan harga bahan pangan dan kondisi omzet, margin, laba, serta kas
                    terkini.
                  </p>
                </li>
                <li className="rounded-[14px] border border-white/15 bg-white/10 p-3.5">
                  <p className="font-semibold text-white">2. Apa dampaknya ke usaha saya?</p>
                  <p className="mt-0.5 text-[var(--spotlight-muted)]">
                    Proyeksi kenaikan HPP, penurunan margin, dan potensi dampak laba harian tiap
                    menu.
                  </p>
                </li>
                <li className="rounded-[14px] border border-white/15 bg-white/10 p-3.5">
                  <p className="font-semibold text-white">3. Apa yang dapat saya lakukan?</p>
                  <p className="mt-0.5 text-[var(--spotlight-muted)]">
                    Bandingkan opsi naik harga atau tahan harga di Decision Simulator dengan panduan
                    MarginGuard AI.
                  </p>
                </li>
              </ol>
            </div>
          </div>
        </section>

        {/* Integrated Workflow Pillars */}
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Alur Keputusan Terintegrasi
            </h2>
            <p className="text-xs text-[var(--foreground-muted)]">
              Dirancang khusus untuk kebutuhan operasional harian UMKM kuliner.
            </p>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
                <ChefHat className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                1. Bahan &amp; Resep (HPP)
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Konversi satuan otomatis (kg↔g, l↔ml, pcs). Bahan di luar katalog pasar tetap
                dihitung penuh secara manual.
              </p>
            </Card>
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                2. Profit Risk Radar
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Lacak perubahan acuan harga pangan ke produk terdampak, lengkap dengan proyeksi HPP
                tanpa menimpa harga beli aktual.
              </p>
            </Card>
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--primary-soft-border)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
                <Calculator className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                3. Decision Simulator
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Bandingkan skenario harga jual, volume, dan biaya terhadap kondisi awal terkunci
                tanpa mengubah transaksi nyata.
              </p>
            </Card>
            <Card>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]">
                <Wallet className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[var(--foreground)]">
                4. Laba vs Kas &amp; AI
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Pahami perbedaan laba operasional dan arus kas bersih, dibantu penjelasan
                MarginGuard AI berbasis angka mesin.
              </p>
            </Card>
          </div>
        </section>

        {/* Honest Methodology & Disclaimer */}
        <section className="rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-5 text-xs leading-relaxed text-[var(--foreground-muted)] shadow-[var(--shadow-sm)]">
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary-text)]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold text-[var(--foreground)]">
                Transparansi Metode &amp; Batasan
              </p>
              <p>
                Perhitungan HPP dan keuangan dijalankan oleh mesin kalkulasi deterministik
                berdasarkan harga beli aktual terakhir (estimasi biaya produksi, bukan valuasi stok
                FIFO/akuntansi pajak). Referensi harga pasar bersumber dari PIHPS Bank Indonesia
                melalui agregator pihak ketiga tidak resmi dan selalu dipisahkan dari harga pemasok
                Anda. Seluruh data pada mode demo bersifat simulasi dan tersimpan lokal di browser.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]/80">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-[var(--foreground-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>MarginGuard 2.0 • Tim MUDAY — Jaga Untung Usaha UMKM Kuliner</p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              data-testid="landing-footer-privacy"
              className="cursor-pointer font-medium text-[var(--foreground-secondary)] underline-offset-4 transition-colors hover:text-[var(--primary-text)] hover:underline"
            >
              Kebijakan Privasi
            </button>
            <button
              type="button"
              onClick={() => setAiTermsOpen(true)}
              data-testid="landing-footer-ai-terms"
              className="cursor-pointer font-medium text-[var(--foreground-secondary)] underline-offset-4 transition-colors hover:text-[var(--primary-text)] hover:underline"
            >
              Ketentuan Penggunaan AI
            </button>
          </div>
        </div>
      </footer>

      <PrivacyPolicyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <AiTermsModal open={aiTermsOpen} onClose={() => setAiTermsOpen(false)} />
    </div>
  );
}
