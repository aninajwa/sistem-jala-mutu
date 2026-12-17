import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
let mock, child, base, lastRpc, penerimaanData = null;
let adminRoleRpcCalls = 0;
let lastBalaiSelect = null;
let adminRoleMutationRpcCalls = 0;
const identityRpcCalls = [];
let workflowMutationRpcCalls = 0;
let storageWriteCalls = 0;
const storageFiles = new Map();
let registeredDocument;
let cleanupCalls = 0;
let createdVervalCycle = null;
let organisation = null;
const personnelRows = [];
const membershipRows = [];
const qualificationRows = [];
const calibrationRows = [];
let calibrationCertificate = null;
let qualificationEvidence = null;
const teamRows = [];
const equipmentRows = [];
const assignmentRows = [];
const trialRows = [];
const trialSectionRows = [];
const trialMeasurementRows = [];
const trialEvaluationRows = new Map();
const correctionRows = [];
const surveySessionRows = [];
const surveySegmentRows = [];
const dailyEquipmentCheckRows = [];
const roadRows = [];
const correctionReadPayload = row => ({
  kasus_temuan: { paket_id: row.paket_id, status: row.status, uraian: row.rejection_reason, tingkat: row.severity },
  tindakan_perbaikan: [],
  koreksi_data: [{ koreksi_data: { koreksi_id: row.koreksi_id }, verifikasi_koreksi: [] }],
  riwayat_status_kasus: [],
});
let preparationState = { paket_id: 3, pengisian_id: 2, status: 'DRAFT', versi: 3, pengajuan: null, review: null, aturan: { mode: 'SEMAKAN_MANUAL_PIC', validasi_kelengkapan_resmi_aktif: false } };
const profile = { pengguna_id: 3, auth_user_id: 'provider-id', username: 'penyedia.jasa', email: 'provider@example.test', terkunci: false };
async function request(path, token, body, method) {
  const r = await fetch(base + path, { method: method ?? (body === undefined ? 'GET' : 'POST'), headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, body: await r.json() };
}
before(async () => {
  mock = http.createServer(async (req, res) => {
    const token = req.headers.authorization?.slice(7);
    assert.equal(req.headers.apikey, 'test-publishable-key');
    res.setHeader('Content-Type', 'application/json');
    const url = new URL(req.url, 'http://localhost');
    const send = (data, code = 200) => { res.statusCode = code; res.end(JSON.stringify(data)); };
    const isAdmin = ['admin', 'admin-no-list-rpc', 'locked-admin', 'admin-provider', 'admin-pic'].includes(token);
    const isDirector = token === 'director';
    const isReviewer = Boolean(token?.includes('reviewer')) || ['pic-qa', 'admin-pic'].includes(token);
    const authId = isAdmin ? 'admin-id' : token === 'unassigned-admin' ? 'unassigned-admin-id' : isDirector ? 'director-id' : isReviewer ? 'reviewer-id' : 'provider-id';
    if (url.pathname.startsWith('/rest/v1/rpc/') && url.pathname !== '/rest/v1/rpc/authenticated_identity_self') workflowMutationRpcCalls++;
    if (url.pathname.startsWith('/storage/v1/object/') && ['POST', 'DELETE'].includes(req.method)) storageWriteCalls++;
    if (url.pathname === '/auth/v1/user') return token === 'expired' ? send({ error: 'expired' }, 401) : send({ id: authId, email: profile.email });
    if (url.pathname === '/rest/v1/rpc/authenticated_identity_self') {
      assert.equal(req.method, 'POST');
      assert.equal(req.headers.authorization, `Bearer ${token}`);
      let raw = ''; for await (const chunk of req) raw += chunk;
      assert.equal(raw, '{}');
      identityRpcCalls.push(token);
      if (token === 'unlinked') return send([]);
      const roleId = isAdmin ? 2 : isDirector ? 4 : isReviewer ? 1 : 3;
      const scope = token === 'balai1-reviewer' ? 1 : token === 'balai999-reviewer' ? 999 : token === 'pic-qa' ? 101 : null;
      const assignedRoles = token === 'admin-provider'
        ? [{ peran_id: 2, nama: 'admin' }, { peran_id: 3, nama: 'penyedia_jasa' }]
        : token === 'admin-pic'
          ? [{ peran_id: 2, nama: 'admin' }, { peran_id: 1, nama: 'pic_balai' }]
          : [{ peran_id: roleId, nama: isAdmin ? 'admin' : isDirector ? 'direktorat' : isReviewer ? 'pic_balai' : 'penyedia_jasa' }];
      const assignments = ['unassigned-admin', 'no-assignment'].includes(token) ? [] : assignedRoles.map(role => ({ peran_id: role.peran_id, scope_balai_id: scope, scope_paket_id: null }));
      const roles = ['unassigned-admin', 'no-role'].includes(token) ? [] : assignedRoles;
      return send([{
        pengguna_id: isAdmin ? 5 : isDirector ? 4 : profile.pengguna_id,
        auth_user_id: authId,
        username: isAdmin ? 'admin' : isDirector ? 'direktorat' : profile.username,
        terkunci: ['locked', 'locked-admin'].includes(token),
        penugasan: assignments,
        peran: roles,
      }]);
    }
    if (url.pathname === '/rest/v1/rpc/admin_daftar_pengguna') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      lastRpc = JSON.parse(raw);
      if (!isAdmin) return send({ code: '42501' }, 403);
      if (token === 'admin-no-list-rpc') return send({ code: 'PGRST202', message: 'function missing' }, 404);
      const users = [{ pengguna_id: 5, username: 'admin', terkunci: false, peran: [{ nama: 'admin', scope_balai_id: null, scope_paket_id: null }] }];
      return send(users);
    }
     if (url.pathname === '/rest/v1/rpc/admin_daftar_peran_dapat_ditugaskan') { adminRoleRpcCalls++; let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw); return isAdmin ? send([{ peran_id: 1, nama_peran: 'pic_balai' }]) : send({ code: '42501' }, 403); }
     if (url.pathname === '/rest/v1/rpc/admin_daftar_penugasan_peran') { adminRoleRpcCalls++; let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw); return isAdmin ? send([{ pp_id: 17, pengguna_id: lastRpc.p_pengguna_id, peran_id: 1, nama_peran: 'pic_balai', scope_balai_id: 1, scope_paket_id: null, mutation_version: '3' }]) : send({ code: '42501' }, 403); }
     if (url.pathname.startsWith('/rest/v1/rpc/admin_') && /(?:tambah_penugasan_peran|ubah_penugasan_peran|cabut_penugasan_peran)$/.test(url.pathname)) { adminRoleRpcCalls++; adminRoleMutationRpcCalls++; return send({ code: 'XX000', message: 'private detail' }, 500); }
    if (url.pathname === '/rest/v1/rpc/admin_baca_keamanan_akun') {
      return send({ akun: [{ pengguna_id: 1, username: 'admin', mfa_aktif: false, gagal_login: null, terkunci: false }], login: [], backup: [] });
    }
    if (url.pathname === '/rest/v1/rpc/admin_baca_data_master') {
      return send({ balai: [{ id: 1, kode: 'B1', nama: 'Balai A', provinsi: 'Riau', wilayah_kerja: null, aktif: true }], jenis_survei: [], alat: [], personel: [] });
    }
    if (url.pathname === '/rest/v1/rpc/admin_daftar_jejak_aktivitas') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      lastRpc = JSON.parse(raw);
      if (!isAdmin) return send({ code: '42501' }, 403);
      if (lastRpc.p_search === 'RPC_401') return send({ code: 'PGRST301' }, 401);
      if (lastRpc.p_search === 'RPC_ERROR') return send({ code: 'XX000', message: 'sensitive database detail' }, 500);
      if (lastRpc.p_search === 'NO_MATCH') return send([]);
      return send([{ trail_id: '9007199254740993', waktu: '2026-11-13T09:30:00', pengguna_id: 7, tabel: 'paket_kontrak', aksi: 'UPDATE_DRAFT', ringkasan: 'Aksi UPDATE_DRAFT pada paket_kontrak', username: 'pic.balai', record_id: 'sensitive-id', nilai_lama: { token: 'never-return' } }]);
    }
    if (url.pathname === '/rest/v1/rpc/baca_konfirmasi_kalibrasi_tahap1') {
      // Stage 2/3A routes require an approved Stage 1 PIC confirmation; do not touch lastRpc.
      let raw = ''; for await (const chunk of req) raw += chunk;
      const { p_paket_id } = JSON.parse(raw);
      return send({ paket_id: p_paket_id, status: 'DISETUJUI', versi: 1, snapshot_saat_ini: {}, pengajuan: { versi: 1, snapshot: {} }, review: { keputusan: 'DISETUJUI', catatan: null }, snapshot_sesuai: true, stage2_allowed: true });
    }
    if (url.pathname === '/rest/v1/balai') { lastBalaiSelect = url.searchParams.get('select'); return send([{ balai_id: 1, nama: 'Balai Ujian', aktif: true, lat: -6.2, lon: 106.81667 }]); }
    if (url.pathname === '/rest/v1/rpc/baca_ruas_paket') {
      let raw=''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id !== 3 || token === 'foreign-reviewer') return send({ code: 'P0002' }, 404);
      return send(roadRows.filter(row => row.balai_id === 1));
    }
    if (['/rest/v1/rpc/baca_senarai_siklus_verval','/rest/v1/rpc/baca_siklus_verval'].includes(url.pathname)) {
      let raw=''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id !== 3 || token === 'foreign-reviewer') return send({ code: 'P0002', message: 'Paket tidak ditemukan atau tidak boleh diakses' }, 404);
      const cycles = [
        { siklus_id: 700, paket_id: 3, siklus_ke: 1, periode_mulai: '2026-10-01', periode_selesai: '2026-10-14', jatuh_tempo: '2026-10-15', panjang_periode_km: null, status: null },
        { siklus_id: 701, paket_id: 3, siklus_ke: 2, periode_mulai: null, periode_selesai: null, jatuh_tempo: null, panjang_periode_km: null, status: null },
      ];
      if (url.pathname.endsWith('/baca_senarai_siklus_verval')) return send(cycles);
      const cycle = cycles.find(row => row.siklus_id === lastRpc.p_siklus_id && row.paket_id === lastRpc.p_paket_id);
      return cycle ? send(cycle) : send({ code: 'P0002', message: 'Siklus Verval tidak ditemukan dalam paket ini' }, 404);
    }
    if (url.pathname === '/rest/v1/rpc/baca_uji_konsistensi_verval') {
      let raw=''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id !== 3 || token === 'foreign-reviewer') return send({ code: 'P0002', message: 'Paket tidak ditemukan atau tidak boleh diakses' }, 404);
      if (lastRpc.p_siklus_id !== 700) return send({ code: 'P0002', message: 'Siklus Verval tidak ditemukan dalam paket ini' }, 404);
      return send([{
        konsistensi_id: 801, siklus_id: 700, jenis_survei_id: 1, tim_id: 21, ruas_id: 12,
        sta_awal: 1, sta_akhir: 2, jumlah_ulangan: 2, status: null,
        ulangan: [
          { ulangan_id: 901, konsistensi_id: 801, rater_personel_id: 91, ulangan_ke: 1, nilai: 4.2 },
          { ulangan_id: 902, konsistensi_id: 801, rater_personel_id: 92, ulangan_ke: 2, nilai: 4.3 },
        ],
      }]);
    }
    if (['/rest/v1/rpc/baca_verval_paket','/rest/v1/rpc/ajukan_verval','/rest/v1/rpc/review_verval'].includes(url.pathname)) {
      let raw=''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id === 999) return send({ code: 'P0002', message: 'Paket tidak ditemukan' }, 404);
      if (lastRpc.p_expected_version === 99) return send({ code: 'PT409', message: 'Siklus Verval telah berubah. Muat ulang' }, 409);
      return send({ rpc: url.pathname.split('/').pop(), paket_id: lastRpc.p_paket_id });
    }
    if (url.pathname === '/rest/v1/rpc/buat_siklus_verval') {
      let raw=''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (token === 'foreign-reviewer' || lastRpc.p_paket_id !== 9 || ['inactive-testqa','no-testqa-allowlist','blank-testqa-purpose'].includes(token)) return send({ code: '42501', message: 'Paket tidak terdaftar aktif untuk pengujian Verval TEST/QA' }, 403);
      if (isReviewer) return send({ code: '42501', message: 'Hanya Penyedia Jasa aktif boleh membuat siklus Verval' }, 403);
      if (createdVervalCycle) return send({ code: '23505', message: 'Siklus Verval pertama untuk paket ini sudah ada' }, 409);
      if (token === 'no-first-session') return send({ code: '55000', message: 'Sesi survei bertanggal belum tersedia' }, 409);
      createdVervalCycle = { siklus_id: 950, paket_id: 9, siklus_ke: 1, periode_mulai: '2026-11-05', periode_selesai: '2026-11-18', jatuh_tempo: null, panjang_periode_km: null, status: null };
      return send(createdVervalCycle);
    }
    if (url.pathname === '/rest/v1/rpc/buat_ruas_jalan') {
      let raw=''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      const assignedBalai = token === 'balai1-reviewer' ? 1 : token === 'balai999-reviewer' ? 999 : null;
      const authorized = token === 'director' || (isReviewer && assignedBalai === lastRpc.p_balai_id);
      if (!authorized) return send({ code: '42501' }, 403);
      if (lastRpc.p_balai_id !== 1) return send({ code: '22023', message: 'Balai tidak ditemukan atau tidak aktif' }, 400);
      if (roadRows.some(row => row.nomor_ruas === lastRpc.p_nomor_ruas)) return send({ code: '23505' }, 409);
      const row = { ruas_id: 71 + roadRows.length, balai_id: lastRpc.p_balai_id, nomor_ruas: lastRpc.p_nomor_ruas, nama_ruas: lastRpc.p_nama_ruas, panjang_km: null, fungsi: null, status_jalan: null, trase: null, tgl_update_lrs: null };
      roadRows.push(row); return send(row);
    }
    if (url.pathname === '/rest/v1/anggota_tim') {
      if(token==='foreign-reviewer')return send([]);
      const rows=membershipRows.filter(a=>url.searchParams.get('tim_id')===`eq.${a.tim_id}` && (!url.searchParams.has('personel_id')||url.searchParams.get('personel_id')===`eq.${a.personel_id}`));
      const offset=Number(url.searchParams.get('offset')??0);
      return send(rows.slice(offset,offset+50).map(a=>({...a,personel:personnelRows.find(p=>p.personel_id===a.personel_id)})));
    }
    if (url.pathname === '/rest/v1/kualifikasi_personel') {
      if(token==='foreign-reviewer')return send([]);
      const offset=Number(url.searchParams.get('offset')??0);
      return send(qualificationRows.filter(q=>url.searchParams.get('personel_id')===`eq.${q.personel_id}` && (!url.searchParams.has('kualifikasi_id')||url.searchParams.get('kualifikasi_id')===`eq.${q.kualifikasi_id}`)).slice().reverse().slice(offset,offset+50));
    }
    if (['/rest/v1/rpc/daftar_personel_tim','/rest/v1/rpc/daftar_kualifikasi_personel'].includes(url.pathname)) {
      let raw='';for await(const chunk of req)raw+=chunk;lastRpc=JSON.parse(raw);
      if(lastRpc.p_paket_id===999)return send({code:'P0002'},404);
      if(lastRpc.p_paket_id!==3 || preparationState.status!=='DISETUJUI')return send({code:'55000',message:'Persiapan perlu disetujui'},400);
      if(!teamRows.some(t=>t.tim_id===lastRpc.p_tim_id&&t.paket_id===lastRpc.p_paket_id))return send({code:'P0002'},404);
      const d=lastRpc.p_data;
      if(url.pathname.endsWith('/daftar_personel_tim')) {
        let person;
        if(d.personel_id){person=personnelRows.find(p=>p.personel_id===d.personel_id);if(!person)return send({code:'22023'},400);}
        else {
          if(d.nik_internal && personnelRows.some(p=>p.nik_internal?.toLowerCase()===d.nik_internal.toLowerCase()))return send({code:'23505'},409);
          person={personel_id:91+personnelRows.length,penyedia_id:8,nama:d.nama,nik_internal:d.nik_internal??null,pendidikan:d.pendidikan??null,pengalaman_tahun:d.pengalaman_tahun??null};
        }
        if(membershipRows.some(a=>a.tim_id===lastRpc.p_tim_id&&a.personel_id===person.personel_id&&a.mulai===(d.mulai??null)&&a.selesai===(d.selesai??null)))return send({code:'23505'},409);
        if(!d.personel_id)personnelRows.push(person);
        const member={anggota_id:101+membershipRows.length,tim_id:lastRpc.p_tim_id,personel_id:person.personel_id,peran:d.peran,mulai:d.mulai??null,selesai:d.selesai??null,alasan_ganti:null};membershipRows.push(member);
        return send({personel:person,anggota:member,kelayakan_belum_dinilai:true});
      }
      if(!membershipRows.some(a=>a.tim_id===lastRpc.p_tim_id&&a.personel_id===lastRpc.p_personel_id))return send({code:'P0002'},404);
      if(qualificationRows.some(q=>q.personel_id===lastRpc.p_personel_id&&q.jenis===d.jenis&&q.nomor.toLowerCase()===d.nomor.toLowerCase()))return send({code:'23505'},409);
      const q={kualifikasi_id:111+qualificationRows.length,personel_id:lastRpc.p_personel_id,jenis:d.jenis,nomor:d.nomor,jenjang:d.jenjang??null,berlaku_sd:d.berlaku_sd??null,dokumen_id:null,versi:1};qualificationRows.push(q);
      return send({kualifikasi:q,kelayakan_belum_dinilai:true});
    }
    if(url.pathname === '/rest/v1/rpc/baca_kalibrasi_alat_r28') {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:'baca_kalibrasi_alat_r28'};
      if(token==='foreign-reviewer')return send({code:'P0002',message:'Paket tidak ditemukan atau tidak boleh diakses'},404);
      return send(calibrationRows.filter(k=>k.paket_id===lastRpc.p_paket_id).slice((lastRpc.p_page-1)*50,lastRpc.p_page*50).map(k=>({...k,dokumen:k.dokumen_id ? {dokumen_id:k.dokumen_id,versi_aktif:calibrationCertificate.versi_aktif}:null})));
    }
    if(url.pathname === '/rest/v1/kalibrasi_alat') {
      if(token==='foreign-reviewer')return send([]);
      return send(calibrationRows.filter(k=>url.searchParams.get('paket_id')===`eq.${k.paket_id}` && (!url.searchParams.has('kalibrasi_id')||url.searchParams.get('kalibrasi_id')===`eq.${k.kalibrasi_id}`)).map(k=>({...k,dokumen:k.dokumen_id ? {dokumen_id:k.dokumen_id,versi_aktif:calibrationCertificate.versi_aktif}:null})));
    }
    if(url.pathname==='/rest/v1/dokumen' && url.searchParams.get('sumber_tipe')==='eq.KUALIFIKASI') {
      if(!qualificationEvidence || token==='bad-evidence-link' || url.searchParams.get('dokumen_id')!==`eq.${qualificationEvidence.dokumen_id}` || url.searchParams.get('sumber_id')!==`eq.${qualificationEvidence.sumber_id}`)return send([]);
      return send([qualificationEvidence]);
    }
    if(url.pathname.startsWith('/storage/v1/object/authenticated/dokumen-kualifikasi/')) {
      const path=decodeURIComponent(url.pathname.split('/dokumen-kualifikasi/')[1]);const bytes=storageFiles.get(path);if(!bytes)return send({message:'Object not found'},404);
      res.setHeader('Content-Type','application/pdf');return res.end(bytes);
    }
    if(url.pathname==='/storage/v1/object/dokumen-kualifikasi' && req.method==='DELETE') {
      let raw='';for await(const c of req)raw+=c;cleanupCalls++;for(const path of JSON.parse(raw).prefixes)storageFiles.delete(path);return send([]);
    }
    if(url.pathname.startsWith('/storage/v1/object/dokumen-kualifikasi/') && req.method==='POST') {
      if(token==='no-qualification-bucket')return send({message:'Bucket not found'},404);
      const chunks=[];for await(const c of req)chunks.push(c);const path=decodeURIComponent(url.pathname.split('/dokumen-kualifikasi/')[1]);
      assert.match(path,/^91\/111\/[0-9a-f-]{36}\.pdf$/);assert.equal(req.headers['x-upsert'],'false');storageFiles.set(path,Buffer.concat(chunks));return send({Key:path});
    }
    if(url.pathname==='/rest/v1/rpc/daftar_bukti_kualifikasi') {
      let raw='';for await(const c of req)raw+=c;lastRpc=JSON.parse(raw);
      assert.equal(lastRpc.p_personel_id,91);assert.equal(lastRpc.p_kualifikasi_id,111);assert.equal(lastRpc.p_tim_id,21);assert.equal(lastRpc.p_paket_id,3);
      if(token==='race-qualification')return send({code:'55000',message:'Data kualifikasi telah berubah. Muat ulang'},409);
      if(token==='closed-qualification')return send({code:'55000',message:'Status paket belum disokong'},409);
      if(lastRpc.p_nama_file==='reject.pdf')return send({code:'22023',message:'Metadata rejected'},400);
      if(lastRpc.p_nama_file==='uncertain.pdf')return send({error:'Unknown upstream failure'},500);
      const q=qualificationRows.find(q=>q.kualifikasi_id===lastRpc.p_kualifikasi_id);
      if(q.versi!==lastRpc.p_expected_version)return send({code:'55000',message:'Data kualifikasi telah berubah. Muat ulang'},409);
      const bytes=storageFiles.get(lastRpc.p_object_path);assert.equal(lastRpc.p_sha256,createHash('sha256').update(bytes).digest('hex'));assert.equal(lastRpc.p_ukuran,bytes.length);
      const v={dok_versi_id:301+(qualificationEvidence?.dokumen_versi.length??0),bucket_id:'dokumen-kualifikasi',object_path:lastRpc.p_object_path,nama_file:lastRpc.p_nama_file,hash_file:lastRpc.p_sha256,ukuran_byte:bytes.length,mime_type:'application/pdf',versi_ke:qualificationEvidence?qualificationEvidence.versi_aktif+1:1};
      qualificationEvidence={dokumen_id:88,paket_id:3,sumber_tipe:'KUALIFIKASI',sumber_id:q.kualifikasi_id,versi_aktif:v.versi_ke,dokumen_versi:[...(qualificationEvidence?.dokumen_versi??[]),v]};q.dokumen_id=88;q.versi++;
      return send({kualifikasi:q,dokumen:qualificationEvidence,versi:v,kelayakan_belum_dinilai:true});
    }
    if(url.pathname==='/rest/v1/dokumen_versi') {
      const document=qualificationEvidence && url.searchParams.get('dokumen_id')===`eq.${qualificationEvidence.dokumen_id}` ? qualificationEvidence : calibrationCertificate;
      const versions=document?.dokumen_versi.filter(v=>url.searchParams.get('dokumen_id')===`eq.${document.dokumen_id}`&&(!url.searchParams.has('versi_ke')||url.searchParams.get('versi_ke')===`eq.${v.versi_ke}`)).slice().reverse()??[];
      const offset=Number(url.searchParams.get('offset')??0),limit=Number(url.searchParams.get('limit')??50);
      const projected=versions.slice(offset,offset+limit).map(v=>{
        let row={...v};
        if(token==='bad-cert-hash'||token==='bad-evidence-hash')row.hash_file='bad';
        if(token==='bad-evidence-bucket')row.bucket_id='dokumen-persiapan';
        if(token==='bad-evidence-path')row.object_path='999/999/foreign.pdf';
        if(!url.searchParams.get('select').includes('object_path')){delete row.object_path;delete row.bucket_id;}
        return row;
      });return send(projected);
    }
    if(url.pathname==='/rest/v1/rpc/baca_catatan_saya'){lastRpc={rpc:'baca_catatan_saya'};return send([]);}
    if(['/rest/v1/rpc/baca_catatan_konteks','/rest/v1/rpc/tulis_catatan_konteks','/rest/v1/rpc/ubah_catatan_konteks','/rest/v1/rpc/tandai_catatan_konteks_dibaca'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==undefined&&lastRpc.p_paket_id!==3)return send({code:'P0002',message:'Paket tidak ditemukan'},404);
      if(lastRpc.rpc==='tulis_catatan_konteks'&&!isDirector&&lastRpc.p_konteks!=='tahap3a-lapangan')return send({code:'42501',message:'Catatan ini ditulis oleh Direktorat'},403);
      return send({pengguna_id:1,peran:[],catatan:[]});
    }
    if(['/rest/v1/rpc/baca_impor_csv_r28','/rest/v1/rpc/impor_csv_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;const body=JSON.parse(raw);lastRpc={...body,rpc:url.pathname.split('/').pop()};
      if(lastRpc.rpc==='baca_impor_csv_r28')return send([]);
      workflowMutationRpcCalls++;
      const masalah=body.p_baris.filter(b=>b.isi[0]!=='3').map(b=>({baris:b.baris,masalah:['ID paket tidak cocok dengan paket yang dibuka.']}));
      const simpan=body.p_simpan&&!masalah.length;
      return send({disimpan:simpan,impor_id:simpan?1:null,jumlah_baris:body.p_baris.length,jumlah_bermasalah:masalah.length,masalah});
    }
    if(['/rest/v1/rpc/baca_penerimaan_r28','/rest/v1/rpc/simpan_penerimaan_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      if(lastRpc.p_expected_version===9)return send({code:'PT409',message:'Data penerimaan telah berubah'},409);
      return send({data:penerimaanData??{},versi:0,termin:[]});
    }
    if(['/rest/v1/rpc/baca_koreksi_r28','/rest/v1/rpc/simpan_koreksi_r28','/rest/v1/rpc/baca_riwayat_koreksi_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      if(lastRpc.p_expected_version===9)return send({code:'PT409',message:'Kasus telah berubah'},409);
      return send([]);
    }
    if(['/rest/v1/rpc/baca_audit_r28','/rest/v1/rpc/simpan_audit_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      if(lastRpc.p_expected_version===9)return send({code:'PT409',message:'Data audit telah berubah'},409);
      return send({tingkat:[]});
    }
    if(['/rest/v1/rpc/baca_penyerahan_r28','/rest/v1/rpc/simpan_penyerahan_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      if(lastRpc.p_expected_version===9)return send({code:'PT409',message:'Data penyerahan telah berubah'},409);
      return send({data:{},jawaban:{},versi:0});
    }
    if(['/rest/v1/rpc/baca_verval_r28','/rest/v1/rpc/simpan_jadwal_verval_r28','/rest/v1/rpc/simpan_verval_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      if(lastRpc.p_expected_version===9)return send({code:'PT409',message:'Periode telah berubah'},409);
      return send({jadwal:null,periode:[]});
    }
    if(['/rest/v1/rpc/baca_harian_r28','/rest/v1/rpc/simpan_harian_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      if(lastRpc.p_expected_version===9)return send({code:'PT409',message:'Kegiatan telah berubah'},409);
      return send([]);
    }
    if(['/rest/v1/rpc/baca_produksi_r28','/rest/v1/rpc/simpan_produksi_r28','/rest/v1/rpc/ajukan_produksi_r28','/rest/v1/rpc/review_produksi_r28','/rest/v1/rpc/catat_produksi_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      if(lastRpc.p_expected_version===9)return send({code:'PT409',message:'Pengajuan telah berubah'},409);
      return send({paket_id:3,produksi:[],pengajuan:{status:'DRAFT',versi:0,efektif:false}});
    }
    if(['/rest/v1/rpc/baca_tahap1_r28','/rest/v1/rpc/simpan_checklist_kalibrasi_r28','/rest/v1/rpc/simpan_review_kalibrasi_r28','/rest/v1/rpc/tanggapi_review_kalibrasi_r28'].includes(url.pathname)) {
      let raw='';for await(const c of req)raw+=c;lastRpc={...JSON.parse(raw),rpc:url.pathname.split('/').pop()};
      if(lastRpc.p_paket_id!==3)return send({code:'42501',message:'Akses ditolak'},403);
      return send({paket_id:3,survei:[],review:[],konfirmasi:{status:'BELUM_DIAJUKAN'}});
    }
    if(url.pathname==='/rest/v1/rpc/simpan_penugasan_kalibrasi_r28') {
      let raw='';for await(const c of req)raw+=c;lastRpc=JSON.parse(raw);
      if(lastRpc.p_paket_id!==3)return send({code:'55000',message:'Persiapan perlu disetujui'},400);
      if(lastRpc.p_kalibrasi_id!==null&&lastRpc.p_expected_version!==1)return send({code:'PT409',message:'Penugasan telah berubah'},409);
      return send({kalibrasi_id:lastRpc.p_kalibrasi_id??30,paket_id:3,status:'DRAFT',versi:lastRpc.p_kalibrasi_id?2:1,jenis:lastRpc.p_data.jenis});
    }
    if(url.pathname==='/rest/v1/rpc/simpan_kalibrasi_alat') {
      let raw='';for await(const c of req)raw+=c;lastRpc=JSON.parse(raw);
      if(lastRpc.p_paket_id===999)return send({code:'P0002'},404);
      if(lastRpc.p_paket_id!==3)return send({code:'55000',message:'Persiapan perlu disetujui'},400);
      if(lastRpc.p_kalibrasi_id===null) {
        if(lastRpc.p_data.alat_id!==7)return send({code:'22023',message:'Alat belum ditugaskan'},400);
        const k={...lastRpc.p_data,kalibrasi_id:17+calibrationRows.length,paket_id:3,dokumen_id:null,versi:1,status:'DRAFT',created_by:3};calibrationRows.push(k);return send(k);
      }
      const k=calibrationRows.find(k=>k.kalibrasi_id===lastRpc.p_kalibrasi_id);if(!k)return send({code:'P0002'},404);
      if(k.versi!==lastRpc.p_expected_version)return send({code:'55000',message:'Data kalibrasi telah berubah. Muat ulang'},409);
      const next={...k,...lastRpc.p_data};
      if(next.berlaku_sd && next.berlaku_sd<next.tgl_kalibrasi)return send({code:'22023',message:'Tarikh tamat tidak boleh lebih awal'},400);
      if(Object.keys(lastRpc.p_data).some(key=>k[key]!==lastRpc.p_data[key])){Object.assign(k,lastRpc.p_data);k.versi++;}return send(k);
    }
    if (url.pathname.startsWith('/storage/v1/object/lampiran-r28/') && req.method === 'POST') {
      const chunks = []; for await (const c of req) chunks.push(c);
      const path = decodeURIComponent(url.pathname.split('/lampiran-r28/')[1]);
      assert.match(path, /^3\/[0-9a-f-]{36}\.(pdf|jpg|png)$/); assert.equal(req.headers['x-upsert'], 'false');
      storageFiles.set('lampiran:' + path, Buffer.concat(chunks)); return send({ Key: path });
    }
    if (url.pathname === '/storage/v1/object/lampiran-r28' && req.method === 'DELETE') {
      let raw = ''; for await (const c of req) raw += c; for (const path of JSON.parse(raw).prefixes) storageFiles.delete('lampiran:' + path); return send([]);
    }
    if (url.pathname.startsWith('/storage/v1/object/authenticated/lampiran-r28/')) {
      const bytes = storageFiles.get('lampiran:' + decodeURIComponent(url.pathname.split('/lampiran-r28/')[1]));
      if (!bytes) return send({ message: 'Object not found' }, 404); res.setHeader('Content-Type', 'application/octet-stream'); return res.end(bytes);
    }
    if (url.pathname === '/rest/v1/rpc/daftar_lampiran_r28') {
      let raw = ''; for await (const c of req) raw += c; const b = JSON.parse(raw);
      if (b.p_kunci === '3:ditolak') return send({ code: '42501', message: 'Hanya pengunggah boleh mengganti lampiran ini' }, 403);
      lampiranRows.set(b.p_kunci, b); return send({ kunci: b.p_kunci, nama_file: b.p_nama_file, mime: b.p_mime, ukuran: b.p_ukuran, sha256: b.p_sha256, milik_saya: true });
    }
    if (url.pathname === '/rest/v1/rpc/berkas_lampiran_r28') {
      let raw = ''; for await (const c of req) raw += c; const row = lampiranRows.get(JSON.parse(raw).p_kunci);
      if (!row) return send({ code: 'P0002', message: 'Lampiran tidak ditemukan' }, 404);
      return send([{ bucket_id: 'lampiran-r28', object_path: row.p_object_path, nama_file: row.p_nama_file, mime: row.p_mime, ukuran: row.p_ukuran, sha256: row.p_sha256 }]);
    }
    if (url.pathname === '/rest/v1/rpc/hapus_lampiran_r28') {
      let raw = ''; for await (const c of req) raw += c; lampiranRows.delete(JSON.parse(raw).p_kunci); res.statusCode = 204; return res.end();
    }
    if (url.pathname === '/rest/v1/rpc/baca_lampiran_r28') return send({ lampiran: [...lampiranRows.values()].map(b => ({ kunci: b.p_kunci })), tautan: lampiranTautan });
    if (url.pathname === '/rest/v1/rpc/simpan_tautan_lampiran_r28') {
      let raw = ''; for await (const c of req) raw += c; const body = JSON.parse(raw);
      if (!('p_versi' in body)) { res.statusCode = 204; return res.end(); }
      if (body.p_versi !== 0) return send({ code: 'PT409', message: 'Keterangan lampiran telah berubah. Muat ulang sebelum menyimpan' }, 409);
      return send(1);
    }
    if (url.pathname === '/rest/v1/rpc/baca_formulir_lendutan_r28') return send([...formulirRows.values()]);
    if (url.pathname === '/rest/v1/rpc/simpan_formulir_lendutan_r28') {
      let raw = ''; for await (const c of req) raw += c; const body = JSON.parse(raw);
      assert.deepEqual(Object.keys(body).sort(), ['p_dokumen_id', 'p_expected_version', 'p_formulir_id', 'p_jawaban', 'p_paket_id', 'p_sha256']);
      if ((formulirRows.get(body.p_formulir_id)?.versi ?? 0) !== body.p_expected_version) return send({ code: 'PT409', message: 'Formulir telah berubah. Muat ulang sebelum menyimpan' }, 409);
      if (body.p_jawaban.asing) return send({ code: '22023', message: 'Isian formulir tidak dikenal: asing' }, 400);
      const row = { formulir_id: body.p_formulir_id, versi: body.p_expected_version + 1, jawaban: body.p_jawaban, lengkap: false }; formulirRows.set(row.formulir_id, row); return send(row);
    }
    if (url.pathname === '/rest/v1/rpc/batalkan_formulir_lendutan_r28') {
      let raw = ''; for await (const c of req) raw += c; const body = JSON.parse(raw);
      if (formulirRows.get(body.p_formulir_id)?.versi !== body.p_expected_version) return send({ code: 'PT409', message: 'Formulir telah berubah. Muat ulang sebelum menyimpan' }, 409);
      formulirRows.delete(body.p_formulir_id); res.statusCode = 204; return res.end();
    }
    if (url.pathname === '/rest/v1/rpc/riwayat_lampiran_r28') {
      let raw = ''; for await (const c of req) raw += c; return send([{ lampiran_id: 7, kunci: JSON.parse(raw).p_kunci ?? '3:stage4', alasan: 'DIGANTI' }]);
    }
    if (url.pathname === '/rest/v1/rpc/berkas_riwayat_lampiran_r28') {
      let raw = ''; for await (const c of req) raw += c; const body = JSON.parse(raw);
      if (body.p_lampiran_id === 8) return send([{ bucket_id: 'lampiran-r28', object_path: '9/x.pdf', nama_file: 'x.pdf', mime: 'application/pdf', ukuran: 1, sha256: 'x' }]);
      if (body.p_lampiran_id !== 7) return send({ code: 'P0002', message: 'Riwayat berkas tidak ditemukan' }, 404);
      const row = lampiranRows.get('3:riwayat'); return send([{ bucket_id: 'lampiran-r28', object_path: row.p_object_path, nama_file: row.p_nama_file, mime: row.p_mime, ukuran: row.p_ukuran, sha256: row.p_sha256 }]);
    }
    if (url.pathname === '/rest/v1/rpc/baca_jatuh_tempo_r28') return send([{ paket_id: 3, jenis: 'VERVAL', rujukan: '1', status: 'H-7', jatuh_tempo: '2026-12-20', sisa_hari: 3 }]);
    if (url.pathname === '/rest/v1/rpc/baca_bukti_ba_r28') return send([{ kunci: '3:bertahap:0:IRI:1:activity-K1', revisi: 1, data: { reference: 'R' } }]);
    if (url.pathname === '/rest/v1/rpc/simpan_bukti_ba_r28') {
      let raw = ''; for await (const c of req) raw += c; const body = JSON.parse(raw);
      if (body.p_versi !== 0) return send({ code: 'PT409', message: 'Bukti kegiatan telah berubah. Muat ulang sebelum menyimpan' }, 409);
      return send({ kunci: '3:bertahap:0:IRI:1:activity-K1', revisi: 1, data: body.p_data });
    }
    if (url.pathname === '/rest/v1/rpc/baca_ba_r28') return send([...baRows.entries()].map(([kunci, r]) => ({ kunci, data: r.data, versi: r.versi })));
    if (url.pathname === '/rest/v1/rpc/simpan_ba_r28') {
      let raw = ''; for await (const c of req) raw += c; const b = JSON.parse(raw); const old = baRows.get(b.p_kunci);
      if ((old?.versi ?? null) !== b.p_versi) return send({ code: 'PT409', message: 'Berita acara sudah diubah pengguna lain; muat ulang' }, 409);
      const versi = (old?.versi ?? 0) + 1; baRows.set(b.p_kunci, { data: b.p_data, versi }); return send(versi);
    }
    if (url.pathname === '/rest/v1/rpc/baca_notifikasi_dibaca_r28') return send(Object.fromEntries(notifDibaca));
    if (url.pathname === '/rest/v1/rpc/tandai_notifikasi_dibaca_r28') {
      let raw = ''; for await (const c of req) raw += c; let n = 0; for (const k of JSON.parse(raw).p_kunci) if (!notifDibaca.has(k)) { notifDibaca.set(k, '2026-12-05T00:00:00Z'); n++; } return send(n);
    }
    if (url.pathname === '/rest/v1/rpc/baca_pengaturan_notifikasi_r28') return send(notifSettings);
    if (url.pathname === '/rest/v1/rpc/simpan_pengaturan_notifikasi_r28') {
      let raw = ''; for await (const c of req) raw += c; const b = JSON.parse(raw);
      if ((notifSettings?.revisi ?? null) !== b.p_revisi) return send({ code: 'PT409', message: 'Pengaturan sudah diubah Admin lain; muat ulang' }, 409);
      notifSettings = { data: b.p_data, revisi: (notifSettings?.revisi ?? 0) + 1 }; return send(notifSettings.revisi);
    }
    if(url.pathname.startsWith('/storage/v1/object/authenticated/dokumen-kalibrasi/')) {
      const path=decodeURIComponent(url.pathname.split('/dokumen-kalibrasi/')[1]);const bytes=storageFiles.get(path);if(!bytes)return send({message:'Object not found'},404);
      res.setHeader('Content-Type','application/pdf');return res.end(bytes);
    }
    if(url.pathname==='/storage/v1/object/dokumen-kalibrasi' && req.method==='DELETE') {
      let raw='';for await(const c of req)raw+=c;cleanupCalls++;for(const path of JSON.parse(raw).prefixes)storageFiles.delete(path);return send([]);
    }
    if(url.pathname.startsWith('/storage/v1/object/dokumen-kalibrasi/') && req.method==='POST') {
      if(token==='no-calibration-bucket')return send({message:'Bucket not found'},404);
      const chunks=[];for await(const c of req)chunks.push(c);const path=decodeURIComponent(url.pathname.split('/dokumen-kalibrasi/')[1]);
      assert.match(path,/^3\/17\/[0-9a-f-]{36}\.pdf$/);assert.equal(req.headers['x-upsert'],'false');storageFiles.set(path,Buffer.concat(chunks));return send({Key:path});
    }
    if(url.pathname==='/rest/v1/rpc/daftar_sertifikat_kalibrasi') {
      let raw='';for await(const c of req)raw+=c;lastRpc=JSON.parse(raw);
      if(token==='race-calibration')return send({code:'55000',message:'Data kalibrasi telah berubah. Muat ulang'},409);
      if(lastRpc.p_nama_file==='reject.pdf')return send({code:'22023',message:'Metadata rejected'},400);
      if(lastRpc.p_nama_file==='uncertain.pdf')return send({error:'Unknown upstream failure'},500);
      const k=calibrationRows.find(k=>k.kalibrasi_id===lastRpc.p_kalibrasi_id);
      if(k.versi!==lastRpc.p_expected_version)return send({code:'55000',message:'Data kalibrasi telah berubah. Muat ulang'},409);
      const bytes=storageFiles.get(lastRpc.p_object_path);assert.equal(lastRpc.p_sha256,createHash('sha256').update(bytes).digest('hex'));assert.equal(lastRpc.p_ukuran,bytes.length);
      const v={bucket_id:'dokumen-kalibrasi',object_path:lastRpc.p_object_path,nama_file:lastRpc.p_nama_file,hash_file:lastRpc.p_sha256,ukuran_byte:bytes.length,versi_ke:calibrationCertificate?calibrationCertificate.versi_aktif+1:1};
      calibrationCertificate={dokumen_id:77,paket_id:3,sumber_tipe:'KALIBRASI',sumber_id:k.kalibrasi_id,versi_aktif:v.versi_ke,dokumen_versi:[...(calibrationCertificate?.dokumen_versi??[]),v]};k.dokumen_id=77;k.versi++;
      return send({kalibrasi:k,dokumen:calibrationCertificate,versi:v});
    }
    if (url.pathname === '/rest/v1/jenis_survei') return send(['IRI','PCI','LENDUTAN','JEMBATAN','LERENG','DRAINASE','LALU_LINTAS','RNI'].map((kode,i)=>({jenis_survei_id:i+1,kode,nama:kode,aktif:true})));
    if (url.pathname === '/rest/v1/penyedia_jasa') return send(organisation && token !== 'foreign-reviewer' ? [organisation] : []);
    if (url.pathname === '/rest/v1/tim_survei') {
      return send(token === 'foreign-reviewer' ? [] : teamRows.filter(t=>url.searchParams.get('paket_id') === `eq.${t.paket_id}` && (!url.searchParams.has('tim_id') || url.searchParams.get('tim_id') === `eq.${t.tim_id}`)));
    }
    if (url.pathname === '/rest/v1/penugasan_alat') return send(assignmentRows.filter(a=>url.searchParams.get('tim_id') === `eq.${a.tim_id}`).map(a=>({...a,alat_survei:equipmentRows.find(e=>e.alat_id===a.alat_id)})));
    if (['/rest/v1/rpc/daftar_penyedia_tunggal','/rest/v1/rpc/daftar_tim_survei','/rest/v1/rpc/daftar_alat_tim'].includes(url.pathname)) {
      let raw='';for await(const chunk of req) raw+=chunk;lastRpc=JSON.parse(raw);
      if (url.pathname.endsWith('/daftar_penyedia_tunggal')) {
        if (organisation) return send({code:'23505'},409);
        organisation={penyedia_id:8,nama:lastRpc.p_nama};return send(organisation);
      }
      if(lastRpc.p_paket_id===999) return send({code:'P0002'},404);
      if(lastRpc.p_paket_id!==3 || preparationState.status!=='DISETUJUI') return send({code:'55000',message:'Persiapan perlu disetujui'},400);
      if(url.pathname.endsWith('/daftar_tim_survei')) {
        if(lastRpc.p_penyedia_id!==8 || ![1,2].includes(lastRpc.p_jenis_survei_id)) return send({code:'22023'},400);
        if(teamRows.some(t=>t.nama_tim.toLowerCase()===lastRpc.p_nama_tim.toLowerCase() && t.jenis_survei_id===lastRpc.p_jenis_survei_id)) return send({code:'23505'},409);
        const t={tim_id:21+teamRows.length,paket_id:3,jenis_survei_id:lastRpc.p_jenis_survei_id,nama_tim:lastRpc.p_nama_tim};teamRows.push(t);return send(t);
      }
      const team=teamRows.find(t=>t.tim_id===lastRpc.p_tim_id && t.paket_id===lastRpc.p_paket_id);
      if(!team) return send({code:'P0002'},404);
      const d=lastRpc.p_data;let e;
      if(d.alat_id) { e=equipmentRows.find(e=>e.alat_id===d.alat_id && e.jenis_survei_id===team.jenis_survei_id);if(!e)return send({code:'22023'},400); }
      else {
        if(equipmentRows.some(e=>e.nomor_seri===d.nomor_seri))return send({code:'23505'},409);
        e={alat_id:7+equipmentRows.length,penyedia_id:8,jenis_survei_id:team.jenis_survei_id,nama_alat:d.nama_alat,nomor_seri:d.nomor_seri,kondisi:d.kondisi,milik_djbm:d.milik_djbm};equipmentRows.push(e);
      }
      if(assignmentRows.some(a=>a.tim_id===team.tim_id && a.alat_id===e.alat_id && a.mulai===(d.mulai??null) && a.selesai===(d.selesai??null))) return send({code:'23505'},409);
      const a={penugasan_id:31+assignmentRows.length,tim_id:team.tim_id,alat_id:e.alat_id,kendaraan:d.kendaraan??null,mulai:d.mulai??null,selesai:d.selesai??null};assignmentRows.push(a);
      return send({alat:e,penugasan:a,kalibrasi_belum_dinilai:true});
    }

    if (url.pathname==='/rest/v1/rpc/baca_kepatuhan_dashboard') {
      if(token==='foreign-package')return send({code:'42501',message:'Profil tidak berwenang'},403);
      return send({per_jenis:[{kode:'IRI',uji:9,konsisten:5,kepatuhan_persen:56}],per_balai:[{nama:'Balai A',peringkat:1,kepatuhan_persen:100}]});
    }
    if (url.pathname==='/rest/v1/rpc/baca_jadwal_saya') {
      if(token==='foreign-package')return send({code:'42501',message:'Profil tidak berwenang'},403);
      return send([{paket_id:3,nama_paket:'Paket 3',jenis:'verval',judul:'Jatuh tempo Verval siklus ke-1',tanggal:'2026-12-02',selesai:true,tautan:'/verification:Verval 14 hari'}]);
    }
    if (url.pathname==='/rest/v1/rpc/baca_volume_lokasi_paket') {
      let raw='';for await(const chunk of req)raw+=chunk;lastRpc=JSON.parse(raw);
      if(lastRpc.p_paket_id===999)return send({code:'P0002',message:'Paket tidak ditemukan'},404);
      if(token==='foreign-package')return send({code:'42501',message:'Akses ke paket ini ditolak'},403);
      return send([{lokasi_id:1,jenis_kode:'IRI',semester:1,satuan:'km',target_volume:12.5,lampiran:null}]);
    }

    if (['/rest/v1/rpc/catat_pemeriksaan_harian_alat_prototype','/rest/v1/rpc/baca_senarai_pemeriksaan_harian_alat_prototype'].includes(url.pathname)) {
      let raw='';for await(const chunk of req)raw+=chunk;lastRpc=JSON.parse(raw);
      if(lastRpc.p_paket_id===999)return send({code:'P0002',message:'Paket tidak ditemukan'},404);
      if(token==='foreign-package')return send({code:'42501',message:'Akses ke paket ini ditolak'},403);
      if(url.pathname.endsWith('/baca_senarai_pemeriksaan_harian_alat_prototype')) {
        const start=(lastRpc.p_page-1)*50;
        return send(dailyEquipmentCheckRows.filter(row=>row.paket_id===lastRpc.p_paket_id).slice(start,start+50));
      }
      if(isReviewer)return send({code:'42501',message:'Hanya Penyedia Jasa aktif boleh mencatat pemeriksaan TEST/QA'},403);
      const duplicate=dailyEquipmentCheckRows.some(row=>row.paket_id===lastRpc.p_paket_id&&row.alat_id===lastRpc.p_alat_id&&row.tanggal===lastRpc.p_tanggal&&row.item_pemeriksaan===lastRpc.p_item_pemeriksaan);
      if(duplicate)return send({code:'23505',message:'Sudah dicatat'},409);
      if(lastRpc.p_alat_id!==7)return send({code:'22023',message:'Alat tidak ditugaskan pada paket ini'},400);
      const row={pemeriksaan_id:dailyEquipmentCheckRows.length+1,paket_id:lastRpc.p_paket_id,alat_id:lastRpc.p_alat_id,tanggal:lastRpc.p_tanggal,item_pemeriksaan:lastRpc.p_item_pemeriksaan,hasil_pemeriksaan:lastRpc.p_hasil_pemeriksaan,catatan:lastRpc.p_catatan,pencatat_id:3};
      dailyEquipmentCheckRows.push(row);return send(row);
    }

    if (['/rest/v1/rpc/simpan_sesi_survei','/rest/v1/rpc/baca_senarai_sesi_survei','/rest/v1/rpc/baca_sesi_survei','/rest/v1/rpc/simpan_data_segmen','/rest/v1/rpc/baca_senarai_data_segmen','/rest/v1/rpc/baca_data_segmen'].includes(url.pathname)) {
      let raw='';for await(const chunk of req)raw+=chunk;lastRpc=JSON.parse(raw);
      if(lastRpc.p_paket_id===999)return send({code:'P0002',message:'Paket tidak ditemukan'},404);
      if(token==='foreign-package')return send({code:'42501',message:'Akses ke paket ini ditolak'},403);
      if(url.pathname.endsWith('/simpan_sesi_survei')) {
        if(token==='unapproved-survey')return send({code:'55000',message:'Uji coba untuk tim, alat dan ruas ini belum disetujui'},400);
        if(lastRpc.p_data.tim_id!==21)return send({code:'22023',message:'Tim tidak ditemukan dalam paket ini'},400);
        if(lastRpc.p_data.alat_id!==7 || token==='mismatched-survey-type')return send({code:'22023',message:'Alat tidak sesuai dengan tim, jenis survei atau penyedia paket'},400);
        if(lastRpc.p_data.ruas_id!==12)return send({code:'22023',message:'Ruas tidak ditemukan pada Balai paket ini'},400);
        const row={sesi_id:surveySessionRows.length+1,paket_id:lastRpc.p_paket_id,...lastRpc.p_data,status:null};surveySessionRows.push(row);return send(row);
      }
      if(url.pathname.endsWith('/baca_senarai_sesi_survei'))return send(surveySessionRows.filter(row=>row.paket_id===lastRpc.p_paket_id));
      if(url.pathname.endsWith('/simpan_data_segmen')) {
        if(token==='foreign-package')return send({code:'42501',message:'Akses ke paket ini ditolak'},403);
        if(lastRpc.p_sesi_id!==1)return send({code:'P0002',message:'Sesi survei tidak ditemukan dalam paket ini'},404);
        if(lastRpc.p_data.jenis_survei_id!==8)return send({code:'22023',message:'Jenis survei data tidak sama dengan jenis survei sesi'},400);
        const row={data_id:surveySegmentRows.length+1,sesi_id:1,jenis_survei_id:8,ruas_id:12,status_qc:null,versi_aktif:null,...lastRpc.p_data};surveySegmentRows.push(row);return send(row);
      }
      if(url.pathname.endsWith('/baca_senarai_data_segmen'))return send(surveySegmentRows.filter(row=>row.sesi_id===lastRpc.p_sesi_id));
      if(url.pathname.endsWith('/baca_data_segmen')) {
        const row=surveySegmentRows.find(item=>item.sesi_id===lastRpc.p_sesi_id&&item.data_id===lastRpc.p_data_id);
        return row?send(row):send({code:'P0002',message:'Data segmen tidak ditemukan dalam sesi ini'},404);
      }
      const row=surveySessionRows.find(row=>row.paket_id===lastRpc.p_paket_id&&row.sesi_id===lastRpc.p_sesi_id);
      return row?send(row):send({code:'P0002',message:'Sesi survei tidak ditemukan'},404);
    }

    if (['/rest/v1/rpc/simpan_uji_coba','/rest/v1/rpc/simpan_uji_coba_seksi','/rest/v1/rpc/simpan_uji_coba_pengukuran','/rest/v1/rpc/ambil_detail_uji_coba','/rest/v1/rpc/ambil_senarai_uji_coba','/rest/v1/rpc/baca_pengajuan_uji_coba','/rest/v1/rpc/ajukan_uji_coba','/rest/v1/rpc/review_uji_coba','/rest/v1/rpc/baca_evaluasi_uji_coba','/rest/v1/rpc/simpan_evaluasi_uji_coba','/rest/v1/rpc/baca_kriteria_uji_coba'].includes(url.pathname)) {
      let raw='';for await(const chunk of req)raw+=chunk;lastRpc=JSON.parse(raw);
      if(lastRpc.p_paket_id===999 || token==='foreign-reviewer')return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
      if(token==='closed-trial')return send({code:'55000',message:'Uji coba bukan DRAFT'},400);
      if(url.pathname.endsWith('/baca_kriteria_uji_coba')) {
        if(lastRpc.p_jenis_survei_id===8)return send({paket_id:3,jenis_survei:{jenis_survei_id:8,kode:'RNI',nama:'RNI'},parameter:[
          {kode:'RNI_INTERVAL_PEMUTAKHIRAN_TAHUN',operator:'<=',nilai_min:null,nilai_max:5,status:'DRAFT'},
          {kode:'RNI_KETELITIAN_JARAK_PERSEN',operator:'<=',nilai_min:null,nilai_max:.1,status:'DRAFT'},
          {kode:'RNI_AKURASI_GPS_M',operator:'<=',nilai_min:null,nilai_max:6,status:'DRAFT'},
          {kode:'RNI_CAKUPAN_AKURASI_GPS_PERSEN',operator:'>=',nilai_min:90,nilai_max:null,status:'DRAFT'},
          {kode:'RNI_INTERVAL_KOORDINAT_M',operator:'<=',nilai_min:null,nilai_max:10,status:'DRAFT'},
          {kode:'RNI_TOLERANSI_SELISIH_JARAK_M',operator:'<=',nilai_min:null,nilai_max:30,status:'DRAFT'},
          {kode:'RNI_KETELITIAN_DIMENSI_M',operator:'<=',nilai_min:null,nilai_max:.1,status:'DRAFT'},
        ],lingkup:null,aturan:{mode:'PRATINJAU_KAK_2026',sumber_nilai:'BELUM_TERSAMBUNG_SMD',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}});
        if(lastRpc.p_jenis_survei_id===7)return send({paket_id:3,jenis_survei:{jenis_survei_id:7,kode:'LALU_LINTAS',nama:'Lalu Lintas'},parameter:[
          {kode:'LALU_LINTAS_DURASI_LHRT_RENDAH_HARI',operator:'=',nilai_min:3,nilai_max:3,status:'DRAFT'},
          {kode:'LALU_LINTAS_DURASI_LHRT_TINGGI_HARI',operator:'=',nilai_min:7,nilai_max:7,status:'DRAFT'},
          {kode:'LALU_LINTAS_PEMANTAUAN_AI_HARI',operator:'=',nilai_min:365,nilai_max:365,status:'DRAFT'},
          {kode:'LALU_LINTAS_FRAME_RATE_MIN_FPS',operator:'>=',nilai_min:24,nilai_max:null,status:'DRAFT'},
          {kode:'LALU_LINTAS_TINGGI_TRIPOD_MIN_M',operator:'>=',nilai_min:5,nilai_max:null,status:'DRAFT'},
          {kode:'LALU_LINTAS_RESOLUSI_LEBAR_MIN_PX',operator:'>=',nilai_min:800,nilai_max:null,status:'DRAFT'},
          {kode:'LALU_LINTAS_RESOLUSI_TINGGI_MIN_PX',operator:'>=',nilai_min:600,nilai_max:null,status:'DRAFT'},
        ],lingkup:null,aturan:{mode:'PRATINJAU_KAK_2026',sumber_nilai:'BELUM_TERSAMBUNG_SMD',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}});
        if(lastRpc.p_jenis_survei_id===6)return send({paket_id:3,jenis_survei:{jenis_survei_id:6,kode:'DRAINASE',nama:'Drainase'},parameter:[
          {kode:'DRAINASE_FREKUENSI_SURVEI_TAHUN',operator:'=',nilai_min:1,nilai_max:1,status:'DRAFT'},
          {kode:'DRAINASE_PERIODE_SURVEI_BULAN',operator:'BETWEEN',nilai_min:2,nilai_max:5,status:'DRAFT'},
          {kode:'DRAINASE_JUMLAH_KATEGORI_KONDISI',operator:'=',nilai_min:5,nilai_max:5,status:'DRAFT'},
        ],lingkup:null,aturan:{mode:'PRATINJAU_KAK_2026',sumber_nilai:'BELUM_TERSAMBUNG_SMD',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}});
        if(lastRpc.p_jenis_survei_id===5)return send({paket_id:3,jenis_survei:{jenis_survei_id:5,kode:'LERENG',nama:'Lereng'},parameter:[
          {kode:'LERENG_FREKUENSI_SURVEI_TAHUN',tahap:'VALIDASI_PRODUKSI',operator:'=',nilai_min:1,nilai_max:1,status:'DRAFT'},
          {kode:'LERENG_PERIODE_SURVEI_BULAN',tahap:'VALIDASI_PRODUKSI',operator:'BETWEEN',nilai_min:2,nilai_max:10,status:'DRAFT'},
          {kode:'LERENG_TINGGI_INVENTARISASI_M',tahap:'VALIDASI_PRODUKSI',operator:'>',nilai_min:5,nilai_max:null,status:'DRAFT'},
          {kode:'LERENG_JUMLAH_KATEGORI_RISIKO',tahap:'VALIDASI_PRODUKSI',operator:'=',nilai_min:4,nilai_max:4,status:'DRAFT'},
        ],lingkup:null,aturan:{mode:'PRATINJAU_KAK_2026',sumber_nilai:'BELUM_TERSAMBUNG_SMD',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}});
        if(lastRpc.p_jenis_survei_id===4)return send({paket_id:3,jenis_survei:{jenis_survei_id:4,kode:'JEMBATAN',nama:'Jembatan'},parameter:[
          {kode:'JEMBATAN_FREKUENSI_SURVEI_TAHUN',tahap:'VALIDASI_PRODUKSI',operator:'=',nilai_min:1,nilai_max:1,status:'DRAFT'},
          {kode:'JEMBATAN_PANJANG_PRIORITAS_M',tahap:'VALIDASI_PRODUKSI',operator:'>=',nilai_min:6,nilai_max:null,status:'DRAFT'},
          {kode:'JEMBATAN_INTERVAL_DETAIL_TAHUN',tahap:'VALIDASI_PRODUKSI',operator:'<=',nilai_min:null,nilai_max:5,status:'DRAFT'},
          {kode:'JEMBATAN_NK_DETAIL_MIN',tahap:'VALIDASI_PRODUKSI',operator:'>=',nilai_min:3,nilai_max:null,status:'DRAFT'},
          {kode:'JEMBATAN_UMUR_DETAIL_UMUM_TAHUN',tahap:'VALIDASI_PRODUKSI',operator:'>=',nilai_min:40,nilai_max:null,status:'DRAFT'},
          {kode:'JEMBATAN_UMUR_DETAIL_BAJA_TAHUN',tahap:'VALIDASI_PRODUKSI',operator:'>=',nilai_min:30,nilai_max:null,status:'DRAFT'},
        ],lingkup:null,aturan:{mode:'PRATINJAU_KAK_2026',sumber_nilai:'BELUM_TERSAMBUNG_SMD',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}});
        if(lastRpc.p_jenis_survei_id===3)return send({paket_id:3,jenis_survei:{jenis_survei_id:3,kode:'LENDUTAN',nama:'Lendutan'},parameter:[
          {kode:'LENDUTAN_INTERVAL_UJI_KM',tahap:'VALIDASI_PRODUKSI',operator:'=',nilai_min:.5,nilai_max:.5,status:'DRAFT'},
          {kode:'LENDUTAN_DIAMETER_PLATE_MM',tahap:'KALIBRASI_VALIDASI_AWAL',operator:'=',nilai_min:300,nilai_max:300,status:'DRAFT'},
          {kode:'LENDUTAN_DURASI_BEBAN_MS',tahap:'KALIBRASI_VALIDASI_AWAL',operator:'BETWEEN',nilai_min:25,nilai_max:35,status:'DRAFT'},
          {kode:'LENDUTAN_KALIBRASI_REFERENSI_BULAN',tahap:'KALIBRASI_VALIDASI_AWAL',operator:'<=',nilai_min:null,nilai_max:12,status:'DRAFT'},
          {kode:'LENDUTAN_INTERVAL_REPEATABILITY_HARI',tahap:'VALIDASI_PRODUKSI',operator:'<=',nilai_min:null,nilai_max:30,status:'DRAFT'},
        ],lingkup:null,aturan:{mode:'PRATINJAU_KAK_2026',sumber_nilai:'BELUM_TERSAMBUNG_SMD',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}});
        if(lastRpc.p_jenis_survei_id!==2)return send({code:'P0002',message:'Jenis survei tidak ditemukan'},404);
        return send({paket_id:3,jenis_survei:{jenis_survei_id:2,kode:'PCI',nama:'PCI'},parameter:[
          {kode:'PCI_DEKAT_ACUAN_5',operator:'>',nilai_min:50,nilai_max:null,status:'DRAFT'},
          {kode:'PCI_MENYIMPANG_15',operator:'<=',nilai_min:null,nilai_max:12,status:'DRAFT'},
          {kode:'PCI_STANDAR_DEVIASI',operator:'<=',nilai_min:null,nilai_max:8,status:'DRAFT'},
          {kode:'PCI_MAP',operator:'>=',nilai_min:.9,nilai_max:null,status:'DRAFT'},
          {kode:'PCI_F1_PRA_QA',operator:'>=',nilai_min:.8,nilai_max:null,status:'DRAFT'},
          {kode:'PCI_F1_PASCA_QA',operator:'>=',nilai_min:.9,nilai_max:null,status:'DRAFT'},
        ],lingkup:{tahap:'UJI_COBA',jumlah_lokasi_min:6,jumlah_ulangan:5},aturan:{mode:'PRATINJAU_KAK_2026',sumber_nilai:'BELUM_TERSAMBUNG_SMD',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}});
      }
      if(url.pathname.endsWith('/simpan_uji_coba')) {
        const row={uji_coba_id:41+trialRows.length,paket_id:lastRpc.p_paket_id,tim_id:lastRpc.p_tim_id,jenis_survei_id:lastRpc.p_jenis_survei_id,alat_id:lastRpc.p_alat_id,ruas_id:lastRpc.p_ruas_id,tanggal:lastRpc.p_tanggal,panjang_km:lastRpc.p_panjang_km,percobaan_ke:lastRpc.p_percobaan_ke,status:'DRAFT',versi:0,status_personel_jembatan:null,laporan_dokumen_id:null,pengajuan_trail_id:null,snapshot_pengajuan:null,diajukan_oleh:null,diajukan_pada:null,direview_oleh:null,direview_pada:null,catatan_review:null};
        trialRows.push(row);return send(row);
      }
      const trial=trialRows.find(row=>row.uji_coba_id===lastRpc.p_uji_coba_id&&row.paket_id===lastRpc.p_paket_id);
      const workflowState=()=>({paket_id:trial.paket_id,uji_coba_id:trial.uji_coba_id,status:trial.status,versi:trial.versi,pengajuan:trial.pengajuan_trail_id===null?null:{pengajuan_id:trial.pengajuan_trail_id,diajukan_oleh:trial.diajukan_oleh,diajukan_pada:trial.diajukan_pada,snapshot:trial.snapshot_pengajuan},review:trial.direview_oleh===null?null:{pengguna_id:trial.direview_oleh,keputusan:trial.status,catatan:trial.catatan_review,waktu:trial.direview_pada},aturan:{mode:'SEMAKAN_MANUAL_PIC',validasi_ambang_otomatis_aktif:false,revisi_membuat_percobaan_baru:true}});
      const evaluationState=()=>{
        const hasil=trialEvaluationRows.get(trial.uji_coba_id)??[];
        return {paket_id:trial.paket_id,uji_coba_id:trial.uji_coba_id,versi:trial.versi,jenis_survei_id:trial.jenis_survei_id,hasil,lengkap:hasil.length===4,semua_lulus:hasil.length===4?hasil.every(item=>item.lulus):null,aturan:{mode:'PRATINJAU_KAK_2026',status_ambang:'DRAFT',boleh_mengunci_pengajuan:false,keputusan_pic_tetap_manual:true}};
      };
      if(url.pathname.endsWith('/baca_evaluasi_uji_coba')) {
        if(!trial)return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
        return send(evaluationState());
      }
      if(url.pathname.endsWith('/simpan_evaluasi_uji_coba')) {
        if(!trial)return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
        if(lastRpc.p_expected_version!==trial.versi)return send({code:'40001',message:'Uji coba telah berubah'},409);
        if(trial.status!=='DRAFT')return send({code:'55000',message:'Evaluasi hanya boleh diubah ketika uji coba masih DRAFT'},400);
        if(trial.jenis_survei_id!==1)return send({code:'22023',message:'Evaluasi hanya tersedia untuk IRI'},400);
        const limits={IRI_A:v=>v>=.95&&v<=1.05,IRI_B:v=>v>=-.25&&v<=.25,IRI_R2:v=>v>=.95,IRI_CV:v=>v<=5};
        const hasil=lastRpc.p_hasil.map((item,index)=>({hasil_id:801+index,parameter_id:index+1,kode:item.kode,nama:item.kode,satuan:item.kode==='IRI_B'?'m/km':item.kode==='IRI_CV'?'%':null,nilai:item.nilai,operator:item.kode==='IRI_A'||item.kode==='IRI_B'?'BETWEEN':item.kode==='IRI_R2'?'>=':'<=',nilai_min:item.kode==='IRI_A' ? .95 : item.kode==='IRI_B' ? -.25 : item.kode==='IRI_R2' ? .95 : null,nilai_max:item.kode==='IRI_A' ? 1.05 : item.kode==='IRI_B' ? .25 : item.kode==='IRI_CV' ? 5 : null,lulus:limits[item.kode](item.nilai),dihitung_pada:'2026-10-29T02:00:00'}));
        trialEvaluationRows.set(trial.uji_coba_id,hasil);trial.versi+=1;return send(evaluationState());
      }
      if(url.pathname.endsWith('/baca_pengajuan_uji_coba')) {
        if(!trial)return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
        return send(workflowState());
      }
      if(url.pathname.endsWith('/ajukan_uji_coba')) {
        if(!trial)return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
        if(lastRpc.p_expected_version!==trial.versi)return send({code:'40001',message:'Uji coba telah berubah'},409);
        if(trial.status!=='DRAFT')return send({code:'55000',message:'Hanya uji coba DRAFT boleh diajukan'},400);
        const sections=trialSectionRows.filter(row=>row.uji_coba_id===trial.uji_coba_id);
        if(!sections.length||!trialMeasurementRows.some(row=>sections.some(section=>section.seksi_id===row.seksi_id)))return send({code:'22023',message:'Tambah seksi dan pengukuran'},400);
        trial.status='DIAJUKAN';trial.versi+=1;trial.pengajuan_trail_id=700+trial.uji_coba_id;trial.diajukan_oleh=3;trial.diajukan_pada='2026-10-29T01:00:00.000Z';trial.snapshot_pengajuan={detail:{uji_coba:{...trial},seksi:structuredClone(sections)},versi_saat_dikirim:trial.versi,validasi_ambang_otomatis_aktif:false};
        return send(workflowState());
      }
      if(url.pathname.endsWith('/review_uji_coba')) {
        if(!trial)return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
        if(lastRpc.p_expected_version!==trial.versi)return send({code:'40001',message:'Uji coba telah berubah'},409);
        if(trial.status!=='DIAJUKAN')return send({code:'55000',message:'Uji coba belum diajukan atau sudah diputuskan'},400);
        trial.status=lastRpc.p_keputusan;trial.versi+=1;trial.direview_oleh=12;trial.direview_pada='2026-10-29T01:05:00.000Z';trial.catatan_review=lastRpc.p_catatan.trim()||null;
        return send(workflowState());
      }
      if(url.pathname.endsWith('/simpan_uji_coba_seksi')) {
        if(!trial)return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
        if(trial.status!=='DRAFT')return send({code:'55000',message:'Uji coba bukan DRAFT'},400);
        const row={seksi_id:51+trialSectionRows.length,uji_coba_id:trial.uji_coba_id,nama_seksi:lastRpc.p_nama_seksi,sta_awal:lastRpc.p_sta_awal,sta_akhir:lastRpc.p_sta_akhir,nilai_referensi:lastRpc.p_nilai_referensi,kategori_kondisi:lastRpc.p_kategori_kondisi};
        trialSectionRows.push(row);return send(row);
      }
      if(url.pathname.endsWith('/simpan_uji_coba_pengukuran')) {
        const section=trialSectionRows.find(row=>row.seksi_id===lastRpc.p_seksi_id&&row.uji_coba_id===lastRpc.p_uji_coba_id);
        if(!trial||!section)return send({code:'P0002',message:'Seksi tidak ditemukan'},404);
        if(trial.status!=='DRAFT')return send({code:'55000',message:'Uji coba bukan DRAFT'},400);
        const row={pengukuran_id:61+trialMeasurementRows.length,seksi_id:section.seksi_id,ulangan_ke:lastRpc.p_ulangan_ke,kecepatan_kmh:lastRpc.p_kecepatan_kmh,nilai_alat:lastRpc.p_nilai_alat,beban_kn:lastRpc.p_beban_kn,rater_personel_id:lastRpc.p_rater_personel_id};
        trialMeasurementRows.push(row);return send(row);
      }
      if(url.pathname.endsWith('/ambil_senarai_uji_coba'))return send(trialRows.filter(row=>row.paket_id===lastRpc.p_paket_id));
      if(!trial)return send({code:'P0002',message:'Uji coba tidak ditemukan'},404);
      return send({uji_coba:trial,seksi:trialSectionRows.filter(row=>row.uji_coba_id===trial.uji_coba_id).map(section=>({...section,pengukuran:trialMeasurementRows.filter(row=>row.seksi_id===section.seksi_id)}))});
    }
    if (url.pathname === '/rest/v1/rpc/baca_pengajuan_persiapan' || url.pathname === '/rest/v1/rpc/ajukan_persiapan' || url.pathname === '/rest/v1/rpc/review_persiapan') {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id !== 3) return send({ code: 'P0002' }, 404);
      const isRead = url.pathname.endsWith('/baca_pengajuan_persiapan');
      if (token === 'foreign-reviewer') return send({ code: isRead ? 'P0002' : '42501' }, isRead ? 404 : 403);
      if (isRead) return send(preparationState);
      if (lastRpc.p_expected_version !== preparationState.versi) return send({ code: '40001' }, 409);
      if (url.pathname.endsWith('/ajukan_persiapan')) {
        if (!['DRAFT','PERLU_REVISI'].includes(preparationState.status)) return send({ code: '55000', message: 'Persiapan dikunci' }, 400);
        const snapshot = { laporan_dokumen_id: 51, laporan_dok_versi_id: registeredDocument.dokumen_versi.find(v => v.versi_ke === registeredDocument.versi_aktif).versi_ke, dokumen: structuredClone(registeredDocument.dokumen_versi), versi_saat_dikirim: preparationState.versi+1 };
        preparationState = { ...preparationState, status: 'DIAJUKAN', versi: preparationState.versi+1, pengajuan: { pengajuan_id: preparationState.versi, snapshot }, review: null };
      } else {
        if (preparationState.status !== 'DIAJUKAN') return send({ code: '55000', message: 'Persiapan sudah diputuskan' }, 400);
        preparationState = { ...preparationState, status: lastRpc.p_keputusan, versi: preparationState.versi+1, review: { keputusan: lastRpc.p_keputusan, catatan: lastRpc.p_catatan, dokumen_id: 51, dok_versi_id: preparationState.pengajuan.snapshot.laporan_dok_versi_id } };
      }
      return send(preparationState);
    }
    if (['DIAJUKAN','DISETUJUI'].includes(preparationState.status) && ['/rest/v1/rpc/ubah_paket_draft','/rest/v1/rpc/simpan_checklist_persiapan','/rest/v1/rpc/tautkan_bukti_persiapan','/rest/v1/rpc/daftar_dokumen_persiapan','/rest/v1/rpc/tambah_versi_dokumen_persiapan'].includes(url.pathname)) {
      for await (const chunk of req) {} return send({ code: '55000', message: 'Persiapan dikunci' }, 400);
    }

    if (url.pathname === '/rest/v1/paket_kontrak') {
      const filter = url.searchParams.get('paket_id');
      // Unfiltered list (GET /paket, review queue): package 3 is readable, 999 fails its per-package reads.
      if (!filter) return send(url.searchParams.get('offset') === '0' && token !== 'foreign-reviewer'
        ? [{ paket_id: 3, nama_paket: 'Paket Ujian', nomor_kontrak: 'K-1', tahun_anggaran: 2026, balai_id: 1, status: 'DRAFT', created_by: 3, created_at: '2026-10-17' },
           { paket_id: 999, nama_paket: 'Paket Rusak', nomor_kontrak: 'K-999', tahun_anggaran: 2026, balai_id: 1, status: 'DRAFT', created_by: 3, created_at: '2026-10-18' }]
        : []);
      return send(filter === 'eq.3' && token !== 'foreign-reviewer' ? [{ paket_id: 3, balai_id: 1, created_by: 3, nama_paket: 'Paket Ujian', status: 'DRAFT', nama_ppk: null, tgl_spmk: null }] : []);
    }
    if (url.pathname === '/rest/v1/jenis_dokumen') return send([{ jenis_dokumen_id: 1, kode: 'LAPORAN_PENDAHULUAN', nama: 'Laporan Pendahuluan' }]);
    if (url.pathname === '/rest/v1/dokumen') {
      if(url.searchParams.get('sumber_tipe')==='eq.KALIBRASI') return send(calibrationCertificate ? [calibrationCertificate] : []);
      const id = url.searchParams.get('dokumen_id');
      if (id === 'eq.998') return send([]);
      if (id === 'eq.999' && registeredDocument) return send([{ ...registeredDocument, dokumen_versi: [{ ...registeredDocument.dokumen_versi[0], hash_file: 'bad' }] }]);
      return send(registeredDocument ? [registeredDocument] : []);
    }
    if (url.pathname.startsWith('/storage/v1/object/authenticated/dokumen-persiapan/')) {
      const path = decodeURIComponent(url.pathname.split('/dokumen-persiapan/')[1]);
      const data = storageFiles.get(path);
      if (!data) return send({ message: 'Object not found' }, 404);
      res.setHeader('Content-Type', 'application/pdf'); return res.end(data);
    }
    if (url.pathname === '/storage/v1/object/dokumen-persiapan' && req.method === 'DELETE') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      cleanupCalls++; for (const path of JSON.parse(raw).prefixes) storageFiles.delete(path);
      return send([]);
    }
    if (url.pathname.startsWith('/storage/v1/object/dokumen-persiapan/') && req.method === 'POST') {
      if (token === 'no-bucket') return send({ message: 'Bucket not found' }, 404);
      assert.equal(req.headers['content-type'], 'application/pdf');
      assert.equal(req.headers['x-upsert'], 'false');
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const path = decodeURIComponent(url.pathname.split('/dokumen-persiapan/')[1]);
      storageFiles.set(path, Buffer.concat(chunks)); return send({ Key: path });
    }
    if (url.pathname === '/rest/v1/rpc/baca_detail_dokumen_persiapan') {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id !== 3 || lastRpc.p_dokumen_id !== 51 || token === 'foreign-reviewer') return send({ code: 'P0002' }, 404);
      const history = [...registeredDocument.dokumen_versi].sort((a,b) => b.versi_ke-a.versi_ke).map(v => ({ ...v, aktif: v.versi_ke === registeredDocument.versi_aktif }));
      return send({ dokumen: { dokumen_id: 51, paket_id: 3, versi_aktif: registeredDocument.versi_aktif }, versi_aktif: history.find(v => v.aktif), riwayat_versi: history.slice((lastRpc.p_page-1)*50,lastRpc.p_page*50), pagination: { page: lastRpc.p_page, page_size: 50, total: history.length, total_pages: 1, has_next: false } });
    }
    if (url.pathname === '/rest/v1/rpc/tambah_versi_dokumen_persiapan') {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (token === 'reject-version') return send({ code: '22023' }, 400);
      if (token === 'uncertain-version') return send({ error: 'Unknown upstream failure' }, 500);
      if (token === 'submitted-version') return send({ code: '55000', message: 'Bukti checklist bukan DRAFT tidak boleh diganti' }, 400);
      if (token === 'racing-version' || lastRpc.p_expected_version !== registeredDocument.versi_aktif) return send({ code: '40001' }, 409);
      assert.equal(lastRpc.p_dokumen_id, registeredDocument.dokumen_id);
      assert.equal('p_jenis' in lastRpc, false);
      assert.equal('p_judul' in lastRpc, false);
      const bytes = storageFiles.get(lastRpc.p_object_path);
      assert.equal(lastRpc.p_ukuran, bytes.length);
      assert.equal(lastRpc.p_sha256, createHash('sha256').update(bytes).digest('hex'));
      const version = { bucket_id: 'dokumen-persiapan', object_path: lastRpc.p_object_path, nama_file: lastRpc.p_nama_file, ukuran_byte: bytes.length, hash_file: lastRpc.p_sha256, versi_ke: lastRpc.p_expected_version + 1 };
      registeredDocument = { ...registeredDocument, versi_aktif: version.versi_ke, dokumen_versi: [...registeredDocument.dokumen_versi, version] };
      return send({ dokumen: registeredDocument, versi: version, checklist_dikemas_kini: [{ pengisian_id: 2, versi: 3 }] });
    }
    if (url.pathname === '/rest/v1/rpc/daftar_dokumen_persiapan') {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_judul === 'REJECT') return send({ code: '22023', message: 'Metadata rejected' }, 400);
      if (lastRpc.p_judul === 'UNCERTAIN') return send({ error: 'Unknown upstream failure' }, 500);
      const data = storageFiles.get(lastRpc.p_object_path);
      assert.equal(lastRpc.p_ukuran, data.length);
      assert.equal(lastRpc.p_sha256, createHash('sha256').update(data).digest('hex'));
      const version = { bucket_id: 'dokumen-persiapan', object_path: lastRpc.p_object_path, nama_file: lastRpc.p_nama_file, ukuran_byte: data.length, hash_file: lastRpc.p_sha256, versi_ke: 1 };
      registeredDocument = { dokumen_id: 51, paket_id: 3, judul: lastRpc.p_judul, status: 'TERSEDIA', versi_aktif: 1, dokumen_versi: [version] };
      return send({ dokumen: registeredDocument, versi: version });
    }
    if (url.pathname === '/rest/v1/rpc/baca_ringkasan_persiapan') {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id === 999 || token === 'foreign-reviewer') return send({ code: 'P0002' }, 404);
      assert.equal(req.method, 'POST');
      assert.deepEqual(lastRpc, { p_paket_id: 3 });
      return send({ paket_id: 3, pengisian: { status: 'DRAFT', versi: 2 }, checklist: { jumlah_item: 25, jumlah_ya: 1, jumlah_tidak: 1, jumlah_terjawab: 2, jumlah_belum_dijawab: 23, persen_terisi: 8, jumlah_item_dengan_pautan_bukti: 1 }, dokumen: { jumlah_tersedia: 1 }, syarat_submit_aktif: false });
    }
    if (url.pathname === '/rest/v1/rpc/tautkan_bukti_persiapan') {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id === 999) return send({ code: 'P0002' }, 404);
      if (lastRpc.p_paket_id === 4) return send({ code: '55000', message: 'Checklist bukan berstatus DRAFT' }, 400);
      if (lastRpc.p_expected_version === 42) return send({ code: '40001' }, 409);
      if (lastRpc.p_item_id !== 15 || (lastRpc.p_dokumen_id !== null && lastRpc.p_dokumen_id !== 2)) return send({ code: '22023', message: 'Dokumen bukan paket yang sama atau jenis bukti tidak sepadan' }, 400);
      return send({ paket_id: lastRpc.p_paket_id, pengisian: { status: 'DRAFT', versi: lastRpc.p_expected_version + 1 }, ringkasan: { jumlah_terjawab: 2, persen_terisi: 8 }, items: [{ item_id: 15, jenis_bukti_kode: 'LAPORAN_PENDAHULUAN', jawaban: null, keterangan: null, bukti_dokumen_id: lastRpc.p_dokumen_id }] });
    }
    if (url.pathname === '/rest/v1/rpc/baca_checklist_persiapan' || url.pathname === '/rest/v1/rpc/simpan_checklist_persiapan') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id === 999) return send({ code: 'P0002' }, 404);
      if (lastRpc.p_paket_id === 4 && url.pathname.includes('simpan')) return send({ code: '55000', message: 'Checklist bukan berstatus DRAFT' }, 400);
      if (lastRpc.p_expected_version === 42) return send({ code: '40001' }, 409);
      if (lastRpc.p_jawaban?.some(row => row.item_id === 999)) return send({ code: '22023', message: 'Item bukan milik template persiapan' }, 400);
      const saved = url.pathname.includes('simpan');
      return send({ paket_id: lastRpc.p_paket_id, template: { template_id: 1, revisi: 'DRAFT-01' }, pengisian: { pengisian_id: saved ? 1 : null, status: 'DRAFT', versi: saved ? lastRpc.p_expected_version + 1 : 0 }, ringkasan: { jumlah_item: 25, jumlah_terjawab: saved ? 1 : 0, syarat_submit_aktif: false }, items: Array.from({ length: 25 }, (_, i) => ({ item_id: i + 1, jawaban: saved && i === 0 ? lastRpc.p_jawaban[0].jawaban : null })) });
    }
    if (url.pathname === '/rest/v1/rpc/ubah_paket_draft') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id === 999) return send({ code: 'P0002' }, 404);
      if (lastRpc.p_paket_id === 4) return send({ code: '55000' }, 400);
      if (lastRpc.p_patch.nomor_kontrak === 'DUPLICATE') return send({ code: '23505' }, 409);
      return send({ paket_id: lastRpc.p_paket_id, status: 'DRAFT', created_by: 3, ...lastRpc.p_patch });
    }
    if (url.pathname === '/rest/v1/rpc/buat_paket_draft_dengan_scope') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      lastRpc = JSON.parse(raw);
      if (lastRpc.p_nomor_kontrak === 'DUPLICATE') return send({ code: '23505' }, 409);
      return send({ paket_id: 1, nama_paket: lastRpc.p_nama_paket, status: 'DRAFT', created_by: 3 });
    }
    const auditRpc = url.pathname.split('/').pop();
    if (url.pathname.startsWith('/rest/v1/rpc/') && ['baca_berita_acara_paket','baca_notifikasi_saya','baca_tahap_paket_saya','baca_progres_tahap_akhir','daftar_upload_sistem','catat_upload_sistem','baca_audit','simpan_audit','putuskan_audit','baca_penerimaan','catat_penerimaan'].includes(auditRpc)) {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (lastRpc.p_paket_id === 999) return send({ code: 'P0002', message: 'Paket tidak ditemukan' }, 404);
      if (lastRpc.p_expected_version === 99) return send({ code: 'PT409', message: 'Audit telah berubah' }, 409);
      if (auditRpc === 'baca_notifikasi_saya') return send([{ paket_id: 3, nama_paket: 'UJIAN', judul: 'Audit tingkat 3 siap dikerjakan', pesan: '', nada: 'action', tautan: '/verification:Audit tingkat 1–3', tenggat: null }]);
      if (auditRpc === 'baca_tahap_paket_saya') return send([{ paket_id: 3, status_paket: 'SELESAI', tahap: 'Selesai', keterangan: 'Penerimaan akhir tercatat' }]);
      return send({ rpc: auditRpc, paket_id: lastRpc.p_paket_id });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/') && url.pathname.split('/').pop()?.includes('koreksi')) {
      let raw = ''; for await (const chunk of req) raw += chunk; lastRpc = JSON.parse(raw);
      if (token === 'missing-correction-rpc') return send({ code: 'PGRST202', message: 'Could not find the function public.baca_senarai_koreksi' }, 404);
      if (lastRpc.p_paket_id === 999) return send({ code: 'P0002', message: 'Paket tidak ditemukan' }, 404);
      if (token === 'foreign-reviewer') {
        return url.pathname.startsWith('/rest/v1/rpc/baca_')
          ? send({ code: 'P0002', message: 'Kasus koreksi tidak ditemukan' }, 404)
          : send({ code: '42501', message: 'Akses tidak dibenarkan' }, 403);
      }
      const role = isDirector ? 'director' : isReviewer ? 'reviewer' : 'provider';
      const findCase = () => {
        const row = correctionRows.find(item => item.koreksi_id === lastRpc.p_koreksi_id && item.paket_id === lastRpc.p_paket_id);
        if (!row) return null;
        return row;
      };
      const versioned = row => {
        // Real RPCs raise PT409: PostgREST retries 40001 (serialization failure) until the client times out.
        if (lastRpc.p_expected_version !== row.versi) { send({ code: 'PT409', message: 'Kasus koreksi telah berubah' }, 409); return true; }
        return null;
      };
      const deny = () => send({ code: '42501', message: 'Akses tidak dibenarkan' }, 403);
      const transition = message => send({ code: '55000', message }, 409);

      if (url.pathname.endsWith('/baca_senarai_koreksi')) {
        return send(correctionRows.filter(row => row.paket_id === lastRpc.p_paket_id).map(correctionReadPayload));
      }
      if (url.pathname.endsWith('/baca_koreksi')) {
        const row = findCase();
        return row ? send(correctionReadPayload(row)) : send({ code: 'P0002', message: 'Kasus koreksi tidak ditemukan' }, 404);
      }
      if (url.pathname.endsWith('/buat_koreksi')) {
        if (role !== 'provider') return deny();
        const row = { koreksi_id: 71 + correctionRows.length, paket_id: lastRpc.p_paket_id, ...lastRpc.p_data, approval: 'Draft', retest: 'Belum Diuji', status: 'Terbuka', verification_surveyor: false, verification_team_leader: false, verification_balai: false, review_note: null, execution_reference: null, retest_reference: null, versi: 0, created_at: '2026-11-02T00:00:00.000Z', updated_at: '2026-11-02T00:00:00.000Z' };
        correctionRows.push(row); return send(row);
      }
      const row = findCase();
      if (!row) return send({ code: 'P0002', message: 'Kasus koreksi tidak ditemukan' }, 404);
      const stale = versioned(row); if (stale) return stale;

      if (url.pathname.endsWith('/ubah_koreksi')) {
        if (role !== 'provider') return deny();
        if (row.status !== 'Terbuka' && !(row.status === 'Verifikasi Ulang' && row.retest === 'Gagal')) return transition('Usulan hanya boleh diubah ketika Terbuka atau selepas ujian ulang Gagal');
        Object.assign(row, lastRpc.p_data, { status: 'Terbuka', approval: 'Draft', retest: 'Belum Diuji', verification_surveyor: false, verification_team_leader: false, verification_balai: false, versi: row.versi + 1 });
        return send(row);
      }
      if (url.pathname.endsWith('/verifikasi_koreksi')) {
        if (lastRpc.p_tahap === 'balai') {
          if (role !== 'reviewer') return deny();
          if (row.status !== 'Menunggu Persetujuan') return transition('Verifikasi Balai hanya tersedia untuk usulan yang telah diajukan');
          if (lastRpc.p_nilai && !row.verification_team_leader) return transition('Ikuti urutan Surveyor, Team Leader, Balai');
          row.verification_balai = lastRpc.p_nilai;
        } else {
          if (role !== 'provider') return deny();
          if (row.status !== 'Terbuka') return transition('Verifikasi usulan hanya tersedia ketika kasus Terbuka');
          if (lastRpc.p_tahap === 'team_leader' && lastRpc.p_nilai && !row.verification_surveyor) return transition('Ikuti urutan Surveyor, Team Leader, Balai');
          if (lastRpc.p_tahap === 'surveyor') {
            row.verification_surveyor = lastRpc.p_nilai;
            if (!lastRpc.p_nilai) { row.verification_team_leader = false; row.verification_balai = false; }
          } else {
            row.verification_team_leader = lastRpc.p_nilai;
            if (!lastRpc.p_nilai) row.verification_balai = false;
          }
        }
        if (!lastRpc.p_nilai && row.status === 'Menunggu Persetujuan') { row.status = 'Terbuka'; row.approval = 'Draft'; }
        row.versi += 1; return send(row);
      }
      if (url.pathname.endsWith('/ajukan_koreksi')) {
        if (role !== 'provider') return deny();
        if (row.status !== 'Terbuka' && !(row.status === 'Verifikasi Ulang' && row.retest === 'Gagal')) return transition('Tindakan hanya boleh diajukan dari kasus Terbuka atau ujian ulang Gagal');
        if (!row.root_cause || !row.field_data_valid || !row.action_type || !row.evidence.trim()) return send({ code: '22023', message: 'Lengkapi usulan' }, 400);
        if (row.field_data_valid === 'Ya' && row.action_type !== 'Koreksi pemrosesan dengan bukti') return send({ code: '22023', message: 'Data lapangan valid hanya boleh dikoreksi melalui pemrosesan berbukti' }, 400);
        if (row.field_data_valid === 'Tidak' && row.action_type === 'Koreksi pemrosesan dengan bukti') return send({ code: '22023', message: 'Data lapangan tidak valid memerlukan tindakan lapangan' }, 400);
        if (row.field_data_valid === 'Ya' && (!row.original_value || row.original_value === 'Belum ada nilai raw tertaut' || !row.proposed_value)) return send({ code: '22023', message: 'Koreksi data memerlukan nilai raw dan usulan' }, 400);
        if (!row.verification_surveyor || !row.verification_team_leader) return transition('Surveyor dan Team Leader mesti memverifikasi bukti');
        if (row.verification_balai) return transition('Verifikasi Balai dilakukan selepas usulan dihantar');
        row.status = 'Menunggu Persetujuan'; row.approval = 'Diajukan'; row.versi += 1; return send(row);
      }
      if (url.pathname.endsWith('/review_koreksi')) {
        if (role !== 'reviewer') return deny();
        if (row.status !== 'Menunggu Persetujuan' || row.approval !== 'Diajukan') return transition('Usulan belum diajukan atau sudah diputuskan');
        if (lastRpc.p_keputusan === 'Disetujui' && !row.verification_balai) return transition('Balai mesti memverifikasi bukti sebelum menyetujui');
        row.review_note = lastRpc.p_catatan;
        if (lastRpc.p_keputusan === 'Disetujui') { row.approval = 'Disetujui'; row.status = 'Disetujui'; }
        else { row.approval = 'Perlu Revisi'; row.status = 'Terbuka'; row.retest = 'Belum Diuji'; row.verification_surveyor = false; row.verification_team_leader = false; row.verification_balai = false; }
        row.versi += 1; return send(row);
      }
      if (url.pathname.endsWith('/laksana_koreksi')) {
        if (role !== 'provider') return deny();
        if (row.status !== 'Disetujui' || row.approval !== 'Disetujui') return transition('Tindakan belum memperoleh persetujuan Pengguna Jasa');
        row.status = 'Dilaksanakan'; row.execution_reference = lastRpc.p_execution_reference; row.versi += 1; return send(row);
      }
      if (url.pathname.endsWith('/uji_ulang_koreksi') || url.pathname.endsWith('/tutup_koreksi')) {
        const required = /^Audit tingkat 1$/i.test(row.blocked_stage) ? 'provider' : /^Audit tingkat 3$/i.test(row.blocked_stage) ? 'director' : 'reviewer';
        if (role !== required) return deny();
        if (url.pathname.endsWith('/uji_ulang_koreksi')) {
          if (!['Dilaksanakan', 'Verifikasi Ulang'].includes(row.status)) return transition('Laksanakan tindakan terlebih dahulu sebelum uji ulang');
          if (!row.execution_reference) return transition('Hasil pelaksanaan belum ditautkan');
          row.status = 'Verifikasi Ulang'; row.retest = lastRpc.p_hasil; row.retest_reference = lastRpc.p_retest_reference; row.versi += 1; return send(row);
        }
        if (row.status !== 'Verifikasi Ulang' || row.retest !== 'Lulus') return transition('Kasus hanya boleh ditutup selepas uji ulang Lulus');
        if (!row.verification_surveyor || !row.verification_team_leader || !row.verification_balai) return transition('Verifikasi Surveyor, Team Leader dan Balai belum lengkap');
        if (!row.evidence.trim() || !row.execution_reference || !row.retest_reference) return transition('Bukti atau rujukan belum lengkap');
        if (row.field_data_valid === 'Ya' && (!row.linked_record_id || !row.original_value || !row.proposed_value)) return transition('Referensi raw tidak lengkap');
        row.status = 'Ditutup'; row.versi += 1; return send(row);
      }
      return send({ code: 'P0002' }, 404);
    }
    send({}, 404);
  });
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
  const probe = http.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  base = `http://127.0.0.1:${port}/api`;
  child = spawn(process.execPath, ['dist/index.mjs'], { env: { ...process.env, PORT: String(port), SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`, SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key', ADMIN_ROLE_MANAGEMENT_ENABLED: 'false', ADMIN_ROLE_READS_ENABLED: 'true', CORRECTION_PRODUCTION_RPCS: 'true', AUDIT_ACCEPTANCE_RPCS: 'true', STAGE3B_PRODUCTION_RPCS: 'true', DAILY_EQUIPMENT_CHECK_RPCS: 'true', STAGE1_R28_ASSIGNMENT_RPC: 'true', STAGE1_R28_REVIEW_RPC: 'true', STAGE2_R28_PRODUKSI_RPC: 'true', STAGE3A_R28_HARIAN_RPC: 'true', STAGE3B_R28_VERVAL_RPC: 'true', STAGE4_R28_PENYERAHAN_RPC: 'true', STAGE5_R28_AUDIT_RPC: 'true', KOREKSI_R28_RPC: 'true', STAGE6_R28_PENERIMAAN_RPC: 'true', IMPOR_CSV_R28_RPC: 'true', BUKTI_BA_R28_RPC: 'true', STAGE6_R28_FORMULIR_RPC: 'true', RIWAYAT_LAMPIRAN_R28_RPC: 'true', JATUH_TEMPO_R28_RPC: 'true', CATATAN_KONTEKS_RPC: 'true', ADMIN_MASTER_READ_RPC: 'true', ADMIN_SECURITY_READ_RPC: 'true', LAMPIRAN_R28_RPC: 'true', BA_R28_RPC: 'true', NOTIFIKASI_R28_RPC: 'true', VOLUME_READ_RPC: 'true', COMPLIANCE_RPC: 'true', SCHEDULE_RPC: 'true', STAGE1_PIC_CONFIRMATION_ENABLED: 'true', STAGE1_PIC_CONFIRMATION_APPROVED: 'true', STAGE1_PIC_CONFIRMATION_AUTHORIZATION_INSTALLED: 'true', LOG_LEVEL: 'silent', NODE_ENV: 'production' }, stdio: 'ignore' });
  let ready = false;
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/healthz')).ok) { ready = true; break; } } catch {} await delay(50); }
  assert.ok(ready, 'server starts');
});
after(async () => { child?.kill(); if (mock) await new Promise(resolve => mock.close(resolve)); });
const draft = { nama_paket: ' Paket Ujian ', nomor_kontrak: 'K-001', tahun_anggaran: 2026, balai_id: 1, jenis_survei_ids: [2, 1, 2] };
test('health remains public', async () => assert.equal((await request('/healthz')).status, 200));
test('login required', async () => assert.equal((await request('/me')).status, 401));
test('expired token rejected', async () => assert.equal((await request('/me', 'expired')).status, 401));
test('unlinked and locked profiles rejected', async () => { for (const token of ['unlinked', 'locked']) assert.equal((await request('/me', token)).status, 403); });
test('identity RPC results without assignments or roles are rejected', async () => {
  for (const token of ['unassigned-admin', 'no-assignment', 'no-role']) assert.equal((await request('/me', token)).status, 403);
});
test('own profile and roles returned', async () => { const r = await request('/me', 'provider'); assert.equal(r.status, 200); assert.equal(r.body.data.peran[0].nama, 'penyedia_jasa'); });
test('profile email comes from Supabase Auth, not public.pengguna', async () => {
  const r = await request('/me', 'provider');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.email, 'provider@example.test');
});
test('identity RPC is called with the validated caller token and returns only its role assignment', async () => {
  const before = identityRpcCalls.length;
  // A token not used elsewhere, so the per-token identity cache cannot hide the RPC call.
  const r = await request('/me', 'reviewer-identity-probe');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.peran.map(role => role.nama), ['pic_balai']);
  assert.equal(identityRpcCalls.length, before + 1);
  assert.equal(identityRpcCalls.at(-1), 'reviewer-identity-probe');
  assert.equal((await request('/me', 'pic-qa')).body.data.penugasan[0].scope_balai_id, 101);
});
test('identity retains Admin plus operational roles for server-side workflow denial', async () => {
  const admin = await request('/me', 'admin');
  const adminProvider = await request('/me', 'admin-provider');
  const adminPic = await request('/me', 'admin-pic');
  const provider = await request('/me', 'provider');
  const pic = await request('/me', 'pic-qa');
  assert.deepEqual(admin.body.data.peran.map(role => role.nama), ['admin']);
  assert.deepEqual(adminProvider.body.data.peran.map(role => role.nama), ['admin', 'penyedia_jasa']);
  assert.deepEqual(adminPic.body.data.peran.map(role => role.nama), ['admin', 'pic_balai']);
  assert.deepEqual(provider.body.data.peran.map(role => role.nama), ['penyedia_jasa']);
  assert.deepEqual(pic.body.data.peran.map(role => role.nama), ['pic_balai']);
});
test('Admin and Admin multi-role are denied before workflow RPC or Storage on all mutation route groups', async () => {
  const writes = [
    ['POST', '/paket'], ['PATCH', '/paket/3'],
    ['PATCH', '/paket/3/checklist-persiapan'], ['PATCH', '/paket/3/checklist-persiapan/bukti'],
    ['POST', '/paket/3/pengajuan-persiapan'], ['POST', '/paket/3/pengajuan-persiapan/review'],
    ['PUT', '/paket/3/survey-scope'], ['PATCH', '/paket/3/checklist-kalibrasi'],
    ['POST', '/paket/3/dokumen'], ['POST', '/paket/3/dokumen/51/versi'],
    ['POST', '/penyedia'], ['POST', '/paket/3/tim'], ['POST', '/paket/3/tim/1/alat'],
    ['POST', '/paket/3/kalibrasi-alat'], ['PATCH', '/paket/3/kalibrasi-alat/17'], ['POST', '/paket/3/kalibrasi-r28'], ['PATCH', '/paket/3/kalibrasi-r28/17'], ['PUT', '/paket/3/tahap1-r28/checklist/IRI'], ['PUT', '/paket/3/tahap1-r28/review/IRI'], ['POST', '/paket/3/tahap1-r28/review/IRI/tanggapan'], ['PUT', '/paket/3/tahap2-r28/produksi/IRI'], ['POST', '/paket/3/tahap2-r28/pengajuan'], ['POST', '/paket/3/tahap2-r28/review'], ['PUT', '/paket/3/tahap2-r28/catatan'], ['POST', '/paket/3/tahap3a-r28'], ['PUT', '/paket/3/tahap3a-r28/5'], ['PUT', '/paket/3/tahap3b-r28/jadwal'], ['PUT', '/paket/3/tahap3b-r28/periode/1'], ['PUT', '/paket/3/tahap4-r28'], ['PUT', '/paket/3/tahap5-r28/1'], ['PUT', '/paket/3/koreksi-r28/KOR-1'], ['PUT', '/paket/3/tahap6-r28'], ['POST', '/paket/3/impor-csv-r28'], ['POST', '/paket/3/catatan'], ['PATCH', '/paket/3/catatan/5'], ['POST', '/paket/3/catatan/5/dibaca'], ['POST', '/paket/3/kalibrasi-alat/17/sertifikat'],
    ['POST', '/paket/3/tim/1/personel'], ['POST', '/paket/3/tim/1/personel/2/kualifikasi'],
    ['POST', '/paket/3/tim/1/personel/2/kualifikasi/8/bukti'],
    ['POST', '/paket/3/uji-coba'], ['POST', '/paket/3/uji-coba/41/seksi'],
    ['POST', '/paket/3/uji-coba/41/seksi/51/pengukuran'], ['POST', '/paket/3/uji-coba/41/evaluasi'],
    ['POST', '/paket/3/uji-coba/41/pengajuan'], ['POST', '/paket/3/uji-coba/41/pengajuan/review'],
    ['POST', '/paket/3/sesi-survei'], ['POST', '/paket/3/pemeriksaan-harian-alat'],
    ['POST', '/paket/3/sesi-survei/1/data-segmen'], ['POST', '/paket/3/siklus-verval'],
    ['PUT', '/paket/3/validasi-lrs/1'], ['POST', '/paket/3/validasi-lrs/submit'], ['POST', '/paket/3/validasi-lrs/review'],
    ['POST', '/paket/3/koreksi'], ['PATCH', '/paket/3/koreksi/1'],
    ['POST', '/paket/3/koreksi/1/verifikasi'], ['POST', '/paket/3/koreksi/1/ajukan'],
    ['POST', '/paket/3/koreksi/1/review'], ['POST', '/paket/3/koreksi/1/laksana'],
    ['POST', '/paket/3/koreksi/1/uji-ulang'], ['POST', '/paket/3/koreksi/1/tutup'],
  ];
  for (const token of ['admin', 'admin-provider', 'admin-pic']) {
    for (const [method, path] of writes) {
      const rpcBefore = workflowMutationRpcCalls;
      const storageBefore = storageWriteCalls;
      const result = await request(path, token, {}, method);
      assert.equal(result.status, 403, `${token} ${method} ${path}: ${JSON.stringify(result.body)}`);
      assert.equal(workflowMutationRpcCalls, rpcBefore, `${token} ${method} ${path} must not reach an RPC`);
      assert.equal(storageWriteCalls, storageBefore, `${token} ${method} ${path} must not reach Storage`);
    }
  }
});
test('Admin read-only guard never blocks GET requests on routers mounted after a write-guarded router', async () => {
  const reads = ['/jenis-survei', '/penyedia', '/jenis-dokumen', '/paket-tahap', '/paket/3/dokumen', '/paket/3/koreksi',
    '/paket/3/berita-acara', '/review-queue'];
  for (const path of reads) {
    const result = await request(path, 'admin');
    assert.notEqual(result.body?.error ?? result.body?.message, 'Admin hanya boleh membaca workflow', `admin GET ${path}: ${JSON.stringify(result.body)}`);
  }
});
test('Admin-only listing uses authenticated read-only RPC and bounded pagination', async () => {
  const identity = await request('/me', 'admin');
  assert.equal(identity.status, 200);
  assert.equal(identity.body.data.peran[0].nama, 'admin');
  const result = await request('/admin/users?page=1&page_size=25&q=admin', 'admin');
  assert.equal(result.status, 200);
  assert.equal(result.body.data[0].username, 'admin');
  assert.deepEqual(lastRpc, { p_page: 1, p_page_size: 25, p_username_search: 'admin' });
  assert.equal(JSON.stringify(result.body).includes('provider@example.test'), false);
  assert.equal((await request('/admin/users?page=1000001', 'admin')).status, 400);
  assert.equal((await request('/admin/users?page=0', 'admin')).status, 400);
  assert.equal((await request('/admin/users?page_size=101', 'admin')).status, 400);
  assert.equal((await request('/admin/users?q=' + 'x'.repeat(101), 'admin')).status, 400);
});
test('missing admin listing RPC reports a setup gap without attempting a fallback table scan', async () => {
  const result = await request('/admin/users', 'admin-no-list-rpc');
  assert.equal(result.status, 503);
  assert.match(result.body.error, /admin_daftar_pengguna belum tersedia/);
});
test('Penyedia and PIC cannot access Admin user listing', async () => {
  assert.equal((await request('/admin/users', 'provider')).status, 403);
  assert.equal((await request('/admin/users', 'reviewer')).status, 403);
  const pic = await request('/me', 'pic-qa');
  assert.equal(pic.status, 200);
  assert.equal(pic.body.data.peran[0].nama, 'pic_balai');
  assert.deepEqual(pic.body.data.penugasan[0], { peran_id: 1, scope_balai_id: 101, scope_paket_id: null });
  assert.equal((await request('/admin/users', 'pic-qa')).status, 403);
});
test('test-only read gate permits authenticated catalog and assignment-list reads only', async () => {
  const beforeWrites = adminRoleMutationRpcCalls;
  const catalog = await request('/admin/roles', 'admin');
  assert.equal(catalog.status, 200);
  assert.deepEqual(catalog.body.data, [{ peran_id: 1, nama_peran: 'pic_balai' }]);
  assert.deepEqual(lastRpc, {});
  const assignments = await request('/admin/users/12/roles', 'admin');
  assert.equal(assignments.status, 200);
  assert.deepEqual(lastRpc, { p_pengguna_id: 12 });
  assert.equal(assignments.body.data[0].mutation_version, '3');
  assert.equal((await request('/admin/roles', 'provider')).status, 403);
  assert.equal((await request('/admin/users/12/roles', 'provider')).status, 403);
  assert.equal(adminRoleMutationRpcCalls, beforeWrites);
});
test('shared write flag remains off and mutations make no role RPC calls', async () => {
  const before = adminRoleRpcCalls;
  for (const [path, method, body, extra] of [
    ['/admin/users/12/roles', 'POST', { scope_balai_id: 1, scope_paket_id: null }],
    ['/admin/users/12/roles/7', 'PATCH', { scope_balai_id: 1, scope_paket_id: null }, { 'If-Match': '"1"' }],
    ['/admin/users/12/roles/7', 'DELETE', undefined, { 'If-Match': '"1"' }],
  ]) {
    const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer admin', ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal((await response.json()).code, 'ADMIN_ROLE_MANAGEMENT_DISABLED');
  }
  assert.equal(adminRoleRpcCalls, before);
  assert.equal(adminRoleMutationRpcCalls, 0);
});
test('anonymous, locked Admin, missing Admin assignment, and client role spoofing are denied', async () => {
  assert.equal((await request('/admin/users')).status, 401);
  assert.equal((await request('/admin/users', 'locked-admin')).status, 403);
  assert.equal((await request('/admin/users', 'unassigned-admin')).status, 403);
  assert.equal((await request('/admin/users?role=admin&user_id=5', 'provider')).status, 403);
  const adminCannotImpersonateAnotherRole = await request('/admin/users?role=pic_balai&user_id=3', 'admin');
  assert.equal(adminCannotImpersonateAnotherRole.status, 200);
});
test('Admin account security is read through the Admin-only RPC', async () => {
  const result = await request('/admin/keamanan-akun', 'admin');
  assert.equal(result.status, 200);
  assert.equal(result.body.data.akun[0].gagal_login, null);
  assert.equal((await request('/admin/keamanan-akun', 'pic')).status, 403);
  assert.equal((await request('/admin/keamanan-akun')).status, 401);
});
test('Admin Data Master is read through the Admin-only RPC', async () => {
  const result = await request('/admin/data-master', 'admin');
  assert.equal(result.status, 200);
  assert.equal(result.body.data.balai[0].nama, 'Balai A');
  assert.equal((await request('/admin/data-master', 'provider')).status, 403);
  assert.equal((await request('/admin/data-master')).status, 401);
});
test('Admin audit listing calls the safe RPC with caller session and whitelists response fields', async () => {
  const result = await request('/admin/audit-trail?page=1&page_size=25&q=UPDATE', 'admin');
  assert.equal(result.status, 200);
  assert.deepEqual(lastRpc, { p_page: 1, p_page_size: 25, p_search: 'UPDATE' });
  assert.deepEqual(result.body.data, [{ trail_id: '9007199254740993', waktu: '2026-11-13T09:30:00', pengguna_id: 7, tabel: 'paket_kontrak', aksi: 'UPDATE_DRAFT', ringkasan: 'Aksi UPDATE_DRAFT pada paket_kontrak', username: 'pic.balai' }]);
  assert.equal(JSON.stringify(result.body).includes('sensitive-id'), false);
  assert.equal(JSON.stringify(result.body).includes('never-return'), false);
  assert.equal((await request('/admin/audit-trail', 'admin')).status, 200);
  assert.deepEqual(lastRpc, { p_page: 1, p_page_size: 25, p_search: null });
  const empty = await request('/admin/audit-trail?q=NO_MATCH', 'admin');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.data, []);
  const failure = await request('/admin/audit-trail?q=RPC_ERROR', 'admin');
  assert.equal(failure.status, 502);
  assert.equal(JSON.stringify(failure.body).includes('sensitive database detail'), false);
  assert.equal((await request('/admin/audit-trail?q=RPC_401', 'admin')).status, 401);
  assert.equal((await request('/admin/audit-trail?page=0', 'admin')).status, 400);
  assert.equal((await request('/admin/audit-trail?page_size=101', 'admin')).status, 400);
  assert.equal((await request('/admin/audit-trail?q=' + 'x'.repeat(101), 'admin')).status, 400);
  assert.equal((await request('/admin/audit-trail?q=' + 'x'.repeat(101), 'provider')).status, 403);
  assert.equal((await request('/admin/audit-trail', 'pic-qa')).status, 403);
  assert.equal((await request('/admin/audit-trail', 'reviewer')).status, 403);
  assert.equal((await request('/admin/audit-trail')).status, 401);
});
test('catalog roles that are not assigned cannot authorize provider-only actions', async () => {
  const body = { nama_paket: 'Paket Ujian', nomor_kontrak: 'K-1', tahun_anggaran: 2026, balai_id: 1 };
  const r = await request('/paket', 'reviewer', body);
  assert.equal(r.status, 403);
});
test('Balai list includes the office point for the Direktorat map', async () => {
  const result = await request('/balai', 'provider');
  assert.equal(result.status, 200);
  assert.deepEqual(lastBalaiSelect.split(',').sort(), ['aktif', 'balai_id', 'kode', 'lat', 'lon', 'nama']);
  assert.equal(result.body.data[0].lat, -6.2);
});
test('Balai and package list available', async () => { assert.equal((await request('/balai', 'provider')).status, 200); assert.equal((await request('/paket', 'provider')).status, 200); });
test('invalid pagination rejected', async () => assert.equal((await request('/paket?page=-1', 'provider')).status, 400));
test('PIC cannot create', async () => assert.equal((await request('/paket', 'reviewer', draft)).status, 403));
test('status and creator spoofing rejected', async () => { for (const fields of [{ status: 'DISETUJUI' }, { created_by: 1 }, { nama_paket: ' ' }]) assert.equal((await request('/paket', 'provider', { ...draft, ...fields })).status, 400); });
test('valid draft uses caller token and validated fields', async () => { const r = await request('/paket', 'provider', draft); assert.equal(r.status, 201); assert.equal(r.body.data.status, 'DRAFT'); assert.deepEqual(lastRpc, { p_nama_paket: 'Paket Ujian', p_nomor_kontrak: 'K-001', p_tahun_anggaran: 2026, p_balai_id: 1, p_jenis_survei_ids: [1, 2] }); });
test('duplicate contract maps to 409', async () => assert.equal((await request('/paket', 'provider', { ...draft, nomor_kontrak: 'DUPLICATE' })).status, 409));

test('detail endpoint reads one package', async () => { const r = await request('/paket/3', 'provider'); assert.equal(r.status, 200); assert.equal(r.body.data.paket_id, 3); });
test('missing or invisible detail returns 404', async () => assert.equal((await request('/paket/999', 'provider')).status, 404));
test('invalid package identifiers rejected', async () => { for (const id of ['0', '-1', '3abc', '2147483648']) { assert.equal((await request('/paket/' + id, 'provider')).status, 400); assert.equal((await request('/paket/' + id, 'provider', { nama_ppk: 'PPK' }, 'PATCH')).status, 400); } });
test('PIC cannot edit draft', async () => assert.equal((await request('/paket/3', 'reviewer', { nama_ppk: 'PPK' }, 'PATCH')).status, 403));
test('empty and protected fields rejected on edit', async () => { for (const body of [{}, { status: 'DISETUJUI' }, { created_by: 1 }, { balai_id: 2 }, { nama_paket: null }, { tahun_anggaran: 2026.5 }]) assert.equal((await request('/paket/3', 'provider', body, 'PATCH')).status, 400); });
test('invalid calendar dates rejected', async () => { for (const value of ['2026-02-30', '2026-02-29', '2026-13-01', '17/10/2026', '0000-01-01']) assert.equal((await request('/paket/3', 'provider', { tgl_spmk: value }, 'PATCH')).status, 400); });
test('valid edit forwards only supplied fields', async () => { const r = await request('/paket/3', 'provider', { nama_ppk: ' PPK Ujian ', tgl_spmk: '2026-10-17' }, 'PATCH'); assert.equal(r.status, 200); assert.equal(r.body.data.nama_ppk, 'PPK Ujian'); assert.deepEqual(lastRpc, { p_paket_id: 3, p_patch: { nama_ppk: 'PPK Ujian', tgl_spmk: '2026-10-17' } }); });
test('optional fields can be cleared', async () => { const r = await request('/paket/3', 'provider', { nama_ppk: '', tgl_spmk: null }, 'PATCH'); assert.equal(r.status, 200); assert.equal(lastRpc.p_patch.nama_ppk, null); assert.equal(lastRpc.p_patch.tgl_spmk, null); });
test('non-draft and duplicate edit return 409', async () => { assert.equal((await request('/paket/4', 'provider', { nama_ppk: 'PPK' }, 'PATCH')).status, 409); assert.equal((await request('/paket/3', 'provider', { nomor_kontrak: 'DUPLICATE' }, 'PATCH')).status, 409); });
test('missing edit target returns 404', async () => assert.equal((await request('/paket/999', 'provider', { nama_ppk: 'PPK' }, 'PATCH')).status, 404));

test('only admin or PIC scoped to the Balai can create a road master', async () => {
  const body = { nomor_ruas: 'TEST-QA-P9-001', nama_ruas: 'SIMULASI TEST/QA PAKET #9' };
  assert.equal((await request('/balai/1/ruas-jalan', 'provider', body)).status, 403);
  assert.equal((await request('/balai/1/ruas-jalan', 'reviewer', body)).status, 403);
  const created = await request('/balai/1/ruas-jalan', 'balai1-reviewer', body);
  assert.equal(created.status, 201);
  assert.deepEqual(lastRpc, { p_balai_id: 1, p_nomor_ruas: body.nomor_ruas, p_nama_ruas: body.nama_ruas });
  assert.equal(created.body.data.balai_id, 1);
});

test('road master requires valid names and an active existing Balai', async () => {
  assert.equal((await request('/balai/1/ruas-jalan', 'balai1-reviewer', { nomor_ruas: 'R-1', nama_ruas: ' ' })).status, 400);
  assert.equal((await request('/balai/1/ruas-jalan', 'balai1-reviewer', { nomor_ruas: 'R-1' })).status, 400);
  assert.equal((await request('/balai/999/ruas-jalan', 'balai999-reviewer', { nomor_ruas: 'R-999', nama_ruas: 'Road' })).status, 400);
});

test('duplicate road number maps to conflict and package-scoped read returns the saved row', async () => {
  const body = { nomor_ruas: 'TEST-QA-P9-001', nama_ruas: 'SIMULASI TEST/QA PAKET #9' };
  assert.equal((await request('/balai/1/ruas-jalan', 'balai1-reviewer', body)).status, 409);
  const listed = await request('/paket/3/ruas-jalan', 'balai1-reviewer');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.data.length, 1);
  assert.equal(listed.body.data[0].nomor_ruas, body.nomor_ruas);
});

const checklistPath = '/paket/3/checklist-persiapan';
const checklistBody = { expected_version: 0, jawaban: [{ item_id: 1, jawaban: 'Ya', keterangan: ' Catatan ujian ' }] };
test('checklist requires login', async () => assert.equal((await request(checklistPath)).status, 401));
test('checklist GET returns unsaved items without creating', async () => { const r = await request(checklistPath, 'provider'); assert.equal(r.status, 200); assert.equal(r.body.data.items.length, 25); assert.equal(r.body.data.pengisian.pengisian_id, null); assert.equal(r.body.data.pengisian.versi, 0); assert.equal(r.body.data.ringkasan.syarat_submit_aktif, false); });
test('PIC may read authorized checklist', async () => assert.equal((await request(checklistPath, 'reviewer')).status, 200));
test('invisible checklist returns 404', async () => assert.equal((await request('/paket/999/checklist-persiapan', 'reviewer')).status, 404));
test('PIC cannot save checklist', async () => assert.equal((await request(checklistPath, 'reviewer', checklistBody, 'PATCH')).status, 403));
test('checklist rejects protected and missing fields', async () => { for (const body of [{ ...checklistBody, status: 'DISETUJUI' }, { ...checklistBody, template_id: 1 }, { jawaban: checklistBody.jawaban }, { expected_version: -1, jawaban: checklistBody.jawaban }, { expected_version: 0, jawaban: [] }]) assert.equal((await request(checklistPath, 'provider', body, 'PATCH')).status, 400); });
test('checklist rejects invalid answers and duplicate IDs', async () => { for (const rows of [[{ item_id: 1, jawaban: 'N/A' }], [{ item_id: 1, jawaban: true }], [{ item_id: 1 }], [{ item_id: 0, jawaban: 'Ya' }], [{ item_id: 1, jawaban: 'Ya', bukti_dokumen_id: 1 }], [{ item_id: 1, jawaban: 'Ya', keterangan: 'x'.repeat(2001) }], [{ item_id: 1, jawaban: 'Ya' }, { item_id: 1, jawaban: 'Tidak' }]]) assert.equal((await request(checklistPath, 'provider', { expected_version: 0, jawaban: rows }, 'PATCH')).status, 400); });
test('checklist save sends only validated payload and version', async () => { const r = await request(checklistPath, 'provider', checklistBody, 'PATCH'); assert.equal(r.status, 200); assert.equal(r.body.data.pengisian.versi, 1); assert.deepEqual(lastRpc, { p_paket_id: 3, p_expected_version: 0, p_jawaban: [{ item_id: 1, jawaban: 'Ya', keterangan: 'Catatan ujian' }] }); });
test('checklist answer can be cleared with null', async () => { const r = await request(checklistPath, 'provider', { expected_version: 1, jawaban: [{ item_id: 1, jawaban: null }] }, 'PATCH'); assert.equal(r.status, 200); assert.equal(lastRpc.p_jawaban[0].jawaban, null); assert.equal('keterangan' in lastRpc.p_jawaban[0], false); });
test('checklist forwards Tidak Ada and Tidak Berlaku with their reason', async () => { for (const jawaban of ['Tidak', 'Tidak Ada', 'Tidak Berlaku']) { const r = await request(checklistPath, 'provider', { expected_version: 0, jawaban: [{ item_id: 1, jawaban, keterangan: 'Alasan ujian' }] }, 'PATCH'); assert.equal(r.status, 200); assert.deepEqual(lastRpc.p_jawaban, [{ item_id: 1, jawaban, keterangan: 'Alasan ujian' }]); } });
test('stale checklist version returns 409', async () => assert.equal((await request(checklistPath, 'provider', { ...checklistBody, expected_version: 42 }, 'PATCH')).status, 409));
test('submitted checklist returns 409', async () => assert.equal((await request('/paket/4/checklist-persiapan', 'provider', checklistBody, 'PATCH')).status, 409));
test('foreign template item rejected by database response', async () => assert.equal((await request(checklistPath, 'provider', { expected_version: 0, jawaban: [{ item_id: 999, jawaban: 'Ya' }] }, 'PATCH')).status, 400));

const baRows = new Map(); const notifDibaca = new Map(); let notifSettings = null;
const lampiranRows = new Map();
const formulirRows = new Map();
let lampiranTautan = [];
const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n');
function uploadForm({ file = pdfBytes, filename = 'ujian.pdf', type = 'application/pdf', judul = 'Laporan Ujian', extra = false, includeFile = true, double = false } = {}) {
  const form = new FormData(); form.set('judul', judul); form.set('jenis_dokumen', 'LAPORAN_PENDAHULUAN');
  if (includeFile) form.append('file', new Blob([file], { type }), filename);
  if (double) form.append('file', new Blob([file], { type }), 'kedua.pdf');
  if (extra) form.set('status', 'DISETUJUI');
  return form;
}
async function uploadDocument(form = uploadForm(), token = 'provider') {
  const r = await fetch(base + '/paket/3/dokumen', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  return { status: r.status, body: await r.json() };
}
test('document types can be listed', async () => assert.equal((await request('/jenis-dokumen', 'provider')).status, 200));
test('document list respects invisible package', async () => assert.equal((await request('/paket/3/dokumen', 'foreign-reviewer')).status, 404));
test('PIC cannot upload documents', async () => assert.equal((await uploadDocument(uploadForm(), 'reviewer')).status, 403));
test('upload requires a file', async () => assert.equal((await uploadDocument(uploadForm({ includeFile: false }))).status, 400));
test('upload rejects wrong extension, MIME and PDF contents', async () => { for (const opts of [{ filename: 'ujian.txt' }, { type: 'text/plain' }, { file: Buffer.from('fake PDF content') }]) assert.equal((await uploadDocument(uploadForm(opts))).status, 400); });
test('upload rejects oversized PDF', async () => assert.equal((await uploadDocument(uploadForm({ file: Buffer.alloc(10 * 1024 * 1024 + 1) }))).status, 413));
test('upload rejects extra metadata and multiple files', async () => { assert.equal((await uploadDocument(uploadForm({ extra: true }))).status, 400); assert.equal((await uploadDocument(uploadForm({ double: true }))).status, 400); });
test('missing bucket gives actionable error', async () => { const r = await uploadDocument(uploadForm(), 'no-bucket'); assert.equal(r.status, 503); assert.match(r.body.error, /Bucket/); });
test('valid PDF uploaded and registered with server hash and size', async () => { const r = await uploadDocument(); assert.equal(r.status, 201); assert.equal(r.body.data.dokumen.dokumen_id, 51); assert.match(lastRpc.p_object_path, /^3\/[0-9a-f-]+\.pdf$/); });
test('registered document is listed', async () => { const r = await request('/paket/3/dokumen', 'provider'); assert.equal(r.status, 200); assert.equal(r.body.data[0].dokumen_id, 51); });
test('authorized document download returns exact PDF bytes', async () => { const r = await fetch(base + '/paket/3/dokumen/51/download', { headers: { Authorization: 'Bearer reviewer' } }); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /application\/pdf/); assert.match(r.headers.get('content-disposition'), /attachment/); assert.equal(r.headers.get('cache-control'), 'private, no-store'); assert.deepEqual(Buffer.from(await r.arrayBuffer()), pdfBytes); });
test('foreign PIC cannot download', async () => assert.equal((await request('/paket/3/dokumen/51/download', 'foreign-reviewer')).status, 404));
test('missing document returns 404', async () => assert.equal((await request('/paket/3/dokumen/998/download', 'provider')).status, 404));
test('download integrity mismatch rejected', async () => assert.equal((await request('/paket/3/dokumen/999/download', 'provider')).status, 502));
test('definite registration failure attempts orphan cleanup', async () => { const before = cleanupCalls; const r = await uploadDocument(uploadForm({ judul: 'REJECT' })); assert.equal(r.status, 400); assert.equal(cleanupCalls, before + 1); });
test('uncertain registration failure does not delete possibly registered file', async () => { const before = cleanupCalls; const r = await uploadDocument(uploadForm({ judul: 'UNCERTAIN' })); assert.equal(r.status, 502); assert.equal(cleanupCalls, before); });

const evidencePath = '/paket/3/checklist-persiapan/bukti';
const evidenceBody = { expected_version: 1, item_id: 15, bukti_dokumen_id: 2 };
test('evidence linking requires login', async () => { const r = await fetch(base + evidencePath, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(evidenceBody) }); assert.equal(r.status, 401); });
test('PIC cannot link evidence', async () => assert.equal((await request(evidencePath, 'reviewer', evidenceBody, 'PATCH')).status, 403));
test('evidence validates IDs, required version and protected fields', async () => { for (const body of [{ item_id: 15, bukti_dokumen_id: 2 }, { ...evidenceBody, expected_version: -1 }, { ...evidenceBody, item_id: 0 }, { ...evidenceBody, bukti_dokumen_id: '2' }, { ...evidenceBody, bukti_dokumen_id: 0 }, { ...evidenceBody, status: 'DISETUJUI' }, { ...evidenceBody, jawaban: 'Ya' }]) assert.equal((await request(evidencePath, 'provider', body, 'PATCH')).status, 400); });
test('evidence linked without answering checklist automatically', async () => { const r = await request(evidencePath, 'provider', evidenceBody, 'PATCH'); assert.equal(r.status, 200); assert.equal(r.body.data.items[0].bukti_dokumen_id, 2); assert.equal(r.body.data.items[0].jawaban, null); assert.equal(r.body.data.ringkasan.jumlah_terjawab, 2); assert.deepEqual(lastRpc, { p_paket_id: 3, p_expected_version: 1, p_item_id: 15, p_dokumen_id: 2 }); });
test('evidence unlinked with null', async () => { const r = await request(evidencePath, 'provider', { ...evidenceBody, bukti_dokumen_id: null }, 'PATCH'); assert.equal(r.status, 200); assert.equal(lastRpc.p_dokumen_id, null); });
test('wrong-type or unavailable evidence rejected', async () => { assert.equal((await request(evidencePath, 'provider', { ...evidenceBody, item_id: 23 }, 'PATCH')).status, 400); assert.equal((await request(evidencePath, 'provider', { ...evidenceBody, bukti_dokumen_id: 999 }, 'PATCH')).status, 400); });
test('stale evidence version rejected', async () => assert.equal((await request(evidencePath, 'provider', { ...evidenceBody, expected_version: 42 }, 'PATCH')).status, 409));
test('submitted or missing evidence target rejected', async () => { assert.equal((await request('/paket/4/checklist-persiapan/bukti', 'provider', evidenceBody, 'PATCH')).status, 409); assert.equal((await request('/paket/999/checklist-persiapan/bukti', 'provider', evidenceBody, 'PATCH')).status, 404); });

const summaryPath = '/paket/3/ringkasan-persiapan';
test('preparation summary requires authentication', async () => {
  assert.equal((await request(summaryPath)).status, 401);
  assert.equal((await request(summaryPath, 'expired')).status, 401);
  assert.equal((await request(summaryPath, 'locked')).status, 403);
});
test('summary forwards caller context and returns separate answer, evidence and document counts', async () => {
  const r = await request(summaryPath, 'provider');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.checklist.jumlah_belum_dijawab, 23);
  assert.equal(r.body.data.checklist.jumlah_tidak, 1);
  assert.equal(r.body.data.checklist.jumlah_item_dengan_pautan_bukti, 1);
  assert.equal(r.body.data.dokumen.jumlah_tersedia, 1);
  assert.equal(r.body.data.syarat_submit_aktif, false);
  const response = await fetch(base + summaryPath, { headers: { Authorization: 'Bearer provider' } });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  await response.arrayBuffer();
});
test('authorized PIC can read summary while other Balai and missing package return 404', async () => {
  assert.equal((await request(summaryPath, 'reviewer')).status, 200);
  assert.equal((await request(summaryPath, 'foreign-reviewer')).status, 404);
  assert.equal((await request('/paket/999/ringkasan-persiapan', 'provider')).status, 404);
});
test('summary rejects malformed package identifiers', async () => {
  for (const id of ['0', '-1', '3abc', '2147483648']) assert.equal((await request(`/paket/${id}/ringkasan-persiapan`, 'provider')).status, 400);
});

const versionPath = '/paket/3/dokumen/51/versi';
const revisedPdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Revision 2 >> endobj\n%%EOF\n');
function versionForm(expected = '1', bytes = revisedPdf, extra = {}) {
  const f = new FormData();
  if (expected !== null) f.set('expected_version', expected);
  if (bytes !== null) f.set('file', new Blob([bytes], { type: 'application/pdf' }), 'revisi.pdf');
  for (const [key, value] of Object.entries(extra)) f.set(key, value);
  return f;
}
async function uploadVersion(form = versionForm(), token = 'provider', path = versionPath) {
  const r = await fetch(base + path, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
  return { status: r.status, body: await r.json() };
}
test('version upload requires login and rejects PIC before Storage upload', async () => {
  const n = storageFiles.size;
  assert.equal((await uploadVersion(versionForm(), null)).status, 401);
  assert.equal((await uploadVersion(versionForm(), 'reviewer')).status, 403);
  assert.equal(storageFiles.size, n);
});
test('version upload validates required version, file and forbids title/type changes', async () => {
  for (const v of [null, '0', '-1', '1.5', '1abc', '2147483647']) assert.equal((await uploadVersion(versionForm(v))).status, 400);
  assert.equal((await uploadVersion(versionForm('1', null))).status, 400);
  assert.equal((await uploadVersion(versionForm('1', Buffer.from('not PDF')))).status, 400);
  assert.equal((await uploadVersion(versionForm('1', revisedPdf, { judul: 'Spoof' }))).status, 400);
});
test('version upload rejects missing or foreign document before Storage write', async () => {
  const n = storageFiles.size;
  assert.equal((await uploadVersion(versionForm(), 'provider', '/paket/3/dokumen/998/versi')).status, 404);
  assert.equal((await uploadVersion(versionForm(), 'provider', '/paket/999/dokumen/51/versi')).status, 404);
  assert.equal(storageFiles.size, n);
});
test('version conflict or locked checklist after upload cleans up only new object', async () => {
  for (const token of ['racing-version', 'submitted-version', 'reject-version']) {
    const n = storageFiles.size; const cleanups = cleanupCalls;
    const r = await uploadVersion(versionForm(), token);
    assert.equal(r.status, token === 'reject-version' ? 400 : 409);
    if (token === 'racing-version') assert.match(r.body.error, /Versi dokumen/);
    assert.equal(storageFiles.size, n);
    assert.equal(cleanupCalls, cleanups + 1);
  }
});
test('uncertain version registration failure retains possibly registered object', async () => {
  const cleanups = cleanupCalls;
  assert.equal((await uploadVersion(versionForm(), 'uncertain-version')).status, 502);
  assert.equal(cleanupCalls, cleanups);
});
test('new version retains old file and document identity, active download uses new bytes', async () => {
  const old = registeredDocument.dokumen_versi[0];
  const r = await uploadVersion();
  assert.equal(r.status, 201);
  assert.equal(r.body.data.dokumen.dokumen_id, 51);
  assert.equal(r.body.data.dokumen.versi_aktif, 2);
  assert.equal(r.body.data.dokumen.dokumen_versi.length, 2);
  assert.equal(r.body.data.versi.versi_ke, 2);
  assert.deepEqual(r.body.data.checklist_dikemas_kini, [{ pengisian_id: 2, versi: 3 }]);
  assert.deepEqual(storageFiles.get(old.object_path), pdfBytes);
  const current = await fetch(base + '/paket/3/dokumen/51/download', { headers: { Authorization: 'Bearer reviewer' } });
  assert.equal(current.status, 200);
  assert.deepEqual(Buffer.from(await current.arrayBuffer()), revisedPdf);
  const previous = await fetch(base + '/paket/3/dokumen/51/versi/1/download', { headers: { Authorization: 'Bearer reviewer' } });
  assert.equal(previous.status, 200);
  assert.deepEqual(Buffer.from(await previous.arrayBuffer()), pdfBytes);
});
test('stale expected document version rejected without Storage write', async () => {
  const n = storageFiles.size;
  assert.equal((await uploadVersion()).status, 409);
  assert.equal(storageFiles.size, n);
});
test('historical download enforces scope and version validation', async () => {
  assert.equal((await request('/paket/3/dokumen/51/versi/1/download', 'foreign-reviewer')).status, 404);
  assert.equal((await request('/paket/3/dokumen/51/versi/999/download', 'provider')).status, 404);
  assert.equal((await request('/paket/3/dokumen/51/versi/0/download', 'provider')).status, 400);
});

const documentDetailPath = '/paket/3/dokumen/51';
test('document detail requires authentication and active profile', async () => {
  assert.equal((await request(documentDetailPath)).status, 401);
  assert.equal((await request(documentDetailPath, 'expired')).status, 401);
  assert.equal((await request(documentDetailPath, 'locked')).status, 403);
});
test('document detail returns current metadata and ordered history without changing versions', async () => {
  const r = await request(documentDetailPath, 'provider');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.dokumen.versi_aktif, 2);
  assert.equal(r.body.data.versi_aktif.versi_ke, 2);
  assert.deepEqual(r.body.data.riwayat_versi.map(v => [v.versi_ke,v.aktif]), [[2,true],[1,false]]);
  assert.deepEqual(lastRpc, { p_paket_id: 3, p_dokumen_id: 51, p_page: 1 });
  assert.equal(r.body.data.pagination.total, 2);
  const response = await fetch(base + documentDetailPath, { headers: { Authorization: 'Bearer provider' } });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  await response.arrayBuffer();
});
test('document detail allows scoped PIC and rejects foreign, missing and mismatched IDs', async () => {
  assert.equal((await request(documentDetailPath, 'reviewer')).status, 200);
  assert.equal((await request(documentDetailPath, 'foreign-reviewer')).status, 404);
  assert.equal((await request('/paket/3/dokumen/998', 'provider')).status, 404);
  assert.equal((await request('/paket/999/dokumen/51', 'provider')).status, 404);
});
test('document detail validates page and IDs', async () => {
  for (const query of ['page=0','page=-1','page=1.5','page=1abc','page=','page=1000001','page=1&page=2','page[x]=1']) assert.equal((await request(documentDetailPath+'?'+query,'provider')).status,400);
  for (const path of ['/paket/0/dokumen/51','/paket/3/dokumen/0','/paket/3/dokumen/51abc','/paket/3/dokumen/2147483648']) assert.equal((await request(path,'provider')).status,400);
});
test('document history page beyond end is empty while active version remains available', async () => {
  const r = await request(documentDetailPath+'?page=2','provider');
  assert.equal(r.status,200);
  assert.deepEqual(r.body.data.riwayat_versi,[]);
  assert.equal(r.body.data.versi_aktif.versi_ke,2);
  assert.equal(r.body.data.pagination.total,2);
  assert.equal(lastRpc.p_page,2);
});

const preparationPath = '/paket/3/pengajuan-persiapan';
test('submission state requires login and foreign PIC cannot read it', async () => {
  assert.equal((await request(preparationPath)).status,401);
  assert.equal((await request(preparationPath,'foreign-reviewer')).status,404);
  assert.equal((await request('/paket/999/pengajuan-persiapan','provider')).status,404);
  const r=await request(preparationPath,'provider');
  assert.equal(r.status,200);assert.equal(r.body.data.pengajuan,null);
});
test('submission rejects PIC and spoofed/missing fields', async () => {
  assert.equal((await request(preparationPath,'reviewer',{expected_version:3})).status,403);
  for(const body of [{},{expected_version:-1},{expected_version:'3'},{expected_version:3,status:'DISETUJUI'},{expected_version:3,dokumen_id:51}]) assert.equal((await request(preparationPath,'provider',body)).status,400);
  assert.equal((await request(preparationPath,'provider',{expected_version:2})).status,409);
});
test('provider submits manual review with a server-created evidence snapshot', async () => {
  const r=await request(preparationPath,'provider',{expected_version:3});
  assert.equal(r.status,201);assert.equal(r.body.data.status,'DIAJUKAN');assert.equal(r.body.data.versi,4);
  assert.equal(r.body.data.pengajuan.snapshot.laporan_dokumen_id,51);
  assert.equal(r.body.data.aturan.validasi_kelengkapan_resmi_aktif,false);
  assert.deepEqual(lastRpc,{p_paket_id:3,p_expected_version:3});
  assert.equal((await request(preparationPath,'provider',{expected_version:4})).status,409);
});
test('pending submission locks changes and rejects upload before Storage is touched', async () => {
  assert.equal((await request('/paket/3','provider',{nama_ppk:'Blocked'},'PATCH')).status,409);
  assert.equal((await request(checklistPath,'provider',{expected_version:4,jawaban:[{item_id:1,jawaban:'Ya'}]},'PATCH')).status,409);
  assert.equal((await request(evidencePath,'provider',{expected_version:4,item_id:15,bukti_dokumen_id:null},'PATCH')).status,409);
  const n=storageFiles.size;
  assert.equal((await uploadDocument()).status,409);
  assert.equal((await uploadVersion(versionForm('2'))).status,409);
  assert.equal(storageFiles.size,n);
});
test('review requires scoped PIC, valid decision and a revision note', async () => {
  const path=preparationPath+'/review';
  assert.equal((await request(path,'provider',{expected_version:4,keputusan:'DISETUJUI'})).status,403);
  assert.equal((await request(path,'foreign-reviewer',{expected_version:4,keputusan:'DISETUJUI'})).status,403);
  for(const body of [{expected_version:4,keputusan:'PERLU_REVISI'},{expected_version:4,keputusan:'PERLU_REVISI',catatan:' '},{expected_version:4,keputusan:'DITOLAK'},{expected_version:4,keputusan:'DISETUJUI',pengguna_id:1},{expected_version:4,keputusan:'PERLU_REVISI',catatan:'x'.repeat(2001)}]) assert.equal((await request(path,'reviewer',body)).status,400);
  assert.equal((await request(path,'reviewer',{expected_version:3,keputusan:'DISETUJUI'})).status,409);
});
test('revision keeps frozen snapshot and returns trimmed notes', async () => {
  const before=(await request(preparationPath,'reviewer')).body.data;
  const r=await request(preparationPath+'/review','reviewer',{expected_version:4,keputusan:'PERLU_REVISI',catatan:' Betulkan laporan '});
  assert.equal(r.status,200);assert.equal(r.body.data.status,'PERLU_REVISI');assert.equal(r.body.data.versi,5);
  assert.equal(r.body.data.review.catatan,'Betulkan laporan');
  assert.deepEqual(r.body.data.pengajuan,before.pengajuan);
});
test('resubmission clears current decision, approval binds submitted evidence and prevents another decision', async () => {
  const old=(await request(preparationPath,'provider')).body.data.pengajuan;
  const sent=await request(preparationPath,'provider',{expected_version:5});
  assert.equal(sent.status,201);assert.equal(sent.body.data.versi,6);assert.equal(sent.body.data.review,null);
  assert.notEqual(sent.body.data.pengajuan.pengajuan_id,old.pengajuan_id);
  const approved=await request(preparationPath+'/review','reviewer',{expected_version:6,keputusan:'DISETUJUI'});
  assert.equal(approved.status,200);assert.equal(approved.body.data.status,'DISETUJUI');assert.equal(approved.body.data.versi,7);
  assert.equal(approved.body.data.review.dok_versi_id,sent.body.data.pengajuan.snapshot.laporan_dok_versi_id);
  assert.equal((await request(preparationPath+'/review','reviewer',{expected_version:7,keputusan:'DISETUJUI'})).status,409);
  assert.equal((await request('/paket/3','provider',{nama_ppk:'Still blocked'},'PATCH')).status,409);
});

test('survey catalog and provider registry require login and expose only available metadata', async () => {
  assert.equal((await request('/jenis-survei')).status,401);
  const types=await request('/jenis-survei','provider');assert.equal(types.status,200);assert.equal(types.body.data.length,8);
  assert.deepEqual((await request('/penyedia','provider')).body.data,[]);
});
test('single organisation registration validates fields, role and duplicates', async () => {
  assert.equal((await request('/penyedia','reviewer',{nama:'Org'})).status,403);
  assert.equal((await request('/penyedia','provider',{nama:' ',pengguna_id:3})).status,400);
  const r=await request('/penyedia','provider',{nama:' UJIAN - Organisasi '});assert.equal(r.status,201);assert.equal(r.body.data.nama,'UJIAN - Organisasi');
  assert.deepEqual(lastRpc,{p_nama:'UJIAN - Organisasi'});
  assert.equal((await request('/penyedia','provider',{nama:'Second'})).status,409);
});
const teamBody={penyedia_id:8,jenis_survei_id:1,nama_tim:' Tim IRI Ujian '};
test('team registration enforces provider role, approved preparation and server-bound package', async () => {
  assert.equal((await request('/paket/3/tim','reviewer',teamBody)).status,403);
  assert.equal((await request('/paket/4/tim','provider',teamBody)).status,409);
  assert.equal((await request('/paket/3/tim','provider',{...teamBody,paket_id:99})).status,400);
  assert.equal((await request('/paket/3/tim','provider',{...teamBody,jenis_survei_id:999})).status,400);
  const r=await request('/paket/3/tim','provider',teamBody);assert.equal(r.status,201);assert.equal(r.body.data.tim_id,21);
  assert.deepEqual(lastRpc,{p_paket_id:3,p_penyedia_id:8,p_jenis_survei_id:1,p_nama_tim:'Tim IRI Ujian'});
  assert.equal((await request('/paket/3/tim','provider',teamBody)).status,409);
});
test('team reads enforce package visibility and pagination', async () => {
  assert.equal((await request('/paket/3/tim','reviewer')).status,200);
  assert.equal((await request('/paket/3/tim','foreign-reviewer')).status,404);
  assert.equal((await request('/paket/3/tim?page=-1','provider')).status,400);
  assert.equal((await request('/paket/0/tim','provider')).status,400);
  assert.equal((await request('/paket/3/tim/999/alat','provider')).status,404);
});
const equipmentPath='/paket/3/tim/21/alat';
const equipmentBody={nama_alat:' Alat IRI Ujian ',nomor_seri:'UJIAN-ALAT-001',kondisi:'Belum diperiksa',milik_djbm:false,mulai:'2026-10-18'};
test('equipment registration rejects PIC, spoofed decisions, invalid fields and dates', async () => {
  assert.equal((await request(equipmentPath,'reviewer',equipmentBody)).status,403);
  for(const extra of [{status:'LULUS'},{penyedia_id:8},{jenis_survei_id:1},{mulai:'2026-02-30'},{tahun_perolehan:2026.5},{milik_djbm:'false'},{selesai:'2026-10-01'},{alat_id:7}]) assert.equal((await request(equipmentPath,'provider',{...equipmentBody,...extra})).status,400);
  assert.equal((await request(equipmentPath,'provider',{nama_alat:'Missing serial'})).status,400);
});
test('equipment and assignment created together without claiming calibration success', async () => {
  const r=await request(equipmentPath,'provider',equipmentBody);assert.equal(r.status,201);
  assert.equal(r.body.data.alat.penyedia_id,8);assert.equal(r.body.data.alat.jenis_survei_id,1);
  assert.equal(r.body.data.alat.nama_alat,'Alat IRI Ujian');assert.equal(r.body.data.kalibrasi_belum_dinilai,true);
  assert.equal('status' in r.body.data.alat,false);
  assert.equal((await request(equipmentPath,'provider',equipmentBody)).status,409);
});
test('existing equipment can be assigned to another matching team, duplicate periods rejected', async () => {
  const team=await request('/paket/3/tim','provider',{...teamBody,nama_tim:'Tim IRI Kedua'});const path=`/paket/3/tim/${team.body.data.tim_id}/alat`;
  const r=await request(path,'provider',{alat_id:7});assert.equal(r.status,201);assert.equal(r.body.data.alat.alat_id,7);
  assert.equal((await request(path,'provider',{alat_id:7})).status,409);
  assert.equal((await request(path,'provider',{alat_id:999})).status,400);
});
test('equipment reads respect team and package scopes without exposing another Balai', async () => {
  const r=await request(equipmentPath,'reviewer');assert.equal(r.status,200);assert.equal(r.body.data[0].alat_survei.alat_id,7);
  assert.equal((await request(equipmentPath,'foreign-reviewer')).status,404);
  assert.equal((await request('/paket/999/tim/21/alat','provider')).status,404);
  assert.equal((await request(equipmentPath+'?page=0','provider')).status,400);
});

const r28Path='/paket/3/kalibrasi-r28';
const r28Body={jenis_survei_kode:'RCI',nama_alat:'UJIAN - Odometer',nomor_seri:'SN-1',tahun_perolehan:2024,kondisi:'Baik',jenis:'RELATIF',standar:'Prosedur Bina Marga',tgl_kalibrasi:'2026-10-01',berlaku_sd:'2027-10-01',referensi_sertifikat:null,penanggung_jawab:'UJIAN - Budi',kualifikasi_valid:true,pelatihan_terverifikasi:false};
test('R28 assignment: provider only, strict input, version on edit',async()=>{
 assert.equal((await request(r28Path)).status,401);
 assert.equal((await request(r28Path,'reviewer',r28Body)).status,403);
 for(const extra of [{status:'DISETUJUI'},{jenis:'AUTO'},{tahun_perolehan:'2024'},{tgl_kalibrasi:'2026-02-30'},{berlaku_sd:'2026-09-01'},{kualifikasi_valid:'ya'},{penanggung_jawab:' '}]) assert.equal((await request(r28Path,'provider',{...r28Body,...extra})).status,400,JSON.stringify(extra));
 const created=await request(r28Path,'provider',{...r28Body,nama_alat:' UJIAN - Odometer '});assert.equal(created.status,201);
 assert.equal(lastRpc.p_kalibrasi_id,null);assert.equal(lastRpc.p_expected_version,null);assert.equal(lastRpc.p_data.nama_alat,'UJIAN - Odometer');
 assert.equal((await request(r28Path+'/17','provider',r28Body,'PATCH')).status,400);
 const edited=await request(r28Path+'/17','provider',{...r28Body,expected_version:1},'PATCH');assert.equal(edited.status,200);
 assert.equal(lastRpc.p_kalibrasi_id,17);assert.equal(lastRpc.p_expected_version,1);assert.equal('expected_version' in lastRpc.p_data,false);
 assert.equal((await request(r28Path+'/17','provider',{...r28Body,expected_version:5},'PATCH')).status,409);
});
const t1='/paket/3/tahap1-r28';
test('R28 Tahap 1 review: read, provider checklist, PIC review, provider response',async()=>{
 assert.equal((await request(t1)).status,401);
 const read=await request(t1,'reviewer');assert.equal(read.status,200);assert.equal(lastRpc.rpc,'baca_tahap1_r28');assert.equal(lastRpc.p_paket_id,3);
 const checklist={expected_version:0,jawaban:{'q:1':'Ya'},selesai:true};
 assert.equal((await request(t1+'/checklist/IRI','reviewer',checklist,'PUT')).status,403);
 for(const bad of [{jawaban:{'q:1':1}},{selesai:'ya'},{expected_version:-1},{extra:1}]) assert.equal((await request(t1+'/checklist/IRI','provider',{...checklist,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(t1+'/checklist/iri!','provider',checklist,'PUT')).status,400);
 assert.equal((await request(t1+'/checklist/LALU_LINTAS','provider',checklist,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_checklist_kalibrasi_r28',p_paket_id:3,p_jenis_survei_kode:'LALU_LINTAS',p_expected_version:0,p_jawaban:{'q:1':'Ya'},p_selesai:true});
 const review={subjek:'Hasil kalibrasi',expected_version:0,hasil:'Ada ketidaksesuaian',catatan:' Data kurang ',referensi_bukti:'BA-1',tanda_sumber:'abc123'};
 assert.equal((await request(t1+'/review/IRI','provider',review,'PUT')).status,403);
 for(const bad of [{subjek:'Lain'},{hasil:'OK'},{catatan:' '},{hasil:'Ada ketidaksesuaian',referensi_bukti:''},{tanda_sumber:''}]) assert.equal((await request(t1+'/review/IRI','reviewer',{...review,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(t1+'/review/IRI','reviewer',review,'PUT')).status,200);
 assert.equal(lastRpc.rpc,'simpan_review_kalibrasi_r28');assert.equal(lastRpc.p_catatan,'Data kurang');assert.equal(lastRpc.p_subjek,'Hasil kalibrasi');
 const response={subjek:'Hasil kalibrasi',expected_version:1,catatan:'Sudah dilengkapi',referensi:''};
 assert.equal((await request(t1+'/review/IRI/tanggapan','reviewer',response)).status,403);
 assert.equal((await request(t1+'/review/IRI/tanggapan','provider',{...response,catatan:''})).status,400);
 assert.equal((await request(t1+'/review/IRI/tanggapan','provider',response)).status,200);
 assert.equal(lastRpc.rpc,'tanggapi_review_kalibrasi_r28');assert.equal(lastRpc.p_expected_version,1);
});
const t2='/paket/3/tahap2-r28';
test('R28 Tahap 2 production: read, provider test + submit, PIC decision + note',async()=>{
 assert.equal((await request(t2)).status,401);
 const read=await request(t2,'reviewer');assert.equal(read.status,200);assert.equal(lastRpc.rpc,'baca_produksi_r28');assert.equal(lastRpc.p_paket_id,3);
 const prod={expected_version:0,hasil:{trialKm:2,ratersAgree:true,evidenceReference:'BA-UJI',referenceChecks:{'Benchmark':true}},tanggal_uji:'2026-12-01',kegagalan:{IRI:[{reference:'R-1',methodReview:'Ulang',date:'2026-11-30'}]}};
 assert.equal((await request(t2+'/produksi/IRI','reviewer',prod,'PUT')).status,403);
 for(const bad of [{hasil:{trialKm:[1]}},{hasil:{a:{b:{c:1}}}},{tanggal_uji:'2026-02-30'},{kegagalan:{IRI:[{reference:1}]}},{expected_version:-1},{extra:1}]) assert.equal((await request(t2+'/produksi/IRI','provider',{...prod,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(t2+'/produksi/iri!','provider',prod,'PUT')).status,400);
 assert.equal((await request(t2+'/produksi/LALU_LINTAS','provider',prod,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_produksi_r28',p_paket_id:3,p_jenis_survei_kode:'LALU_LINTAS',p_expected_version:0,p_hasil:prod.hasil,p_tanggal_uji:'2026-12-01',p_kegagalan:prod.kegagalan});
 assert.equal((await request(t2+'/produksi/IRI','provider',{...prod,expected_version:9},'PUT')).status,409);
 assert.equal((await request(t2+'/pengajuan','reviewer',{expected_version:0,catatan:''})).status,403);
 assert.equal((await request(t2+'/pengajuan','provider',{expected_version:0,catatan:' Siap '})).status,200);
 assert.equal(lastRpc.rpc,'ajukan_produksi_r28');assert.equal(lastRpc.p_catatan,'Siap');
 const review={expected_version:1,keputusan:'DISETUJUI',catatan:'',nomor_ba:' BA-02 '};
 assert.equal((await request(t2+'/review','provider',review)).status,403);
 for(const bad of [{nomor_ba:' '},{keputusan:'PERLU_REVISI',catatan:' '},{keputusan:'LULUS'},{expected_version:0}]) assert.equal((await request(t2+'/review','reviewer',{...review,...bad})).status,400,JSON.stringify(bad));
 assert.equal((await request(t2+'/review','reviewer',review)).status,200);
 assert.equal(lastRpc.rpc,'review_produksi_r28');assert.equal(lastRpc.p_nomor_ba,'BA-02');
 assert.equal((await request(t2+'/catatan','provider',{expected_version:2,catatan:'x'},'PUT')).status,403);
 assert.equal((await request(t2+'/catatan','reviewer',{expected_version:2,catatan:' Cek ulang '},'PUT')).status,200);
 assert.equal(lastRpc.rpc,'catat_produksi_r28');assert.equal(lastRpc.p_catatan,'Cek ulang');
});
const t3a='/paket/3/tahap3a-r28';
test('R28 Tahap 3A daily: read, provider create and edit with version',async()=>{
 assert.equal((await request(t3a)).status,401);
 assert.equal((await request(t3a,'reviewer')).status,200);assert.equal(lastRpc.rpc,'baca_harian_r28');
 const body={expected_version:0,jenis_survei_kode:'IRI',ruas_id:7,data:{date:'2026-12-04',time:'08:00',lengthKm:2.5,state:'Tercatat',dailyToolCheck:{GPS:true},technicalData:{iriClass:'Kelas 1'}}};
 assert.equal((await request(t3a,'reviewer',body)).status,403);
 for(const bad of [{ruas_id:'7'},{jenis_survei_kode:'iri'},{expected_version:-1},{data:{a:[1]}},{data:{t:{x:{y:1}}}},{extra:1}]) assert.equal((await request(t3a,'provider',{...body,...bad})).status,400,JSON.stringify(bad));
 const created=await request(t3a,'provider',body);assert.equal(created.status,201);
 assert.deepEqual(lastRpc,{rpc:'simpan_harian_r28',p_paket_id:3,p_sesi_id:null,p_expected_version:0,p_jenis_survei_kode:'IRI',p_ruas_id:7,p_data:body.data});
 assert.equal((await request(t3a+'/abc','provider',{...body,expected_version:1},'PUT')).status,400);
 assert.equal((await request(t3a+'/5','provider',{...body,expected_version:1},'PUT')).status,200);
 assert.equal(lastRpc.p_sesi_id,5);assert.equal(lastRpc.p_expected_version,1);
 assert.equal((await request(t3a+'/5','provider',{...body,expected_version:9},'PUT')).status,409);
});
const t3b='/paket/3/tahap3b-r28';
test('R28 Tahap 3B verval: read, provider schedule, provider/PIC period save with version',async()=>{
 assert.equal((await request(t3b)).status,401);
 assert.equal((await request(t3b,'reviewer')).status,200);assert.equal(lastRpc.rpc,'baca_verval_r28');
 const jadwal={expected_version:0,mulai:'2026-12-01',selesai:'2027-01-31'};
 assert.equal((await request(t3b+'/jadwal','reviewer',jadwal,'PUT')).status,403);
 for(const bad of [{mulai:'1/12/2026'},{expected_version:-1},{extra:1}]) assert.equal((await request(t3b+'/jadwal','provider',{...jadwal,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(t3b+'/jadwal','provider',jadwal,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_jadwal_verval_r28',p_paket_id:3,p_expected_version:0,p_mulai:'2026-12-01',p_selesai:'2027-01-31'});
 const period={expected_version:2,siklus:{periodCompleted:true,checkedProtocols:{a:true}},jawaban:{'IRI:consistency':{q1:'Ya'}}};
 for(const bad of [{jawaban:{'IRI:consistency':{q1:1}}},{siklus:[]},{extra:1}]) assert.equal((await request(t3b+'/periode/1','provider',{...period,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(t3b+'/periode/0','provider',period,'PUT')).status,400);
 assert.equal((await request(t3b+'/periode/2','provider',period,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_verval_r28',p_paket_id:3,p_periode:2,p_expected_version:2,p_siklus:period.siklus,p_jawaban:period.jawaban});
 // Lendutan V&V Internal is kept with the package links by the R28 screen; the submission must carry it.
 const kirim={expected_version:2,siklus:{periodCompleted:true,selectedTypes:['Lendutan']},jawaban:{'Lendutan:consistency':{a:'Ya'}}};
 lampiranTautan=[{lingkup:'3:lendutan-period:internal',data:{values:{x:'periode 1'}}},{lingkup:'3::period-2:lendutan-period:internal',data:{values:{'Data valid':'10',Kesimpulan:'Memenuhi',Rekomendasi:''},history:[]}}];
 assert.equal((await request(t3b+'/periode/2','provider',kirim,'PUT')).status,200);
 assert.deepEqual(lastRpc.p_jawaban,{'Lendutan:consistency':{a:'Ya'},'Lendutan:internal':{'Data valid':'10',Kesimpulan:'Memenuhi'}});
 assert.equal((await request(t3b+'/periode/1','provider',kirim,'PUT')).status,200);
 assert.deepEqual(lastRpc.p_jawaban['Lendutan:internal'],{x:'periode 1'});
 assert.equal((await request(t3b+'/periode/2','provider',{...kirim,siklus:{selectedTypes:['Lendutan']}},'PUT')).status,200);
 assert.deepEqual(lastRpc.p_jawaban,kirim.jawaban,'a draft save is sent as is');
 assert.equal((await request(t3b+'/periode/2','reviewer',kirim,'PUT')).status,200);
 assert.deepEqual(lastRpc.p_jawaban,kirim.jawaban,'the PIC never changes the Penyedia answers');
 lampiranTautan=[];
 assert.equal((await request(t3b+'/periode/2','provider',kirim,'PUT')).status,200);
 assert.deepEqual(lastRpc.p_jawaban,kirim.jawaban,'nothing filled in: the RPC refuses the submission');
 assert.equal((await request(t3b+'/periode/2','reviewer',period,'PUT')).status,200);
 assert.equal((await request(t3b+'/periode/2','provider',{...period,expected_version:9},'PUT')).status,409);
});
const t4='/paket/3/tahap4-r28';
test('R28 Tahap 4 submission: read, provider/PIC save with version',async()=>{
 assert.equal((await request(t4)).status,401);
 assert.equal((await request(t4,'reviewer')).status,200);assert.equal(lastRpc.rpc,'baca_penyerahan_r28');
 const body={expected_version:1,data:{rawFileName:'raw.zip',topologyErrors:0},jawaban:{'IRI:staged':{q:'Ya'}}};
 for(const bad of [{jawaban:{'IRI:staged':{q:1}}},{data:[]},{expected_version:-1},{extra:1}]) assert.equal((await request(t4,'provider',{...body,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(t4,'provider',body,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_penyerahan_r28',p_paket_id:3,p_expected_version:1,p_data:body.data,p_jawaban:body.jawaban});
 assert.equal((await request(t4,'reviewer',body,'PUT')).status,200);
 assert.equal((await request(t4,'provider',{...body,expected_version:9},'PUT')).status,409);
});
const t5='/paket/3/tahap5-r28';
test('R28 Tahap 5 audit: read, provider/PIC save one level with version',async()=>{
 assert.equal((await request(t5)).status,401);
 assert.equal((await request(t5,'reviewer')).status,200);assert.equal(lastRpc.rpc,'baca_audit_r28');
 const body={expected_version:1,data:{level:1,status:'Dalam Review',sampleIds:[],decisionNote:'',baNumber:'',bridgeTrustScore:0},jawaban:{'IRI:audit':{q:'Ya'}}};
 for(const bad of [{jawaban:{'IRI:audit':{q:1}}},{data:[]},{expected_version:-1},{extra:1}]) assert.equal((await request(t5+'/1','provider',{...body,...bad},'PUT')).status,400,JSON.stringify(bad));
 for(const level of ['0','4','x']) assert.equal((await request(t5+'/'+level,'provider',body,'PUT')).status,400,level);
 assert.equal((await request(t5+'/1','provider',body,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_audit_r28',p_paket_id:3,p_tingkat:1,p_expected_version:1,p_data:body.data,p_jawaban:body.jawaban});
 assert.equal((await request(t5+'/2','reviewer',body,'PUT')).status,200);
 // Tingkat 3 is the Direktorat audit; the RPC checks which level each role may write.
 assert.equal((await request(t5+'/3','director',body,'PUT')).status,200);
 assert.equal(lastRpc.p_tingkat,3);
 assert.equal((await request(t5+'/1','provider',{...body,expected_version:9},'PUT')).status,409);
 // R28 keeps decision snapshots with every sample unit: an audit level may exceed the default 100 KB body limit.
 const big={...body,data:{...body.data,history:[{note:'x'.repeat(150000)}]}};
 assert.equal((await request(t5+'/1','provider',big,'PUT')).status,200);
 assert.equal((await request('/paket/3/tahap6-r28','provider',{expected_version:1,data:{x:'x'.repeat(150000)}},'PUT')).status,413);
 // One period / submission carries the source forms of all 8 surveys (about 170 KB); a BA may hold 400 KB.
 const forms=Object.fromEntries(['IRI:consistency','PCI:consistency','RNI:consistency','IRI:internal'].map(k=>[k,Object.fromEntries(Array.from({length:100},(_,i)=>['q'+i,'x'.repeat(500)]))]));
 assert.equal((await request(t3b+'/periode/2','provider',{expected_version:2,siklus:{},jawaban:forms},'PUT')).status,200);
 assert.equal((await request(t4,'provider',{expected_version:1,data:{},jawaban:forms},'PUT')).status,200);
 assert.notEqual((await request('/paket/3/ba','provider',{kunci:'x',data:{isi:'x'.repeat(200000)}},'PUT')).status,413);
 assert.equal((await request(t3b+'/periode/2','provider',{expected_version:2,siklus:{},jawaban:{a:{q:'x'.repeat(600000)}}},'PUT')).status,413);
});
const kr='/paket/3/koreksi-r28';
test('R28 koreksi: read, roles save one case with version',async()=>{
 assert.equal((await request(kr)).status,401);
 assert.equal((await request(kr,'reviewer')).status,200);assert.deepEqual(lastRpc,{rpc:'baca_koreksi_r28',p_paket_id:3});
 const body={expected_version:0,data:{id:'KOR-1',status:'Terbuka'}};
 assert.equal((await request(kr+'/KOR-1','provider',body,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_koreksi_r28',p_paket_id:3,p_kasus_id:'KOR-1',p_expected_version:0,p_data:body.data});
 assert.equal((await request(kr+'/KOR-1','reviewer',body,'PUT')).status,200);
 assert.equal((await request(kr+'/KOR-1','director',body,'PUT')).status,200);
 assert.equal((await request(kr+'/KOR-1','provider',{...body,expected_version:9},'PUT')).status,409);
 assert.equal((await request(kr+'/a%20b','provider',body,'PUT')).status,400);
 for(const bad of [{extra:1},{data:[]},{expected_version:-1}]) assert.equal((await request(kr+'/KOR-1','provider',{...body,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(kr+'/riwayat','director')).status,200);assert.deepEqual(lastRpc,{rpc:'baca_riwayat_koreksi_r28',p_paket_id:3});
 assert.equal((await request('/paket/4/koreksi-r28/riwayat','provider')).status,403);
});
const t6='/paket/3/tahap6-r28';
test('R28 Tahap 6 acceptance: read, provider/PIC save with version',async()=>{
 assert.equal((await request(t6)).status,401);
 assert.equal((await request(t6,'reviewer')).status,200);assert.equal(lastRpc.rpc,'baca_penerimaan_r28');
 const body={expected_version:1,data:{partialReceipts:[],terms:[{id:'T1',complete:false,note:'',progress:50}],semesterTwoRevalidation:false,finalReport:false,finalAcceptance:false}};
 for(const bad of [{data:[]},{expected_version:-1},{extra:1},{jawaban:{}}]) assert.equal((await request(t6,'provider',{...body,...bad},'PUT')).status,400,JSON.stringify(bad));
 assert.equal((await request(t6,'provider',body,'PUT')).status,200);
 assert.deepEqual(lastRpc,{rpc:'simpan_penerimaan_r28',p_paket_id:3,p_expected_version:1,p_data:body.data});
 assert.equal((await request(t6,'reviewer',body,'PUT')).status,200);
 assert.equal((await request(t6,'provider',{...body,expected_version:9},'PUT')).status,409);
});
test('R28 Tahap 6: a partly filled Semester II evidence is completed on read and save (the R28 screens need every field)',async()=>{
 const penuh={calibrationDate:'',calibrationReference:'',validationDate:'',validationReference:'',uploadDate:'',uploadValid:false,objectionsClosed:false,finalReportReference:'LAP-1'};
 penerimaanData={finalReport:true,semesterTwoEvidence:{finalReportReference:'LAP-1'}};
 try { assert.deepEqual((await request(t6,'reviewer')).body.data.data,{finalReport:true,semesterTwoEvidence:penuh}); } finally { penerimaanData=null; }
 assert.equal((await request(t6,'provider',{expected_version:1,data:{semesterTwoEvidence:{finalReportReference:'LAP-1'}}},'PUT')).status,200);
 assert.deepEqual(lastRpc.p_data.semesterTwoEvidence,penuh);
 assert.equal((await request(t6,'provider',{expected_version:1,data:{finalReport:true}},'PUT')).status,200);
 assert.deepEqual(lastRpc.p_data,{finalReport:true});
});
const csv='/paket/3/impor-csv-r28';
test('CSV import: server parses the file, checks first and stores only when every row is valid',async()=>{
 assert.equal((await request(csv)).status,401);
 assert.equal((await request(csv,'reviewer')).status,200);assert.deepEqual(lastRpc,{rpc:'baca_impor_csv_r28',p_paket_id:3});
 const kolom={paket_id:0,balai_id:1,ruas_id:2,jenis_survei_id:3};const isi='paket_id,balai_id,ruas_id,jenis_survei_id\n3,1,5,2\n';
 const body={nama_file:'survei.csv',isi,kolom,simpan:false};
 const check=await request(csv,'provider',body);
 assert.equal(check.status,200);assert.equal(check.body.data.disimpan,false);
 assert.deepEqual(lastRpc,{rpc:'impor_csv_r28',p_paket_id:3,p_nama_file:'survei.csv',p_sha256:createHash('sha256').update(isi).digest('hex'),p_judul:['paket_id','balai_id','ruas_id','jenis_survei_id'],p_kolom:kolom,p_baris:[{baris:2,isi:['3','1','5','2']}],p_simpan:false});
 assert.equal((await request(csv,'provider',{...body,simpan:true})).status,201);
 const refused=await request(csv,'provider',{...body,isi:isi+'4,1,5,2\n',simpan:true});
 assert.equal(refused.status,422);assert.equal(refused.body.data.jumlah_bermasalah,1);assert.equal(refused.body.data.masalah[0].baris,3);
 assert.equal((await request(csv,'reviewer',body)).status,403);
 assert.equal((await request(csv,'director',body)).status,403);
 for(const bad of [{nama_file:'survei.xlsx'},{isi:'a,b'},{isi:'x'},{kolom:{...kolom,ruas_id:0}},{kolom:{...kolom,ruas_id:9}},{kolom:{paket_id:0}},{kolom:{...kolom,lain:4}},{simpan:'ya'},{extra:1}]) assert.equal((await request(csv,'provider',{...body,...bad})).status,400,JSON.stringify(bad));
 const besar=isi+('3,1,5,2,'+'x'.repeat(190)+'\n').repeat(9000);
 assert.equal((await request(csv,'provider',{...body,isi:besar})).status,200,'1.8 MB');
 assert.equal((await request(csv,'provider',{...body,isi:'é'.repeat(1100000)})).status,400,'over 2 MB in UTF-8');
});
const notes='/paket/3/catatan';
test('R28 context notes: read, Direktorat writes, author edits/withdraws, recipient marks read',async()=>{
 assert.equal((await request(notes)).status,401);
 assert.equal((await request(notes,'provider')).status,200);assert.deepEqual(lastRpc,{rpc:'baca_catatan_konteks',p_paket_id:3});
 const body={konteks:'tahap1',subkonteks:'',peran_penerima:'penyedia_jasa',objek:'Bukti kalibrasi',fase:'awal',teks:'Periksa sertifikat'};
 for(const bad of [{konteks:'tahap9'},{fase:'akhir'},{teks:'x'.repeat(2001)},{peran_penerima:'admin'},{extra:1},{objek:'x'.repeat(301)}]) assert.equal((await request(notes,'director',{...body,...bad},'POST')).status,400,JSON.stringify(bad));
 assert.equal((await request(notes,'director',body,'POST')).status,200);
 assert.deepEqual(lastRpc,{rpc:'tulis_catatan_konteks',p_paket_id:3,p_konteks:'tahap1',p_subkonteks:'',p_peran_penerima:'penyedia_jasa',p_objek:'Bukti kalibrasi',p_fase:'awal',p_teks:'Periksa sertifikat'});
 assert.equal((await request(notes,'provider',body,'POST')).status,403);
 assert.equal((await request(notes+'/5','director',{teks:'Ubah'},'PATCH')).status,200);
 assert.deepEqual(lastRpc,{rpc:'ubah_catatan_konteks',p_catatan_id:5,p_teks:'Ubah',p_alasan:null});
 assert.equal((await request(notes+'/5','director',{alasan:'salah paket'},'PATCH')).status,200);
 assert.deepEqual(lastRpc,{rpc:'ubah_catatan_konteks',p_catatan_id:5,p_teks:null,p_alasan:'salah paket'});
 for(const bad of [{},{teks:'a',alasan:'b'}]) assert.equal((await request(notes+'/5','director',bad,'PATCH')).status,400,JSON.stringify(bad));
 assert.equal((await request(notes+'/x','director',{teks:'Ubah'},'PATCH')).status,400);
 assert.equal((await request(notes+'/5/dibaca','provider',{},'POST')).status,200);
 assert.deepEqual(lastRpc,{rpc:'tandai_catatan_konteks_dibaca',p_catatan_id:5});
});
test('R28 notes addressed to me across packages (Notifikasi page)',async()=>{
 assert.equal((await request('/catatan-saya')).status,401);
 const r=await request('/catatan-saya','provider');
 assert.equal(r.status,200);assert.deepEqual(lastRpc,{rpc:'baca_catatan_saya'});
});
const calibrationPath='/paket/3/kalibrasi-alat';
const calibrationBody={alat_id:7,jenis:'RELATIF',standar:' UJIAN - standard sijil ',komponen:'Transduser jarak',tgl_kalibrasi:'2026-10-18',berlaku_sd:null,pelaksana:'UJIAN - pelaksana'};
test('calibration requires login and PIC cannot create or edit',async()=>{
 assert.equal((await request(calibrationPath)).status,401);
 assert.equal((await request(calibrationPath,'reviewer',calibrationBody)).status,403);
 assert.equal((await request(calibrationPath+'/17','reviewer',{expected_version:1,pelaksana:'Edit'},'PATCH')).status,403);
});
test('calibration input rejects result spoofing, invalid dates and identifiers',async()=>{
 for(const extra of [{status:'LULUS'},{paket_id:3},{dokumen_id:2},{jenis:'AUTO'},{tgl_kalibrasi:'2026-02-30'},{berlaku_sd:'2026-10-01'},{alat_id:'7'},{standar:' '}]) assert.equal((await request(calibrationPath,'provider',{...calibrationBody,...extra})).status,400);
 assert.equal((await request('/paket/4/kalibrasi-alat','provider',calibrationBody)).status,409);
 assert.equal((await request(calibrationPath,'provider',{...calibrationBody,alat_id:999})).status,400);
});
test('calibration creates draft with null expiry and no fabricated certificate',async()=>{
 const r=await request(calibrationPath,'provider',calibrationBody);assert.equal(r.status,201);assert.equal(r.body.data.status,'DRAFT');assert.equal(r.body.data.versi,1);assert.equal(r.body.data.berlaku_sd,null);assert.equal(r.body.data.dokumen_id,null);
 assert.equal(lastRpc.p_data.standar,'UJIAN - standard sijil');assert.equal(lastRpc.p_kalibrasi_id,null);
});
test('calibration list/detail enforces package scope and pagination',async()=>{
 assert.equal((await request(calibrationPath,'reviewer')).body.data.length,1);
 assert.deepEqual(lastRpc,{rpc:'baca_kalibrasi_alat_r28',p_paket_id:3,p_page:1},'the list is one RPC read, not a table read through RLS');
 assert.equal((await request(calibrationPath+'/17','reviewer')).status,200);
 assert.equal((await request(calibrationPath,'foreign-reviewer')).status,404);
 assert.equal((await request(calibrationPath+'/17','foreign-reviewer')).status,404);
 assert.equal((await request(calibrationPath+'?page=-1','provider')).status,400);
});
test('calibration edit checks expected version, final dates and protected fields',async()=>{
 const path=calibrationPath+'/17';
 for(const body of [{expected_version:1},{expected_version:1,status:'LULUS'},{expected_version:1,alat_id:8},{expected_version:1,pelaksana:null}])assert.equal((await request(path,'provider',body,'PATCH')).status,400);
 assert.equal((await request(path,'provider',{expected_version:42,pelaksana:'Stale'},'PATCH')).status,409);
 assert.equal((await request(path,'provider',{expected_version:1,berlaku_sd:'2026-10-01'},'PATCH')).status,400);
 const r=await request(path,'provider',{expected_version:1,pelaksana:' UJIAN - pembetulan '},'PATCH');assert.equal(r.status,200);assert.equal(r.body.data.versi,2);assert.equal(r.body.data.pelaksana,'UJIAN - pembetulan');
 assert.equal((await request(path,'provider',{expected_version:2,pelaksana:'UJIAN - pembetulan'},'PATCH')).body.data.versi,2);
});
const certificatePath=calibrationPath+'/17/sertifikat';
function certificateForm(expected='2',filename='sertifikat.pdf',bytes=pdfBytes){const f=new FormData();f.set('expected_version',expected);if(bytes!==null)f.set('file',new Blob([bytes],{type:'application/pdf'}),filename);return f;}
async function uploadCertificate(form=certificateForm(),token='provider'){const r=await fetch(base+certificatePath,{method:'POST',headers:{Authorization:`Bearer ${token}`},body:form});return {status:r.status,body:await r.json()};}
test('certificate upload checks role, record version, file and missing bucket',async()=>{
 assert.equal((await uploadCertificate(certificateForm(),'reviewer')).status,403);
 assert.equal((await uploadCertificate(certificateForm('1'))).status,409);
 assert.equal((await uploadCertificate(certificateForm('2','bad.pdf',Buffer.from('Not PDF')))).status,400);
 assert.equal((await uploadCertificate(certificateForm('2','none.pdf',null))).status,400);
 const missing=await uploadCertificate(certificateForm(),'no-calibration-bucket');assert.equal(missing.status,503);assert.match(missing.body.error,/dokumen-kalibrasi/);
 assert.equal((await request(certificatePath+'/download','provider')).status,404);
});
test('certificate failure and concurrent record change clean up only definitively rejected objects',async()=>{
 for(const [token,name,code] of [['provider','reject.pdf',400],['race-calibration','sertifikat.pdf',409]]){
  const n=storageFiles.size,cleanups=cleanupCalls;const r=await uploadCertificate(certificateForm('2',name),token);assert.equal(r.status,code);assert.equal(storageFiles.size,n);assert.equal(cleanupCalls,cleanups+1);
  if(token==='race-calibration')assert.match(r.body.error,/kalibrasi/);
 }
 const n=cleanupCalls;assert.equal((await uploadCertificate(certificateForm('2','uncertain.pdf'))).status,502);assert.equal(cleanupCalls,n);
});
test('certificate first and replacement uploads retain old versions and keep calibration DRAFT',async()=>{
 const first=await uploadCertificate();assert.equal(first.status,201);assert.equal(first.body.data.kalibrasi.versi,3);assert.equal(first.body.data.kalibrasi.status,'DRAFT');assert.equal(first.body.data.versi.versi_ke,1);
 const oldPath=first.body.data.versi.object_path;
 const second=await uploadCertificate(certificateForm('3','sertifikat-revisi.pdf',revisedPdf));assert.equal(second.status,201);assert.equal(second.body.data.kalibrasi.versi,4);assert.equal(second.body.data.versi.versi_ke,2);assert.equal(second.body.data.dokumen.dokumen_id,first.body.data.dokumen.dokumen_id);
 assert.deepEqual(storageFiles.get(oldPath),pdfBytes);
});
test('certificate active/old downloads verify bytes, scope and integrity',async()=>{
 const current=await fetch(base+certificatePath+'/download',{headers:{Authorization:'Bearer reviewer'}});assert.equal(current.status,200);assert.deepEqual(Buffer.from(await current.arrayBuffer()),revisedPdf);
 const old=await fetch(base+certificatePath+'/versi/1/download',{headers:{Authorization:'Bearer reviewer'}});assert.equal(old.status,200);assert.deepEqual(Buffer.from(await old.arrayBuffer()),pdfBytes);
 assert.equal((await request(certificatePath+'/download','foreign-reviewer')).status,404);
 assert.equal((await request(certificatePath+'/download','bad-cert-hash')).status,502);
 assert.equal((await request(certificatePath+'/versi/99/download','provider')).status,404);
});

const personnelPath='/paket/3/tim/21/personel';
const personPayload={nama:' UJIAN - Operator ',nik_internal:' UJIAN-PERSON-001 ',pendidikan:null,pengalaman_tahun:0,peran:' Operator ',mulai:'2026-10-18',selesai:null};
const qualificationPath=personnelPath+'/91/kualifikasi';
test('personnel and qualifications require login and PIC writes are denied',async()=>{
  for(const path of [personnelPath,qualificationPath])assert.equal((await request(path)).status,401);
  assert.equal((await request(personnelPath,'reviewer',personPayload)).status,403);
  assert.equal((await request(qualificationPath,'reviewer',{jenis:'SKK',nomor:'UJIAN'})).status,403);
});
test('personnel validates input types, dates and rejects privilege/evidence spoofing',async()=>{
  for(const extra of [{penyedia_id:1},{status:'LULUS'},{created_by:9},{alasan_ganti:'fake'},{nama:''},{peran:null},{pengalaman_tahun:-1},{pengalaman_tahun:1.5},{mulai:'2026-02-30'},{mulai:null,selesai:'2026-10-18'},{mulai:'2026-10-19',selesai:'2026-10-18'},{personel_id:91}]) {
    assert.equal((await request(personnelPath,'valid',{...personPayload,...extra})).status,400,JSON.stringify(extra));
  }
  assert.equal((await request(personnelPath,'valid',{})).status,400);
});
test('personnel registration binds provider and team without creating account or approval',async()=>{
  const r=await request(personnelPath,'valid',personPayload);assert.equal(r.status,201);
  assert.equal(r.body.data.personel.nama,'UJIAN - Operator');assert.equal(r.body.data.personel.penyedia_id,8);
  assert.equal(r.body.data.anggota.tim_id,21);assert.equal(r.body.data.anggota.peran,'Operator');assert.equal(r.body.data.kelayakan_belum_dinilai,true);
  assert.equal(r.body.data.personel.auth_user_id,undefined);assert.equal(r.body.data.personel.pendidikan,null);
  assert.equal(lastRpc.p_paket_id,3);assert.equal(lastRpc.p_tim_id,21);assert.equal(lastRpc.p_data.penyedia_id,undefined);
});
test('personnel duplicate IDs and assignment periods return conflict',async()=>{
  assert.equal((await request(personnelPath,'valid',personPayload)).status,409);
  assert.equal((await request(personnelPath,'valid',{personel_id:91,peran:'Operator',mulai:'2026-10-18'})).status,409);
});
test('existing person may join another team without changing biodata',async()=>{
  const r=await request('/paket/3/tim/22/personel','valid',{personel_id:91,peran:'Ketua Tim'});
  assert.equal(r.status,201);assert.equal(r.body.data.personel.personel_id,91);assert.equal(r.body.data.anggota.tim_id,22);
  assert.equal(personnelRows.length,1);
  assert.equal((await request(personnelPath,'valid',{personel_id:999,peran:'Operator'})).status,400);
});
test('personnel writes enforce preparation gate and package/team binding',async()=>{
  assert.equal((await request('/paket/4/tim/21/personel','valid',personPayload)).status,409);
  assert.equal((await request('/paket/999/tim/21/personel','valid',personPayload)).status,404);
  assert.equal((await request('/paket/3/tim/999/personel','valid',personPayload)).status,404);
});
test('personnel reads allow scoped PIC, reject other Balai and paginate',async()=>{
  const r=await request(personnelPath,'reviewer');assert.equal(r.status,200);assert.equal(r.body.data[0].personel.personel_id,91);assert.equal(r.body.page_size,50);
  assert.equal((await request(personnelPath,'foreign-reviewer')).status,404);
  assert.equal((await request('/paket/4/tim/21/personel','valid')).status,404);
  assert.deepEqual((await request(personnelPath+'?page=2','valid')).body.data,[]);
  for(const query of ['?page=0','?page=1.5','?page=1&page=2'])assert.equal((await request(personnelPath+query,'valid')).status,400);
});
test('qualification metadata rejects forged proof, results, malformed type and date',async()=>{
  for(const extra of [{dokumen_id:4},{status:'LULUS'},{personel_id:92},{jenis:'BAD'},{nomor:null},{berlaku_sd:'2026-02-30'},{jenjang:12}])assert.equal((await request(qualificationPath,'valid',{jenis:'SKK',nomor:'UJIAN-SKK-001',...extra})).status,400);
});
test('qualification stores supplied metadata with no invented expiry, proof or acceptance',async()=>{
  const r=await request(qualificationPath,'valid',{jenis:'SKK',nomor:' UJIAN-SKK-001 ',jenjang:null,berlaku_sd:null});assert.equal(r.status,201);
  assert.equal(r.body.data.kualifikasi.nomor,'UJIAN-SKK-001');assert.equal(r.body.data.kualifikasi.dokumen_id,null);assert.equal(r.body.data.kualifikasi.berlaku_sd,null);assert.equal(r.body.data.kelayakan_belum_dinilai,true);
  assert.equal((await request(qualificationPath,'valid',{jenis:'SKK',nomor:'ujian-skk-001'})).status,409);
});
test('qualification writes require person to belong to specified team and package',async()=>{
  assert.equal((await request(personnelPath+'/999/kualifikasi','valid',{jenis:'SKK',nomor:'Unknown person'})).status,404);
  assert.equal((await request('/paket/3/tim/999/personel/91/kualifikasi','valid',{jenis:'SKK',nomor:'Unknown team'})).status,404);
  assert.equal((await request('/paket/4/tim/21/personel/91/kualifikasi','valid',{jenis:'SKK',nomor:'Unapproved package'})).status,409);
});
test('qualification reads enforce membership and scope before returning metadata',async()=>{
  const r=await request(qualificationPath,'reviewer');assert.equal(r.status,200);assert.equal(r.body.data[0].personel_id,91);assert.equal(r.body.kelayakan_belum_dinilai,true);
  assert.equal((await request(qualificationPath,'foreign-reviewer')).status,404);
  assert.equal((await request(personnelPath+'/999/kualifikasi','reviewer')).status,404);
  assert.deepEqual((await request(qualificationPath+'?page=2','valid')).body.data,[]);
  assert.equal((await request(qualificationPath+'?page=0','valid')).status,400);
});
test('personnel routes reject malformed and overflow identifiers',async()=>{
  for(const path of ['/paket/no/tim/21/personel','/paket/3/tim/0/personel','/paket/3/tim/2147483648/personel','/paket/3/tim/21/personel/no/kualifikasi'])assert.equal((await request(path,'valid')).status,400);
});

const qualificationEvidencePath=qualificationPath+'/111/bukti';
function evidenceForm(expected='1',filename='bukti-skk.pdf',bytes=pdfBytes) {return certificateForm(expected,filename,bytes);}
async function uploadEvidence(form=evidenceForm(),token='provider',path=qualificationEvidencePath) {
 const r=await fetch(base+path,{method:'POST',headers:token?{Authorization:`Bearer ${token}`}:{},body:form});return {status:r.status,body:await r.json()};
}
test('qualification evidence requires login and provider role before touching Storage',async()=>{
 assert.equal((await request(qualificationEvidencePath)).status,401);
 assert.equal((await uploadEvidence(evidenceForm(),null)).status,401);
 const n=storageFiles.size;
 assert.equal((await uploadEvidence(evidenceForm(),'reviewer')).status,403);
 assert.equal((await request(qualificationEvidencePath,'locked')).status,403);
 assert.equal(storageFiles.size,n);
});
test('empty qualification evidence detail returns version without inventing a document',async()=>{
 const r=await request(qualificationEvidencePath,'reviewer');assert.equal(r.status,200);assert.equal(r.body.data.kualifikasi.versi,1);
 assert.equal(r.body.data.dokumen,null);assert.deepEqual(r.body.data.riwayat_versi,[]);assert.equal(r.body.data.kelayakan_belum_dinilai,true);
 assert.equal((await request(qualificationEvidencePath+'/download','reviewer')).status,404);
});
test('qualification evidence checks package, team, person and qualification IDs',async()=>{
 for(const path of ['/paket/4/tim/21/personel/91/kualifikasi/111/bukti','/paket/3/tim/999/personel/91/kualifikasi/111/bukti','/paket/3/tim/21/personel/999/kualifikasi/111/bukti',qualificationPath+'/999/bukti'])assert.equal((await request(path,'provider')).status,404);
 for(const path of ['/paket/0/tim/21/personel/91/kualifikasi/111/bukti',qualificationPath+'/no/bukti',qualificationEvidencePath+'/versi/0/download'])assert.equal((await request(path,'provider')).status,path.endsWith('/versi/0/download')?404:400);
 assert.equal((await uploadEvidence(evidenceForm(),'provider',qualificationPath+'/999/bukti')).status,404);
});
test('qualification evidence validates version, PDF contents, limits and protected metadata',async()=>{
 for(const v of ['0','1.5','2147483647','not-number'])assert.equal((await uploadEvidence(evidenceForm(v))).status,400);
 for(const [name,bytes] of [['none.pdf',null],['fake.pdf',Buffer.from('Not PDF')],['file.txt',pdfBytes]])assert.equal((await uploadEvidence(evidenceForm('1',name,bytes))).status,400);
 assert.equal((await uploadEvidence(evidenceForm('1','big.pdf',Buffer.alloc(10*1024*1024+1)))).status,413);
 const f=evidenceForm();f.set('dokumen_id','4');assert.equal((await uploadEvidence(f)).status,400);
});
test('missing qualification bucket has the correct setup error',async()=>{
 const r=await uploadEvidence(evidenceForm(),'no-qualification-bucket');assert.equal(r.status,503);assert.match(r.body.error,/dokumen-kualifikasi/);
});
test('rejected qualification registration and raced gate clean up only the new object',async()=>{
 for(const [token,name,code] of [['provider','reject.pdf',400],['race-qualification','bukti.pdf',409],['closed-qualification','bukti.pdf',409]]){
  const n=storageFiles.size,cleanups=cleanupCalls;const r=await uploadEvidence(evidenceForm('1',name),token);assert.equal(r.status,code);assert.equal(storageFiles.size,n);assert.equal(cleanupCalls,cleanups+1);
 }
});
test('uncertain qualification registration retains object for reconciliation',async()=>{
 const n=cleanupCalls;assert.equal((await uploadEvidence(evidenceForm('1','uncertain.pdf'))).status,502);assert.equal(cleanupCalls,n);
});
test('first qualification evidence upload binds existing qualification and increments its version',async()=>{
 const r=await uploadEvidence();assert.equal(r.status,201);assert.equal(r.body.data.kualifikasi.kualifikasi_id,111);assert.equal(r.body.data.kualifikasi.versi,2);
 assert.equal(r.body.data.versi.versi_ke,1);assert.equal(r.body.data.kualifikasi.dokumen_id,88);assert.equal(r.body.data.kelayakan_belum_dinilai,true);
 assert.equal(r.body.data.kualifikasi.berlaku_sd,null);assert.equal(r.body.data.kualifikasi.status,undefined);
});
test('qualification replacement preserves document identity and old PDF',async()=>{
 const old=qualificationEvidence.dokumen_versi[0].object_path;
 const r=await uploadEvidence(evidenceForm('2','bukti-revisi.pdf',revisedPdf));assert.equal(r.status,201);assert.equal(r.body.data.kualifikasi.versi,3);
 assert.equal(r.body.data.versi.versi_ke,2);assert.equal(r.body.data.dokumen.dokumen_id,88);assert.deepEqual(storageFiles.get(old),pdfBytes);
});
test('qualification evidence history is ordered, paginated and restricted to scoped viewers',async()=>{
 const r=await request(qualificationEvidencePath,'reviewer');assert.equal(r.status,200);assert.equal(r.body.data.versi_aktif.versi_ke,2);
 assert.deepEqual(r.body.data.riwayat_versi.map(v=>v.versi_ke),[2,1]);assert.equal(r.body.data.riwayat_versi[0].object_path,undefined);
 const end=await request(qualificationEvidencePath+'?page=2','reviewer');assert.deepEqual(end.body.data.riwayat_versi,[]);assert.equal(end.body.data.versi_aktif.versi_ke,2);
 assert.equal((await request(qualificationEvidencePath+'?page=0','provider')).status,400);assert.equal((await request(qualificationEvidencePath,'foreign-reviewer')).status,404);
});
test('qualification evidence current and historical downloads return exact bytes',async()=>{
 for(const [path,bytes] of [[qualificationEvidencePath+'/download',revisedPdf],[qualificationEvidencePath+'/versi/1/download',pdfBytes]]) {
  const r=await fetch(base+path,{headers:{Authorization:'Bearer reviewer'}});assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/application\/pdf/);
  assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);
 }
});
test('qualification downloads reject wrong scope, tampered bytes and mismatched evidence',async()=>{
 for(const [token,status] of [['foreign-reviewer',404],['bad-evidence-link',404],['bad-evidence-hash',502],['bad-evidence-bucket',404],['bad-evidence-path',404]])assert.equal((await request(qualificationEvidencePath+'/download',token)).status,status);
 assert.equal((await request(qualificationEvidencePath+'/versi/99/download','provider')).status,404);
 assert.equal((await request(qualificationEvidencePath+'/versi/0/download','provider')).status,400);
});
test('stale qualification evidence upload is rejected before writing Storage',async()=>{
 const n=storageFiles.size;const r=await uploadEvidence(evidenceForm('2'));assert.equal(r.status,409);assert.match(r.body.error,/kualifikasi/);assert.equal(storageFiles.size,n);
 assert.equal(qualificationRows[0].versi,3);
});

const trialPath='/paket/3/uji-coba';
const trialBody={tim_id:21,jenis_survei_id:1,alat_id:7,ruas_id:null,tanggal:'2026-10-28',panjang_km:2.5,percobaan_ke:1};
test('trial routes require login and provider role for writes',async()=>{
 assert.equal((await request(trialPath)).status,401);
 assert.equal((await request(trialPath,'reviewer',trialBody)).status,403);
 assert.equal((await request(trialPath+'/41/seksi','reviewer',{nama_seksi:'S1',sta_awal:0,sta_akhir:100,nilai_referensi:null,kategori_kondisi:null})).status,403);
 assert.equal((await request(trialPath+'/41/seksi/51/pengukuran','reviewer',{ulangan_ke:1,kecepatan_kmh:null,nilai_alat:2.1,beban_kn:null,rater_personel_id:null})).status,403);
});
test('trial create validates protected fields, values and integer limits',async()=>{
 for(const extra of [{status:'LULUS'},{tim_id:'21'},{tim_id:2147483648},{ruas_id:0},{tanggal:'2026-02-30'},{panjang_km:0},{percobaan_ke:1.5}])assert.equal((await request(trialPath,'provider',{...trialBody,...extra})).status,400,JSON.stringify(extra));
 for(const path of ['/paket/0/uji-coba','/paket/2147483648/uji-coba'])assert.equal((await request(path,'provider',trialBody)).status,400);
});
test('provider creates a DRAFT trial using only validated fields',async()=>{
 const r=await request(trialPath,'provider',trialBody);assert.equal(r.status,201);assert.equal(r.body.data.status,'DRAFT');assert.equal(r.body.data.uji_coba_id,41);
 assert.deepEqual(lastRpc,{p_paket_id:3,p_tim_id:21,p_jenis_survei_id:1,p_alat_id:7,p_ruas_id:null,p_tanggal:'2026-10-28',p_panjang_km:2.5,p_percobaan_ke:1});
});
test('trial section validates IDs, ranges and protected fields',async()=>{
 const path=trialPath+'/41/seksi',body={nama_seksi:' Seksi A ',sta_awal:0,sta_akhir:100,nilai_referensi:2.2,kategori_kondisi:null};
 for(const invalid of [{...body,status:'LULUS'},{...body,nama_seksi:' '},{...body,nama_seksi:'x'.repeat(256)},{...body,sta_awal:-1},{...body,sta_akhir:0},{...body,sta_akhir:0}])assert.equal((await request(path,'provider',invalid)).status,400);
 for(const bad of ['/paket/3/uji-coba/0/seksi','/paket/3/uji-coba/2147483648/seksi'])assert.equal((await request(bad,'provider',body)).status,400);
 const r=await request(path,'provider',body);assert.equal(r.status,201);assert.equal(r.body.data.seksi_id,51);assert.equal(lastRpc.p_nama_seksi,'Seksi A');
});
test('trial measurement validates IDs, values and forwards nullable fields',async()=>{
 const path=trialPath+'/41/seksi/51/pengukuran',body={ulangan_ke:1,kecepatan_kmh:null,nilai_alat:2.15,beban_kn:null,rater_personel_id:null};
 for(const invalid of [{...body,status:'LULUS'},{...body,ulangan_ke:0},{...body,kecepatan_kmh:-1},{...body,nilai_alat:'2.15'},{...body,beban_kn:-1},{...body,rater_personel_id:2147483648}])assert.equal((await request(path,'provider',invalid)).status,400);
 for(const bad of ['/paket/3/uji-coba/0/seksi/51/pengukuran','/paket/3/uji-coba/41/seksi/2147483648/pengukuran'])assert.equal((await request(bad,'provider',body)).status,400);
 const r=await request(path,'provider',body);assert.equal(r.status,201);assert.equal(r.body.data.pengukuran_id,61);assert.equal(lastRpc.p_nilai_alat,2.15);assert.equal(lastRpc.p_rater_personel_id,null);
});
test('authorized viewers read trial list and nested detail without cross-scope leakage',async()=>{
 const list=await request(trialPath,'reviewer');assert.equal(list.status,200);assert.equal(list.body.data[0].uji_coba_id,41);
 const detail=await request(trialPath+'/41','reviewer');assert.equal(detail.status,200);assert.equal(detail.body.data.seksi[0].pengukuran[0].pengukuran_id,61);
 assert.equal((await request('/paket/999/uji-coba','reviewer')).status,404);
 assert.equal((await request(trialPath,'foreign-reviewer')).status,404);
 assert.equal((await request(trialPath+'/999','provider')).status,404);
});
test('trial routes reject malformed and overflow path identifiers',async()=>{
 for(const path of ['/paket/no/uji-coba','/paket/3/uji-coba/no','/paket/3/uji-coba/2147483648'])assert.equal((await request(path,'provider')).status,400,path);
});
const surveySessionPath='/paket/3/sesi-survei';
const surveySessionBody={tim_id:21,ruas_id:12,alat_id:7,tanggal:'2026-10-28',jam_mulai:'08:00',jam_selesai:'10:30',operator_id:91,pengemudi_id:null,lajur:'Kiri',arah:'Normal',cuaca:'Cerah',kondisi_permukaan:'Kering',panjang_tercapai_km:2.5,link_video:null};
test('survey session creation requires authentication and provider role',async()=>{
  assert.equal((await request(surveySessionPath,null,surveySessionBody)).status,401);
  assert.equal((await request(surveySessionPath,'reviewer',surveySessionBody)).status,403);
});
test('survey session creation validates payload and path identifiers',async()=>{
  for(const bad of [{...surveySessionBody,status:'SELESAI'},{...surveySessionBody,ruas_id:0},{...surveySessionBody,tanggal:'2026-02-30'},{...surveySessionBody,tanggal:undefined},{...surveySessionBody,jam_mulai:'25:00'},{...surveySessionBody,panjang_tercapai_km:-1},{...surveySessionBody,tim_id:21.5},{...surveySessionBody,operator_id:'91'},{...surveySessionBody,lajur:'x'.repeat(256)}])assert.equal((await request(surveySessionPath,'provider',bad)).status,400);
  assert.equal((await request('/paket/0/sesi-survei','provider',surveySessionBody)).status,400);
});
test('approved trial creates a survey session and read endpoints return it',async()=>{
  const created=await request(surveySessionPath,'provider',surveySessionBody);assert.equal(created.status,201);assert.equal(created.body.data.sesi_id,1);assert.equal(created.body.data.status,null);
  assert.deepEqual(lastRpc,{p_paket_id:3,p_data:surveySessionBody});
  const list=await request(surveySessionPath,'reviewer');assert.equal(list.status,200);assert.equal(list.body.data[0].sesi_id,1);
  const detail=await request(surveySessionPath+'/1','reviewer');assert.equal(detail.status,200);assert.equal(detail.body.data.tim_id,21);
  assert.equal((await request(surveySessionPath+'/999','reviewer')).status,404);
});
test('survey session creation rejects another users package and missing Tahap 2 approval',async()=>{
  assert.equal((await request(surveySessionPath,'foreign-package',surveySessionBody)).status,403);
  assert.equal((await request(surveySessionPath,'unapproved-survey',surveySessionBody)).status,409);
  assert.equal((await request('/paket/999/sesi-survei','provider')).status,404);
});
test('survey session RPC rejects mismatched equipment, team and road relationships',async()=>{
  assert.equal((await request(surveySessionPath,'mismatched-survey-type',surveySessionBody)).status,400);
  assert.equal((await request(surveySessionPath,'provider',{...surveySessionBody,alat_id:8})).status,400);
  assert.equal((await request(surveySessionPath,'provider',{...surveySessionBody,tim_id:22})).status,400);
  assert.equal((await request(surveySessionPath,'provider',{...surveySessionBody,ruas_id:13})).status,400);
});
const surveySegmentPath='/paket/3/sesi-survei/1/data-segmen';
const surveySegmentBody={jenis_survei_id:8,sta_awal:1.5,sta_akhir:2.25,lajur:'Kiri',nilai_utama:42.5,atribut_detail:{sample:'synthetic'},lat:-6.2,lon:106.8};
test('survey segment results validate, create and read using the session-scoped RPC contract',async()=>{
  const created=await request(surveySegmentPath,'provider',surveySegmentBody);
  assert.equal(created.status,201);assert.equal(created.body.data.sesi_id,1);assert.equal(created.body.data.ruas_id,12);
  assert.deepEqual(lastRpc,{p_paket_id:3,p_sesi_id:1,p_data:surveySegmentBody});
  const list=await request(surveySegmentPath,'reviewer');assert.equal(list.status,200);assert.equal(list.body.data[0].data_id,1);
  const detail=await request(`${surveySegmentPath}/1`,'reviewer');assert.equal(detail.status,200);assert.equal(detail.body.data.nilai_utama,42.5);
});
test('survey segment results reject unauthorized, out-of-session and invalid payloads',async()=>{
  assert.equal((await request(surveySegmentPath,null,surveySegmentBody)).status,401);
  assert.equal((await request(surveySegmentPath,'reviewer',surveySegmentBody)).status,403);
  assert.equal((await request('/paket/3/sesi-survei/999/data-segmen','provider',surveySegmentBody)).status,404);
  assert.equal((await request(surveySegmentPath,'foreign-package',surveySegmentBody)).status,403);
  assert.equal((await request(surveySegmentPath,'provider',{...surveySegmentBody,jenis_survei_id:9})).status,400);
  for(const bad of [{...surveySegmentBody,data_id:7},{...surveySegmentBody,status_qc:'LOLOS'},{...surveySegmentBody,versi_aktif:2},{...surveySegmentBody,nilai_utama:'42'},{jenis_survei_id:8}])assert.equal((await request(surveySegmentPath,'provider',bad)).status,400);
  assert.equal((await request(`${surveySegmentPath}/0`,'provider')).status,400);
  assert.equal((await request(`${surveySegmentPath}/999`,'reviewer')).status,404);
});
const dailyEquipmentCheckPath='/paket/3/pemeriksaan-harian-alat';
const dailyEquipmentCheckBody={alat_id:7,tanggal:'2026-10-28',item_pemeriksaan:'GPS',hasil_pemeriksaan:'OK',catatan:'Catatan sintetik TEST/QA'};
test('prototype daily equipment checks require provider for CREATE and allow scoped READ',async()=>{
  assert.equal((await request(dailyEquipmentCheckPath,null)).status,401);
  assert.equal((await request(dailyEquipmentCheckPath,'reviewer',dailyEquipmentCheckBody)).status,403);
  const created=await request(dailyEquipmentCheckPath,'provider',dailyEquipmentCheckBody);
  assert.equal(created.status,201);assert.equal(created.body.data.pencatat_id,3);
  assert.deepEqual(lastRpc,{p_paket_id:3,p_alat_id:7,p_tanggal:'2026-10-28',p_item_pemeriksaan:'GPS',p_hasil_pemeriksaan:'OK',p_catatan:'Catatan sintetik TEST/QA'});
  const list=await request(dailyEquipmentCheckPath+'?page=1','reviewer');
  assert.equal(list.status,200);assert.equal(list.body.data[0].pemeriksaan_id,created.body.data.pemeriksaan_id);
  assert.deepEqual(lastRpc,{p_paket_id:3,p_page:1});
});
test('prototype daily equipment checks reject cross-package access and invalid input',async()=>{
  assert.equal((await request(dailyEquipmentCheckPath,'foreign-package')).status,403);
  assert.equal((await request(dailyEquipmentCheckPath,'foreign-package',dailyEquipmentCheckBody)).status,403);
  assert.equal((await request('/paket/999/pemeriksaan-harian-alat','reviewer')).status,404);
  assert.equal((await request(dailyEquipmentCheckPath+'?page=0','reviewer')).status,400);
  assert.equal((await request('/paket/no/pemeriksaan-harian-alat','reviewer')).status,400);
  for(const bad of [
    {...dailyEquipmentCheckBody,hasil_pemeriksaan:'DISETUJUI'},
    {...dailyEquipmentCheckBody,item_pemeriksaan:'KAMERA'},
    {...dailyEquipmentCheckBody,tanggal:'2026-02-30'},
    {...dailyEquipmentCheckBody,alat_id:0},
    {...dailyEquipmentCheckBody,pencatat_id:999},
    {...dailyEquipmentCheckBody,catatan:'x'.repeat(2001)},
  ]) assert.equal((await request(dailyEquipmentCheckPath,'provider',bad)).status,400);
});
test('prototype daily equipment checks reject duplicate item for tool and date',async()=>{
  const duplicate=await request(dailyEquipmentCheckPath,'provider',dailyEquipmentCheckBody);
  assert.equal(duplicate.status,409);
});
test('trial submission state is readable only within package scope',async()=>{
 const r=await request(trialPath+'/41/pengajuan','reviewer');assert.equal(r.status,200);assert.equal(r.body.data.status,'DRAFT');assert.equal(r.body.data.versi,0);
 assert.equal(r.body.data.aturan.validasi_ambang_otomatis_aktif,false);
 assert.equal((await request(trialPath+'/41/pengajuan','foreign-reviewer')).status,404);
 assert.equal((await request(trialPath+'/999/pengajuan','provider')).status,404);
});
test('trial submission requires provider, exact version and strict body',async()=>{
 const path=trialPath+'/41/pengajuan';
 assert.equal((await request(path,'reviewer',{expected_version:0})).status,403);
 for(const body of [{},{expected_version:-1},{expected_version:2147483647},{expected_version:0,status:'DIAJUKAN'}])assert.equal((await request(path,'provider',body)).status,400);
 assert.equal((await request(path,'provider',{expected_version:9})).status,409);
});
test('provider submits a frozen trial snapshot for manual PIC review',async()=>{
 const r=await request(trialPath+'/41/pengajuan','provider',{expected_version:0});assert.equal(r.status,201);assert.equal(r.body.data.status,'DIAJUKAN');assert.equal(r.body.data.versi,1);
 assert.equal(r.body.data.pengajuan.snapshot.validasi_ambang_otomatis_aktif,false);assert.equal(r.body.data.review,null);
 assert.equal((await request(trialPath+'/41/seksi','provider',{nama_seksi:'Terkunci',sta_awal:100,sta_akhir:200,nilai_referensi:null,kategori_kondisi:null})).status,409);
});
test('trial review requires PIC, a current version and revision note',async()=>{
 const path=trialPath+'/41/pengajuan/review';
 assert.equal((await request(path,'provider',{expected_version:1,keputusan:'DISETUJUI',catatan:''})).status,403);
 for(const body of [{expected_version:1,keputusan:'PERLU_REVISI',catatan:' '},{expected_version:1,keputusan:'DITOLAK',catatan:'x'},{expected_version:1,keputusan:'DISETUJUI',catatan:'',pengguna_id:12},{expected_version:2147483647,keputusan:'DISETUJUI',catatan:''}])assert.equal((await request(path,'reviewer',body)).status,400);
 assert.equal((await request(path,'reviewer',{expected_version:0,keputusan:'DISETUJUI',catatan:''})).status,409);
});
test('revision preserves the submitted attempt and the retry uses a new trial',async()=>{
 const review=await request(trialPath+'/41/pengajuan/review','reviewer',{expected_version:1,keputusan:'PERLU_REVISI',catatan:' Ulang pengukuran '});assert.equal(review.status,200);assert.equal(review.body.data.status,'PERLU_REVISI');assert.equal(review.body.data.versi,2);assert.equal(review.body.data.review.catatan,'Ulang pengukuran');
 assert.equal((await request(trialPath+'/41/pengajuan','provider',{expected_version:2})).status,409);
 const retry=await request(trialPath,'provider',{...trialBody,percobaan_ke:2});assert.equal(retry.status,201);assert.equal(retry.body.data.uji_coba_id,42);assert.equal(retry.body.data.versi,0);
});
test('PIC can approve a complete retry without fabricating automatic threshold results',async()=>{
 await request(trialPath+'/42/seksi','provider',{nama_seksi:'Seksi ulang',sta_awal:0,sta_akhir:100,nilai_referensi:2.2,kategori_kondisi:null});
 await request(trialPath+'/42/seksi/52/pengukuran','provider',{ulangan_ke:1,kecepatan_kmh:40,nilai_alat:2.15,beban_kn:null,rater_personel_id:null});
 const submitted=await request(trialPath+'/42/pengajuan','provider',{expected_version:0});assert.equal(submitted.status,201);
 const approved=await request(trialPath+'/42/pengajuan/review','reviewer',{expected_version:1,keputusan:'DISETUJUI',catatan:''});assert.equal(approved.status,200);assert.equal(approved.body.data.status,'DISETUJUI');assert.equal(approved.body.data.versi,2);assert.equal(approved.body.data.aturan.validasi_ambang_otomatis_aktif,false);
});

const passingIriEvaluation={
 expected_version:0,
 hasil:[
  {kode:'IRI_A',nilai:1.01},
  {kode:'IRI_B',nilai:-0.1},
  {kode:'IRI_R2',nilai:0.97},
  {kode:'IRI_CV',nilai:4.2},
 ],
};
test('trial evaluation preview is scoped and starts empty',async()=>{
 const created=await request(trialPath,'provider',{...trialBody,percobaan_ke:3});assert.equal(created.status,201);assert.equal(created.body.data.uji_coba_id,43);
 const r=await request(trialPath+'/43/evaluasi','reviewer');assert.equal(r.status,200);assert.deepEqual(r.body.data.hasil,[]);assert.equal(r.body.data.lengkap,false);assert.equal(r.body.data.semua_lulus,null);
 assert.equal(r.body.data.aturan.mode,'PRATINJAU_KAK_2026');assert.equal(r.body.data.aturan.status_ambang,'DRAFT');assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);
 assert.equal((await request(trialPath+'/43/evaluasi','foreign-reviewer')).status,404);
});
test('trial evaluation accepts only provider and four unique IRI parameters',async()=>{
 const path=trialPath+'/43/evaluasi';
 assert.equal((await request(path,'reviewer',passingIriEvaluation)).status,403);
 const duplicate={expected_version:0,hasil:[{kode:'IRI_A',nilai:1},{kode:'IRI_A',nilai:1},{kode:'IRI_R2',nilai:.96},{kode:'IRI_CV',nilai:4}]};
 for(const body of [{},{...passingIriEvaluation,status:'LULUS'},{...passingIriEvaluation,expected_version:-1},{...passingIriEvaluation,hasil:passingIriEvaluation.hasil.slice(0,3)},duplicate])assert.equal((await request(path,'provider',body)).status,400);
 assert.equal((await request(path,'provider',{...passingIriEvaluation,expected_version:9})).status,409);
});
test('backend compares IRI values with draft KAK thresholds without auto-approving',async()=>{
 const path=trialPath+'/43/evaluasi';
 const pass=await request(path,'provider',passingIriEvaluation);assert.equal(pass.status,200);assert.equal(pass.body.data.versi,1);assert.equal(pass.body.data.lengkap,true);assert.equal(pass.body.data.semua_lulus,true);
 assert.deepEqual(lastRpc.p_hasil,passingIriEvaluation.hasil);assert.equal(pass.body.data.aturan.boleh_mengunci_pengajuan,false);
 const fail=await request(path,'provider',{expected_version:1,hasil:[{kode:'IRI_A',nilai:1.08},{kode:'IRI_B',nilai:0},{kode:'IRI_R2',nilai:.94},{kode:'IRI_CV',nilai:5.1}]});
 assert.equal(fail.status,200);assert.equal(fail.body.data.versi,2);assert.equal(fail.body.data.semua_lulus,false);assert.deepEqual(fail.body.data.hasil.map(item=>item.lulus),[false,true,false,false]);
});
test('IRI preview cannot be edited after submission and is not enabled for another survey type',async()=>{
 await request(trialPath+'/43/seksi','provider',{nama_seksi:'Seksi evaluasi',sta_awal:0,sta_akhir:500,nilai_referensi:2.2,kategori_kondisi:'RENDAH'});
 await request(trialPath+'/43/seksi/53/pengukuran','provider',{ulangan_ke:1,kecepatan_kmh:40,nilai_alat:2.15,beban_kn:null,rater_personel_id:null});
 assert.equal((await request(trialPath+'/43/pengajuan','provider',{expected_version:2})).status,201);
 assert.equal((await request(trialPath+'/43/evaluasi','provider',{...passingIriEvaluation,expected_version:3})).status,409);
 const other=await request(trialPath,'provider',{...trialBody,jenis_survei_id:2,percobaan_ke:1});assert.equal(other.status,201);assert.equal(other.body.data.uji_coba_id,44);
 assert.equal((await request(trialPath+'/44/evaluasi','provider',passingIriEvaluation)).status,400);
});

test('PCI criteria are readable without pretending SMD or automatic approval is active',async()=>{
 const path='/paket/3/uji-coba-kriteria/2';
 const r=await request(path,'provider');assert.equal(r.status,200);assert.equal(r.body.data.jenis_survei.kode,'PCI');
 assert.equal(r.body.data.parameter.length,6);assert.deepEqual(r.body.data.parameter.map(item=>item.kode),['PCI_DEKAT_ACUAN_5','PCI_MENYIMPANG_15','PCI_STANDAR_DEVIASI','PCI_MAP','PCI_F1_PRA_QA','PCI_F1_PASCA_QA']);
 assert.equal(r.body.data.lingkup.jumlah_lokasi_min,6);assert.equal(r.body.data.lingkup.jumlah_ulangan,5);
 assert.equal(r.body.data.aturan.sumber_nilai,'BELUM_TERSAMBUNG_SMD');assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);assert.equal(r.body.data.aturan.keputusan_pic_tetap_manual,true);
 assert.equal((await request(path,'reviewer')).status,200);assert.equal((await request(path,'foreign-reviewer')).status,404);
 assert.equal((await request('/paket/3/uji-coba-kriteria/abc','provider')).status,400);assert.equal((await request('/paket/3/uji-coba-kriteria/1','provider')).status,404);
});

test('Lendutan exposes only documented operational criteria and remains manual',async()=>{
 const r=await request('/paket/3/uji-coba-kriteria/3','provider');assert.equal(r.status,200);assert.equal(r.body.data.jenis_survei.kode,'LENDUTAN');
 assert.deepEqual(r.body.data.parameter.map(item=>item.kode),['LENDUTAN_INTERVAL_UJI_KM','LENDUTAN_DIAMETER_PLATE_MM','LENDUTAN_DURASI_BEBAN_MS','LENDUTAN_KALIBRASI_REFERENSI_BULAN','LENDUTAN_INTERVAL_REPEATABILITY_HARI']);
 const duration=r.body.data.parameter.find(item=>item.kode==='LENDUTAN_DURASI_BEBAN_MS');assert.equal(duration.operator,'BETWEEN');assert.equal(duration.nilai_min,25);assert.equal(duration.nilai_max,35);
 assert.equal(r.body.data.lingkup,null);assert.equal(r.body.data.aturan.sumber_nilai,'BELUM_TERSAMBUNG_SMD');assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);assert.equal(r.body.data.aturan.keputusan_pic_tetap_manual,true);
 assert.equal((await request('/paket/3/uji-coba-kriteria/3','reviewer')).status,200);assert.equal((await request('/paket/3/uji-coba-kriteria/3','foreign-reviewer')).status,404);
});

test('Jembatan exposes conditional inspection rules without auto-approving results',async()=>{
 const r=await request('/paket/3/uji-coba-kriteria/4','provider');assert.equal(r.status,200);assert.equal(r.body.data.jenis_survei.kode,'JEMBATAN');
 assert.deepEqual(r.body.data.parameter.map(item=>item.kode),['JEMBATAN_FREKUENSI_SURVEI_TAHUN','JEMBATAN_PANJANG_PRIORITAS_M','JEMBATAN_INTERVAL_DETAIL_TAHUN','JEMBATAN_NK_DETAIL_MIN','JEMBATAN_UMUR_DETAIL_UMUM_TAHUN','JEMBATAN_UMUR_DETAIL_BAJA_TAHUN']);
 const detailInterval=r.body.data.parameter.find(item=>item.kode==='JEMBATAN_INTERVAL_DETAIL_TAHUN');assert.equal(detailInterval.operator,'<=');assert.equal(detailInterval.nilai_max,5);
 const condition=r.body.data.parameter.find(item=>item.kode==='JEMBATAN_NK_DETAIL_MIN');assert.equal(condition.operator,'>=');assert.equal(condition.nilai_min,3);
 assert.equal(r.body.data.lingkup,null);assert.equal(r.body.data.aturan.sumber_nilai,'BELUM_TERSAMBUNG_SMD');assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);assert.equal(r.body.data.aturan.keputusan_pic_tetap_manual,true);
 assert.equal((await request('/paket/3/uji-coba-kriteria/4','reviewer')).status,200);assert.equal((await request('/paket/3/uji-coba-kriteria/4','foreign-reviewer')).status,404);
});

test('Lereng exposes documented survey scope while In-Slope results remain external',async()=>{
 const r=await request('/paket/3/uji-coba-kriteria/5','provider');assert.equal(r.status,200);assert.equal(r.body.data.jenis_survei.kode,'LERENG');
 assert.deepEqual(r.body.data.parameter.map(item=>item.kode),['LERENG_FREKUENSI_SURVEI_TAHUN','LERENG_PERIODE_SURVEI_BULAN','LERENG_TINGGI_INVENTARISASI_M','LERENG_JUMLAH_KATEGORI_RISIKO']);
 const period=r.body.data.parameter.find(item=>item.kode==='LERENG_PERIODE_SURVEI_BULAN');assert.equal(period.operator,'BETWEEN');assert.equal(period.nilai_min,2);assert.equal(period.nilai_max,10);
 const height=r.body.data.parameter.find(item=>item.kode==='LERENG_TINGGI_INVENTARISASI_M');assert.equal(height.operator,'>');assert.equal(height.nilai_min,5);
 assert.equal(r.body.data.lingkup,null);assert.equal(r.body.data.aturan.sumber_nilai,'BELUM_TERSAMBUNG_SMD');assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);assert.equal(r.body.data.aturan.keputusan_pic_tetap_manual,true);
 assert.equal((await request('/paket/3/uji-coba-kriteria/5','reviewer')).status,200);assert.equal((await request('/paket/3/uji-coba-kriteria/5','foreign-reviewer')).status,404);
});

test('Drainase exposes documented inspection frequency and InDrain categories',async()=>{
 const r=await request('/paket/3/uji-coba-kriteria/6','provider');assert.equal(r.status,200);assert.equal(r.body.data.jenis_survei.kode,'DRAINASE');
 assert.deepEqual(r.body.data.parameter.map(item=>item.kode),['DRAINASE_FREKUENSI_SURVEI_TAHUN','DRAINASE_PERIODE_SURVEI_BULAN','DRAINASE_JUMLAH_KATEGORI_KONDISI']);
 const period=r.body.data.parameter.find(item=>item.kode==='DRAINASE_PERIODE_SURVEI_BULAN');assert.equal(period.operator,'BETWEEN');assert.equal(period.nilai_min,2);assert.equal(period.nilai_max,5);
 assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);assert.equal(r.body.data.aturan.keputusan_pic_tetap_manual,true);
 assert.equal((await request('/paket/3/uji-coba-kriteria/6','reviewer')).status,200);assert.equal((await request('/paket/3/uji-coba-kriteria/6','foreign-reviewer')).status,404);
});

test('Lalu Lintas keeps the undefined LHRT 5000 boundary manual',async()=>{
 const r=await request('/paket/3/uji-coba-kriteria/7','provider');assert.equal(r.status,200);assert.equal(r.body.data.jenis_survei.kode,'LALU_LINTAS');
 assert.deepEqual(r.body.data.parameter.map(item=>item.kode),['LALU_LINTAS_DURASI_LHRT_RENDAH_HARI','LALU_LINTAS_DURASI_LHRT_TINGGI_HARI','LALU_LINTAS_PEMANTAUAN_AI_HARI','LALU_LINTAS_FRAME_RATE_MIN_FPS','LALU_LINTAS_TINGGI_TRIPOD_MIN_M','LALU_LINTAS_RESOLUSI_LEBAR_MIN_PX','LALU_LINTAS_RESOLUSI_TINGGI_MIN_PX']);
 assert.equal(r.body.data.parameter.some(item=>item.kode==='LALU_LINTAS_LHRT_AMBANG_5000'),false);assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);assert.equal(r.body.data.aturan.keputusan_pic_tetap_manual,true);
 assert.equal((await request('/paket/3/uji-coba-kriteria/7','reviewer')).status,200);assert.equal((await request('/paket/3/uji-coba-kriteria/7','foreign-reviewer')).status,404);
});

test('RNI exposes documented precision rules without fabricating SMD acceptance',async()=>{
 const r=await request('/paket/3/uji-coba-kriteria/8','provider');assert.equal(r.status,200);assert.equal(r.body.data.jenis_survei.kode,'RNI');
 assert.deepEqual(r.body.data.parameter.map(item=>item.kode),['RNI_INTERVAL_PEMUTAKHIRAN_TAHUN','RNI_KETELITIAN_JARAK_PERSEN','RNI_AKURASI_GPS_M','RNI_CAKUPAN_AKURASI_GPS_PERSEN','RNI_INTERVAL_KOORDINAT_M','RNI_TOLERANSI_SELISIH_JARAK_M','RNI_KETELITIAN_DIMENSI_M']);
 const gps=r.body.data.parameter.find(item=>item.kode==='RNI_AKURASI_GPS_M');assert.equal(gps.operator,'<=');assert.equal(gps.nilai_max,6);
 const coverage=r.body.data.parameter.find(item=>item.kode==='RNI_CAKUPAN_AKURASI_GPS_PERSEN');assert.equal(coverage.operator,'>=');assert.equal(coverage.nilai_min,90);
 assert.equal(r.body.data.aturan.sumber_nilai,'BELUM_TERSAMBUNG_SMD');assert.equal(r.body.data.aturan.boleh_mengunci_pengajuan,false);assert.equal(r.body.data.aturan.keputusan_pic_tetap_manual,true);
 assert.equal((await request('/paket/3/uji-coba-kriteria/8','reviewer')).status,200);assert.equal((await request('/paket/3/uji-coba-kriteria/8','foreign-reviewer')).status,404);
});

const correctionPath='/paket/3/koreksi';
const correctionBody={source:'Uji coba gagal',blocked_stage:'Kalibrasi',road:'Ruas Uji',stationing:'STA 0+000 - 0+500',rejection_reason:'Hasil tidak konsisten',severity:'Mayor',owner:'Ketua Tim',due_date:'2026-12-31',survey_type:'IRI',return_stage:'Kalibrasi',root_cause:'Alat',field_data_valid:'Tidak',action_type:'Kalibrasi ulang alat',evidence:'Sertifikat kalibrasi baharu',original_value:'',proposed_value:''};
const correctionBodyAudit3={...correctionBody,source:'Penolakan audit tingkat 3',blocked_stage:'Audit tingkat 3',road:'Ruas Audit',return_stage:'Audit tingkat 3',action_type:'Survei ulang sebagian ruas',evidence:'Berita acara survei ulang'};

test('correction routes require login, package scope and the correct writing role',async()=>{
 assert.equal((await request(correctionPath)).status,401);
 assert.equal((await request(correctionPath,'reviewer',correctionBody)).status,403);
 assert.equal((await request(correctionPath,'director',correctionBody)).status,403);
 assert.equal((await request(correctionPath,'foreign-reviewer')).status,404);
 const list=await request(correctionPath,'provider');assert.equal(list.status,200);assert.deepEqual(list.body.data,[]);
 for(const path of ['/paket/0/koreksi','/paket/2147483648/koreksi','/paket/3/koreksi/no','/paket/3/koreksi/2147483648'])assert.equal((await request(path,'provider')).status,400,path);
});

test('missing correction RPC is reported as an actionable database setup error', async () => {
 const r = await request(correctionPath, 'missing-correction-rpc');
 assert.equal(r.status, 503);
 assert.match(r.body.error, /baca_senarai_koreksi/);
 assert.match(r.body.error, /schema cache Supabase/);
});

test('correction creation validates immutable identity, enums and strict fields',async()=>{
 for(const extra of [{status:'Ditutup'},{version:1},{severity:'Tinggi'},{survey_type:'Lain'},{due_date:'2026-02-30'},{due_date:'2026-13-01'},{source:' '},{owner:''},{action_type:'Tindakan rekaan'},{rule_checks:{x:1}},{rule_numbers:{x:'1'}}])assert.equal((await request(correctionPath,'provider',{...correctionBody,...extra})).status,400,JSON.stringify(extra));
 const r=await request(correctionPath,'provider',correctionBody);assert.equal(r.status,201);assert.equal(r.body.data.koreksi_id,71);assert.equal(r.body.data.status,'Terbuka');assert.equal(r.body.data.approval,'Draft');assert.equal(r.body.data.retest,'Belum Diuji');assert.equal(r.body.data.versi,0);
 assert.equal(lastRpc.p_paket_id,3);assert.equal(lastRpc.p_data.source,'Uji coba gagal');assert.deepEqual(lastRpc.p_data.rule_checks,{});
});

test('correction update is provider-only, versioned and limited to proposal fields',async()=>{
 const path=correctionPath+'/71';
 assert.equal((await request(path,'reviewer',{expected_version:0,evidence:'x'},'PATCH')).status,403);
 for(const body of [{},{evidence:'x'},{expected_version:-1,evidence:'x'},{expected_version:0},{expected_version:0,severity:'Kritis'},{expected_version:0,source:'lain'}])assert.equal((await request(path,'provider',body,'PATCH')).status,400,JSON.stringify(body));
 assert.equal((await request(path,'provider',{expected_version:9,evidence:'x'},'PATCH')).status,409);
 const r=await request(path,'provider',{expected_version:0,root_cause:'Metode',field_data_valid:'Tidak',action_type:'Survei ulang sebagian ruas',evidence:' Metode diperbaiki '},'PATCH');
 assert.equal(r.status,200);assert.equal(r.body.data.versi,1);assert.equal(r.body.data.evidence,'Metode diperbaiki');assert.equal(r.body.data.status,'Terbuka');assert.equal(r.body.data.verification_surveyor,false);
});

test('correction verification enforces role, stage order and submitted state',async()=>{
 const path=correctionPath+'/71/verifikasi';
 const surveyor={expected_version:1,tahap:'surveyor',nilai:true};
 assert.equal((await request(path,'reviewer',surveyor)).status,403);
 assert.equal((await request(path,'director',surveyor)).status,403);
 assert.equal((await request(path,'provider',{expected_version:1,tahap:'balai',nilai:true})).status,403);
 assert.equal((await request(path,'provider',{expected_version:1,tahap:'surveyor',nilai:'ya'})).status,400);
 assert.equal((await request(path,'provider',{expected_version:1,tahap:'team_leader',nilai:true})).status,409);
 assert.equal((await request(path,'provider',{expected_version:9,tahap:'surveyor',nilai:true})).status,409);
 const first=await request(path,'provider',surveyor);assert.equal(first.status,200);assert.equal(first.body.data.verification_surveyor,true);assert.equal(first.body.data.versi,2);
 const second=await request(path,'provider',{expected_version:2,tahap:'team_leader',nilai:true});assert.equal(second.status,200);assert.equal(second.body.data.verification_team_leader,true);assert.equal(second.body.data.versi,3);
 assert.equal((await request(path,'reviewer',{expected_version:3,tahap:'balai',nilai:true})).status,409);
});

test('correction submission requires complete plan and both provider verifications',async()=>{
 const path=correctionPath+'/71/ajukan';
 assert.equal((await request(path,'reviewer',{expected_version:3})).status,403);
 for(const body of [{},{expected_version:-1},{expected_version:3,status:'Disetujui'}])assert.equal((await request(path,'provider',body)).status,400);
 assert.equal((await request(path,'provider',{expected_version:2})).status,409);
 const submitted=await request(path,'provider',{expected_version:3});assert.equal(submitted.status,201);assert.equal(submitted.body.data.status,'Menunggu Persetujuan');assert.equal(submitted.body.data.approval,'Diajukan');assert.equal(submitted.body.data.versi,4);
 assert.equal((await request(correctionPath+'/71','provider',{expected_version:4,evidence:'x'},'PATCH')).status,409);
 assert.equal((await request(correctionPath+'/71/laksana','provider',{expected_version:4,execution_reference:'REF-1'})).status,409);
});

test('PIC revision returns the case to Terbuka and clears verification',async()=>{
 const path=correctionPath+'/71';
 assert.equal((await request(path+'/verifikasi','reviewer',{expected_version:4,tahap:'balai',nilai:true})).status,200);
 assert.equal((await request(path+'/review','provider',{expected_version:5,keputusan:'Disetujui',catatan:''})).status,403);
 for(const body of [{expected_version:5,keputusan:'Perlu Revisi',catatan:' '},{expected_version:5,keputusan:'Ditolak',catatan:'x'},{expected_version:5,keputusan:'Disetujui',catatan:'',pengguna_id:12}])assert.equal((await request(path+'/review','reviewer',body)).status,400);
 const revised=await request(path+'/review','reviewer',{expected_version:5,keputusan:'Perlu Revisi',catatan:' Tambah bukti '});assert.equal(revised.status,200);assert.equal(revised.body.data.status,'Terbuka');assert.equal(revised.body.data.approval,'Perlu Revisi');assert.equal(revised.body.data.retest,'Belum Diuji');assert.equal(revised.body.data.verification_surveyor,false);assert.equal(revised.body.data.verification_team_leader,false);assert.equal(revised.body.data.verification_balai,false);assert.equal(revised.body.data.review_note,'Tambah bukti');assert.equal(revised.body.data.versi,6);
 assert.equal((await request(path+'/ajukan','provider',{expected_version:6})).status,409);
});

test('correction can be resubmitted after revision and approved by PIC',async()=>{
 const path=correctionPath+'/71';
 const updated=await request(path,'provider',{expected_version:6,evidence:' Bukti diperbaiki '},'PATCH');assert.equal(updated.status,200);assert.equal(updated.body.data.versi,7);
 assert.equal((await request(path+'/verifikasi','provider',{expected_version:7,tahap:'surveyor',nilai:true})).status,200);
 assert.equal((await request(path+'/verifikasi','provider',{expected_version:8,tahap:'team_leader',nilai:true})).status,200);
 const submitted=await request(path+'/ajukan','provider',{expected_version:9});assert.equal(submitted.status,201);assert.equal(submitted.body.data.versi,10);
 assert.equal((await request(path+'/verifikasi','reviewer',{expected_version:9,tahap:'balai',nilai:true})).status,409);
 assert.equal((await request(path+'/verifikasi','reviewer',{expected_version:10,tahap:'balai',nilai:true})).status,200);
 const approved=await request(path+'/review','reviewer',{expected_version:11,keputusan:'Disetujui',catatan:' Bukti lengkap '});assert.equal(approved.status,200);assert.equal(approved.body.data.status,'Disetujui');assert.equal(approved.body.data.approval,'Disetujui');assert.equal(approved.body.data.review_note,'Bukti lengkap');assert.equal(approved.body.data.versi,12);
});

test('correction execution, failed retest, resubmission, passing retest and closure follow the source workflow',async()=>{
 const path=correctionPath+'/71';
 assert.equal((await request(path+'/laksana','reviewer',{expected_version:12,execution_reference:'REF-1'})).status,403);
 assert.equal((await request(path+'/laksana','provider',{expected_version:12,execution_reference:' '})).status,400);
 assert.equal((await request(path+'/laksana','provider',{expected_version:9,execution_reference:'REF-1'})).status,409);
 const executed=await request(path+'/laksana','provider',{expected_version:12,execution_reference:' REF-1 '});assert.equal(executed.status,200);assert.equal(executed.body.data.status,'Dilaksanakan');assert.equal(executed.body.data.execution_reference,'REF-1');assert.equal(executed.body.data.versi,13);
 assert.equal((await request(path+'/uji-ulang','provider',{expected_version:13,hasil:'Lulus',retest_reference:'RT-1'})).status,403);
 assert.equal((await request(path+'/uji-ulang','reviewer',{expected_version:13,hasil:'Gagal',retest_reference:' '})).status,400);
 const failed=await request(path+'/uji-ulang','reviewer',{expected_version:13,hasil:'Gagal',retest_reference:'RT-1'});assert.equal(failed.status,200);assert.equal(failed.body.data.status,'Verifikasi Ulang');assert.equal(failed.body.data.retest,'Gagal');assert.equal(failed.body.data.versi,14);
 assert.equal((await request(path+'/tutup','reviewer',{expected_version:14})).status,409);

 const reopened=await request(path,'provider',{expected_version:14,action_type:'Survei ulang sebagian ruas'},'PATCH');assert.equal(reopened.status,200);assert.equal(reopened.body.data.status,'Terbuka');assert.equal(reopened.body.data.retest,'Belum Diuji');assert.equal(reopened.body.data.versi,15);
 assert.equal((await request(path+'/verifikasi','provider',{expected_version:15,tahap:'surveyor',nilai:true})).status,200);
 assert.equal((await request(path+'/verifikasi','provider',{expected_version:16,tahap:'team_leader',nilai:true})).status,200);
 assert.equal((await request(path+'/ajukan','provider',{expected_version:17})).status,201);
 assert.equal((await request(path+'/verifikasi','reviewer',{expected_version:18,tahap:'balai',nilai:true})).status,200);
 assert.equal((await request(path+'/review','reviewer',{expected_version:19,keputusan:'Disetujui',catatan:'Lulus ulang'})).status,200);
 assert.equal((await request(path+'/laksana','provider',{expected_version:20,execution_reference:'REF-2'})).status,200);
 const passed=await request(path+'/uji-ulang','reviewer',{expected_version:21,hasil:'Lulus',retest_reference:'RT-2'});assert.equal(passed.status,200);assert.equal(passed.body.data.status,'Verifikasi Ulang');assert.equal(passed.body.data.retest,'Lulus');
 const closed=await request(path+'/tutup','reviewer',{expected_version:22});assert.equal(closed.status,200);assert.equal(closed.body.data.status,'Ditutup');assert.equal(closed.body.data.versi,23);
 assert.equal((await request(path,'provider',{expected_version:23,evidence:'lagi'},'PATCH')).status,409);
});

test('Audit tingkat 3 retest and closure require Direktorat, not PIC or Penyedia',async()=>{
 const created=await request(correctionPath,'provider',correctionBodyAudit3);assert.equal(created.status,201);assert.equal(created.body.data.koreksi_id,72);assert.equal(created.body.data.blocked_stage,'Audit tingkat 3');
 const path=correctionPath+'/72';
 await request(path+'/verifikasi','provider',{expected_version:0,tahap:'surveyor',nilai:true});
 await request(path+'/verifikasi','provider',{expected_version:1,tahap:'team_leader',nilai:true});
 assert.equal((await request(path+'/ajukan','provider',{expected_version:2})).status,201);
 assert.equal((await request(path+'/verifikasi','reviewer',{expected_version:3,tahap:'balai',nilai:true})).status,200);
 assert.equal((await request(path+'/review','reviewer',{expected_version:4,keputusan:'Disetujui',catatan:'Setuju'})).status,200);
 assert.equal((await request(path+'/laksana','provider',{expected_version:5,execution_reference:'AUD-REF'})).status,200);
 assert.equal((await request(path+'/uji-ulang','reviewer',{expected_version:6,hasil:'Lulus',retest_reference:'AUD-RT'})).status,403);
 assert.equal((await request(path+'/uji-ulang','provider',{expected_version:6,hasil:'Lulus',retest_reference:'AUD-RT'})).status,403);
 const retested=await request(path+'/uji-ulang','director',{expected_version:6,hasil:'Lulus',retest_reference:'AUD-RT'});assert.equal(retested.status,200);assert.equal(retested.body.data.retest,'Lulus');assert.equal(retested.body.data.versi,7);
 assert.equal((await request(path+'/tutup','reviewer',{expected_version:7})).status,403);
 const closed=await request(path+'/tutup','director',{expected_version:7});assert.equal(closed.status,200);assert.equal(closed.body.data.status,'Ditutup');assert.equal(closed.body.data.versi,8);
});

test('Audit tingkat 1 retest and closure are owned by the Penyedia Jasa',async()=>{
 const body={...correctionBody,source:'Penolakan audit tingkat 1',blocked_stage:'Audit tingkat 1',return_stage:'Audit tingkat 1',action_type:'Survei ulang seluruh ruas',evidence:'Berita acara audit satu'};
 const created=await request(correctionPath,'provider',body);assert.equal(created.status,201);assert.equal(created.body.data.koreksi_id,73);
 const path=correctionPath+'/73';
 await request(path+'/verifikasi','provider',{expected_version:0,tahap:'surveyor',nilai:true});
 await request(path+'/verifikasi','provider',{expected_version:1,tahap:'team_leader',nilai:true});
 await request(path+'/ajukan','provider',{expected_version:2});
 await request(path+'/verifikasi','reviewer',{expected_version:3,tahap:'balai',nilai:true});
 await request(path+'/review','reviewer',{expected_version:4,keputusan:'Disetujui',catatan:'Setuju'});
 await request(path+'/laksana','provider',{expected_version:5,execution_reference:'AUD1-REF'});
 assert.equal((await request(path+'/uji-ulang','reviewer',{expected_version:6,hasil:'Lulus',retest_reference:'AUD1-RT'})).status,403);
 const retested=await request(path+'/uji-ulang','provider',{expected_version:6,hasil:'Lulus',retest_reference:'AUD1-RT'});assert.equal(retested.status,200);
 const closed=await request(path+'/tutup','provider',{expected_version:7});assert.equal(closed.status,200);assert.equal(closed.body.data.status,'Ditutup');
});

test('correction read RPCs return the documented list/detail JSON shape', async () => {
 const list = await request(correctionPath, 'provider');
 assert.equal(list.status, 200);
 assert.ok(Array.isArray(list.body.data));
 assert.ok(list.body.data.length > 0);
 const item = list.body.data[0];
 assert.ok(item.kasus_temuan && typeof item.kasus_temuan === 'object');
 assert.ok(Array.isArray(item.tindakan_perbaikan));
 assert.ok(Array.isArray(item.koreksi_data));
 assert.ok(Array.isArray(item.riwayat_status_kasus));
 assert.ok(Array.isArray(item.koreksi_data[0].verifikasi_koreksi));
 const id = item.koreksi_data[0].koreksi_data.koreksi_id;
 const detail = await request(`${correctionPath}/${id}`, 'provider');
 assert.equal(detail.status, 200);
 assert.deepEqual(detail.body.data, item);
 assert.equal(lastRpc.p_paket_id, 3);
 assert.equal(lastRpc.p_koreksi_id, id);
});

const cyclePath = '/paket/3/siklus-verval';
test('Verval cycle READ requires authentication and returns package-scoped list/detail for provider and assigned PIC', async () => {
  assert.equal((await request(cyclePath, null)).status, 401);
  for (const token of ['provider', 'reviewer']) {
    const list = await request(cyclePath, token);
    assert.equal(list.status, 200);
    assert.equal(list.body.data[0].siklus_id, 700);
    assert.deepEqual(lastRpc, { p_paket_id: 3 });
    const detail = await request(`${cyclePath}/700`, token);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.paket_id, 3);
    assert.deepEqual(lastRpc, { p_paket_id: 3, p_siklus_id: 700 });
  }
});

test('Verval cycle READ hides foreign package and missing or cross-package cycles as 404', async () => {
  assert.equal((await request(cyclePath, 'foreign-reviewer')).status, 404);
  assert.equal((await request('/paket/999/siklus-verval', 'provider')).status, 404);
  assert.equal((await request(`${cyclePath}/702`, 'provider')).status, 404);
  assert.equal((await request('/paket/4/siklus-verval/700', 'provider')).status, 404);
});

test('Verval cycle READ rejects invalid path identifiers', async () => {
  for (const path of ['/paket/no/siklus-verval', '/paket/0/siklus-verval', `${cyclePath}/0`, `${cyclePath}/2147483648`]) {
    assert.equal((await request(path, 'provider')).status, 400, path);
  }
});

const consistencyPath = `${cyclePath}/700/uji-konsistensi`;
test('Verval consistency READ returns consistency rows with only their linked repeat measurements', async () => {
  assert.equal((await request(consistencyPath, null)).status, 401);
  for (const token of ['provider', 'reviewer']) {
    const response = await request(consistencyPath, token);
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.data));
    assert.equal(response.body.data[0].konsistensi_id, 801);
    assert.deepEqual(response.body.data[0].ulangan.map(item => item.konsistensi_id), [801, 801]);
    assert.deepEqual(lastRpc, { p_paket_id: 3, p_siklus_id: 700 });
  }
});

test('Verval consistency READ hides unauthorized packages and cycles outside the package', async () => {
  assert.equal((await request(consistencyPath, 'foreign-reviewer')).status, 404);
  assert.equal((await request('/paket/10/siklus-verval/700/uji-konsistensi', 'provider')).status, 404);
  assert.equal((await request(`${cyclePath}/701/uji-konsistensi`, 'provider')).status, 404);
});

test('Verval consistency READ rejects malformed package and cycle IDs', async () => {
  for (const path of ['/paket/no/siklus-verval/700/uji-konsistensi', `${cyclePath}/0/uji-konsistensi`, `${cyclePath}/2147483648/uji-konsistensi`]) {
    assert.equal((await request(path, 'provider')).status, 400, path);
  }
});

test('Verval CREATE is authenticated, provider-only, package-limited and requires only request_id', async () => {
  const path = '/paket/9/siklus-verval';
  const body = { request_id: '7f1c8e2a-5b3d-4c6e-9a1f-2b3c4d5e6f70' };
  assert.equal((await request(path, null, body)).status, 401);
  assert.equal((await request(path, 'reviewer', body)).status, 403);
  assert.equal((await request(path, 'inactive-testqa', body)).status, 403);
  assert.equal((await request('/paket/10/siklus-verval', 'provider', body)).status, 403);
  assert.equal((await request(path, 'provider', {})).status, 400);
  assert.equal((await request(path, 'provider', { ...body, periode_mulai: '2026-11-05', siklus_ke: 1, status: 'SELESAI' })).status, 400);
  assert.equal((await request(path, 'provider', { request_id: 'bukan-uuid' })).status, 400);
  assert.equal((await request(path, 'no-first-session', body)).status, 409);

  const created = await request(path, 'provider', body);
  assert.equal(created.status, 201);
  assert.deepEqual(lastRpc, { p_paket_id: 9, p_request_id: body.request_id });
  assert.deepEqual(created.body.data, {
    siklus_id: 950, paket_id: 9, siklus_ke: 1,
    periode_mulai: '2026-11-05', periode_selesai: '2026-11-18',
    jatuh_tempo: null, panjang_periode_km: null, status: null,
  });
  assert.equal((await request(path, 'provider', body)).status, 409);
});

test('review queue returns server submission rows for each visible package', async () => {
  const r = await request('/review-queue', 'reviewer');
  assert.equal(r.status, 200);
  const rows = r.body.data.filter(row => row.paket_id === 3);
  const stage0 = rows.find(row => row.tahap === 'Tahap 0');
  assert.deepEqual(stage0, { paket_id: 3, nama_paket: 'Paket Ujian', balai_id: 1, tahap: 'Tahap 0', jenis: 'Review persiapan', status: stage0.status });
  assert.equal(typeof stage0.status, 'string');
  assert.deepEqual(rows.find(row => row.tahap === 'Tahap 1'), { paket_id: 3, nama_paket: 'Paket Ujian', balai_id: 1, tahap: 'Tahap 1', jenis: 'Konfirmasi kalibrasi', status: 'DISETUJUI' });
  const trials = trialRows.filter(row => row.paket_id === 3);
  const stage2 = rows.filter(row => row.tahap === 'Tahap 2');
  assert.equal(stage2.length, trials.length);
  for (const trial of trials) {
    assert.deepEqual(stage2.find(row => row.uji_coba_id === trial.uji_coba_id), { paket_id: 3, nama_paket: 'Paket Ujian', balai_id: 1, tahap: 'Tahap 2', jenis: `Uji coba #${trial.uji_coba_id}`, status: trial.status, uji_coba_id: trial.uji_coba_id });
  }
});

