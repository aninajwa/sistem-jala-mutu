/**
 * Checks that one Penyedia account cannot read or change another Penyedia's data.
 * Run it before and after installing migrations 20261201010000 and 20261201020000:
 * before, the CELAH rows show the open gaps; after, every row must be TERTUTUP.
 *
 * Safe to run while the gaps are still open. Every write probe is built so the database
 * rejects or ignores it before anything is stored:
 *   - PATCH package with the package's own current name (ubah_paket_draft returns early),
 *   - checklist save and submission with a version that can never match (PT409/22023),
 *   - team creation with a survey type id that does not exist.
 * The verdict comes only from the answer: "not found" means closed.
 *
 * Needs two Penyedia accounts, each with at least one package it created. Credentials come
 * only from env: JM_PROVIDER_EMAIL/PASSWORD (A) and JM_PROVIDER_B_EMAIL/PASSWORD (B).
 * Supabase URL and publishable key are read from JM_ENV_FILE (default frontend/.env) and are
 * never printed. Backend: JM_API_URL (default http://127.0.0.1:5000/api).
 * Exit code 1 when any gap is open.
 */
import { readFileSync } from 'node:fs';

const api = process.env.JM_API_URL ?? 'http://127.0.0.1:5000/api';
const envFile = process.env.JM_ENV_FILE ?? new URL('../.env', import.meta.url);
const env = Object.fromEntries(readFileSync(envFile, 'utf8').split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line))
  .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]));
const supabaseUrl = env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;

type Result = { status: number; body: any };
type Verdict = 'TERTUTUP' | 'CELAH' | 'LEWAT';
const rows: Array<{ check: string; verdict: Verdict; detail: string }> = [];

class SetupError extends Error {}
function need(value: string | undefined, name: string): string {
  if (!value) throw new SetupError(`Set ${name} in the environment.`);
  return value;
}

