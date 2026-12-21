import type { Principal } from '../workflow/repository/contracts';
import { readLocalReports } from './adapter';
import type { OperationalWorkflowState } from '../workflow/model';
import { REPORT_NAMES, type ReportFilter, type ReportKind } from './model';
import { filterError, filterReport, matchesReportSearch } from './query';
import { csvCell } from '../lib/csvCell';
export { csvCell } from '../lib/csvCell';
export function createReportCsv(packages:Record<string,OperationalWorkflowState>,principal:Principal,kind:ReportKind,filter:ReportFilter,search = ""){
 const snapshot=readLocalReports(packages,principal,kind);
 if(snapshot.denied)throw new Error('Ekspor teknis tidak tersedia untuk peran ini.');
 if(filterError(filter))throw new Error(filterError(filter));
 const rows=filterReport(snapshot.rows[kind],filter).filter(row => matchesReportSearch(row, search));
 if(!rows.length)throw new Error('Tidak ada rekaman untuk diekspor pada filter ini.');
 const period=`${filter.start||'Tanpa batas awal'} s.d. ${filter.end||'Tanpa batas akhir'}`;
 const table=[['Laporan',REPORT_NAMES[kind]],['Sifat','Informatif; bukan dokumen resmi atau keputusan pengesahan'],['Sumber',principal.source === 'server' ? 'Rekap dari data paket yang dimuat dari server; tanpa layanan ekspor resmi' : 'Data demo atau pencatatan lokal di perangkat ini'],['Peran',principal.role],['Periode',period],['Filter paket',filter.packageId||'Semua paket dalam penugasan'],['Filter Balai',filter.balai||'Semua dalam penugasan'],['Filter survei',filter.survey||'Semua'],['Filter status',filter.status||'Semua'],['Filter tahap',filter.stage||'Semua'],...(kind==='activities'||kind==='corrections'?[['Filter ruas',filter.road||'Semua']]:[]),['Pencarian',search.trim()||'Semua'],['Peringatan data',snapshot.warnings.join(' | ')||'Tidak ada identitas ganda'],['ID Paket','Nama paket','Balai','Jenis survei','Tanggal','Dasar tanggal','Status sumber','Referensi','Konteks','Tahap','Periode','Audit tingkat','Bukti / catatan',...(kind==='activities'||kind==='corrections'?['Ruas']:[])],...rows.map(r=>[r.packageId,r.packageName,r.balai,r.survey,r.date||'Tanggal belum tersedia',r.dateBasis,r.status,r.reference,r.context,r.stage||'',String(r.period??''),String(r.auditLevel??''),r.evidence||'',...(kind==='activities'||kind==='corrections'?[r.road||'']:[])])];
 return {filename:`jala-${kind}-${filter.start||'awal'}-${filter.end||'akhir'}.csv`,content:'\uFEFF'+table.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n',count:rows.length};
}
export function downloadReport(file:ReturnType<typeof createReportCsv>){
 const url=URL.createObjectURL(new Blob([file.content],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download=file.filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
