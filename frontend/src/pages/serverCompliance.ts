import { useEffect, useState } from 'react';
import { apiRequest } from '../auth/client';

export type JenisCompliance = { kode: string; nama: string; paket: number; sesi: number; km: number; uji: number; konsisten: number; kasus_terbuka: number; kepatuhan_persen: number | null };
export type BalaiCompliance = { nama: string; peringkat: number; paket: number; siklus_jatuh_tempo: number; siklus_tepat_waktu: number; siklus_diterima: number; kasus_terbuka: number; audit3_lulus: number; kepatuhan_persen: number | null };
export type Compliance = { perJenis: JenisCompliance[]; perBalai: BalaiCompliance[] };

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const pct = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

/** GET /kepatuhan payload (Dashboard Lapis 2/3) with numbers coerced. */
export function toCompliance(data: unknown): Compliance {
  const d = (data ?? {}) as { per_jenis?: Record<string, unknown>[]; per_balai?: Record<string, unknown>[] };
  return {
    perJenis: (Array.isArray(d.per_jenis) ? d.per_jenis : []).map(r => ({ kode: String(r.kode ?? ''), nama: String(r.nama ?? r.kode ?? ''), paket: num(r.paket), sesi: num(r.sesi),
      km: num(r.km), uji: num(r.uji), konsisten: num(r.konsisten), kasus_terbuka: num(r.kasus_terbuka), kepatuhan_persen: pct(r.kepatuhan_persen) })),
    perBalai: (Array.isArray(d.per_balai) ? d.per_balai : []).map(r => ({ nama: String(r.nama ?? ''), peringkat: num(r.peringkat), paket: num(r.paket),
      siklus_jatuh_tempo: num(r.siklus_jatuh_tempo), siklus_tepat_waktu: num(r.siklus_tepat_waktu), siklus_diterima: num(r.siklus_diterima),
      kasus_terbuka: num(r.kasus_terbuka), audit3_lulus: num(r.audit3_lulus), kepatuhan_persen: pct(r.kepatuhan_persen) })),
  };
}

export const complianceText = (persen: number | null) => (persen === null ? '–' : `${persen}%`);

/** Logged-in dashboard only. Errors leave the panels empty (the gate may be off). */
export function useServerCompliance(enabled: boolean): Compliance | null {
  const [data, setData] = useState<Compliance | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    apiRequest<{ data: unknown }>('/kepatuhan', { signal: controller.signal })
      .then(r => { if (!controller.signal.aborted) setData(toCompliance(r?.data)); })
      .catch(() => { if (!controller.signal.aborted) setData({ perJenis: [], perBalai: [] }); });
    return () => controller.abort();
  }, [enabled]);
  return data;
}
