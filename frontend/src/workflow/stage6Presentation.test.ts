import test from 'node:test';
import assert from 'node:assert/strict';
import { termProgressLabel, stage6TabsForRole, stage6MonitorTabsForRole } from './stage6Presentation';

test('Penyedia selalu dapat menelusuri semua survei; IRI Semester II bukan tab utama',()=>{
  for(const iri of [true,false])assert.deepEqual(stage6TabsForRole('Penyedia Jasa / Ketua Tim',iri).map(x=>x.id),['overview','surveys','terms','documents']);
});
test('Balai memisahkan pemeriksaan, keputusan, dan dokumen',()=>{
  assert.deepEqual(stage6TabsForRole('PIC Balai / Pengguna Jasa',true).map(x=>x.id),['overview','criteria','decision','documents']);
});
test('Direktorat mengawasi tanpa tab catatan (Catatan Direktorat hanya Tahap 0-4), Admin hanya administrasi',()=>{
  assert.deepEqual(stage6MonitorTabsForRole('Direktorat / Pusat').map(x=>x.id),['overview','audit','documents']);
  assert.deepEqual(stage6MonitorTabsForRole('Admin').map(x=>x.id),['overview','terms','documents','history']);
  assert.equal(stage6MonitorTabsForRole('Admin').some(t=>t.id==='notes'||t.id==='audit'),false);
});


test('termin status distinguishes recorded progress from completion',()=>{
  assert.equal(termProgressLabel({complete:false}), 'Belum ada progres');
  assert.equal(termProgressLabel({complete:false,progress:0}), 'Belum ada progres');
  assert.equal(termProgressLabel({complete:false,progress:100}), 'Berjalan');
  assert.equal(termProgressLabel({complete:true,progress:0}), 'Selesai');
});