test('review queue requires login', async () => {
  assert.equal((await request('/review-queue')).status, 401);
});

test('review queue marks partial when one package read fails', async () => {
  const r = await request('/review-queue', 'reviewer');
  assert.equal(r.status, 200);
  assert.equal(r.body.partial, true);
  assert.equal(r.body.data.some(row => row.paket_id === 999), false);
  assert.ok(r.body.data.some(row => row.paket_id === 3));
});

test('review queue for a caller with no packages is an empty list', async () => {
  const r = await request('/review-queue', 'foreign-reviewer');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { data: [], partial: false });
});

test('scope amendment reports disabled capabilities and fails closed while its gate is off', async () => {
  const caps = await request('/paket/3/scope-amendment-capabilities', 'provider');
  assert.equal(caps.status, 200);
  assert.deepEqual(caps.body, { data: { enabled: false } });
  for (const [path, body] of [['/paket/3/scope-amendment', undefined], ['/paket/3/scope-amendment', { expected_scope_version: 1, jenis_survei_ids: [2] }], ['/paket/3/scope-amendment/1/review', { keputusan: 'DISETUJUI' }]]) {
    const r = await request(path, body ? 'provider' : 'provider', body);
    assert.equal(r.status, 503, path);
    assert.equal(r.body.error, 'Penambahan jenis survei belum diaktifkan; migrasi perubahan lingkup belum dipasang.');
  }
  assert.equal((await request('/paket/3/scope-amendment-capabilities')).status, 401);
});

