/**
 * Server adapter for the R28 Admin page (AuditPage): "Pengguna & Penugasan" reads /admin/users and "Jejak Aktivitas"
 * reads /admin/audit-trail. Both are read-only and Admin-only on the server; this file only maps rows to R28 shapes.
 */
import { apiRequest } from '../auth/client';
import type { AdminAccessRole, TrailRecord } from '../admin/accessPolicy';
import type { AdminReadModel } from '../admin/adminReadModel';
import type { ApiRequest } from './serverPreparation';

export type ServerAdminUser = {
  pengguna_id: number; username: string; terkunci: boolean | null;
  peran: Array<{ nama: string; scope_balai_id: number | null; scope_paket_id: number | null }>;
};
/** trail_id is decimal text: a bigint must not be rounded by JavaScript. */
export type ServerTrailRow = {
  trail_id: string; waktu: string | null; pengguna_id: number | null; tabel: string; aksi: string; ringkasan: string; username: string | null;
};
export type AdminUserRow = { id: string; username: string; roles: AdminAccessRole[]; assignments: string[]; status: 'Aktif' | 'Terkunci' };

const ROLE: Record<string, AdminAccessRole> = {
  penyedia_jasa: 'Penyedia Jasa / Ketua Tim', pic_balai: 'PIC Balai / Pengguna Jasa', direktorat: 'Direktorat / Pusat', admin: 'Admin',
};

export function adminUserRows(users: ServerAdminUser[], packageName: (id: string) => string | undefined): AdminUserRow[] {
  return users.map(u => {
    const known = u.peran.filter(r => ROLE[r.nama]);
    return {
      id: String(u.pengguna_id), username: u.username,
      roles: [...new Set(known.map(r => ROLE[r.nama]))],
      assignments: known.map(r => {
        const scope = r.scope_paket_id !== null ? `Paket: ${packageName(String(r.scope_paket_id)) ?? `#${r.scope_paket_id}`}`
          : r.scope_balai_id !== null ? `Balai #${r.scope_balai_id}` : 'Seluruh sistem';
        return `${ROLE[r.nama]} · ${scope}`;
      }),
      status: u.terkunci ? 'Terkunci' : 'Aktif',
    };
  });
}

/** Server times without a zone (timestamp columns filled by localtimestamp) are UTC. */
const utc = (value: string) => /(Z|[+-]dd:?dd)$/.test(value) ? value : `${value}Z`;
const WIB = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
/** "2026-12-04 14:07:31 WIB": Jejak Aktivitas always in Indonesian western time, whatever the browser's zone. */
export function wibTime(value: string) {
  const at = new Date(utc(value));
  return Number.isFinite(at.getTime()) ? `${WIB.format(at)} WIB` : value;
}

export function adminTrailRecords(rows: ServerTrailRow[]): TrailRecord[] {
  return rows.map(r => ({
    id: `server:${r.trail_id}`, waktu: r.waktu ? wibTime(r.waktu) : 'Tidak tercatat',
    pengguna: r.username ?? (r.pengguna_id === null ? 'Sistem' : `Pengguna #${r.pengguna_id}`),
    aktivitas: r.aksi, objek: r.tabel, hasil: 'Tercatat',
  }));
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);
const PAGE = 100;
const rowsOf = <T>(result: { data?: unknown }): T[] => {
  if (!Array.isArray(result.data)) throw new Error('Respons administrasi dari server tidak sesuai kontrak.');
  return result.data as T[];
};

export async function loadAdminUsers(request: ApiRequest = browserRequest): Promise<ServerAdminUser[]> {
  const all: ServerAdminUser[] = [];
  // shortcut: at most 20 pages (2000 accounts); enough for the test project.
  for (let page = 1; page <= 20; page++) {
    const rows = rowsOf<ServerAdminUser>(await request<{ data: unknown }>(`/admin/users?page=${page}&page_size=${PAGE}`));
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all;
}

/** The latest 100 activities; the R28 search and filter then work on these rows. */
export async function loadAdminTrail(request: ApiRequest = browserRequest): Promise<ServerTrailRow[]> {
  return rowsOf<ServerTrailRow>(await request<{ data: unknown }>(`/admin/audit-trail?page=1&page_size=${PAGE}`));
}

/** /admin/keamanan-akun: Supabase Auth keeps no failed sign-ins in the database, so gagal_login is null ("Tidak tercatat").
 * IP addresses are not sent (user decision 2026-12-04): the R28 IP column shows "Tidak tercatat". */
type ServerSecurity = {
  akun: Array<{ pengguna_id: number; username: string; mfa_aktif: boolean; gagal_login: number | null; terkunci: boolean }>;
  login: Array<{ id: number; pengguna_id: number; waktu: string; berhasil: boolean; ip_address?: string | null }>;
  backup: Array<{ id: number; paket_id: number | null; media: string | null; lokasi: string | null; waktu: string; berhasil: boolean }>;
};

export async function loadAdminSecurity(request: ApiRequest = browserRequest): Promise<AdminReadModel> {
  const { data } = await request<{ data: ServerSecurity }>('/admin/keamanan-akun');
  if (!data || !Array.isArray(data.akun) || !Array.isArray(data.login) || !Array.isArray(data.backup))
    throw new Error('Respons keamanan akun dari server tidak sesuai kontrak.');
  return {
    accounts: data.akun.map(a => ({ id: String(a.pengguna_id), username: a.username, mfaActive: a.mfa_aktif, failedLogins: a.gagal_login, locked: a.terkunci })),
    logins: data.login.map(l => ({ id: String(l.id), userId: String(l.pengguna_id), waktu: l.waktu, berhasil: l.berhasil, ipAddress: l.ip_address ?? 'Tidak tercatat' })),
    backups: data.backup.map(b => ({ id: String(b.id), packageId: b.paket_id === null ? '' : String(b.paket_id), media: b.media ?? '', lokasi: b.lokasi ?? '', waktu: utc(b.waktu), berhasil: b.berhasil })),
  };
}
