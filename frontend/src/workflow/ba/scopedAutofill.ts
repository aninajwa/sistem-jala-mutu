import {scopedVolumeRules,scopedVolumeErrors} from './scopedVolume';
import {fieldsFor,type BaTemplate,type BaSurveyScope} from './baTemplateModel';
import {scopedEvidenceFor} from './scopedEvidence';
import type {BaIdentity} from './documentIdentity';
import type {OperationalWorkflowState} from '../model';
/** Only fill values supported by the captured evidence, never by the live contract. */
export function scopedAutofill(template:BaTemplate,state:OperationalWorkflowState,id:BaIdentity):Record<string,string>{
 const evidence=scopedEvidenceFor(state,id);if(!evidence||template.id!==id.kind)return {};
 const roads=[...new Set(evidence.records.map(r=>r.road))];const values:Record<string,string>={};
 for(const f of fieldsFor(template,id.survey as BaSurveyScope)){
  const label=f.label.toLowerCase().trim();const row=f.tableRow??0;let value:string|undefined;
  if(id.kind==='bertahap'&&f.section?.startsWith('3.1 ')&&row>0){
   const road=roads[row-1];if(!road)continue;
   const records=evidence.records.filter(r=>r.road===road);const dates=[...new Set(records.map(r=>r.date))].sort();
   if(label==='jenis survei')value=id.survey;if(label==='ruas')value=road;if(label==='tanggal')value=dates.join(', ');
  }
  if(id.kind==='penerimaan'&&f.section==='Rincian data'&&f.target?.kind==='cell'&&f.target.table!==undefined&&f.target.table%2===0&&row>0){
   const road=roads[row-1];const records=evidence.records.filter(r=>r.road===road);const record=records.length===1?records[0]:undefined;
   if(label==='nama ruas'&&id.survey!=='Lalu Lintas')value=road;
   if(label==='no. ruas'&&id.survey!=='Lalu Lintas')value=record?.technicalData?.roadNumber;
   // A single aggregate may be placed on a single road row only for matching source units.
   // No allocation across several roads, conversion, or inferred accepted length.
   const rule=scopedVolumeRules[id.survey];
   if(row===1&&roads.length===1&&id.survey!=='Lalu Lintas'&&rule&&!scopedVolumeErrors(evidence).length&&label===rule.label.toLowerCase())value=evidence.volume;
   if(row===1&&roads.length===1&&id.survey==='Jembatan'&&label==='total panjang (m)'&&!scopedVolumeErrors(evidence).length)value=evidence.bridgeLength;
  }
  if(id.kind==='bertahap'&&f.id==='word/document.xml:p356:m0'&&evidence.decision)value=`${evidence.decision} — ${evidence.note}`;
  if(value?.trim())values[f.id]=value;
 }
 return values;
}