test('identity is resolved once per token within the cache window', async () => {
  const before = identityRpcCalls.length;
  for (let i = 0; i < 3; i += 1) assert.equal((await request('/paket', 'reviewer-cache-probe')).status, 200);
  assert.equal(identityRpcCalls.filter(token => token === 'reviewer-cache-probe').length, 1);
  assert.equal(identityRpcCalls.length, before + 1);
});

test('parallel requests with a new token share one identity lookup', async () => {
  const results = await Promise.all(Array.from({ length: 8 }, () => request('/paket', 'reviewer-parallel-probe')));
  assert.deepEqual(results.map(r => r.status), Array(8).fill(200));
  assert.equal(identityRpcCalls.filter(token => token === 'reviewer-parallel-probe').length, 1);
});

test('sensitive reads resolve a fresh identity even when the token is cached', async () => {
  const count = () => identityRpcCalls.filter(token => token === 'reviewer-fresh-probe').length;
  assert.equal((await request('/paket', 'reviewer-fresh-probe')).status, 200);
  assert.equal(count(), 1);
  for (let i = 0; i < 2; i += 1) assert.equal((await request('/me', 'reviewer-fresh-probe')).status, 200);
  assert.equal(count(), 3);
});

test('rejected identities are never cached', async () => {
  const before = identityRpcCalls.filter(token => token === 'locked').length;
  for (let i = 0; i < 2; i += 1) assert.equal((await request('/me', 'locked')).status, 403);
  assert.equal(identityRpcCalls.filter(token => token === 'locked').length, before + 2);
});