async function signIn(email: string, password: string): Promise<string> {
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: publishableKey!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`Login gagal (${response.status}). Periksa kredensial di env.`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function call(token: string, method: string, path: string, body?: unknown): Promise<Result> {
  const response = await fetch(`${api}${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

/** Direct PostgREST read with the user's own token, as any signed-in user could do. */
async function rest(token: string, query: string): Promise<unknown[]> {
  const response = await fetch(`${supabaseUrl}/rest/v1/${query}`, { headers: { apikey: publishableKey!, Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`REST ${query.split('?')[0]} -> ${response.status}`);
  return await response.json() as unknown[];
}

function record(check: string, closed: boolean | null, detail: string) {
  rows.push({ check, verdict: closed === null ? 'LEWAT' : closed ? 'TERTUTUP' : 'CELAH', detail });
}
const notFound = (result: Result) => result.status === 404;
const describe = (result: Result) => `${result.status} ${String(result.body?.error ?? '').slice(0, 70)}`.trim();

async function main() {
  // Check every setting before any network call.
  need(supabaseUrl, 'VITE_SUPABASE_URL (in the env file)');
  need(publishableKey, 'VITE_SUPABASE_PUBLISHABLE_KEY (in the env file)');
  const credentials = [
    [need(process.env.JM_PROVIDER_EMAIL, 'JM_PROVIDER_EMAIL'), need(process.env.JM_PROVIDER_PASSWORD, 'JM_PROVIDER_PASSWORD')],
    [need(process.env.JM_PROVIDER_B_EMAIL, 'JM_PROVIDER_B_EMAIL'), need(process.env.JM_PROVIDER_B_PASSWORD, 'JM_PROVIDER_B_PASSWORD')],
  ];
  const [tokenA, tokenB] = await Promise.all(credentials.map(([email, password]) => signIn(email, password)));

  // Discover each account's own data with its own token.
  const meA = (await call(tokenA, 'GET', '/me')).body?.data;
  const meB = (await call(tokenB, 'GET', '/me')).body?.data;
  if (!meA || !meB || meA.pengguna_id === meB.pengguna_id) throw new Error('Butuh dua akun Penyedia yang berbeda.');
  const ownPackages = async (token: string, userId: number) =>
    ((await call(token, 'GET', '/paket')).body?.data ?? []).filter((p: any) => p.created_by === userId);
  const packageA = (await ownPackages(tokenA, meA.pengguna_id))[0];
  const packageB = (await ownPackages(tokenB, meB.pengguna_id))[0];
  if (!packageA || !packageB) throw new Error('Setiap akun Penyedia butuh minimal satu paket buatannya sendiri.');
  const detailB = (await call(tokenB, 'GET', `/paket/${packageB.paket_id}`)).body?.data;
  const orgB: number | null = detailB?.penyedia_id ?? null;
  const docB = ((await call(tokenB, 'GET', `/paket/${packageB.paket_id}/dokumen`)).body?.data ?? [])[0];
  const B = packageB.paket_id;
  console.log(`Penyedia A: paket ${packageA.paket_id}. Penyedia B: paket ${B}, organisasi ${orgB ?? '-'}, dokumen ${docB?.dokumen_id ?? '-'}.\n`);

  // --- Read probes (token A on B's data) ---------------------------------------------
  const listA = (await call(tokenA, 'GET', '/paket')).body?.data ?? [];
  record('Daftar paket A tanpa paket B', !listA.some((p: any) => p.paket_id === B), `${listA.length} paket terlihat`);
  const readB = await call(tokenA, 'GET', `/paket/${B}`);
  record('Detail paket B', notFound(readB), describe(readB));
  const docsB = await call(tokenA, 'GET', `/paket/${B}/dokumen`);
  record('Daftar dokumen paket B', notFound(docsB), describe(docsB));
  const ownChecklistB = await call(tokenB, 'GET', `/paket/${B}/checklist-persiapan`);
  if (ownChecklistB.body?.data?.pengisian) {
    const checklistB = await call(tokenA, 'GET', `/paket/${B}/checklist-persiapan`);
    record('Checklist persiapan paket B', checklistB.status === 404 || !checklistB.body?.data?.pengisian, describe(checklistB));
  } else record('Checklist persiapan paket B', null, 'paket B belum punya checklist tersimpan');
  if (docB) {
    const download = await call(tokenA, 'GET', `/paket/${B}/dokumen/${docB.dokumen_id}/download`);
    record('Unduh PDF persiapan B', notFound(download), describe(download));
  } else record('Unduh PDF persiapan B', null, 'paket B belum punya dokumen');
  if (orgB) {
    record('REST: organisasi B', (await rest(tokenA, `penyedia_jasa?select=penyedia_id&penyedia_id=eq.${orgB}`)).length === 0, 'penyedia_jasa');
    record('REST: personel organisasi B', (await rest(tokenA, `personel?select=personel_id&penyedia_id=eq.${orgB}`)).length === 0, 'personel');
    record('REST: alat organisasi B', (await rest(tokenA, `alat_survei?select=alat_id&penyedia_id=eq.${orgB}`)).length === 0, 'alat_survei');
    const orgList = (await call(tokenA, 'GET', '/penyedia')).body?.data ?? [];
    record('GET /penyedia tanpa organisasi B', !orgList.some((o: any) => o.penyedia_id === orgB), `${orgList.length} organisasi`);
  } else for (const name of ['REST: organisasi B', 'REST: personel organisasi B', 'REST: alat organisasi B', 'GET /penyedia tanpa organisasi B']) {
    record(name, null, 'paket B belum tertaut ke organisasi');
  }

  // --- Write probes that cannot store anything (see header) --------------------------
  const name = detailB?.nama_paket;
  if (typeof name === 'string' && name === name.trim()) {
    const patch = await call(tokenA, 'PATCH', `/paket/${B}`, { nama_paket: name });
    record('Ubah data paket B', notFound(patch), describe(patch));
  } else record('Ubah data paket B', null, 'nama paket B tidak bisa dipakai sebagai probe tanpa menulis');
  const save = await call(tokenA, 'PATCH', `/paket/${B}/checklist-persiapan`, { expected_version: 2147483646, jawaban: [{ item_id: 1, jawaban: null }] });
  record('Simpan checklist paket B', notFound(save), describe(save));
  const submit = await call(tokenA, 'POST', `/paket/${B}/pengajuan-persiapan`, { expected_version: 2147483646 });
  record('Ajukan persiapan paket B', notFound(submit), describe(submit));
  if (orgB) {
    const team = await call(tokenA, 'POST', `/paket/${packageA.paket_id}/tim`, { penyedia_id: orgB, jenis_survei_id: 2147483647, nama_tim: 'probe-isolasi' });
    const message = String(team.body?.error ?? '');
    // Before the fix the organisation check passes and the bogus survey type is rejected instead.
    const verdict = /Organisasi penyedia tidak ditemukan/i.test(message) ? true
      : /Jenis survei tidak aktif/i.test(message) ? false : null;
    record('Tautkan organisasi B ke paket A', verdict, verdict === null ? `${describe(team)} (paket A harus DRAFT dengan persiapan disetujui)` : describe(team));
  } else record('Tautkan organisasi B ke paket A', null, 'paket B belum tertaut ke organisasi');

  const width = Math.max(...rows.map(row => row.check.length));
  for (const row of rows) console.log(`${row.verdict.padEnd(8)}  ${row.check.padEnd(width)}  ${row.detail}`);
  const open = rows.filter(row => row.verdict === 'CELAH').length;
  const skipped = rows.filter(row => row.verdict === 'LEWAT').length;
  console.log(`\n${rows.length - open - skipped} tertutup, ${open} celah, ${skipped} dilewati.`);
  // exitCode, not exit(): exiting with fetch sockets open crashes libuv on Windows.
  process.exitCode = open ? 1 : 0;
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 2; });
