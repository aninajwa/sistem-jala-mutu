import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoWorkflow} from '../workflow/demoScenario';
import {groupAdminReviewReasons,adminAuditBlockers} from './adminMonitoringPresentation';
import {adminAuditRows,adminAuditCounts,adminReviewRows} from '../workflow/monitoringProjection';
import {balaiReviewQueue} from '../workflow/balaiReviewQueue';

test('groups production reasons without dropping original observations',()=>{
 const reason='Laporan belum disetujui. IRI: Alat belum diperiksa. PCI: Hasil belum sesuai. IRI: Bukti belum ada.';
 assert.deepEqual(groupAdminReviewReasons(reason),[{label:'Persyaratan umum',items:['Laporan belum disetujui.']},{label:'IRI',items:['Alat belum diperiksa.','Bukti belum ada.']},{label:'PCI',items:['Hasil belum sesuai.']}]);
});
test('read-only audit prerequisites do not replace recorded decisions or Level 2 handover policy',()=>{
 const p=createDemoWorkflow('complete');p.submission.validationStatus='Draft';p.submission.reviewHandoverReference='TEST-HANDOVER';p.audits[0].status='Lulus';p.audits[1].status='Lulus';p.audits[2].status='Dalam Review';
 const before=JSON.stringify(p);
 assert.ok(adminAuditBlockers(p,3).includes('Penyerahan belum VALID.'));
 assert.deepEqual(adminAuditBlockers(p,2),[]);
 p.audits[1].status='Belum Dimulai';assert.ok(!adminAuditBlockers(p,2).some(x=>x.includes('status VALID')));
 p.audits[1].status='Lulus';assert.equal(JSON.stringify(p),before);
});
test('Admin review uses exact Balai operational records; audit buckets sum to actual records; read-only',()=>{
 const p=createDemoWorkflow('complete');p.audits[2].requiresReview=true;const packages={[p.project.id]:p};const before=JSON.stringify(packages);
 assert.deepEqual(adminReviewRows(packages),balaiReviewQueue(packages).filter(r=>['Tahap 0','Tahap 2','Tahap 3B','Tahap 4'].includes(r.stage)));
 const rows=adminAuditRows(packages);assert.equal(adminAuditCounts(rows).reduce((a,b)=>a+b,0),rows.length);
 assert.equal(JSON.stringify(packages),before);
});
