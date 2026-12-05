import type { BaseUnit, Unit, UnitDimension } from './types';
import { exactDiv } from './math';

export interface UnitSpec {
  unit: Unit;
  dimension: UnitDimension;
  baseUnit: BaseUnit;
  toBaseFactor: number; // quantity * toBaseFactor = quantity in baseUnit
  label: string;
}

export const UNIT_SPECS: Record<Unit, UnitSpec> = {
  kg: { unit: 'kg', dimension: 'mass', baseUnit: 'kg', toBaseFactor: 1, label: 'kg' },
  g: { unit: 'g', dimension: 'mass', baseUnit: 'kg', toBaseFactor: 0.001, label: 'gram' },
  l: { unit: 'l', dimension: 'volume', baseUnit: 'l', toBaseFactor: 1, label: 'liter' },
  ml: { unit: 'ml', dimension: 'volume', baseUnit: 'l', toBaseFactor: 0.001, label: 'ml' },
  pcs: { unit: 'pcs', dimension: 'count', baseUnit: 'pcs', toBaseFactor: 1, label: 'pcs' },
  unit: { unit: 'unit', dimension: 'count', baseUnit: 'pcs', toBaseFactor: 1, label: 'unit' },
};

export function normalizeExternalUnit(rawUnit: string): Unit | null {
  const cleaned = rawUnit.trim().toLowerCase();
  if (cleaned === 'kg' || cleaned === 'kilogram') return 'kg';
  if (cleaned === 'g' || cleaned === 'gr' || cleaned === 'gram') return 'g';
  if (cleaned === 'l' || cleaned === 'lt' || cleaned === 'liter' || cleaned === 'ltr') return 'l';
  if (cleaned === 'ml' || cleaned === 'mililiter') return 'ml';
  if (cleaned === 'pcs' || cleaned === 'buah' || cleaned === 'butir') return 'pcs';
  if (cleaned === 'unit') return 'unit';
  return null;
}

export function getUnitDimension(unit: Unit): UnitDimension {
  return UNIT_SPECS[unit].dimension;
}

export function getBaseUnitFor(unit: Unit): BaseUnit {
  return UNIT_SPECS[unit].baseUnit;
}

/**
 * BR02: Cross-dimension conversions (mass <-> volume, mass <-> count, volume <-> count)
 * are strictly forbidden without explicit verified conversion factor.
 */
export function areUnitsCompatible(unitA: Unit, unitB: Unit): boolean {
  return UNIT_SPECS[unitA].dimension === UNIT_SPECS[unitB].dimension;
}

export function convertUnit(
  quantity: number,
  fromUnit: Unit,
  toUnit: Unit
): { ok: true; value: number } | { ok: false; error: string } {
  if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0) {
    return { ok: false, error: 'Jumlah harus berupa angka valid lebih besar dari 0.' };
  }

  const fromSpec = UNIT_SPECS[fromUnit];
  const toSpec = UNIT_SPECS[toUnit];

  if (fromSpec.dimension !== toSpec.dimension) {
    return {
      ok: false,
      error: `Konversi satuan lintas dimensi (${fromUnit} ke ${toUnit}) tidak diperbolehkan tanpa faktor konversi nyata (BR02).`,
    };
  }

  // Exact integer scaling for g<->kg and ml<->l to eliminate float artifacts
  if (fromUnit === toUnit) {
    return { ok: true, value: quantity };
  }
  if ((fromUnit === 'g' && toUnit === 'kg') || (fromUnit === 'ml' && toUnit === 'l')) {
    return { ok: true, value: quantity / 1000 };
  }
  if ((fromUnit === 'kg' && toUnit === 'g') || (fromUnit === 'l' && toUnit === 'ml')) {
    return { ok: true, value: quantity * 1000 };
  }
  // pcs <-> unit
  return { ok: true, value: quantity };
}

export function normalizeToBaseUnit(
  quantity: number,
  unit: Unit
): { ok: true; baseQuantity: number; baseUnit: BaseUnit } | { ok: false; error: string } {
  const baseUnit = getBaseUnitFor(unit);
  const converted = convertUnit(quantity, unit, baseUnit);
  if (!converted.ok) return converted;
  return { ok: true, baseQuantity: converted.value, baseUnit };
}

/**
 * BR01: Normalized price per base unit = total actual price / quantity converted to base unit.
 * Rejects NaN, Infinity, <=0 quantity, negative price, and zero price unless explicitly marked free.
 */
export function computeUnitPricePerBase(params: {
  totalPriceRp: number | null | undefined;
  quantity: number | null | undefined;
  purchaseUnit: Unit;
  expectedBaseUnit?: BaseUnit;
  isExplicitFree?: boolean;
}):
  | { ok: true; unitPricePerBaseRp: number; baseUnit: BaseUnit; baseQuantity: number }
  | { ok: false; error: string } {
  const { totalPriceRp, quantity, purchaseUnit, expectedBaseUnit, isExplicitFree = false } = params;

  if (quantity === null || quantity === undefined || typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0) {
    return { ok: false, error: 'Jumlah pembelian wajib diisi dan lebih besar dari 0 (BR01).' };
  }

  if (totalPriceRp === null || totalPriceRp === undefined || typeof totalPriceRp !== 'number' || !Number.isFinite(totalPriceRp)) {
    return { ok: false, error: 'Nominal harga wajib diisi berupa angka valid; kolom kosong tidak dianggap nol (BR01).' };
  }

  if (totalPriceRp < 0) {
    return { ok: false, error: 'Nominal harga tidak boleh negatif (BR01).' };
  }

  if (totalPriceRp === 0 && !isExplicitFree) {
    return {
      ok: false,
      error: 'Harga Rp0 hanya diperbolehkan jika bahan benar-benar gratis dan ditandai secara eksplisit (BR01).',
    };
  }

  const normalized = normalizeToBaseUnit(quantity, purchaseUnit);
  if (!normalized.ok) {
    return normalized;
  }

  if (expectedBaseUnit && normalized.baseUnit !== expectedBaseUnit) {
    return {
      ok: false,
      error: `Satuan pembelian (${purchaseUnit}) tidak cocok dengan satuan dasar bahan (${expectedBaseUnit}) (BR02).`,
    };
  }

  const unitPricePerBaseRp = exactDiv(totalPriceRp, normalized.baseQuantity);
  return {
    ok: true,
    unitPricePerBaseRp,
    baseUnit: normalized.baseUnit,
    baseQuantity: normalized.baseQuantity,
  };
}