test('audit and acceptance reads are open to package roles and call the read RPCs', async () => {
  for (const [path, rpc] of [['/paket/3/progres-akhir', 'baca_progres_tahap_akhir'], ['/paket/3/upload-sistem', 'daftar_upload_sistem'], ['/paket/3/audit', 'baca_audit'], ['/paket/3/penerimaan', 'baca_penerimaan']]) {
    for (const token of ['provider', 'reviewer', 'director']) {
      const r = await request(path, token);
      assert.equal(r.status, 200, path + ' ' + token);
      assert.equal(r.body.data.rpc, rpc);
    }
  }
  assert.equal((await request('/paket/999/audit', 'provider')).status, 404);
  const caps = await request('/paket/3/audit-penerimaan-capabilities', 'provider');
  assert.deepEqual(caps.body.data, { enabled: true, reason: null });
});

test('only the Penyedia records a system upload, with a validated body', async () => {
  const body = { jenis_survei_id: 1, sistem_id: 1, status: 'VALID', jumlah_record: 120, pesan: [] };
  assert.equal((await request('/paket/3/upload-sistem', 'reviewer', body)).status, 403);
  assert.equal((await request('/paket/3/upload-sistem', 'director', body)).status, 403);
  for (const bad of [{ ...body, status: 'OK' }, { ...body, jenis_survei_id: 0 }, { ...body, extra: 1 }]) assert.equal((await request('/paket/3/upload-sistem', 'provider', bad)).status, 400);
  const r = await request('/paket/3/upload-sistem', 'provider', body);
  assert.equal(r.status, 201);
  assert.deepEqual(lastRpc, { p_paket_id: 3, p_data: body });
});

