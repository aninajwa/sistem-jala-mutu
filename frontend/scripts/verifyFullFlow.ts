/**
 * Full QA/QC journey through the real API, every role, Tahap 0 to final acceptance.
 *
 * Creates one test package (name "UJI-ALUR-<timestamp>") with one survey type (IRI) and
 * drives it: Penyedia fills and submits each stage, PIC Balai reviews, Direktorat runs
 * audit level 3, Admin and Direktorat read the result. Dummy PDFs are generated in memory.
 *
 * WRITES test data to the database behind the backend. Requires JM_ALLOW_WRITES=1.
 * Credentials come only from env and are never printed:
 *   JM_PROVIDER_EMAIL / JM_PROVIDER_PASSWORD   (Penyedia Jasa)
 *   JM_PIC_EMAIL / JM_PIC_PASSWORD             (PIC Balai)
 *   JM_DIRECTOR_EMAIL / JM_DIRECTOR_PASSWORD   (Direktorat)
 *   JM_ADMIN_EMAIL / JM_ADMIN_PASSWORD         (Admin, optional: read checks only)
 * Optional: JM_API_URL (default http://127.0.0.1:5000/api), JM_ENV_FILE (default frontend/.env),
 *   JM_FLOW_PACKAGE=<id> to continue an earlier run on the same package (finished steps are skipped).
 *
 * Every step reads the server state first, so a re-run continues where the last one stopped.
 * On a failure it prints the step, the HTTP status, the server message and the response, then stops.
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const api = process.env.JM_API_URL ?? 'http://127.0.0.1:5000/api';
const envFile = process.env.JM_ENV_FILE ?? new URL('../.env', import.meta.url);
const fileEnv = Object.fromEntries(readFileSync(envFile, 'utf8').split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line))
  .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]));
const supabaseUrl = fileEnv.VITE_SUPABASE_URL?.replace(/\/$/, '');
const publishableKey = fileEnv.VITE_SUPABASE_PUBLISHABLE_KEY;

class StepError extends Error {}
const today = new Date().toLocaleDateString('sv-SE');
const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
let current = '';
const log: string[] = [];

// ---------------------------------------------------------------- helpers
type Res = { status: number; body: any };
type Role = { name: string; token: string; me: any };

async function signIn(name: string, prefix: string): Promise<Role> {
  const email = process.env[`${prefix}_EMAIL`], password = process.env[`${prefix}_PASSWORD`];
  if (!email || !password) throw new StepError(`Set ${prefix}_EMAIL dan ${prefix}_PASSWORD di env.`);
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: publishableKey!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new StepError(`Login ${name} gagal (${response.status}). Periksa kredensial di env.`);
  const token = ((await response.json()) as { access_token: string }).access_token;
  const me = await call({ name, token, me: null }, 'GET', '/me');
  return { name, token, me: me.data };
}

async function request(role: Role, method: string, path: string, body?: unknown, form?: FormData): Promise<Res> {
  const headers: Record<string, string> = { Authorization: `Bearer ${role.token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${api}${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
  return { status: response.status, body: await response.json().catch(() => null) };
}

/** Call and require a 2xx answer; anything else stops the run with the server's own message. */
async function call(role: Role, method: string, path: string, body?: unknown, form?: FormData): Promise<any> {
  const res = await request(role, method, path, body, form);
  if (res.status >= 200 && res.status < 300) return res.body;
  const excerpt = JSON.stringify(res.body)?.slice(0, 600);
  throw new StepError(`${role.name} ${method} ${path} -> ${res.status}: ${res.body?.error ?? 'tanpa pesan'}\n    jawaban: ${excerpt}`);
}

function step(label: string) { current = label; }
function ok(detail: string) { const line = `LULUS  ${current}${detail ? ` — ${detail}` : ''}`; log.push(line); console.log(line); }
function skip(detail: string) { const line = `ADA    ${current} — ${detail}`; log.push(line); console.log(line); }
function need<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new StepError(`${what} tidak ditemukan di jawaban server.`);
  return value;
}
const versi = (x: any): number => Number(x?.versi ?? x?.version ?? x?.workflow_version ?? 0);
const asList = (x: any): any[] => Array.isArray(x) ? x : Array.isArray(x?.rows) ? x.rows : Array.isArray(x?.items) ? x.items : [];

