import {BA_TEMPLATES,fieldsFor,type BaKind,type TemplateField,type BaSurveyScope} from './baTemplateModel';
export function baValuePresent(value:string|undefined){const text=value?.trim()??'';return !!text&&!/^(?:\[?BELUM DIISI\]?|[._]{3,})$/i.test(text);}
const conditional=/\b(bila|jika|apabila)\b.*\b(ada|dilakukan|diperlukan|digunakan|berlaku)|\bopsional\b/i;
const noteLike=/\b(catatan|keterangan|uraikan|rekomendasi|temuan|tindak lanjut|mitigasi|risiko|foto|dokumentasi|lampiran|bukti)\b/i;
const officialOnly=/\b(tanda tangan|bertanda tangan|ditandatangani|paraf|nip\.?|kepala satuan kerja|dibuat di)\b/i;
/** Template fields needed for a frontend draft/review. Official number/signature/TTE data is deliberately deferred. */
export function baFieldRequiredForDraft(field:TemplateField,all:TemplateField[],values:Record<string,string>={}){
 if(field.required===false){
  // Original acceptance volume tables have optional blank rows; a used row must be complete.
  if(field.target?.kind!=='cell'||field.section!=='Rincian data'||!/^\d+\.|^dst$/i.test(field.context.trim())||noteLike.test(field.label))return false;
  return all.some(item=>item.target?.kind==='cell'&&item.target.table===field.target?.table&&item.target.row===field.target?.row&&baFieldComplete(item,values[item.id]));
 }
 if(officialOnly.test(`${field.section??''} ${field.label} ${field.context}`))return false;
 // Checklist dengan pilihan N/A tetap perlu dijawab: N/A adalah keputusan eksplisit, bukan kolom kosong.
 if(conditional.test(`${field.section??''} ${field.label} ${field.context}`)&&!field.choices?.includes('N/A'))return false;
 if(field.required===true)return true;
 if(noteLike.test(field.label))return false;
 if(/^(diisi nomor dokumen|nomor ba|nomor:)$/i.test(field.label.trim()))return false;
 const duplicates=all.filter(item=>(item.section??'')===(field.section??'')&&item.label===field.label);
 if(duplicates.length>1&&duplicates[0].id!==field.id){
  // Additional template rows are optional until used; once started, require their data cells.
  if(!field.target||field.tableRow===undefined)return true;
  const rowFields=all.filter(item=>item.part===field.part&&item.target?.table===field.target?.table&&item.tableRow===field.tableRow);
  return rowFields.some(item=>baFieldComplete(item,values[item.id]));
 }
 return true;
}
/** Required/applicability is evaluated from the original template fields; local draft rules never invent official identity. */
export function baFieldErrors(kind:BaKind,survey:BaSurveyScope,fields:Record<string,string>){
 const template=BA_TEMPLATES.find(item=>item.id===kind);if(!template||survey==='Survei Pendahuluan'&&kind!=='penerimaan')return ['Format BA tidak tersedia.'];
 const applicable=fieldsFor(template,survey);
 const decision=applicable.find(field=>field.label==='Keputusan penerimaan');
 const adverse=decision&&['DITERIMA DENGAN CATATAN','DITOLAK'].includes(fields[decision.id]??'');
 const conditionalErrors:string[]=[];
 if(kind==='penerimaan'&&adverse){
  for(const [pattern,label] of [[/Catatan hasil audit|Catatan hasil pemeriksaan/i,'Catatan hasil pemeriksaan'],[/Tindakan perbaikan yang harus|Tindakan perbaikan/i,'Tindakan perbaikan']] as const){
   if(!applicable.some(field=>pattern.test(field.context)&&baFieldComplete(field,fields[field.id])))conditionalErrors.push(`${label} wajib diisi untuk keputusan dengan catatan atau ditolak.`);
  }
 }
 return [...conditionalErrors,...(kind==='penerimaan' &&!/^(19|20|21|22)\d{2}$/.test(fields.__year??'')?['Tahun pelaksanaan BA belum dilengkapi dengan empat digit.']:[]),...applicable.flatMap(field=>{
  const value=fields[field.id]?.trim()??'',required=baFieldRequiredForDraft(field,applicable,fields);
  if(required&&!baFieldComplete(field,value))return [`Isian ${field.label} belum dilengkapi.`];
  if(value&&field.choices&&!field.choices.includes(value))return [`Pilihan ${field.label} tidak sesuai formulir.`];
  return [];
 })];
}

export function baFieldComplete(field:TemplateField,value:string|undefined){
 return baValuePresent(value)&&value?.trim()!==field.placeholder&&(!field.choices||field.choices.includes(value?.trim()??''));
}
