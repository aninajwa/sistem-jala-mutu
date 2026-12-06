import type {listPackageDocuments} from './documentCatalog';
type Row=ReturnType<typeof listPackageDocuments>[number];
export function documentInsights(rows:Row[]){
 const records=[...new Map(rows.map(r=>[r.id,r])).values()];
 const buckets=[['Belum dibuat','unprepared'],['Draft','local-draft'],['Menunggu pemeriksaan','submitted-local'],['Perlu revisi / ditolak','revision'],['Pemeriksaan selesai','reviewed-local'],['Referensi / status lain','other']] as const;
 const groups=buckets.map(([label,status])=>({label,count:records.filter(r=>status==='unprepared'?r.status==='Belum dibuat':status==='local-draft'?r.localStatus==='local-draft'&&r.status!=='Belum dibuat':status==='revision'?['revision-requested-local','rejected-local'].includes(r.localStatus):status==='other'?!['local-draft','submitted-local','revision-requested-local','rejected-local','reviewed-local'].includes(r.localStatus):r.localStatus===status).length}));
 return {total:records.length,groups,stale:records.filter(r=>r.stale).length,packages:new Set(records.map(r=>r.identity.packageId)).size};
}