test('each audit level is written only by its owner role', async () => {
  const save = { expected_version: 0, ba_number: 'BA-1', checklist: { format: true } };
  assert.equal((await request('/paket/3/audit/1', 'reviewer', save, 'PUT')).status, 403);
  assert.equal((await request('/paket/3/audit/2', 'provider', save, 'PUT')).status, 403);
  assert.equal((await request('/paket/3/audit/3', 'reviewer', save, 'PUT')).status, 403);
  assert.equal((await request('/paket/3/audit/4', 'director', save, 'PUT')).status, 400);
  const r = await request('/paket/3/audit/3', 'director', { ...save, persen_sampel_realisasi: 1.5, sampel: [{ sta_awal: 0, sta_akhir: 100, nilai_asli: 3.2, nilai_verifikasi: 3.3, status: 'Sesuai' }] }, 'PUT');
  assert.equal(r.status, 200);
  assert.equal(lastRpc.p_tingkat, 3);
  assert.equal(lastRpc.p_expected_version, 0);
  assert.equal(lastRpc.p_data.sampel.length, 1);
  const stale = await request('/paket/3/audit/2', 'reviewer', { ...save, expected_version: 99 }, 'PUT');
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error, 'Audit telah berubah');
});

test('audit decisions require a reason when rejecting', async () => {
  assert.equal((await request('/paket/3/audit/2/keputusan', 'reviewer', { expected_version: 1, keputusan: 'Ditolak', catatan: ' ' })).status, 400);
  assert.equal((await request('/paket/3/audit/2/keputusan', 'provider', { expected_version: 1, keputusan: 'Lulus', catatan: '' })).status, 403);
  const r = await request('/paket/3/audit/2/keputusan', 'reviewer', { expected_version: 1, keputusan: 'Ditolak', catatan: 'Selisih IRI > 10%' });
  assert.equal(r.status, 200);
  assert.deepEqual(lastRpc, { p_paket_id: 3, p_tingkat: 2, p_expected_version: 1, p_keputusan: 'Ditolak', p_catatan: 'Selisih IRI > 10%' });
});

