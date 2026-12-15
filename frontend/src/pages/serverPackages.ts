import { apiRequest } from '../auth/client';
import type { OperationalWorkflowState, WorkflowRole } from '../workflow/model';
import type { Principal } from '../workflow/repository/contracts';
import { blankPackageState } from '../workflow/packageStore';
import { validContractDate } from './serverContractDetails';
import { loadPagedPackageRows } from './serverPackageList';

export type ServerPackageRow = {
  paket_id: number;
  nama_paket: string;
  nomor_kontrak?: string | null;
  tahun_anggaran?: number | null;
  balai_id?: number | null;
  status?: string;
  nama_ppk?: string | null;
  tgl_spmk?: string | null;
  tgl_selesai?: string | null;
};
export type ServerBalai = { balai_id: number; nama: string };
export type ServerStageRow = { paket_id: number; tahap: string; keterangan: string; koreksi_terbuka?: number };

/** Today as the server sees it (WIB): a browser in WITA/WIT or abroad must not pick a date the server calls the future. */
export const localToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export const STAGE_UNAVAILABLE = 'Tahap belum tersedia';

/**
 * Server packages in the shape Dira screens read: identity from /paket, stage from /paket-tahap.
 * stages: undefined = not requested; null = the stage list failed to load.
 */
export function serverPackagesToWorkflows(
  rows: readonly ServerPackageRow[],
  balai: readonly ServerBalai[],
  role: WorkflowRole,
  stages?: Record<string, ServerStageRow> | null,
): Record<string, OperationalWorkflowState> {
  const balaiName = new Map(balai.map(item => [item.balai_id, item.nama]));
  return Object.fromEntries(rows.map(row => {
    const state = blankPackageState();
    const id = String(row.paket_id);
    state.role = role;
    // Server packages work on today's date, not the R28 demo simulation date.
    state.simulationDate = localToday();
    state.project = {
      ...state.project,
      id,
      packageName: row.nama_paket,
      serverBalaiId: row.balai_id ?? undefined,
      contractNumber: row.nomor_kontrak ?? '',
      ppk: row.nama_ppk ?? '',
      spmkDate: validContractDate(row.tgl_spmk) ? row.tgl_spmk : '',
      contractEndDate: validContractDate(row.tgl_selesai) ? row.tgl_selesai : undefined,
      balai: (row.balai_id != null && balaiName.get(row.balai_id)) || 'Belum ditentukan',
    };
    if (stages !== undefined) {
      const stage = stages?.[id];
      state.serverStage = stage
        ? { tahap: stage.tahap, keterangan: stage.keterangan ?? '', openCorrections: stage.koreksi_terbuka ?? 0 }
        : { tahap: STAGE_UNAVAILABLE, keterangan: '', openCorrections: 0 };
    }
    return [id, state];
  }));
}

/** RLS already scoped the list; the principal sees exactly what the server returned. */
export function serverPrincipal(role: WorkflowRole, packageIds: string[]): Principal {
  return { id: `server:${role}`, role, packageIds, balaiIds: [], source: 'server' };
}

export async function loadServerPackages(role: WorkflowRole, signal: AbortSignal) {
  const rows = await loadPagedPackageRows<ServerPackageRow>(page => apiRequest<{ data: ServerPackageRow[]; page_size: number }>(`/paket?page=${page}`, { signal }));
  const [balai, stages] = await Promise.all([
    apiRequest<{ data: ServerBalai[] }>('/balai', { signal }),
    // Stage list is optional: if it fails (e.g. gate off), packages still show, labelled "Tahap belum tersedia".
    apiRequest<{ data: ServerStageRow[] }>('/paket-tahap', { signal })
      .then(result => Array.isArray(result.data) ? Object.fromEntries(result.data.map(row => [String(row.paket_id), row])) : null)
      .catch(error => { if (signal.aborted) throw error; return null; }),
  ]);
  return serverPackagesToWorkflows(rows, Array.isArray(balai.data) ? balai.data : [], role, stages);
}
