import { z } from 'zod';

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-30 and year 0000). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** YYYY-MM-DD date string. Messages stay per schema so API error text does not change. */
export const isoDate = (message = 'Tanggal tidak valid', formatMessage?: string) =>
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, formatMessage).refine(isIsoDate, message);
