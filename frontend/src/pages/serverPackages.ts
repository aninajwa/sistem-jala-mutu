import { apiRequest } from '../auth/client';
import type { OperationalWorkflowState, WorkflowRole } from '../workflow/model';
import type { Principal } from '../workflow/repository/contracts';
import { blankPackageState } from '../workflow/packageStore';

export type ServerPackageRow = {
  paket_id: number;
  nama_paket: string;
  nomor_kontrak?: string | null;
  tahun_anggaran?: number | null;
  balai_id?: number | null;
  status?: string;
};
export type ServerBalai = { balai_id: number; nama: string };

/**
 * Server packages in the shape Dira screens read. Only identity comes from the server;
 * stage data stays blank (Tahap 0) until those endpoints are wired.
 */
export function serverPackagesToWorkflows(
  rows: readonly ServerPackageRow[],
  balai: readonly ServerBalai[],
  role: WorkflowRole,
): Record<string, OperationalWorkflowState> {
  const balaiName = new Map(balai.map(item => [item.balai_id, item.nama]));
  return Object.fromEntries(rows.map(row => {
    const state = blankPackageState();
    const id = String(row.paket_id);
    state.role = role;
    state.project = {
      ...state.project,
      id,
      packageName: row.nama_paket,
      contractNumber: row.nomor_kontrak ?? '',
      balai: (row.balai_id != null && balaiName.get(row.balai_id)) || 'Belum ditentukan',
    };
    return [id, state];
  }));
}

/** RLS already scoped the list; the principal sees exactly what the server returned. */
export function serverPrincipal(role: WorkflowRole, packageIds: string[]): Principal {
  return { id: `server:${role}`, role, packageIds, balaiIds: [], source: 'server' };
}

const MAX_PAGES = 20; // 1000 packages; /paket pages are 50 rows.

export async function loadServerPackages(role: WorkflowRole, signal: AbortSignal) {
  const rows: ServerPackageRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await apiRequest<{ data: ServerPackageRow[]; page_size: number }>(`/paket?page=${page}`, { signal });
    if (!Array.isArray(result.data)) throw new Error('Respons daftar paket dari server tidak sesuai kontrak.');
    rows.push(...result.data);
    if (result.data.length < result.page_size) break;
  }
  const balai = await apiRequest<{ data: ServerBalai[] }>('/balai', { signal });
  return serverPackagesToWorkflows(rows, Array.isArray(balai.data) ? balai.data : [], role);
}
