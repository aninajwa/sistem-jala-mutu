import {useState} from 'react';
import type {SurveyType} from './model';
import {personnelRoleRequirement,personnelRoleKinds,type PersonnelRoleKind} from './personnelQualification';
export function PersonnelQualificationGuide({survey}:{survey:SurveyType}){
 const [kind,setKind]=useState<PersonnelRoleKind>('expert');
 const r=personnelRoleRequirement(survey,kind);
 return <details className="stage1-record"><summary><strong>Acuan kualifikasi personel</strong></summary><div className="wf-field"><label>Jabatan yang diperiksa<select value={kind} onChange={e=>setKind(e.target.value as PersonnelRoleKind)}>{personnelRoleKinds.map(value=><option key={value} value={value}>{personnelRoleRequirement(survey,value).role}</option>)}</select></label></div><dl className="stage1-facts"><div><dt>Pendidikan</dt><dd>{r.education}</dd></div><div><dt>Sertifikat / keanggotaan</dt><dd>{r.credential}</dd></div><div><dt>Pengalaman</dt><dd>{r.experience}</dd></div>{r.training&&<div><dt>Pelatihan</dt><dd>{r.training}</dd></div>}{r.additional&&<div><dt>Persyaratan tambahan</dt><dd>{r.additional}</dd></div>}</dl><p className="wf-note">Bandingkan dengan bukti dan jabatan pada penugasan personel. Acuan KAK 2026 Bab 17.</p></details>;
}
