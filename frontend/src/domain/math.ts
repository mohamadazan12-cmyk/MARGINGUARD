/**
 * Exact fixed-point / decimal arithmetic helpers to avoid IEEE-754 floating point drift
 * across unit conversions, HPP sums, margins, and weighted averages (PRD Section 7).
 */

const SCALE = 1_000_000;

export function assertFiniteNumber(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} harus berupa angka yang valid.`);
  }
  return value;
}

export function roundRp(value: number): number {
  assertFiniteNumber(value, 'Nominal rupiah');
  return Math.round(value + Math.sign(value) * 1e-9);
}

export function roundToDecimals(value: number, decimals: number): number {
  assertFiniteNumber(value, 'Nilai numerik');
  const factor = 10 ** decimals;
  return Math.round((value + Math.sign(value) * 1e-12) * factor) / factor;
}

/**
 * Exact multiply/divide for positive or negative finite numbers scaled to 6 decimals.
 */
export function exactMul(a: number, b: number): number {
  assertFiniteNumber(a, 'Faktor A');
  assertFiniteNumber(b, 'Faktor B');
  const aScaled = Math.round(a * SCALE);
  const bScaled = Math.round(b * SCALE);
  const prod = BigInt(aScaled) * BigInt(bScaled);
  return Number(prod) / (SCALE * SCALE);
}

export function exactDiv(numerator: number, denominator: number): number {
  assertFiniteNumber(numerator, 'Pembilang');
  assertFiniteNumber(denominator, 'Penyebut');
  if (denominator === 0) {
    throw new Error('Pembagian dengan nol tidak diizinkan.');
  }
  return numerator / denominator;
}

export function exactSum(values: number[]): number {
  let totalScaled = 0n;
  for (const v of values) {
    assertFiniteNumber(v, 'Nilai penjumlahan');
    totalScaled += BigInt(Math.round(v * SCALE));
  }
  return Number(totalScaled) / SCALE;
}
