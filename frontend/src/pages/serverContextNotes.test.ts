import assert from 'node:assert/strict';
import test from 'node:test';
import { contextNotesFor, noteNotification, serverNoteContext, stage2NotesFor, type ServerNotes } from './serverContextNotes';

const note = (patch: Partial<ServerNotes['catatan'][number]>): ServerNotes['catatan'][number] => ({
  id: 7, konteks: 'tahap1', subkonteks: '', peran_penulis: 'direktorat', peran_penerima: 'penyedia_jasa', milik_saya: false,
  objek: 'Bukti kalibrasi', fase: 'awal', teks: 'Periksa sertifikat', dibuat_pada: '2026-12-04T03:00:00Z', diubah_pada: null,
  ditarik_pada: null, alasan_tarik: null, riwayat: [], untuk_saya: true, dibaca_pada: null, ...patch,
});
const data: ServerNotes = { pengguna_id: 5, peran: ['penyedia_jasa'], catatan: [
  note({}),
  note({ id: 8, konteks: 'tahap3b', subkonteks: '2' }),
  note({ id: 9, konteks: 'tahap2', subkonteks: 'IRI' }),
  note({ id: 10, konteks: 'tahap2', subkonteks: 'Semua survei', dibaca_pada: '2026-12-04T04:00:00Z' }),
  note({ id: 11, konteks: 'tahap3a-lapangan', peran_penulis: 'pic_balai', milik_saya: true, untuk_saya: false }),
] };

test('R28 note contexts map to server contexts (Tahap 3B per period, Tahap 5 not on the server)', () => {
  assert.deepEqual(serverNoteContext('stage1', 1), { konteks: 'tahap1', subkonteks: '' });
  assert.deepEqual(serverNoteContext('stage3a-field', 1), { konteks: 'tahap3a-lapangan', subkonteks: '' });
  assert.deepEqual(serverNoteContext('stage3b', 2), { konteks: 'tahap3b', subkonteks: '2' });
  assert.equal(serverNoteContext('audit2', 1), null);
});

test('server notes become R28 notes: own notes carry the principal id, notes for me carry the recipient id', () => {
  const [mine] = contextNotesFor(data, 'stage1', 1, 'server:5');
  assert.equal(mine.id, '7');
  assert.equal(mine.authorLabel, 'Direktorat / Pusat');
  assert.equal(mine.recipientId, 'server:5');
  assert.equal(mine.readAt, undefined);
  assert.equal(mine.notePhase, 'awal');
  assert.equal(mine.objectRef, 'Bukti kalibrasi');
  assert.deepEqual(contextNotesFor(data, 'stage3b', 2, 'server:5').map(n => n.id), ['8']);
  assert.deepEqual(contextNotesFor(data, 'stage3b', 1, 'server:5'), []);
  const [field] = contextNotesFor(data, 'stage3a-field', 1, 'server:5');
  assert.equal(field.authorId, 'server:5');
  assert.equal(field.authorLabel, 'PIC Balai / Pengguna Jasa');
  assert.notEqual(field.recipientId, 'server:5');
});

test('Tahap 2 shows the survey type notes and the notes for every survey', () => {
  const notes = stage2NotesFor(data, 'server:5');
  assert.deepEqual(notes.map(n => [n.id, n.surveyType, Boolean(n.readAt)]), [['9', 'IRI', false], ['10', 'Semua survei', true]]);
  assert.equal(notes[0].author, 'Direktorat / Pusat');
  assert.deepEqual(notes.map(n => n.forMe), data.catatan.filter(n => n.konteks === 'tahap2').map(n => n.untuk_saya), 'Tahap 2 knows which notes this account may mark read');
});

test('a note for me becomes a Notifikasi row that opens its stage', () => {
  const base = { id: 3, paket_id: 14, nama_paket: 'Paket A', konteks: 'tahap1', subkonteks: '', peran_penulis: 'direktorat' as const, objek: '',
    teks: 'Periksa', dibuat_pada: '2026-12-04T03:00:00Z', diubah_pada: null, ditarik_pada: null, dibaca_pada: null };
  const row = noteNotification(base);
  assert.equal(row.title, 'Catatan Direktorat · Tahap 1');
  assert.deepEqual(row.target, { module: 'workflow', packageId: '14', selection: '/documents:Kalibrasi & personel' });
  assert.equal(row.readAt, null);
  const period = noteNotification({ ...base, konteks: 'tahap3b', subkonteks: '2', diubah_pada: '2026-12-04T05:00:00Z' });
  assert.equal(period.title, 'Catatan Direktorat · Tahap 3B · Periode 2');
  assert.equal(period.target.period, 2);
  assert.equal(period.at, '2026-12-04T05:00:00Z');
  const field = noteNotification({ ...base, konteks: 'tahap3a-lapangan', peran_penulis: 'pic_balai', ditarik_pada: '2026-12-04T06:00:00Z' });
  assert.equal(field.title, 'Catatan Pengawasan Lapangan · Tahap 3A');
  assert.equal(field.text, 'Catatan ditarik oleh penulis.');
});
