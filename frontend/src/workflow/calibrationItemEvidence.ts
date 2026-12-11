import type {SourceDocument} from './sourceDocumentModel';
export type CalibrationEvidenceTarget={id:string;label:string;category:string;table:number;row:number;uploadAllowed:boolean};
/** Explicit mappings from the nine original calibration forms. Evidence controls do not change answers or pass/fail. */
const rows:Record<string,Record<number,number[]>>={"4012cd3e899722d8":{"1":[5],"3":[5],"10":[3],"11":[4,5,6]},"c0373e9fbdbcd58f":{"6":[7]},"5e082f210ca6976a":{"3":[2,3,4,5,6,7],"4":[2,3,4]},"bd492d0bf8d7f96d":{"2":[2],"5":[2,3,4,5]},"2fe9c6f09c5304d2":{"8":[10],"10":[5,9],"12":[8],"13":[3,8],"15":[2,8],"17":[8]},"196c4354dbc13ebe":{"2":[2],"6":[4,7],"8":[7,8],"9":[5,8],"10":[8],"11":[9],"13":[8],"17":[8]},"f44a9cd28e501485":{"4":[2],"5":[2,4,5,6,8],"6":[5,6,7,8,9,11],"8":[11],"10":[4],"11":[2,3,4,5,6,7,8,9,10,11,12,14,15],"13":[2,3,4,5,6]},"df3481c79197b876":{"2":[3,7,8],"3":[10]},"ad4bf0a35d4bcb1c":{"6":[2,3],"11":[4]}};
// Keep prior link identities readable. General confirmations and repeated summary rows do not need a new upload.
const noNewUpload:Record<string,Record<number,number[]>>={
 'bd492d0bf8d7f96d':{2:[2]}, // IRI 2.1 checks validity; upload the certificate at 5.4; retain prior links

 '4012cd3e899722d8':{10:[3]}, // summary of documentation, photos/sketch/BA have their own rows
 '2fe9c6f09c5304d2':{8:[10],10:[9],15:[2]}, // availability/completeness of forms, not additional evidence copies
 '196c4354dbc13ebe':{6:[7]}, // preparation of field form
 'f44a9cd28e501485':{5:[6],6:[7,8,9],8:[11],10:[4]}, // availability, approval and summaries; explicit reports/photo/sketch rows retained
 'df3481c79197b876':{2:[7]}, // availability of standard form
};
export function calibrationEvidenceTargets(document:SourceDocument):CalibrationEvidenceTarget[]{
 if(document.phase!=='calibration')return [];
 const mapping=rows[document.id];if(!mapping)return [];
 return document.tables.flatMap(table=>(mapping[table.table]??[]).flatMap(row=>{
  const cells=table.rows[row-1];if(!cells)return [];
  const sampling=document.survey==='Jembatan'&&table.table===13;
  const label=sampling?`Sampling elemen ${cells[0]}`:[cells[0],cells[1]].filter(Boolean).join(' · ');
  const category=sampling?'Dokumentasi validasi lapangan':'Bukti pemeriksaan';
  return [{id:`${document.id}:t${table.table}:r${row}`,label,category,table:table.table,row,uploadAllowed:!noNewUpload[document.id]?.[table.table]?.includes(row)}];
 }));
}
export function calibrationEvidenceTarget(document:SourceDocument,table:number,row:number){return calibrationEvidenceTargets(document).find(target=>target.table===table&&target.row===row);}
