import { ApiError, apiRequest } from '../auth/client';

export const catalogKinds = ['ruas', 'jembatan', 'lereng', 'titik'] as const;
type CatalogKind = typeof catalogKinds[number];
export type InfrastructureCatalog = { rows: {id: number; cells: (string | number | null)[]}[]; has_more: boolean };

export async function readInfrastructureCatalog(kind: CatalogKind, page: number, query: string, signal: AbortSignal, request = apiRequest) {
  const params = new URLSearchParams({kind, page: String(page), q: query});
  const response = await request<{ data: InfrastructureCatalog }>(`/admin/data-master/infrastructure?${params}`, {signal});
  const data = response.data;
  if (!data || !Array.isArray(data.rows) || data.rows.length > 50 || typeof data.has_more !== 'boolean' ||
      data.rows.some(row => !row || !Number.isSafeInteger(row.id) || row.id <= 0 ||
        !Array.isArray(row.cells) || row.cells.length !== 4 || row.cells.some(cell => cell !== null &&
          typeof cell !== 'string' && (typeof cell !== 'number' || !Number.isFinite(cell)))) ||
      new Set(data.rows.map(row => row.id)).size !== data.rows.length) {
    throw new Error('Respons katalog tidak sesuai.');
  }
  return data;
}

export function infrastructureCatalogFailure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 503 && /Fungsi database p1_admin_infrastructure_catalog belum tersedia atau belum masuk schema cache Supabase/i.test(error.message)) {
      return {message:'Katalog belum tersedia pada layanan Data Master.', detail: error.message};
    }
    if (error.status === 403) return {message:'Akun ini tidak memiliki izin membaca katalog.', detail:error.message};
    if (error.status === 401) return {message:'Masuk kembali untuk membaca katalog.', detail:error.message};
    return {message:'Layanan katalog tidak dapat memuat data saat ini.', detail:`HTTP ${error.status} · ${error.message}`};
  }
  return {message:'Daftar katalog gagal dibaca.', detail:error instanceof Error ? error.message : ''};
}