test('only the PIC records a term acceptance with a BA number', async () => {
  const body = { expected_version: 0, jenis: 'PARSIAL', nomor_ba: 'BA-T1' };
  assert.equal((await request('/paket/3/penerimaan/1', 'provider', body)).status, 403);
  assert.equal((await request('/paket/3/penerimaan/1', 'reviewer', { ...body, nomor_ba: '' })).status, 400);
  assert.equal((await request('/paket/3/penerimaan/5', 'reviewer', body)).status, 400);
  const r = await request('/paket/3/penerimaan/1', 'reviewer', body);
  assert.equal(r.status, 201);
  assert.deepEqual(lastRpc, { p_paket_id: 3, p_termin: 1, p_expected_version: 0, p_data: { jenis: 'PARSIAL', nomor_ba: 'BA-T1' } });
});

test('Admin cannot write audit or acceptance data', async () => {
  assert.equal((await request('/paket/3/audit/1', 'admin', { expected_version: 0 }, 'PUT')).status, 403);
  assert.equal((await request('/paket/3/penerimaan/1', 'admin', { expected_version: 0, jenis: 'PARSIAL', nomor_ba: 'X' })).status, 403);
});

test('Verval package read is one aggregated RPC open to package roles', async () => {
  for (const token of ['provider', 'reviewer', 'director']) {
    const r = await request('/paket/3/verval', token);
    assert.equal(r.status, 200, token);
    assert.equal(r.body.data.rpc, 'baca_verval_paket');
  }
  assert.equal((await request('/paket/999/verval', 'provider')).status, 404);
});

