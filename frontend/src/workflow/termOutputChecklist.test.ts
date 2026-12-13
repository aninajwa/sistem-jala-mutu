import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_WORKFLOW } from './model';
import { termOutputChecklist } from './termOutputChecklist';
const fresh=()=>structuredClone(INITIAL_WORKFLOW);
test('KAK T1 includes preliminary report and SMKK, without inventing confirmation',()=>{
 const s=fresh();s.project.preparation.reportApproval='Draft';
 const rows=termOutputChecklist(s,'T1');assert.equal(rows.length,5);assert.equal(rows.find(r=>r.id==='laporan-pendahuluan')?.status,'Belum tercatat');assert.equal(rows.find(r=>r.id==='smkk')?.status,'Perlu konfirmasi');
 s.project.preparation.reportApproval='Disetujui';assert.equal(termOutputChecklist(s,'T1').find(r=>r.id==='laporan-pendahuluan')?.status,'Tercatat');
});
test('T2 only lists contracted surveys and optional special bridge report',()=>{
 const s=fresh();s.project.surveyTypes=['IRI','PCI'];const rows=termOutputChecklist(s,'T2');assert.ok(rows.some(r=>r.id==='olah-PCI'));assert.ok(!rows.some(r=>r.id==='olah-RNI'));assert.equal(rows.find(r=>r.id==='jembatan-khusus')?.status,'Tidak berlaku');assert.equal(rows.find(r=>r.id==='ba-balai')?.status,'Belum tercatat');
});
test('T3 uses actual VALID and does not infer report availability',()=>{
 const s=fresh();s.submission.validationStatus='VALID';s.submission.validationMessage='Bukti unggah 001';const rows=termOutputChecklist(s,'T3');assert.equal(rows.find(r=>r.id==='upload')?.status,'Tercatat');assert.equal(rows.find(r=>r.id==='laporan-survei')?.status,'Perlu konfirmasi');
});
test('T4 excludes IRI on non IRI packages and requires final report reference',()=>{
 const s=fresh();s.project.surveyTypes=['PCI'];s.acceptance.finalReport=true;const rows=termOutputChecklist(s,'T4');assert.equal(rows.find(r=>r.id==='upload-ii')?.status,'Tidak berlaku');assert.equal(rows.find(r=>r.id==='laporan-akhir')?.status,'Belum tercatat');
});
test('checklist projection does not change acceptance, dates or payment',()=>{
 const s=fresh();const before=JSON.stringify(s);for(const id of ['T1','T2','T3','T4'] as const) termOutputChecklist(s,id);assert.equal(JSON.stringify(s),before);
});

test('BA Balai and Direktorat only count current unique passing audit evidence',()=>{
 const s=fresh(); const a=s.audits.find(x=>x.level===2)!, b=s.audits.find(x=>x.level===3)!;
 a.status='Lulus';a.requiresReview=false;a.baNumber='BA-BALAI'; b.status='Lulus';b.requiresReview=false;b.baNumber='BA-DIREKTORAT';
 const get=(id:'T2'|'T3',key:string)=>termOutputChecklist(s,id).find(r=>r.id===key)!;
 assert.equal(get('T2','ba-balai').reference,'BA-BALAI'); assert.equal(get('T3','ba-direktorat').status,'Tercatat');
 a.requiresReview=true; assert.equal(get('T2','ba-balai').status,'Belum tercatat');assert.equal(get('T2','ba-balai').reference,undefined);
 s.audits.push({...b}); assert.equal(get('T3','ba-direktorat').status,'Belum tercatat');assert.equal(get('T3','ba-direktorat').reference,undefined);
});
test('T2 collection counts only in-scope distinct records, never confirms volume',()=>{
 const s=fresh();s.project.surveyTypes=['IRI'];s.project.routes=['A'];
 const record={id:'one',surveyType:'IRI',road:'A',date:'2027-05-01',state:'Tercatat'} as typeof s.dailyRecords[number];
 s.dailyRecords=[record,{...record},{...record,id:'two',road:'B'},{...record,id:'three',date:'2027-08-01'}];
 const r=termOutputChecklist(s,'T2').find(r=>r.id==='kumpul-IRI')!;
 assert.equal(r.status,'Perlu konfirmasi');assert.match(r.reference??'',/^1 rekaman/);
});

test('T3 tidak menandai VALID tanpa referensi unggah',()=>{const s=fresh();s.submission.validationStatus='VALID';s.submission.validationMessage=' ';assert.equal(termOutputChecklist(s,'T3').find(r=>r.id==='upload')?.status,'Belum tercatat');});
