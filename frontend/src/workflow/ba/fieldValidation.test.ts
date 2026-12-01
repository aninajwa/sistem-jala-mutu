import test from 'node:test';import assert from 'node:assert/strict';
import {BA_TEMPLATES} from './baTemplateModel';import {baFieldErrors,baFieldRequiredForDraft} from './fieldValidation';
test('nomor resmi, NIP, tanda tangan dan field kondisional tidak dipaksa pada draft lokal',()=>{
 for(const template of BA_TEMPLATES){const fields=template.fields;
  for(const field of fields.filter(f=>/tanda tangan|nip|dibuat di/i.test(`${f.label} ${f.context}`)))assert.equal(baFieldRequiredForDraft(field,fields),false);
  const official=fields.find(f=>/^(diisi nomor dokumen|nomor ba|nomor:)$/i.test(f.label.trim()));if(official)assert.equal(baFieldRequiredForDraft(official,fields),false);
 }
});

test('tahun BA penerimaan harus diisi eksplisit dan tidak mewarisi jam simulasi',()=>{
 assert.ok(baFieldErrors('penerimaan','IRI',{}).some(error=>error.startsWith('Tahun pelaksanaan')));
 assert.ok(baFieldErrors('penerimaan','IRI',{__year:'tahun ini'}).some(error=>error.startsWith('Tahun pelaksanaan')));
 assert.equal(baFieldErrors('penerimaan','IRI',{__year:'2026'}).some(error=>error.startsWith('Tahun pelaksanaan')),false);
});


test('butir kondisional checklist dengan pilihan N/A wajib dijawab eksplisit',()=>{
 const audit=BA_TEMPLATES.find(template=>template.id==='audit');
 assert.ok(audit);
 const drone=audit.fields.find(field=>field.label==='Dokumentasi drone (jika ada) tersedia');
 assert.ok(drone);
 assert.equal(baFieldRequiredForDraft(drone,audit.fields),true);
 assert.ok(baFieldErrors('audit','Lereng',{}).some(error=>error.includes(drone.label)));
 assert.equal(baFieldErrors('audit','Lereng',{[drone.id]:'N/A'}).some(error=>error.includes(drone.label)),false);
 const video=audit.fields.find(field=>field.label==='Data video survei tersedia (khusus untuk PCI berbasis AI)');
 assert.ok(video);
 assert.ok(baFieldErrors('audit','PCI',{}).some(error=>error.includes(video.label)));
 assert.equal(baFieldErrors('audit','PCI',{[video.id]:'N/A'}).some(error=>error.includes(video.label)),false);
});

test('a partially populated additional table row requires its remaining data cells',()=>{
 const base={part:'word/document.xml',paragraph:1,match:1,placeholder:'___',section:'Pengukuran',context:'',target:{kind:'cell',table:1}};
 const fields=[{...base,id:'a',label:'Nilai',tableRow:1},{...base,id:'b',label:'Nilai',tableRow:2},{...base,id:'c',label:'Ruas',tableRow:2}];
 assert.equal(baFieldRequiredForDraft(fields[1],fields,{}),false);
 assert.equal(baFieldRequiredForDraft(fields[1],fields,{c:'Ruas A'}),true);
});

test('preliminary acceptance is a separate template scope with required decision and source appendix',()=>{
 const t=BA_TEMPLATES.find(t=>t.id==='penerimaan')!;
 assert.deepEqual(t.bodyRanges['Survei Pendahuluan'],[202,248]);
 const fields=t.fields.filter(f=>f.survey==='Survei Pendahuluan');
 assert.equal(fields.length,46);assert.equal(t.scopeAttachmentRequirements?.['Survei Pendahuluan'].length,6);
 const decision=fields.find(f=>f.label==='Keputusan penerimaan')!;
 assert.ok(baFieldErrors('penerimaan','Survei Pendahuluan',{[decision.id]:'DITOLAK'}).some(e=>e.includes('Catatan hasil pemeriksaan wajib')));
 const road=fields.find(f=>f.label==='Nama Ruas'&&f.tableRow===1)!;
 const length=fields.find(f=>f.label==='Panjang (KM)'&&f.tableRow===1)!;
 assert.equal(baFieldRequiredForDraft(length,fields,{[road.id]:'Ruas A'}),true);
 assert.ok(baFieldErrors('audit','Survei Pendahuluan',{}).includes('Format BA tidak tersedia.'));
});

test('penerimaan isolates every source body scope without duplicate field identities',()=>{
 const t=BA_TEMPLATES.find(t=>t.id==='penerimaan')!;
 assert.equal(new Set(t.fields.map(f=>f.id)).size,t.fields.length);
 assert.equal(Object.keys(t.bodyRanges).length,9);
 for(const field of t.fields)assert.ok(field.survey&&t.bodyRanges[field.survey],field.id);
 for(const survey of Object.keys(t.bodyRanges)){
  const scoped=t.fields.filter(f=>f.survey===survey);
  assert.ok(scoped.length>0,survey);
  assert.equal(scoped.filter(f=>f.label==='Keputusan penerimaan').length,1,survey);
 }
});
