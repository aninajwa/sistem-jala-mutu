import type {SurveyType} from './model';
export type PersonnelRequirement={role:string;education:string;credential:string;experience:string;training?:string;additional?:string};
const training='Pelatihan/penyegaran/kegiatan QA-QC Ditjen Bina Marga dalam 3 tahun terakhir.';
const civil='S1 atau D4 Teknik Sipil dari perguruan tinggi yang memenuhi ketentuan KAK.';
const road='SKA Ahli Muda Teknik Jalan, diterbitkan Asosiasi Profesi dan terdaftar LPJK.';
const pavement:PersonnelRequirement={role:'Ahli Perkerasan',education:civil,credential:road,experience:'Pengalaman kerja sesuai minimal 2 tahun.',training};
const roadExpert:PersonnelRequirement={role:'Ahli Teknik Jalan',education:civil,credential:road,experience:'Pengalaman kerja sesuai minimal 2 tahun.',training};
const requirements:Record<SurveyType,PersonnelRequirement>={
 IRI:pavement, PCI:pavement, Lendutan:pavement, RNI:roadExpert, Drainase:roadExpert,
 Lereng:{role:'Ahli Geologi',education:'S1 atau D4 Teknik Geologi dari perguruan tinggi yang memenuhi ketentuan KAK.',credential:'Keanggotaan bidang geologi IAGI atau SKK Ahli Geologi Muda Pekerjaan Konstruksi dari LSP berlisensi BNSP, berlaku hingga survei lereng berakhir.',experience:'Pengalaman 2 tahun dalam desain jalan.',training},
 Jembatan:{role:'Ahli Teknik Jembatan',education:civil,credential:'SKK Ahli Muda Teknik Jembatan atau Ahli Rehabilitasi Jembatan dari LSP berlisensi BNSP, atau SKA bidang tersebut dari Asosiasi Profesi terdaftar LPJK, berlaku hingga survei jembatan berakhir.',experience:'Pengalaman kerja sesuai minimal 2 tahun.',training,additional:'Pengalaman evaluasi jembatan khusus sesuai Permen PUPR 10/2022 atau akan mengikuti pelatihan Ditjen Bina Marga.'},
 'Lalu Lintas':{role:'Ahli Teknik Lalu Lintas',education:'S1 atau D4 Teknik Sipil/Transportasi dari perguruan tinggi yang memenuhi ketentuan KAK.',credential:road,experience:'Pengalaman kerja sesuai minimal 2 tahun.',training},
};
/** KAK 2026 Bab 17: tenaga ahli terkait jenis survei, bukan syarat setiap operator/PIC. */
export function personnelRequirement(type:SurveyType):PersonnelRequirement{return requirements[type];}

/** KAK 2026 Bab 17: these are role references, not a finding that the assigned person holds a role. */
export type PersonnelRoleKind='expert'|'leader'|'safety'|'assistant'|'geodesy'|'support';
export const personnelRoleKinds:PersonnelRoleKind[]=['expert','leader','safety','assistant','geodesy','support'];
const internalTraining='Pelatihan/penyegaran/kegiatan QA-QC internal Penyedia atau Ditjen Bina Marga, sebelum mobilisasi atau setelah masuk periode pekerjaan.';
export function personnelRoleRequirement(survey:SurveyType,kind:PersonnelRoleKind):PersonnelRequirement {
 if(kind==='expert')return personnelRequirement(survey);
 if(kind==='leader')return {role:'Ketua Tim',education:'S1 Teknik Sipil dari perguruan tinggi yang memenuhi ketentuan KAK.',credential:'SKA Ahli Madya Teknik Jalan dari Asosiasi Profesi terdaftar LPJK.',experience:'Pengalaman sesuai minimal 5 tahun.',training,additional:'Memberikan penjelasan tugas dan tanggung jawab kepada seluruh personel, dibuktikan dalam laporan tertulis.'};
 if(kind==='safety')return {role:'Ahli K3',education:'D4 atau S1 dari perguruan tinggi yang memenuhi ketentuan KAK.',credential:'SKA Ahli Muda K3 sesuai ketentuan BNSP, LSP dan Kemnaker dalam KAK.',experience:'Pengalaman sesuai minimal 1 tahun.'};
 if(kind==='geodesy')return {role:'Asisten Tenaga Ahli Geodesi',education:'S1 Teknik Geodesi.',credential:'Tidak disebutkan sertifikat khusus dalam ketentuan jabatan ini.',experience:'Pengalaman bidang jalan minimal 1 tahun.',training:internalTraining};
 if(kind==='support')return {role:'Tenaga Pendukung Lapangan',education:'Mengikuti kebutuhan dan metode pelaksanaan kegiatan.',credential:'Tidak disebutkan sertifikat umum tersendiri dalam ketentuan tenaga pendukung.',experience:'Tidak disebutkan ambang pengalaman umum dalam ketentuan ini.',training:internalTraining,additional:'Pelatihan berlaku bagi surveior, teknisi, operator dan supir yang mengikuti survei/inspeksi lapangan.'};
 return {role:'Asisten Tenaga Ahli · '+survey,education:survey==='Lereng'?'S1 Teknik Geologi.':'S1 Teknik Sipil.',credential:'Tidak disebutkan sertifikat khusus dalam ketentuan jabatan ini.',experience:survey==='Jembatan'?'Pengalaman pemeriksaan jembatan minimal 1 tahun.':'Pengalaman bidang jalan minimal 1 tahun.',training:internalTraining};
}

export type PersonnelCheckId='education'|'credential'|'experience'|'training'|'additional';
export type PersonnelCheck={id:PersonnelCheckId;label:string;requirement:string};
/** Only explicit Bab 17 requirements are checkable. The role is selected by the examiner, never inferred from the person's name. */
export function personnelQualificationChecks(survey:SurveyType,kind:PersonnelRoleKind):PersonnelCheck[]{
 const r=personnelRoleRequirement(survey,kind);
 const rows:PersonnelCheck[]=[];
 if(kind!=='support')rows.push({id:'education',label:'Pendidikan',requirement:r.education});
 if(['expert','leader','safety'].includes(kind))rows.push({id:'credential',label:'Sertifikat / keanggotaan',requirement:r.credential});
 if(kind!=='support')rows.push({id:'experience',label:'Pengalaman',requirement:r.experience});
 if(r.training)rows.push({id:'training',label:'Pelatihan',requirement:r.training});
 // The leader's written briefing is a task, not a prerequisite qualification.
 if(kind==='expert'&&survey==='Jembatan'&&r.additional)rows.push({id:'additional',label:'Pemeriksaan jembatan khusus',requirement:r.additional});
 return rows;
}
export function summarizePersonnelChecks(survey:SurveyType,kind:PersonnelRoleKind,checked:Partial<Record<PersonnelCheckId,boolean>>){
 const items=personnelQualificationChecks(survey,kind),qualification=items.filter(row=>row.id!=='training');
 return {qualification:qualification.length?qualification.every(row=>checked[row.id]===true):null,training:items.some(row=>row.id==='training')?checked.training===true:null};
}
