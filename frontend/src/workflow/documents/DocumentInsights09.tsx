import type {listPackageDocuments} from './documentCatalog';
type Row=ReturnType<typeof listPackageDocuments>[number];
import { documentInsights } from './documentInsightModel';
export { documentInsights } from './documentInsightModel';
export function DocumentInsights09({rows}:{rows:Row[]}){
 const data=documentInsights(rows);
 return <section className="cp09-insights" aria-label="Ringkasan Dokumen Mutu"><h3>Status dokumen dan tugas</h3><p>{data.total} identitas dokumen unik · {data.packages} paket · {data.stale} referensi sumber berubah.</p>{!data.total?<p role="status">Belum ada dokumen sesuai filter.</p>:<figure aria-label="Distribusi status dokumen lokal"><dl>{data.groups.map(group=><div className="cp09-insight-row" key={group.label}><dt>{group.label}</dt><dd className="cp09-bar" aria-hidden="true"><span style={{width:`${group.count/data.total*100}%`}}/></dd><dd>{group.count}</dd></div>)}</dl><figcaption>Cakupan: {data.total} dokumen dan tugas berdasarkan filter. Pemeriksaan selesai belum berarti BA disahkan.</figcaption></figure>}</section>;
}
