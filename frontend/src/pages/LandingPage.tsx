import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Calculator, ChefHat, ShieldCheck, Wallet } from 'lucide-react';
import { useApp } from '../app/AppProvider';
import { Button, Card, StatusBadge } from '../components/ui';

export function LandingPage() {
  const { selectDemoProfile, activeBusiness } = useApp();
  const navigate = useNavigate();

  const handleDemo = (key: 'putra' | 'rani') => {
    if (selectDemoProfile(key)) {
      navigate('/app');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
              MG
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">MarginGuard 2.0</p>
              <p className="text-xs text-slate-500">Tim MUDAY — TECHCOMFEST 2027</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {activeBusiness && (
              <Button size="sm" variant="secondary" onClick={() => navigate('/app')}>
                Lanjut ke {activeBusiness.name}
              </Button>
            )}
            <Button size="sm" onClick={() => handleDemo('putra')}>
              Coba Demo
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:py-14">
        {/* Hero above the fold (PRD 13.2) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10">
          <StatusBadge tone="success">Know your costs. Protect your profits.</StatusBadge>
          <h1 className="mt-4 max-w-3xl text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Ketahui produk mana yang berisiko kehilangan laba, mengapa hal itu terjadi, dan apa yang dapat dilakukan sebelum mengambil keputusan.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            MarginGuard membantu pemilik UMKM kuliner menghitung HPP secara transparan, menelusuri dampak perubahan harga bahan ke setiap resep, memisahkan laba dari arus kas, dan menguji skenario harga sebelum bertindak.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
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
          <p className="mt-3 text-xs text-slate-500">
            Tanpa login. Data demo bersifat sintetis dan tersimpan lokal di browser Anda — dapat direset kapan saja.
          </p>
        </section>

        {/* How it works */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Alur Keputusan Terintegrasi</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <ChefHat className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">1. Catat Bahan & Resep</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Normalisasi satuan otomatis (kg↔g, l↔ml, pcs). Bahan di luar katalog pasar tetap dihitung penuh secara manual.
              </p>
            </Card>
            <Card>
              <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">2. Profit Risk Radar</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Lacak perubahan referensi harga pangan ke produk terdampak, lihat proyeksi HPP dan margin tanpa menimpa harga beli aktual.
              </p>
            </Card>
            <Card>
              <Calculator className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">3. Decision Simulator</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Uji perubahan harga jual, volume, atau biaya terhadap baseline terkunci tanpa mengubah transaksi nyata.
              </p>
            </Card>
            <Card>
              <Wallet className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">4. Laba vs Kas & AI</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Pahami mengapa laba positif bisa bersamaan dengan arus kas negatif, didukung penjelasan AI berbasis angka mesin.
              </p>
            </Card>
          </div>
        </section>

        {/* Honest methodology & disclaimer */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-600">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">Transparansi Metode & Batasan</p>
              <p>
                Perhitungan HPP dan keuangan dijalankan oleh mesin kalkulasi deterministik berdasarkan harga beli aktual terakhir (estimasi biaya produksi, bukan valuasi stok FIFO/akuntansi pajak). Referensi harga pasar bersumber dari PIHPS Bank Indonesia melalui agregator pihak ketiga tidak resmi dan selalu dipisahkan dari harga pemasok Anda. Seluruh data pada mode demo bersifat simulasi dan tersimpan secara lokal di browser.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
