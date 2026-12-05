import assert from 'node:assert/strict';
import test from 'node:test';
import { adminTrailRecords, adminUserRows, loadAdminSecurity, loadAdminTrail, loadAdminUsers, type ServerAdminUser } from './serverAdmin';

const user = (patch: Partial<ServerAdminUser>): ServerAdminUser => ({ pengguna_id: 1, username: 'pic.balai', terkunci: false, peran: [], ...patch });

test('server accounts become R28 user rows with role labels and scoped assignments', () => {
  const rows = adminUserRows([
    user({ peran: [{ nama: 'pic_balai', scope_balai_id: 2, scope_paket_id: 14 }, { nama: 'pic_balai', scope_balai_id: 3, scope_paket_id: null }] }),
    user({ pengguna_id: 2, username: 'admin', terkunci: true, peran: [{ nama: 'admin', scope_balai_id: null, scope_paket_id: null }] }),
    user({ pengguna_id: 3, username: 'baru' }),
  ], id => (id === '14' ? 'Paket A' : undefined));
  assert.deepEqual(rows[0], { id: '1', username: 'pic.balai', roles: ['PIC Balai / Pengguna Jasa'], assignments: ['PIC Balai / Pengguna Jasa · Paket: Paket A', 'PIC Balai / Pengguna Jasa · Balai #3'], status: 'Aktif' });
  assert.deepEqual(rows[1].roles, ['Admin']);
  assert.equal(rows[1].assignments[0], 'Admin · Seluruh sistem');
  assert.equal(rows[1].status, 'Terkunci');
  assert.deepEqual(rows[2].assignments, []);
});

test('server audit rows become R28 trail records without raw payloads', () => {
  const [row, system] = adminTrailRecords([
    { trail_id: '9007199254740993', waktu: '2026-12-04T07:07:31.023602', pengguna_id: 5, tabel: 'Catatan Direktorat', aksi: 'Tulis catatan', ringkasan: 'x', username: 'direktorat' },
    { trail_id: '2', waktu: null, pengguna_id: null, tabel: 'Data aplikasi lain', aksi: 'Aktivitas lain', ringkasan: 'x', username: null },
  ]);
  assert.deepEqual(row, { id: 'server:9007199254740993', waktu: '2026-12-04 14:07:31 WIB', pengguna: 'direktorat', aktivitas: 'Tulis catatan', objek: 'Catatan Direktorat', hasil: 'Tercatat' }, 'stored in UTC, shown in WIB');
  assert.equal(system.pengguna, 'Sistem');
  assert.equal(system.waktu, 'Tidak tercatat');
});

test('loaders page through accounts and read the latest trail page', async () => {
  const calls: string[] = [];
  const full = Array.from({ length: 100 }, (_, i) => user({ pengguna_id: i + 1 }));
  const request = async <T,>(path: string) => {
    calls.push(path);
    if (path.startsWith('/admin/users')) return { data: path.includes('page=1&') ? full : [user({ pengguna_id: 101 })] } as T;
    return { data: [] } as T;
  };
  assert.equal((await loadAdminUsers(request)).length, 101);
  assert.deepEqual(await loadAdminTrail(request), []);
  assert.deepEqual(calls, ['/admin/users?page=1&page_size=100', '/admin/users?page=2&page_size=100', '/admin/audit-trail?page=1&page_size=100']);
  await assert.rejects(loadAdminTrail(async <T,>() => ({ data: null }) as T), /kontrak/);
});

test('server account security becomes the R28 admin read model; unknown failed logins stay unknown', async () => {
  const paths: string[] = [];
  const request = async <T,>(path: string) => {
    paths.push(path);
    return { data: {
      akun: [{ pengguna_id: 1, username: 'admin', mfa_aktif: true, gagal_login: null, terkunci: false }],
      login: [{ id: 1, pengguna_id: 1, waktu: '2026-12-04T07:07:27.773245+00:00', berhasil: true, ip_address: null }],
      backup: [{ id: 2, paket_id: 14, media: 'Cloud', lokasi: 'Bucket A', waktu: '2026-12-01T00:00:00', berhasil: false }],
    } } as T;
  };
  const model = await loadAdminSecurity(request);
  assert.deepEqual(paths, ['/admin/keamanan-akun']);
  assert.deepEqual(model.accounts, [{ id: '1', username: 'admin', mfaActive: true, failedLogins: null, locked: false }]);
  assert.deepEqual(model.logins, [{ id: '1', userId: '1', waktu: '2026-12-04T07:07:27.773245+00:00', berhasil: true, ipAddress: 'Tidak tercatat' }]);
  assert.deepEqual(model.backups, [{ id: '2', packageId: '14', media: 'Cloud', lokasi: 'Bucket A', waktu: '2026-12-01T00:00:00Z', berhasil: false }], 'a zone-free server time is UTC');
  await assert.rejects(loadAdminSecurity(async <T,>() => ({ data: { akun: [] } }) as T), /kontrak/);
});