/** A minimal valid PDF (starts with %PDF-, ends with %%EOF), as the backend checks. */
function dummyPdf(title: string): Blob {
  const text = `BT /F1 18 Tf 72 720 Td (${title.replace(/[()\\]/g, '')}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => { offsets.push(body.length); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([body], { type: 'application/pdf' });
}
function pdfForm(fields: Record<string, string>, title: string): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append('file', dummyPdf(title), `${title.replace(/\W+/g, '-')}.pdf`);
  return form;
}

// ---------------------------------------------------------------- the journey
async function main() {
  if (process.env.JM_ALLOW_WRITES !== '1') throw new StepError('Skrip ini menulis data uji. Jalankan dengan JM_ALLOW_WRITES=1.');
  if (!supabaseUrl || !publishableKey) throw new StepError('VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY tidak ada di file env.');

  step('Login semua peran');
  const provider = await signIn('Penyedia', 'JM_PROVIDER');
  const pic = await signIn('PIC', 'JM_PIC');
  const director = await signIn('Direktorat', 'JM_DIRECTOR');
  const admin = process.env.JM_ADMIN_EMAIL ? await signIn('Admin', 'JM_ADMIN') : null;
  ok(`Penyedia, PIC, Direktorat${admin ? ', Admin' : ''}`);

  const picRole = (pic.me?.penugasan ?? []).find((a: any) => a.scope_balai_id);
  const balaiId: number = need(picRole?.scope_balai_id, 'Balai PIC');
  const surveyTypes = asList((await call(provider, 'GET', '/jenis-survei')).data);
  const iri = need(surveyTypes.find((s: any) => s.kode === 'IRI'), 'Jenis survei IRI');
  const IRI: number = iri.jenis_survei_id;

  // ---- Tahap 0: paket, dokumen, checklist, pengajuan, review
  step('Tahap 0 · Buat paket');
  let paketId = Number(process.env.JM_FLOW_PACKAGE ?? 0);
  if (paketId) skip(`melanjutkan paket ${paketId}`);
  else {
    const created = await call(provider, 'POST', '/paket', {
      nama_paket: `UJI-ALUR-${stamp}`, nomor_kontrak: `UJI/${stamp}`, tahun_anggaran: Number(today.slice(0, 4)), balai_id: balaiId, jenis_survei_ids: [IRI],
    });
    paketId = need(created.data?.paket_id, 'paket_id');
    await call(provider, 'PATCH', `/paket/${paketId}`, { nama_ppk: 'PPK Uji Alur', tgl_spmk: today });
    ok(`paket ${paketId} di Balai ${balaiId}`);
  }
  const P = `/paket/${paketId}`;

  step('Tahap 0 · Upload PDF Laporan Pendahuluan & Program Mutu');
  const docs = asList((await call(provider, 'GET', `${P}/dokumen`)).data);
  const docOf = async (jenis: string, judul: string) => {
    const found = docs.find((d: any) => d.jenis_dokumen?.kode === jenis);
    if (found) return found.dokumen_id as number;
    const up = await call(provider, 'POST', `${P}/dokumen`, undefined, pdfForm({ judul, jenis_dokumen: jenis }, judul));
    return need(up.data?.dokumen?.dokumen_id, `dokumen_id ${jenis}`) as number;
  };
  const laporanId = await docOf('LAPORAN_PENDAHULUAN', 'Laporan Pendahuluan Uji Alur');
  const mutuId = await docOf('PROGRAM_MUTU', 'Program Mutu Uji Alur');
  ok(`dokumen ${laporanId} dan ${mutuId}`);

  step('Tahap 0 · Isi checklist persiapan dan tautkan bukti');
  let prep = (await call(provider, 'GET', `${P}/pengajuan-persiapan`)).data;
  if (['DIAJUKAN', 'DISETUJUI'].includes(prep?.status)) skip(`status ${prep.status}`);
  else {
    let checklist = (await call(provider, 'GET', `${P}/checklist-persiapan`)).data;
    const items = asList(checklist?.items);
    const unanswered = items.filter((i: any) => i.jawaban !== 'Ya').map((i: any) => ({ item_id: i.item_id, jawaban: 'Ya' as const }));
    if (unanswered.length) checklist = (await call(provider, 'PATCH', `${P}/checklist-persiapan`, { expected_version: versi(checklist?.pengisian), jawaban: unanswered })).data;
    for (const [kind, docId] of [['LAPORAN_PENDAHULUAN', laporanId], ['PROGRAM_MUTU', mutuId]] as const) {
      const item = asList(checklist?.items).find((i: any) => i.jenis_bukti_kode === kind);
      if (item && item.bukti_dokumen_id !== docId) {
        checklist = (await call(provider, 'PATCH', `${P}/checklist-persiapan/bukti`, { expected_version: versi(checklist?.pengisian), item_id: item.item_id, bukti_dokumen_id: docId })).data;
      }
    }
    ok(`${items.length} item dijawab "Ya", bukti tertaut`);
  }

  step('Tahap 0 · Penyedia mengajukan persiapan');
  prep = (await call(provider, 'GET', `${P}/pengajuan-persiapan`)).data;
  if (['DIAJUKAN', 'DISETUJUI'].includes(prep?.status)) skip(`status ${prep.status}`);
  else { await call(provider, 'POST', `${P}/pengajuan-persiapan`, { expected_version: versi(prep) }); ok('diajukan'); }

  step('Tahap 0 · PIC menyetujui persiapan');
  prep = (await call(pic, 'GET', `${P}/pengajuan-persiapan`)).data;
  if (prep?.status === 'DISETUJUI') skip('sudah disetujui');
  else { await call(pic, 'POST', `${P}/pengajuan-persiapan/review`, { expected_version: versi(prep), keputusan: 'DISETUJUI', catatan: '' }); ok('disetujui'); }

  // ---- Ruas: PIC registers and assigns a road (needed by Tahap 2, 3 and 4)
  step('Ruas · PIC menetapkan ruas ke paket');
  let roads = asList((await call(provider, 'GET', `${P}/ruas-jalan`)).data);
  if (roads.length) skip(`${roads.length} ruas sudah ditetapkan`);
  else {
    const options = (await call(pic, 'GET', `${P}/ruas-jalan/assignment`)).data;
    let ruasId: number | undefined = asList(options?.ruas_tersedia)[0]?.ruas_id;
    if (!ruasId) {
      const created = await call(pic, 'POST', `/balai/${balaiId}/ruas-jalan`, { nomor_ruas: `UJI-${stamp}`, nama_ruas: `Ruas Uji Alur ${stamp}` });
      ruasId = need(created.data?.ruas_id, 'ruas_id baru');
    }
    await call(pic, 'POST', `${P}/ruas-jalan/assignment`, { ruas_id: ruasId, jenis_survei_id: IRI, semester: null });
    roads = asList((await call(provider, 'GET', `${P}/ruas-jalan`)).data);
    ok(`ruas ${ruasId}`);
  }
  const ruasId: number = need(roads[0]?.ruas_id, 'ruas paket');

  // ---- Tahap 1: organisasi, tim, personel, kualifikasi, alat, kalibrasi, checklist IRI, konfirmasi
  step('Tahap 1 · Organisasi penyedia dan tim IRI');
  let teams = asList((await call(provider, 'GET', `${P}/tim`)).data);
  let team = teams.find((t: any) => t.jenis_survei_id === IRI);
  if (team) skip(`tim ${team.tim_id}`);
  else {
    const detail = (await call(provider, 'GET', P)).data;
    let orgId: number | undefined = detail?.penyedia_id;
    // The database allows one provider organisation in total (unique index penyedia_jasa_satu_organisasi),
    // so reuse it when it exists and only register one when the list is empty.
    if (!orgId) orgId = asList((await call(provider, 'GET', '/penyedia')).data)[0]?.penyedia_id;
    if (!orgId) orgId = need((await call(provider, 'POST', '/penyedia', { nama: `PT Uji Alur ${stamp}` })).data?.penyedia_id, 'penyedia_id');
    team = (await call(provider, 'POST', `${P}/tim`, { penyedia_id: orgId, jenis_survei_id: IRI, nama_tim: 'Tim IRI Uji Alur' })).data;
    ok(`organisasi ${orgId}, tim ${team.tim_id}`);
  }
  const T = `${P}/tim/${team.tim_id}`;

  step('Tahap 1 · Personel (Ketua Tim dan Surveyor)');
  let members = asList((await call(provider, 'GET', `${T}/personel`)).data);
  for (const [peran, nama] of [['Ketua Tim', 'Budi Uji Alur'], ['Surveyor', 'Sari Uji Alur']]) {
    if (!members.some((m: any) => m.peran === peran)) {
      await call(provider, 'POST', `${T}/personel`, { peran, nama, nik_internal: `NIK-${stamp}-${peran.length}`, pendidikan: 'S1 Teknik Sipil', pengalaman_tahun: 5, mulai: today });
    }
  }
  members = asList((await call(provider, 'GET', `${T}/personel`)).data);
  const leaderId: number = need(members.find((m: any) => m.peran === 'Ketua Tim')?.personel_id, 'Ketua Tim');
  const surveyorId: number = need(members.find((m: any) => m.peran === 'Surveyor')?.personel_id, 'Surveyor');
  ok(`personel ${leaderId} dan ${surveyorId}`);

  step('Tahap 1 · Kualifikasi Ketua Tim + PDF bukti');
  const quals = asList((await call(provider, 'GET', `${T}/personel/${leaderId}/kualifikasi`)).data);
  let qual = quals[0];
  if (!qual) {
    const created = (await call(provider, 'POST', `${T}/personel/${leaderId}/kualifikasi`, { jenis: 'SKA', nomor: `SKA-${stamp}`, jenjang: 'Madya', berlaku_sd: nextYear })).data;
    qual = created?.kualifikasi ?? created;
  }
  const qualId: number = need(qual?.kualifikasi_id, 'kualifikasi_id');
  if (qual.dokumen_id) skip(`kualifikasi ${qualId} sudah ber-bukti`);
  else {
    await call(provider, 'POST', `${T}/personel/${leaderId}/kualifikasi/${qualId}/bukti`, undefined, pdfForm({ expected_version: String(versi(qual)) }, 'Bukti SKA Uji Alur'));
    ok(`kualifikasi ${qualId}`);
  }

  step('Tahap 1 · Alat survei');
  let tools = asList((await call(provider, 'GET', `${T}/alat`)).data);
  if (!tools.length) {
    await call(provider, 'POST', `${T}/alat`, { nama_alat: 'Roughometer Uji Alur', nomor_seri: `SN-${stamp}`, kondisi: 'Baik', merek_tipe: 'ARRB Roughometer III', kelas: 'Kelas I', tahun_perolehan: 2024, milik_djbm: false, mulai: today });
    tools = asList((await call(provider, 'GET', `${T}/alat`)).data);
  }
  const alatId: number = need(tools[0]?.alat_id, 'alat_id');
  ok(`alat ${alatId}`);

  step('Tahap 1 · Kalibrasi alat + PDF sertifikat');
  const calibrations = asList((await call(provider, 'GET', `${P}/kalibrasi-alat`)).data);
  let calibration = calibrations.find((k: any) => k.alat_id === alatId);
  if (!calibration) {
    await call(provider, 'POST', `${P}/kalibrasi-alat`, { alat_id: alatId, jenis: 'REFERENSI', standar: 'ASTM E950', komponen: 'Sensor akselerometer', tgl_kalibrasi: today, berlaku_sd: nextYear, pelaksana: 'Laboratorium Uji Alur' });
    calibration = asList((await call(provider, 'GET', `${P}/kalibrasi-alat`)).data).find((k: any) => k.alat_id === alatId);
  }
  const kalibrasiId: number = need(calibration?.kalibrasi_id, 'kalibrasi_id');
  if (calibration.dokumen_id) skip(`kalibrasi ${kalibrasiId} sudah ber-sertifikat`);
  else {
    await call(provider, 'POST', `${P}/kalibrasi-alat/${kalibrasiId}/sertifikat`, undefined, pdfForm({ expected_version: String(versi(calibration)) }, 'Sertifikat Kalibrasi Uji Alur'));
    ok(`kalibrasi ${kalibrasiId}`);
  }

  step('Tahap 1 · Checklist kalibrasi IRI');
  const confirmed = (await call(provider, 'GET', `${P}/konfirmasi-kalibrasi`)).data;
  const iriChecklist = await request(provider, 'GET', `${P}/checklist-kalibrasi?survey=IRI`);
  // Once PIC confirmed Stage 1 the checklist is part of the approved snapshot; editing it would reopen Stage 1.
  if (confirmed?.status === 'DISETUJUI') skip('Tahap 1 sudah dikonfirmasi PIC');
  else if (iriChecklist.status === 503) skip('fitur dimatikan oleh gate STAGE1_IRI_*');
  else {
    const c = need(iriChecklist.body?.data, 'checklist IRI');
    const templateId = need(c.template?.template_id ?? c.template_id, 'template_id IRI');
    const keys = asList(c.items).map((i: any) => i.key ?? i.number).filter(Boolean);
    const answers = (keys.length ? keys : [
      ...Array.from({ length: 10 }, (_, i) => `IRI-CAL-2.${i + 1}`), ...Array.from({ length: 10 }, (_, i) => `IRI-VAL-3.${i + 1}`),
      ...Array.from({ length: 5 }, (_, i) => `IRI-GPS-4.${i + 1}`), ...Array.from({ length: 5 }, (_, i) => `IRI-DOC-5.${i + 1}`),
    ]).map((key: string) => ({ key, value: 'Ya' as const }));
    await call(provider, 'PATCH', `${P}/checklist-kalibrasi`, { template_id: templateId, expected_version: Number(c.filling?.version ?? c.version ?? 0), answers });
    ok(`${answers.length} butir "Ya"`);
  }

  step('Tahap 1 · Penyedia mengajukan konfirmasi kalibrasi');
  let confirmation = (await call(provider, 'GET', `${P}/konfirmasi-kalibrasi`)).data;
  if (['DIAJUKAN', 'DISETUJUI'].includes(confirmation?.status) && confirmation?.snapshot_sesuai !== false) skip(`status ${confirmation.status}`);
  else { await call(provider, 'POST', `${P}/konfirmasi-kalibrasi/pengajuan`, { expected_version: versi(confirmation) }); ok('diajukan'); }

  step('Tahap 1 · PIC menyetujui konfirmasi kalibrasi');
  confirmation = (await call(pic, 'GET', `${P}/konfirmasi-kalibrasi`)).data;
  if (confirmation?.status === 'DISETUJUI' && confirmation?.snapshot_sesuai !== false) skip('sudah disetujui');
  else { await call(pic, 'POST', `${P}/konfirmasi-kalibrasi/review`, { expected_version: versi(confirmation), keputusan: 'DISETUJUI', catatan: '' }); ok('disetujui'); }

  // ---- Tahap 2: uji coba, seksi, pengukuran, evaluasi, pengajuan, review
  step('Tahap 2 · Uji coba IRI');
  let trials = asList((await call(provider, 'GET', `${P}/uji-coba`)).data);
  let trial = trials.find((u: any) => u.jenis_survei_id === IRI && u.ruas_id === ruasId && u.status !== 'PERLU_REVISI');
  if (trial) skip(`uji coba ${trial.uji_coba_id} (${trial.status})`);
  else {
    await call(provider, 'POST', `${P}/uji-coba`, { tim_id: team.tim_id, jenis_survei_id: IRI, alat_id: alatId, ruas_id: ruasId, tanggal: today, panjang_km: 1, percobaan_ke: trials.length + 1 });
    trials = asList((await call(provider, 'GET', `${P}/uji-coba`)).data);
    trial = need(trials.find((u: any) => u.jenis_survei_id === IRI && u.ruas_id === ruasId && u.status === 'DRAFT'), 'uji coba baru');
    ok(`uji coba ${trial.uji_coba_id}`);
  }
  const U = `${P}/uji-coba/${trial.uji_coba_id}`;

  if (trial.status === 'DRAFT') {
    step('Tahap 2 · Seksi dan pengukuran');
    const detail = (await call(provider, 'GET', U)).data;
    let section = asList(detail?.seksi)[0];
    if (!section) section = (await call(provider, 'POST', `${U}/seksi`, { nama_seksi: 'Seksi 1', sta_awal: 0, sta_akhir: 100, nilai_referensi: 2.5, kategori_kondisi: 'Baik' })).data;
    if (!asList(detail?.pengukuran).length) {
      await call(provider, 'POST', `${U}/seksi/${section.seksi_id}/pengukuran`, { ulangan_ke: 1, kecepatan_kmh: 40, nilai_alat: 2.52, beban_kn: null, rater_personel_id: leaderId });
    }
    ok(`seksi ${section.seksi_id}`);

    step('Tahap 2 · Evaluasi IRI (A, B, R², CV)');
    const evaluation = (await call(provider, 'GET', `${U}/evaluasi`)).data;
    await call(provider, 'POST', `${U}/evaluasi`, { expected_version: versi(evaluation), hasil: [{ kode: 'IRI_A', nilai: 1.0 }, { kode: 'IRI_B', nilai: 0.1 }, { kode: 'IRI_R2', nilai: 0.97 }, { kode: 'IRI_CV', nilai: 3 }] });
    ok('semua dalam ambang');

    step('Tahap 2 · Penyedia mengajukan uji coba');
    const submission = (await call(provider, 'GET', `${U}/pengajuan`)).data;
    await call(provider, 'POST', `${U}/pengajuan`, { expected_version: versi(submission) });
    ok('diajukan');
  }
  step('Tahap 2 · PIC menyetujui uji coba');
  const trialReview = (await call(pic, 'GET', `${U}/pengajuan`)).data;
  if (trialReview?.status === 'DISETUJUI') skip('sudah disetujui');
  else { await call(pic, 'POST', `${U}/pengajuan/review`, { expected_version: versi(trialReview), keputusan: 'DISETUJUI', catatan: 'Uji alur otomatis' }); ok('disetujui'); }

  // ---- Tahap 3A: sesi survei harian + data segmen
  step('Tahap 3A · Sesi survei dan data segmen');
  const sessions = asList((await call(provider, 'GET', `${P}/sesi-survei`)).data);
  if (sessions.length) skip(`${sessions.length} sesi`);
  else {
    const session = (await call(provider, 'POST', `${P}/sesi-survei`, { tim_id: team.tim_id, ruas_id: ruasId, alat_id: alatId, operator_id: leaderId, pengemudi_id: surveyorId, tanggal: today, jam_mulai: '08:00', jam_selesai: '12:00', lajur: 'L1', arah: 'Normal', cuaca: 'Cerah', kondisi_permukaan: 'Kering', panjang_tercapai_km: 1 })).data;
    const sesiId = need(session?.sesi_id, 'sesi_id');
    await call(provider, 'POST', `${P}/sesi-survei/${sesiId}/data-segmen`, { jenis_survei_id: IRI, sta_awal: 0, sta_akhir: 100, lajur: 'L1', nilai_utama: 2.5, lat: -6.2, lon: 106.8 });
    ok(`sesi ${sesiId}`);
  }

  // ---- Tahap 3B: siklus Verval 14 hari
  step('Tahap 3B · Siklus Verval dan uji konsistensi');
  let verval = (await call(provider, 'GET', `${P}/verval`)).data;
  let cycle = asList(verval?.siklus).find((s: any) => s.status !== 'DITERIMA') ?? asList(verval?.siklus).find((s: any) => s.status === 'DITERIMA');
  if (cycle?.status === 'DITERIMA') skip(`siklus ${cycle.siklus_id} diterima`);
  else {
    if (!cycle) cycle = (await call(provider, 'POST', `${P}/siklus-verval`, { request_id: randomUUID() })).data;
    const C = `${P}/siklus-verval/${need(cycle?.siklus_id, 'siklus_id')}`;
    if (!['DIAJUKAN'].includes(cycle.status)) {
      const tests = asList((await call(provider, 'GET', `${C}/uji-konsistensi`)).data);
      if (!tests.length) {
        await call(provider, 'POST', `${C}/uji-konsistensi`, { request_id: randomUUID(), expected_version: versi(cycle), jenis_survei_id: IRI, tim_id: team.tim_id, ruas_id: ruasId, sta_awal: 0, sta_akhir: 100,
          ulangan: [{ ulangan_ke: 1, rater_personel_id: leaderId, nilai: 2.5 }, { ulangan_ke: 2, rater_personel_id: surveyorId, nilai: 2.55 }] });
      }
      cycle = (await call(provider, 'GET', C)).data;
      await call(provider, 'POST', `${C}/ajukan`, { expected_version: versi(cycle), nomor_ba: `BA-VERVAL-${stamp}` });
    }
    cycle = (await call(pic, 'GET', C)).data;
    await call(pic, 'POST', `${C}/review`, { expected_version: versi(cycle), keputusan: 'DITERIMA', catatan: '' });
    ok(`siklus ${cycle.siklus_id} diterima PIC`);
  }

  // ---- Tahap 4: validasi LRS, upload sistem, pengajuan, review
  step('Tahap 4 · Validasi LRS dan upload SMD');
  let gate = (await call(provider, 'GET', `${P}/validasi-lrs-status`)).data;
  if (['DIAJUKAN', 'DISETUJUI'].includes(gate?.state)) skip(`status ${gate.state}`);
  else {
    const lrs = asList((await call(provider, 'GET', `${P}/validasi-lrs`)).data);
    const row = lrs.find((v: any) => v.ruas_id === ruasId);
    await call(provider, 'PUT', `${P}/validasi-lrs/${ruasId}`, { expected_version: versi(row), panjang_lapangan_m: 1000, panjang_acuan_m: 1005, jumlah_error_topologi: 0, format_sesuai_glossary: true, sta_konsisten_iri_pci_ldt: true });
    const uploads = (await call(provider, 'GET', `${P}/upload-sistem`)).data;
    const smd = asList(uploads?.sistem).find((s: any) => /SMD/i.test(s.nama)) ?? asList(uploads?.sistem)[0];
    await call(provider, 'POST', `${P}/upload-sistem`, { jenis_survei_id: IRI, sistem_id: need(smd?.sistem_id, 'sistem tujuan'), status: 'VALID', semester: 1, jumlah_record: 100 });
    gate = (await call(provider, 'GET', `${P}/validasi-lrs-status`)).data;
    const blockers = asList(gate?.blockers);
    if (blockers.length) throw new StepError(`Syarat Tahap 4 belum terpenuhi: ${blockers.map((b: any) => b.message).join('; ')}`);
    await call(provider, 'POST', `${P}/validasi-lrs/submit`, { expected_version: versi(gate) });
    ok('LRS valid, upload VALID, Tahap 4 diajukan');
  }
  step('Tahap 4 · PIC menyetujui Tahap 4');
  gate = (await call(pic, 'GET', `${P}/validasi-lrs-status`)).data;
  if (gate?.state === 'DISETUJUI') skip('sudah disetujui');
  else { await call(pic, 'POST', `${P}/validasi-lrs/review`, { expected_version: versi(gate), keputusan: 'DISETUJUI', catatan: '' }); ok('disetujui'); }

  // ---- Tahap 5: audit tingkat 1 (Penyedia), 2 (PIC), 3 (Direktorat)
  const checklist = Object.fromEntries([
    'Format, kelengkapan, ketelitian dan kewajaran data', 'Tanggal-waktu, ruas dan arah sesuai', 'Cuaca, permukaan, alat dan personil tercatat',
    'Gambar/video cerah, lensa bersih, tidak melawan matahari', 'Foto defect PCI sesuai spesifikasi dataset AI',
  ].map(item => [item, true]));
  const sample = [{ sta_awal: 0, sta_akhir: 100, nilai_asli: 2.5, nilai_verifikasi: 2.55 }];
  for (const [level, role, extra] of [
    [1, provider, { checklist }], [2, pic, { persen_sampel_realisasi: 5, sampel: sample }], [3, director, { persen_sampel_realisasi: 1.5, sampel: sample }],
  ] as const) {
    step(`Tahap 5 · Audit tingkat ${level} (${role.name})`);
    const audit = asList((await call(role, 'GET', `${P}/audit`)).data?.tingkat).find((a: any) => a.tingkat === level);
    if (audit?.status === 'Lulus') { skip('sudah Lulus'); continue; }
    await call(role, 'PUT', `${P}/audit/${level}`, { expected_version: versi(audit), ba_number: `BA-AUDIT${level}-${stamp}`, catatan: 'Uji alur otomatis', ...extra });
    const saved = asList((await call(role, 'GET', `${P}/audit`)).data?.tingkat).find((a: any) => a.tingkat === level);
    await call(role, 'POST', `${P}/audit/${level}/keputusan`, { expected_version: versi(saved), keputusan: 'Lulus', catatan: '' });
    ok('Lulus');
  }

  // ---- Tahap 6: termin T1–T4 dan penerimaan akhir (PIC)
  for (const nomor of [1, 2, 3, 4]) {
    step(`Tahap 6 · Penerimaan termin ${nomor}`);
    const termin = asList((await call(pic, 'GET', `${P}/penerimaan`)).data?.termin).find((t: any) => t.nomor === nomor);
    if (termin && termin.status !== 'Belum') { skip(`status ${termin.status}`); continue; }
    await call(pic, 'POST', `${P}/penerimaan/${nomor}`, { expected_version: versi(termin), jenis: nomor === 4 ? 'AKHIR' : 'PARSIAL', nomor_ba: `BA-TERMIN${nomor}-${stamp}`, tanggal: today, volume_diterima: nomor === 4 ? 100 : 25 * nomor });
    ok(nomor === 4 ? 'penerimaan akhir tercatat' : 'diterima');
  }

  // ---- Read checks per role
  step('Hasil · Tahap paket di Beranda');
  const stages = asList((await call(provider, 'GET', '/paket-tahap')).data);
  const mine = stages.find((s: any) => s.paket_id === paketId);
  if (mine?.tahap !== 'Selesai') throw new StepError(`Paket belum "Selesai" menurut /paket-tahap: ${JSON.stringify(mine)}`);
  ok('"Selesai"');

  step('Hasil · Berita Acara tercatat');
  const ba = (await call(director, 'GET', `${P}/berita-acara`)).data;
  ok(`${asList(ba?.berita_acara ?? ba).length} BA`);

  for (const [role, paths] of [
    [pic, ['/review-queue', '/notifikasi', '/paket-tahap']],
    [director, ['/paket', '/paket-tahap', '/notifikasi', `${P}/audit`, `${P}/verval`]],
    ...(admin ? [[admin, ['/admin/users', '/admin/audit-trail', '/review-queue', '/paket']]] as const : []),
  ] as const) {
    step(`Hasil · Halaman baca ${role.name}`);
    for (const path of paths) await call(role, 'GET', path);
    ok(paths.join(', '));
  }
  console.log(`\nSELESAI: paket ${paketId} melewati Tahap 0–6 dengan semua peran.`);
}

main().catch(error => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nGAGAL  ${current}\n    ${message}`);
  console.error('\nPerbaiki penyebabnya lalu jalankan ulang; tambahkan JM_FLOW_PACKAGE=<id paket> untuk melanjutkan paket yang sama.');
  process.exitCode = error instanceof StepError ? 1 : 2;
});
