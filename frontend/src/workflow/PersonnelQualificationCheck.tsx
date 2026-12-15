import {useState} from 'react';
import type {SurveyType} from './model';
import {personnelRoleRequirement,personnelRoleKinds,personnelQualificationChecks,summarizePersonnelChecks,type PersonnelRoleKind,type PersonnelCheckId} from './personnelQualification';

/** Guided examination of the person actually selected for the assignment.
 * Existing API persists only two summaries; detail remains an unsaved working checklist.
 * No automatic certification, and no false claim that absent criteria have been verified.
 */
export function PersonnelQualificationCheck({survey,person,qualificationValid,trainingVerified,onApply}:{survey:SurveyType;person:string;qualificationValid:boolean;trainingVerified:boolean;onApply:(result:{qualificationValid:boolean;trainingVerified:boolean})=>void}){
 const [kind,setKind]=useState<PersonnelRoleKind|''>('');
 const [checked,setChecked]=useState<Partial<Record<PersonnelCheckId,boolean>>>({});
 const [applied,setApplied]=useState(false);
 const checks=kind?personnelQualificationChecks(survey,kind):[];
 const result=kind?summarizePersonnelChecks(survey,kind,checked):undefined;
 function selectRole(value:PersonnelRoleKind|'') {setKind(value);setChecked({});setApplied(false);}
 return <section className="stage1-record" aria-label="Pemeriksaan kualifikasi personel">
  <h4>Pemeriksaan kualifikasi personel</h4>
  <p className="wf-note">{person?`Personel: ${person}`:'Pilih personel pada penugasan terlebih dahulu.'} · KAK 2026 Bab 17</p>
  <div className="wf-field"><label>Jabatan personel<select aria-label="Jabatan personel yang diperiksa" value={kind} disabled={!person.trim()} onChange={e=>selectRole(e.target.value as PersonnelRoleKind|'')}><option value="">Pilih jabatan sesuai penugasan</option>{personnelRoleKinds.map(value=><option value={value} key={value}>{personnelRoleRequirement(survey,value).role}</option>)}</select></label></div>
  {kind&&<><p className="wf-note">Centang setelah bukti diperiksa dan persyaratan dinyatakan terpenuhi.</p><div className="calibration-form-checks">{checks.map(row=><label className="wf-field" key={row.id}><span><input type="checkbox" checked={!!checked[row.id]} onChange={e=>{setChecked(old=>({...old,[row.id]:e.target.checked}));setApplied(false);}}/> {row.label}</span><small>{row.requirement}</small></label>)}</div>
  {result&&(result.qualification===null||result.training===null)&&<p className="wf-note">{result.qualification===null?'KAK tidak menetapkan ambang kualifikasi umum tersendiri untuk tenaga pendukung. ':''}{result.training===null?'KAK tidak menetapkan persyaratan pelatihan khusus untuk jabatan ini. ':''}Catat ketentuan yang berlaku sesuai penugasan; jangan menandai bukti yang belum diperiksa.</p>}
  <button type="button" className="wf-button" disabled={!result||applied} onClick={()=>{if(!result)return;onApply({qualificationValid:result.qualification===true,trainingVerified:result.training===true});setApplied(true);}}>Terapkan hasil pemeriksaan</button>
  {applied&&<p role="status" className="wf-note">Ringkasan diperbarui. Simpan penugasan untuk mencatatnya.</p>}
  <p className="wf-note">Sistem saat ini mencatat ringkasan kualifikasi dan pelatihan. Rincian pemeriksaan pada panel ini belum tersimpan sebagai catatan tersendiri.</p></>}
  <dl className="stage1-facts"><div><dt>Ringkasan kualifikasi</dt><dd>{qualificationValid?'Memenuhi':'Belum memenuhi / belum diperiksa'}</dd></div><div><dt>Ringkasan pelatihan</dt><dd>{trainingVerified?'Terverifikasi':'Belum terverifikasi'}</dd></div></dl>
  <button type="button" className="wf-button" disabled={!qualificationValid&&!trainingVerified} onClick={()=>{setChecked({});setApplied(false);onApply({qualificationValid:false,trainingVerified:false});}}>Reset ringkasan pemeriksaan</button>
 </section>;
}