test('only the Penyedia submits a Verval cycle with a BA number and version', async () => {
  const body = { expected_version: 2, nomor_ba: 'BA-VERVAL-1' };
  assert.equal((await request('/paket/3/siklus-verval/5/ajukan', 'reviewer', body)).status, 403);
  assert.equal((await request('/paket/3/siklus-verval/5/ajukan', 'provider', { ...body, nomor_ba: ' ' })).status, 400);
  const r = await request('/paket/3/siklus-verval/5/ajukan', 'provider', body);
  assert.equal(r.status, 200);
  assert.deepEqual(lastRpc, { p_paket_id: 3, p_siklus_id: 5, p_expected_version: 2, p_nomor_ba: 'BA-VERVAL-1' });
  const stale = await request('/paket/3/siklus-verval/5/ajukan', 'provider', { ...body, expected_version: 99 });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error, 'Siklus Verval telah berubah. Muat ulang');
});

test('only the PIC reviews a Verval cycle and a correction request needs a note', async () => {
  assert.equal((await request('/paket/3/siklus-verval/5/review', 'provider', { expected_version: 3, keputusan: 'DITERIMA', catatan: '' })).status, 403);
  assert.equal((await request('/paket/3/siklus-verval/5/review', 'reviewer', { expected_version: 3, keputusan: 'PERLU_PERBAIKAN', catatan: '' })).status, 400);
  const r = await request('/paket/3/siklus-verval/5/review', 'reviewer', { expected_version: 3, keputusan: 'DITERIMA', catatan: '' });
  assert.equal(r.status, 200);
  assert.deepEqual(lastRpc, { p_paket_id: 3, p_siklus_id: 5, p_expected_version: 3, p_keputusan: 'DITERIMA', p_catatan: '' });
});

