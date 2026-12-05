import type { AiAnalyzeRequest, AiAnalyzeResponse } from '../schemas/ai.js';

function formatIdr(value: number): string {
  const abs = Math.abs(Math.round(value));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return value < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

function formatMetricValue(value: number | string | null, unit: string): string {
  if (value === null) return 'N/A';
  if (typeof value === 'string') return value;
  if (unit.toLowerCase().includes('idr') || unit.toLowerCase().includes('rp')) {
    return formatIdr(value);
  }
  if (unit === '%' || unit === 'pp') {
    return `${value.toFixed(2).replace('.', ',')}${unit === '%' ? '%' : ' pp'}`;
  }
  return `${value} ${unit}`;
}

/**
 * Deterministic rule-based Bahasa Indonesia business analyst fallback (Section 18).
 * Grounded exclusively in supplied metricIds; never invents prices or forecasts.
 */
export function buildRuleFallbackAnalysis(
  req: AiAnalyzeRequest,
  fallbackReason: string,
  retryAfterSec?: number
): AiAnalyzeResponse {
  const { kind, context } = req;
  const byId = new Map(context.metrics.map((m) => [m.id, m]));
  const findings: AiAnalyzeResponse['findings'] = [];
  const actions: AiAnalyzeResponse['actions'] = [];
  const suggestedQuestions: string[] = [];

  const getNum = (id: string): number | null => {
    const item = byId.get(id);
    return item && typeof item.value === 'number' ? item.value : null;
  };

  let summary = '';
  let priority: 'high' | 'medium' | 'low' = 'medium';

  if (kind === 'risk_explanation') {
    const hppOld = getNum('hpp_old');
    const hppProjected = getNum('hpp_projected') ?? getNum('hpp_actual');
    const deltaDay = getNum('delta_profit_day');
    const deltaPortion = getNum('delta_profit_portion');
    const marginDelta = getNum('delta_margin_pp');
    const isProjected = byId.has('hpp_projected');

    if (hppOld !== null && hppProjected !== null) {
      const diff = hppProjected - hppOld;
      priority = diff > 0 ? 'high' : 'low';
      summary = isProjected
        ? `Analisis otomatis sederhana: jika harga beli mengikuti kenaikan pasar, perkiraan HPP per porsi dapat berubah dari ${formatIdr(hppOld)} menjadi ${formatIdr(hppProjected)} (+${formatIdr(diff)}/porsi). HPP aktual belum berubah sebelum Anda mengonfirmasi harga pemasok.`
        : `Analisis otomatis sederhana: HPP aktual per porsi berubah dari ${formatIdr(hppOld)} menjadi ${formatIdr(hppProjected)} (${diff >= 0 ? '+' : ''}${formatIdr(diff)}/porsi).`;
    } else if (context.metrics.length > 0) {
      const first = context.metrics[0]!;
      summary = `Analisis otomatis sederhana pada risiko margin (${context.period.label}): ${first.label} tercatat ${formatMetricValue(first.value, first.unit)}.`;
    } else {
      summary =
        'Analisis otomatis sederhana: data risiko belum lengkap untuk menghitung dampak biaya ke margin produk.';
    }

    const costIds = ['hpp_old', 'hpp_projected', 'hpp_actual', 'delta_profit_portion'].filter((id) =>
      byId.has(id)
    );
    if (costIds.length > 0) {
      findings.push({
        title: isProjected ? 'Proyeksi Perubahan HPP per Porsi' : 'Perubahan HPP Aktual per Porsi',
        severity: deltaPortion !== null && deltaPortion < 0 ? 'warning' : 'info',
        metricIds: costIds,
        reason:
          deltaPortion !== null
            ? `Perubahan biaya bahan mengubah estimasi laba kotor per porsi sebesar ${formatIdr(deltaPortion)}.`
            : 'Perubahan biaya bahan langsung memengaruhi estimasi HPP per porsi pada resep terkait.',
      });
    }

    if (deltaDay !== null && byId.has('delta_profit_day')) {
      const ids = ['delta_profit_day'];
      if (marginDelta !== null && byId.has('delta_margin_pp')) ids.push('delta_margin_pp');
      findings.push({
        title: 'Estimasi Dampak Laba Harian',
        severity: deltaDay < 0 ? 'critical' : 'info',
        metricIds: ids,
        reason: `Dengan asumsi volume yang tercatat, estimasi dampak laba harian sebesar ${formatIdr(deltaDay)}/hari.`,
      });
    }

    actions.push(
      {
        type: 'open_ingredients',
        label: 'Konfirmasi harga beli pemasok',
        reason: 'Pastikan HPP aktual memakai harga belanja nyata, bukan sekadar referensi pasar.',
        priority: 'high',
      },
      {
        type: 'open_scenario',
        label: 'Bandingkan opsi di Scenario Lab',
        reason: 'Uji skenario penyesuaian harga jual atau efisiensi biaya sebelum mengambil keputusan.',
        priority: 'medium',
      }
    );
    suggestedQuestions.push(
      'Kalau saya menaikkan harga jual Rp1.000, bagaimana hasilnya?',
      'Produk mana yang paling terdampak oleh kenaikan biaya bahan?'
    );
  } else if (kind === 'health_analysis') {
    const opProfit = getNum('operating_profit');
    const netCash = getNum('net_cashflow');
    const marginPct = getNum('weighted_gross_margin_pct');
    const revenue = getNum('revenue');

    if (opProfit !== null && netCash !== null && opProfit > 0 && netCash < 0) {
      priority = 'high';
      summary = `Analisis otomatis sederhana: estimasi laba operasional positif (${formatIdr(opProfit)}), tetapi arus kas bersih periode negatif (${formatIdr(netCash)}). Laba berbeda dari arus kas karena pembelian persediaan keluar tunai sekaligus.`;
      const ids = ['operating_profit', 'net_cashflow'];
      if (byId.has('purchases_cash_out')) ids.push('purchases_cash_out');
      findings.push({
        title: 'Laba Positif tetapi Arus Kas Negatif',
        severity: 'warning',
        metricIds: ids,
        reason:
          'Pembelian bahan/persediaan dibayar tunai langsung sehingga kas periode berkurang meskipun penjualan tetap menghasilkan margin positif.',
      });
    } else if (opProfit !== null && revenue !== null && revenue > 0) {
      priority = opProfit < 0 ? 'high' : 'medium';
      summary = `Analisis otomatis sederhana (${context.period.label}): omzet ${formatIdr(revenue)} dengan estimasi laba operasional ${formatIdr(opProfit)}${netCash !== null ? ` dan arus kas bersih ${formatIdr(netCash)}` : ''}.`;
    } else {
      priority = 'low';
      summary = `Analisis otomatis sederhana (${context.period.label}): belum cukup catatan penjualan untuk menilai kesehatan laba dan arus kas periode ini.`;
    }

    if (marginPct !== null && byId.has('weighted_gross_margin_pct')) {
      const ids = ['weighted_gross_margin_pct'];
      if (byId.has('target_margin_pct')) ids.push('target_margin_pct');
      findings.push({
        title: 'Margin Kotor Tertimbang',
        severity: 'info',
        metricIds: ids,
        reason: `Margin kotor tertimbang tercatat ${marginPct.toFixed(2).replace('.', ',')}% pada periode yang dipilih.`,
      });
    }

    if (findings.length === 0 && context.metrics.length > 0) {
      findings.push({
        title: 'Ringkasan Angka Operasional',
        severity: 'info',
        metricIds: context.metrics.slice(0, 3).map((m) => m.id),
        reason: 'Ringkasan angka dihitung deterministik dari catatan penjualan, pembelian, dan biaya operasional profil aktif.',
      });
    }

    actions.push(
      {
        type: 'open_finances',
        label: 'Tinjau rincian penjualan & pembelian',
        reason: 'Periksa proporsi pengeluaran stok dibandingkan pemasukan penjualan periode ini.',
        priority: 'high',
      },
      {
        type: 'open_risk',
        label: 'Cek Profit Risk Radar',
        reason: 'Pantau bahan utama yang berpotensi mengikis margin pada produksi berikutnya.',
        priority: 'medium',
      }
    );
    suggestedQuestions.push(
      'Kenapa kas saya berkurang meskipun usaha untung?',
      'Apa risiko biaya terbesar pada usaha saya saat ini?'
    );
  } else if (kind === 'scenario_comparison') {
    const baseProfit = getNum('baseline_operating_profit');
    const bestProfit = getNum('best_scenario_operating_profit');
    const delta = getNum('best_scenario_delta_profit');
    const minVol = getNum('min_volume_match_baseline');

    if (baseProfit !== null && bestProfit !== null) {
      priority = delta !== null && delta < 0 ? 'high' : 'medium';
      summary = `Analisis otomatis sederhana: dibanding kondisi awal (${formatIdr(baseProfit)}), skenario pembanding menghasilkan estimasi laba operasional ${formatIdr(bestProfit)}${delta !== null ? ` (selisih ${delta >= 0 ? '+' : ''}${formatIdr(delta)})` : ''} berdasarkan asumsi yang Anda masukkan.`;
    } else {
      summary =
        'Analisis otomatis sederhana: bandingkan skenario berdasarkan kondisi awal terkunci dan asumsi volume/biaya yang setara.';
    }

    const profitIds = [
      'baseline_operating_profit',
      'best_scenario_operating_profit',
      'best_scenario_delta_profit',
    ].filter((id) => byId.has(id));
    if (profitIds.length > 0) {
      findings.push({
        title: 'Perbandingan Laba Terhadap Kondisi Awal',
        severity: delta !== null && delta >= 0 ? 'positive' : 'warning',
        metricIds: profitIds,
        reason:
          'Selisih laba operasional dihitung dari kondisi awal terkunci tanpa mengubah data transaksi maupun kas aktual.',
      });
    }

    if (minVol !== null && byId.has('min_volume_match_baseline')) {
      findings.push({
        title: 'Minimal Penjualan agar Keuntungan Tetap Sama',
        severity: 'info',
        metricIds: ['min_volume_match_baseline'],
        reason: `Diperlukan minimal ${Math.ceil(minVol)} porsi untuk menyamai laba operasional kondisi awal dengan asumsi harga dan biaya tetap tersebut.`,
      });
    }

    actions.push({
      type: 'open_scenario',
      label: 'Uji variasi asumsi volume',
      reason: 'Periksa sensitivitas laba bila jumlah porsi terjual lebih rendah dari perkiraan.',
      priority: 'high',
    });
    suggestedQuestions.push(
      'Berapa volume minimum agar laba tidak turun jika harga dinaikkan?',
      'Apa risiko terbesar dari skenario menaikkan harga jual?'
    );
  } else {
    const hasSales = context.dataAvailability?.hasSales ?? (getNum('revenue') ?? 0) > 0;
    if (context.metrics.length === 0 || !hasSales) {
      priority = 'low';
      summary =
        'Analisis otomatis sederhana: belum cukup data penjualan periode ini untuk menilai kondisi usaha Anda. Mulai dengan mencatat harga beli bahan, menyusun resep untuk menghitung HPP, lalu merekap penjualan harian.';
      if (context.metrics.length > 0) {
        findings.push({
          title: 'Status Data Saat Ini',
          severity: 'info',
          metricIds: context.metrics.slice(0, 3).map((m) => m.id),
          reason: 'Catatan transaksi belum mencukupi untuk analisis laba/arus kas penuh.',
        });
      }
      actions.push(
        {
          type: 'ask_for_data',
          label: 'Catat bahan baku & harga beli',
          reason: 'Langkah pertama agar mesin Smart HPP dapat menghitung biaya per porsi.',
          priority: 'high',
        },
        {
          type: 'open_finances',
          label: 'Catat penjualan pertama',
          reason: 'Diperlukan agar MarginGuard dapat menghitung omzet, laba, dan arus kas.',
          priority: 'medium',
        }
      );
      suggestedQuestions.push(
        'Bagaimana cara mulai menghitung HPP?',
        'Data apa saja yang perlu saya masukkan pertama kali?'
      );
    } else {
      const preview = context.metrics
        .slice(0, 3)
        .map((m) => `${m.label}: ${formatMetricValue(m.value, m.unit)}`)
        .join('; ');
      summary = `Analisis otomatis sederhana (${context.period.label}) — ringkasan metrik profil aktif: ${preview}.`;
      findings.push({
        title: 'Ringkasan Metrik Profil Aktif',
        severity: 'info',
        metricIds: context.metrics.slice(0, 4).map((m) => m.id),
        reason:
          'Seluruh angka berasal langsung dari mesin kalkulasi MarginGuard berdasarkan catatan profil aktif.',
      });
      actions.push(
        {
          type: 'open_risk',
          label: 'Buka Profit Risk Radar',
          reason: 'Lihat dampak perubahan harga bahan pada tiap produk.',
          priority: 'high',
        },
        {
          type: 'open_scenario',
          label: 'Jalankan Decision Simulator',
          reason: 'Uji dampak perubahan harga jual atau biaya secara aman tanpa mengubah transaksi.',
          priority: 'medium',
        }
      );
      suggestedQuestions.push(
        'Produk mana yang paling menguntungkan?',
        'Kenapa keuntungan dan arus kas saya berbeda?'
      );
    }
  }

  if (findings.length === 0 && context.metrics.length > 0) {
    findings.push({
      title: 'Metrik Dasar Terhitung',
      severity: 'info',
      metricIds: context.metrics.slice(0, 3).map((m) => m.id),
      reason: 'Metrik dasar dihitung oleh mesin finansial MarginGuard.',
    });
  }

  const assumptions =
    context.assumptions.length > 0
      ? context.assumptions.slice(0, 5)
      : ['Perhitungan memakai data dan asumsi yang aktif pada profil saat ini.'];

  const limitations = [
    'Analisis Otomatis Sederhana — dihitung langsung dari data usaha tanpa layanan AI eksternal.',
    'Estimasi bukan prediksi permintaan pasar dan tidak menjamin hasil usaha.',
    ...context.dataWarnings.slice(0, 3),
  ].slice(0, 5);

  return {
    mode: 'rule_fallback',
    provider: 'rule_fallback',
    fallbackReason,
    retryAfterSec,
    priority,
    summary: summary.slice(0, 700),
    findings: findings.slice(0, 5),
    actions: actions.slice(0, 5),
    assumptions,
    limitations,
    suggestedQuestions: suggestedQuestions.slice(0, 4),
    generatedAt: new Date().toISOString(),
  };
}
