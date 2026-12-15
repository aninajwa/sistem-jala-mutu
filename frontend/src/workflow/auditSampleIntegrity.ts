/** Pemeriksaan integritas unit sampel audit sebelum keputusan. Tidak mengubah sumber data. */
import type { AuditLevel, DailySurveyRecord, SurveyType } from './model';
import {samplingRule} from './model';
import {buildAuditPopulation} from './auditSampleUnits';
import {uniqueBridgeObjects,bridgeAuditPopulation,bridgeInspectionKinds,requiredBridgeSamples} from './bridgeAuditSampling';
export function auditSampleIntegrity(args:{audit:Pick<AuditLevel,'level'|'sampleIds'|'sampleUnits'>;records:readonly DailySurveyRecord[];surveyTypes:readonly SurveyType[];routes:readonly string[]}):string[]{
 const {audit,records,surveyTypes,routes}=args,issues:string[]=[];
 if(audit.level===2&&surveyTypes.includes('Jembatan')){
  const population=buildAuditPopulation(records,['Jembatan'],routes);
  const bridge=bridgeAuditPopulation(population.units,records);issues.push(...population.issues,...bridge.issues);
  const selected=audit.sampleUnits?.filter(unit=>unit.surveyType==='Jembatan')??[];
  let total=0;
  for(const kind of bridgeInspectionKinds){
   const candidates=[...bridge.groups[kind].values()];total+=candidates.length;
   const count=new Set(selected.filter(unit=>unit.groupKey===kind&&candidates.some(candidate=>candidate.id===unit.id&&candidate.sourceRecordId===unit.sourceRecordId&&candidate.unitKey===unit.unitKey&&candidate.road===unit.road)).map(unit=>unit.id)).size;
   if(count<requiredBridgeSamples(candidates.length))issues.push(`Jembatan ${kind}: sampel belum memenuhi cakupan 10% (${count}/${candidates.length}). Buat ulang sampel.`);
  }
  if(!total)issues.push('Jembatan: populasi pemeriksaan Rutin/Detail belum tersedia.');
  if(selected.some(unit=>!bridgeInspectionKinds.some(kind=>unit.groupKey===kind&&[...bridge.groups[kind].values()].some(candidate=>candidate.id===unit.id&&candidate.sourceRecordId===unit.sourceRecordId&&candidate.unitKey===unit.unitKey&&candidate.road===unit.road))))issues.push('Jembatan: jenis atau identitas sampel tidak sesuai populasi terkini. Buat ulang sampel.');
 }
 if(audit.sampleUnits?.length){
  // Recheck the actual current units, not just the parent daily-record ID.
  const population=buildAuditPopulation(records,surveyTypes,routes);
  issues.push(...population.issues);
  const byId=new Map(population.units.map(unit=>[unit.id,unit]));
  const selectedSources=new Set(audit.sampleUnits.map(unit=>unit.sourceRecordId));
  if(new Set(audit.sampleIds).size!==audit.sampleIds.length||audit.sampleIds.length!==selectedSources.size||audit.sampleIds.some(id=>!selectedSources.has(id)))issues.push('Referensi rekaman sampel tidak sesuai dengan unit yang dipilih. Buat ulang sampel.');
  for(const unit of audit.sampleUnits){
   const current=byId.get(unit.id);
   if(!current||current.sourceRecordId!==unit.sourceRecordId||current.unitKey!==unit.unitKey||current.unitType!==unit.unitType||current.road!==unit.road||current.surveyType!==unit.surveyType||current.date!==unit.date||current.lengthKm!==unit.lengthKm||current.sourceReference!==unit.sourceReference||(unit.surveyType!=='Jembatan'||audit.level!==2)&&current.groupKey!==unit.groupKey)issues.push(`Unit ${unit.unitKey}: identitas atau cakupan sumber berubah. Buat ulang sampel.`);
  }
  // Re-evaluate coverage against the current population, not just whether each saved unit still exists.
  // Historical record-only samples retain their existing read path below; no destructive migration.
  for (const type of surveyTypes) {
   const candidates=population.units.filter(unit=>unit.surveyType===type);
   const chosen=candidates.filter(unit=>audit.sampleUnits!.some(saved=>saved.id===unit.id));
   if(audit.level===2 && type==='Lalu Lintas') {
    for(const day of new Set(candidates.map(unit=>unit.date))) {
     if(!day || chosen.filter(unit=>unit.date===day).length!==1) issues.push(`Lalu Lintas: wajib satu unit 10 menit per hari (${day||'tanggal belum tersedia'}). Buat ulang sampel.`);
    }
   }
   if(audit.level===2 && type==='Lereng') {
    for(const group of new Set(candidates.map(unit=>unit.groupKey))) {
     if(!group?.trim()) {issues.push('Lereng: jenis keruntuhan belum tersedia.');continue;}
     const total=candidates.filter(unit=>unit.groupKey===group).length;
     const count=chosen.filter(unit=>unit.groupKey===group).length;
     if(count<Math.ceil(total*.1))issues.push(`Lereng ${group}: cakupan 10% belum terpenuhi (${count}/${total}). Buat ulang sampel.`);
    }
   }
   if(audit.level===2 && type==='Lendutan' && chosen.length<Math.ceil(candidates.length*samplingRule(type,2).rate/100))issues.push('Lendutan: cakupan titik sesuai formulir belum terpenuhi. Buat ulang sampel.');
   if(audit.level===3 && type==='Jembatan') {
    const populationObjects=uniqueBridgeObjects(candidates).length;
    const selectedObjects=uniqueBridgeObjects(chosen).length;
    if(!populationObjects||selectedObjects!==chosen.length||selectedObjects<Math.ceil(populationObjects*.01))issues.push('Jembatan: audit Direktorat membutuhkan objek unik dan cakupan minimum 1%. Buat ulang sampel.');
   }
   if(audit.level===2 && samplingRule(type,2).unit.includes('panjang jalan') && candidates.some(unit=>unit.unitType==='segment')) {
    if(candidates.some(unit=>unit.unitType!=='segment'||!Number.isFinite(unit.lengthKm)||!(unit.lengthKm!>0)))issues.push(`${type}: panjang segmen individual belum lengkap. Buat ulang sampel.`);
    else if(chosen.reduce((sum,unit)=>sum+(unit.lengthKm??0),0)>candidates.reduce((sum,unit)=>sum+(unit.lengthKm??0),0)*.05+1e-8)issues.push(`${type}: panjang sampel melebihi maksimum 5%. Buat ulang sampel.`);
   }
  }
  if(audit.level===1){const selected=new Set(audit.sampleUnits.map(unit=>unit.id));if(population.units.some(unit=>!selected.has(unit.id)))issues.push('Audit internal: terdapat unit data yang belum tercakup. Buat ulang cakupan audit.');}
  const ids=[...new Set(audit.sampleUnits.map(unit=>unit.id))];if(ids.length!==audit.sampleUnits.length)issues.push('Daftar unit sampel memiliki ID ganda.');
  for(const unit of audit.sampleUnits){const record=records.find(row=>row.id===unit.sourceRecordId);if(!record){issues.push(`Unit ${unit.id}: rekaman sumber tidak ditemukan.`);continue;}if(record.state!=='Tercatat')issues.push(`Unit ${unit.id}: rekaman sumber tidak lagi berstatus Tercatat.`);if(!routes.includes(unit.road)||unit.road!==record.road)issues.push(`Unit ${unit.id}: ruas tidak sesuai paket/sumber.`);if(!surveyTypes.includes(unit.surveyType)||unit.surveyType!==record.surveyType)issues.push(`Unit ${unit.id}: jenis survei tidak sesuai paket/sumber.`);if(!unit.unitKey.trim())issues.push(`Unit ${unit.id}: identitas unit kosong.`);
   if(audit.level>1){if(!unit.reviewStatus||unit.reviewStatus==='Belum Diperiksa')issues.push(`Unit ${unit.unitKey}: hasil pemeriksaan sampel belum dicatat.`);if(!unit.evidenceReference?.trim())issues.push(`Unit ${unit.unitKey}: referensi bukti pemeriksaan belum dicatat.`);if(unit.reviewStatus==='Tidak Valid')issues.push(`Unit ${unit.unitKey}: hasil sampel Tidak Valid.`);}
  }
  for(const type of surveyTypes)if(!audit.sampleUnits.some(unit=>unit.surveyType===type))issues.push(`Sampel untuk ${type} belum tersedia.`);
  return [...new Set(issues)];
 }
 const sampleIds=[...new Set(audit.sampleIds)];if(!sampleIds.length)return ['Belum ada sampel audit yang ditetapkan.'];if(sampleIds.length!==audit.sampleIds.length)issues.push('Daftar sampel memiliki ID ganda.');const selected:DailySurveyRecord[]=[];
 for(const id of sampleIds){const record=records.find(r=>r.id===id);if(!record){issues.push(`Sampel ${id} tidak ditemukan pada rekaman terkini.`);continue;}if(record.state!=='Tercatat')issues.push(`Sampel ${id} tidak lagi berstatus Tercatat.`);if(!routes.includes(record.road))issues.push(`Sampel ${id} berada di luar ruas paket.`);if(!surveyTypes.includes(record.surveyType))issues.push(`Sampel ${id} berada di luar jenis survei paket.`);selected.push(record);}
 for(const type of surveyTypes)if(!selected.some(r=>r.surveyType===type))issues.push(`Sampel untuk ${type} belum tersedia.`);return issues;
}
