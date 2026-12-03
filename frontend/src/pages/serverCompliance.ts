import { useEffect, useState } from 'react';
import { apiRequest } from '../auth/client';

export type JenisCompliance = { kode: string; nama: string; paket: number; sesi: number; km: number; uji: number; konsisten: number; kasus_terbuka: number; kepatuhan_persen: number | null;
  uji_coba_diajukan: number; uji_coba_disetujui: number; lulus_validasi_persen: number | null };
export type BalaiCompliance = { nama: string; peringkat: number; paket: number; siklus_jatuh_tempo: number; siklus_tepat_waktu: number; siklus_diterima: number; kasus_terbuka: number; audit3_lulus: number; kepatuhan_persen: number | null;
  kasus_total: number; kasus_ditutup: number; konsisten_persen: number | null; tindak_lanjut_persen: number | null; skor_persen: number | null };
export type ComplianceSummary = { kasus_total: number; kasus_ditutup: number; kasus_terbuka: number; tindak_lanjut_persen: number | null; uji: number; konsisten: number; lulus_validasi_persen: number | null };
export type ComplianceMonth = { bulan: string; uji: number; konsisten: number; kepatuhan_persen: number | null };
export type Compliance = { perJenis: JenisCompliance[]; perBalai: BalaiCompliance[]; ringkasan: ComplianceSummary; trenBulanan: ComplianceMonth[] };

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const pct = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const list = (v: unknown) => (Array.isArray(v) ? v as Record<string, unknown>[] : []);

/** GET /kepatuhan payload (Dashboard Lapis 2/3, KAK M9a/M9c) with numbers coerced. */
export function toCompliance(data: unknown): Compliance {
  const d = (data ?? {}) as { per_jenis?: unknown; per_balai?: unknown; ringkasan?: Record<string, unknown>; tren_bulanan?: unknown };
  const s = d.ringkasan ?? {};
  return {
    perJenis: list(d.per_jenis).map(r => ({ kode: String(r.kode ?? ''), nama: String(r.nama ?? r.kode ?? ''), paket: num(r.paket), sesi: num(r.sesi),
      km: num(r.km), uji: num(r.uji), konsisten: num(r.konsisten), kasus_terbuka: num(r.kasus_terbuka), kepatuhan_persen: pct(r.kepatuhan_persen),
      uji_coba_diajukan: num(r.uji_coba_diajukan), uji_coba_disetujui: num(r.uji_coba_disetujui), lulus_validasi_persen: pct(r.lulus_validasi_persen) })),
    perBalai: list(d.per_balai).map(r => ({ nama: String(r.nama ?? ''), peringkat: num(r.peringkat), paket: num(r.paket),
      siklus_jatuh_tempo: num(r.siklus_jatuh_tempo), siklus_tepat_waktu: num(r.siklus_tepat_waktu), siklus_diterima: num(r.siklus_diterima),
      kasus_terbuka: num(r.kasus_terbuka), audit3_lulus: num(r.audit3_lulus), kepatuhan_persen: pct(r.kepatuhan_persen),
      kasus_total: num(r.kasus_total), kasus_ditutup: num(r.kasus_ditutup), konsisten_persen: pct(r.konsisten_persen),
      tindak_lanjut_persen: pct(r.tindak_lanjut_persen), skor_persen: pct(r.skor_persen) })),
    ringkasan: { kasus_total: num(s.kasus_total), kasus_ditutup: num(s.kasus_ditutup), kasus_terbuka: num(s.kasus_terbuka),
      tindak_lanjut_persen: pct(s.tindak_lanjut_persen), uji: num(s.uji), konsisten: num(s.konsisten), lulus_validasi_persen: pct(s.lulus_validasi_persen) },
    trenBulanan: list(d.tren_bulanan).map(r => ({ bulan: String(r.bulan ?? ''), uji: num(r.uji), konsisten: num(r.konsisten), kepatuhan_persen: pct(r.kepatuhan_persen) })),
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
      .catch(() => { if (!controller.signal.aborted) setData(toCompliance(null)); });
    return () => controller.abort();
  }, [enabled]);
  return data;
}