test('package stages are read for all caller packages in one RPC call', async () => {
  for (const token of ['provider', 'reviewer', 'director']) {
    const r = await request('/paket-tahap', token);
    assert.equal(r.status, 200, token);
    assert.deepEqual(r.body.data, [{ paket_id: 3, status_paket: 'SELESAI', tahap: 'Selesai', keterangan: 'Penerimaan akhir tercatat' }]);
  }
  assert.equal((await request('/paket-tahap')).status, 401);
});

test('notifications are derived per caller in one RPC call', async () => {
  const r = await request('/notifikasi', 'director');
  assert.equal(r.status, 200);
  assert.equal(r.body.data[0].judul, 'Audit tingkat 3 siap dikerjakan');
  assert.equal((await request('/notifikasi')).status, 401);
});

test('package Berita Acara are readable by every package role through one RPC', async () => {
  for (const token of ['provider', 'reviewer', 'director']) {
    const r = await request('/paket/3/berita-acara', token);
    assert.equal(r.status, 200, token);
    assert.equal(r.body.data.rpc, 'baca_berita_acara_paket');
  }
  assert.equal((await request('/paket/999/berita-acara', 'director')).status, 404);
});

test('volume targets are read through the scoped RPC only',async()=>{
  assert.equal((await request('/paket/3/volume',null)).status,401);
  const ok=await request('/paket/3/volume','reviewer');
  assert.equal(ok.status,200);assert.equal(ok.body.data[0].target_volume,12.5);
  assert.deepEqual(lastRpc,{p_paket_id:3});
  assert.equal((await request('/paket/3/volume','foreign-package')).status,403);
  assert.equal((await request('/paket/999/volume','reviewer')).status,404);
  assert.equal((await request('/paket/no/volume','reviewer')).status,400);
});

test('schedule (Jadwal & Pengingat) is read through one scoped RPC, history included',async()=>{
  assert.equal((await request('/jadwal',null)).status,401);
  const ok=await request('/jadwal','reviewer');
  assert.equal(ok.status,200);assert.equal(ok.body.data[0].selesai,true);assert.equal(ok.body.data[0].tanggal,'2026-12-02');
  assert.equal((await request('/jadwal','foreign-package')).status,403);
});

test('compliance dashboard (Lapis 2/3) is read through one scoped RPC',async()=>{
  assert.equal((await request('/kepatuhan',null)).status,401);
  const ok=await request('/kepatuhan','reviewer');
  assert.equal(ok.status,200);assert.equal(ok.body.data.per_jenis[0].kepatuhan_persen,56);assert.equal(ok.body.data.per_balai[0].peringkat,1);
  assert.equal((await request('/kepatuhan','foreign-package')).status,403);
});

test('R28 attachments: PDF/JPG/PNG with matching content, package-bound keys, download checks size and hash', async () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('gambar')]);
  const send = (kunci, bytes, type, name, token = 'provider') => {
    const f = new FormData(); f.set('kunci', kunci); f.set('file', new Blob([bytes], { type }), name);
    return fetch(base + '/paket/3/lampiran', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: f });
  };
  const ok = await send('3:dokumen:foto', png, 'image/png', 'foto.png');
  assert.equal(ok.status, 201);
  assert.equal((await ok.json()).data.mime, 'image/png');
  assert.equal((await send('3:dokumen:palsu', pdfBytes, 'image/png', 'palsu.png')).status, 400);
  assert.equal((await send('3:dokumen:exe', Buffer.from('MZ'), 'application/octet-stream', 'x.exe')).status, 400);
  assert.equal((await send('4:dokumen:lain', png, 'image/png', 'foto.png')).status, 400);
  const files = storageFiles.size;
  assert.equal((await send('3:ditolak', png, 'image/png', 'foto.png')).status, 403);
  assert.equal(storageFiles.size, files, 'a rejected registration removes its uploaded file');
  assert.equal((await send('3:dokumen:admin', png, 'image/png', 'foto.png', 'admin')).status, 403);
  const download = await fetch(base + '/paket/3/lampiran/berkas?kunci=' + encodeURIComponent('3:dokumen:foto'), { headers: { Authorization: 'Bearer provider' } });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
  const put = body => fetch(base + '/paket/3/lampiran-tautan', { method: 'PUT', headers: { Authorization: 'Bearer provider', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await put({ lingkup: '3:dokumen', data: { a: { category: 'Foto', status: 'Tersedia' } } })).status, 200);
  assert.equal((await put({ lingkup: '9:dokumen', data: {} })).status, 400);
  const versioned = await put({ lingkup: '3:dokumen', data: {}, versi: 0 });
  assert.deepEqual([versioned.status, (await versioned.json()).data], [200, { lingkup: '3:dokumen', versi: 1 }]);
  assert.equal((await put({ lingkup: '3:dokumen', data: {}, versi: 7 })).status, 409, 'stale links version');
  assert.equal((await put({ lingkup: '3:dokumen', data: {}, versi: -1 })).status, 400);
  const removed = await fetch(base + '/paket/3/lampiran?kunci=' + encodeURIComponent('3:dokumen:foto'), { method: 'DELETE', headers: { Authorization: 'Bearer provider' } });
  assert.equal(removed.status, 200);
  assert.deepEqual((await removed.json()).data, { kunci: '3:dokumen:foto' });
});

test('R28 Berita Acara: package members save with the version they read; Admin cannot write', async () => {
  const put = (body, who = 'provider') => fetch(base + '/paket/3/ba', { method: 'PUT', headers: { Authorization: 'Bearer ' + who, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const first = await put({ kunci: '3:BA-1', data: { draft: {}, versions: [] }, versi: null });
  assert.equal(first.status, 200); assert.deepEqual((await first.json()).data, { kunci: '3:BA-1', versi: 1 });
  assert.equal((await put({ kunci: '3:BA-1', data: { draft: { a: 1 }, versions: [] }, versi: null })).status, 409, 'stale version');
  assert.equal((await put({ kunci: '3:BA-1', data: { draft: { a: 1 }, versions: [] }, versi: 1 })).status, 200);
  assert.equal((await put({ kunci: '9:BA-1', data: {}, versi: null })).status, 400, 'key of another package');
  assert.equal((await put({ kunci: '3:BA-2', data: {}, versi: null }, 'admin')).status, 403);
  const read = await fetch(base + '/paket/3/ba', { headers: { Authorization: 'Bearer provider' } });
  assert.equal(read.status, 200); assert.deepEqual((await read.json()).data.map(r => [r.kunci, r.versi]), [['3:BA-1', 2]]);
});

test('R28 BA activity evidence: saved with the revision read, identity and unknown fields checked', async () => {
  const post = (body, who = 'provider') => fetch(base + '/paket/3/bukti-ba', { method: 'POST', headers: { Authorization: 'Bearer ' + who, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = { kind: 'bertahap', survey: 'IRI', activityRef: 'K1', reference: 'R', recordIds: ['SESI-1'], note: 'ok', decision: 'Sesuai' };
  const saved = await post({ versi: 0, data });
  assert.equal(saved.status, 201); assert.equal((await saved.json()).data.revisi, 1);
  const stale = await post({ versi: 4, data });
  assert.equal(stale.status, 409); assert.match(JSON.stringify(await stale.json()), /Muat ulang/);
  for (const bad of [{ ...data, recordIds: [] }, { ...data, records: [] }, { ...data, activityRef: 'a b' }, { ...data, note: '' }]) assert.equal((await post({ versi: 0, data: bad })).status, 400);
  assert.equal((await post({ versi: 0, data }, 'admin')).status, 403);
  const read = await fetch(base + '/paket/3/bukti-ba', { headers: { Authorization: 'Bearer provider' } });
  assert.equal(read.status, 200); assert.equal((await read.json()).data[0].revisi, 1);
});

test('R28 Lendutan acceptance forms: several per package, stale version refused, Admin reads only', async () => {
  const at = '/paket/3/tahap6-r28/formulir/LENDUTAN';
  const call = (path, method, body, who = 'reviewer') => fetch(base + path, { method, headers: { Authorization: 'Bearer ' + who, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const [a, b] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  const body = { expected_version: 0, dokumen_id: '5e082f210ca6976a-acceptance', sha256: 'a'.repeat(64), jawaban: { 't47:r1:c2': 'FWD' } };
  const saved = await call(at + '/' + a, 'PUT', body);
  assert.equal(saved.status, 200); assert.equal((await saved.json()).data.versi, 1); assert.match(saved.headers.get('cache-control'), /no-store/);
  assert.equal((await call(at + '/' + b, 'PUT', { ...body, jawaban: { 't47:r1:c2': 'LWD' } })).status, 200);
  assert.deepEqual((await (await call(at, 'GET', undefined, 'admin')).json()).data.map(r => r.jawaban['t47:r1:c2']), ['FWD', 'LWD']);
  const stale = await call(at + '/' + a, 'PUT', body);
  assert.equal(stale.status, 409); assert.match(JSON.stringify(await stale.json()), /Muat ulang/);
  const unknown = await call(at + '/' + a, 'PUT', { ...body, expected_version: 1, jawaban: { asing: 'x' } });
  assert.equal(unknown.status, 400); assert.match(JSON.stringify(await unknown.json()), /tidak dikenal/);
  assert.equal((await call(at + '/' + a, 'PUT', { ...body, expected_version: 1 }, 'admin')).status, 403);
  assert.equal((await call(at + '/bukan-uuid', 'PUT', body)).status, 400);
  for (const bad of [{ ...body, jawaban: { x: 5 } }, { ...body, lain: 1 }, { ...body, sha256: 'x' }, { ...body, jawaban: undefined }]) assert.equal((await call(at + '/' + a, 'PUT', bad)).status, 400);
  assert.equal((await call(at + '/' + a, 'DELETE')).status, 400, 'version required');
  assert.equal((await call(at + '/' + a + '?versi=9', 'DELETE')).status, 409);
  assert.equal((await call(at + '/' + a + '?versi=1', 'DELETE')).status, 200);
  assert.equal((await (await call(at, 'GET')).json()).data.length, 1);
});

test('R28 replaced files: history listed and the old file downloaded with its checksum', async () => {
  const get = (path, who = 'provider') => fetch(base + path, { headers: { Authorization: 'Bearer ' + who } });
  const form = new FormData(); form.append('kunci', '3:riwayat'); form.append('file', new Blob([Buffer.from('%PDF-1.4 lama')], { type: 'application/pdf' }), 'lama.pdf');
  assert.equal((await fetch(base + '/paket/3/lampiran', { method: 'POST', headers: { Authorization: 'Bearer provider' }, body: form })).status, 201);
  const list = await get('/paket/3/lampiran/riwayat?kunci=' + encodeURIComponent('3:riwayat'));
  assert.equal(list.status, 200); assert.equal((await list.json()).data[0].kunci, '3:riwayat');
  assert.equal((await get('/paket/3/lampiran/riwayat')).status, 200);
  assert.equal((await get('/paket/3/lampiran/riwayat?kunci=9:x')).status, 400, 'key of another package');
  const file = await get('/paket/3/lampiran/riwayat/7/berkas');
  assert.equal(file.status, 200); assert.equal(await file.text(), '%PDF-1.4 lama'); assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
  for (const [id, status] of [[8, 404], [99, 404], ['x', 400], [0, 400]]) assert.equal((await get('/paket/3/lampiran/riwayat/' + id + '/berkas')).status, status, String(id));
});

test('R28 due dates come from the server for the signed-in user', async () => {
  assert.equal((await fetch(base + '/jatuh-tempo')).status, 401);
  const due = await fetch(base + '/jatuh-tempo', { headers: { Authorization: 'Bearer provider' } });
  assert.equal(due.status, 200); assert.equal((await due.json()).data[0].status, 'H-7');
});

test('R28 notifications: read status per user, settings written only by Admin with the revision read', async () => {
  const call = (path, method, body, who = 'provider') => fetch(base + path, { method, headers: { Authorization: 'Bearer ' + who, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  assert.equal((await call('/notifikasi/dibaca', 'POST', { kunci: [] })).status, 400);
  const marked = await call('/notifikasi/dibaca', 'POST', { kunci: ['task:1', 'task:1'] });
  assert.equal(marked.status, 200); assert.deepEqual((await marked.json()).data, { ditandai: 1 });
  assert.ok(Object.hasOwn((await (await call('/notifikasi/dibaca', 'GET')).json()).data, 'task:1'));
  assert.equal((await call('/notifikasi/pengaturan', 'PUT', { data: {}, revisi: null })).status, 403, 'not Admin');
  const saved = await call('/notifikasi/pengaturan', 'PUT', { data: { members: [] }, revisi: null }, 'admin');
  assert.equal(saved.status, 200); assert.deepEqual((await saved.json()).data, { revisi: 1 });
  assert.equal((await call('/notifikasi/pengaturan', 'PUT', { data: {}, revisi: null }, 'admin')).status, 409);
  assert.deepEqual((await (await call('/notifikasi/pengaturan', 'GET')).json()).data, { data: { members: [] }, revisi: 1 });
});
