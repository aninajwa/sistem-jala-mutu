import type {SourceDocument} from './sourceDocumentModel';
// Select only explicit evidence availability rows from the original source catalog.
const rows:Record<string,readonly string[]>={
 'e44f65b98716f656':["10:2", "16:2"],
 'b685b0ad7196aefe':["7:10"],
 'f5d636d530a507d7':["5:11", "6:2", "6:10"],
 '2ebef0343273cb5e':["12:5"],
 '4be5f6719eed76a1':["8:5", "8:6"],
 'c95d9b5787a25074':["5:5", "6:6"],
 'da509e2bc14972be':["11:5"],
 '5e082f210ca6976a-ongoing':["17:7"],
 '92189075e1079af9':["3:9", "3:10"],

 'bd492d0bf8d7f96d-consistency':['11:5','11:6'],
 'f69354a32e76ae8e':['2:3','2:5','3:12'],
 '624bbf69f2da7dbf':['2:4'],
 '11a21a92763df302':['6:6','8:5','9:5'],
 'e9da17fcbe791f04':['14:2','14:3','14:4','14:5','14:6','19:2','19:3','19:4','19:5','19:6'],
 '688f81b130b19d11':['5:10'],
 'bb15280317d77d2c':['4:7','21:4','21:6'],
 '5c3d9dab26b1eef3':['4:2','4:3','4:4','4:5','4:6','4:7','4:8','4:9','4:10','4:11','4:12'],
 '8b0578aeb2926138':['3:8','4:3','4:5','4:6','4:7','4:10'],
 'bcc2b76ed6b7293a':['5:11','7:10'],
 '7e3a7fcdcb780a6e':['3:10','3:12'],
 'bf5f69f73c590c99':['3:3','3:5','12:2','12:3'],
 '25335db7e851b08e':['2:7','11:2','11:4','11:5'],
 'd365d74b06494499':['5:8','17:2','17:3','17:9'],
 '44e8e820776134be':['3:2','3:7','3:8','5:5','17:6','19:3','21:7'],
};
export function periodicEvidenceTarget(document:SourceDocument,table:number,row:number,label:string){
 if(!['consistency','internal','periodic14'].includes(document.phase)||!rows[document.id]?.includes(`${table}:${row}`))return undefined;
 return {id:`${document.id}-t${table}-r${row}`,label,category:label};
}

/** Lendutan's active internal/joint manual form is separate from source-document tables. */
export function lendutanPeriodEvidenceTarget(phase:'internal'|'periodic14',field:string){
 const items:Record<string,Record<string,[string,string]>>={internal:{'Pemeriksaan kesesuaian hasil dengan metode yang ditetapkan':['method-results','Hasil pemeriksaan metode / pengukuran'],'Validasi koordinat dan kesesuaian dengan sistem referensi lokasi':['coordinates','Peta / daftar koordinat'],'Tindakan perbaikan':['correction','Bukti tindakan perbaikan']},periodic14:{'Sampling data':['sample-results','Hasil pemeriksaan titik sampel'],'Pemeriksaan peralatan':['equipment','Bukti pemeriksaan peralatan'],'sampleReference':['sample-list','Daftar titik sampel']}};
 const item=items[phase]?.[field];return item?{id:item[0],label:item[1],category:item[1]}:undefined;
}

/** Existing source categories that refer to the same evidence as mapped checklist rows.
 * Keep old categories visible in the archive; prevent a second new upload control.
 * Do not infer synonyms for unrelated phase-wide reports or photos of verification activity. */
const duplicateGeneralCategories:Record<string,readonly string[]>={
 '5c3d9dab26b1eef3':['Dokumentasi foto jembatan','Foto-foto kerusakan utama'],
 '8b0578aeb2926138':['Dokumentasi foto representatif jembatan yang diperiksa','Foto-foto kerusakan utama yang ditemukan'],
};
export function periodicGeneralUploadCategories(document:SourceDocument,categories:readonly string[],rowLabels:readonly string[]){
 const normalize=(label:string)=>label.trim().toLowerCase();
 const covered=new Set([...rowLabels,...(duplicateGeneralCategories[document.id]??[])].map(normalize));
 return [...new Set(categories)].filter(label=>!covered.has(normalize(label)));
}
