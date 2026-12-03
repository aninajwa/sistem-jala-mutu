import type {OperationalWorkflowState} from './model';
import {submittedPeriodicRecords} from './periodicRecords';
import {buildAuditPopulation} from './auditSampleUnits';
import {bridgeAuditPopulation,bridgeInspectionKinds,requiredBridgeSamples} from './bridgeAuditSampling';
export function bridgePeriodSampling(state:OperationalWorkflowState){
 const snapshot=submittedPeriodicRecords(state);
 const population=buildAuditPopulation(snapshot.records,['Jembatan'],state.project.routes);
 const bridge=bridgeAuditPopulation(population.units,snapshot.records);
 const selected=state.cycle.bridgeValidatedSampleIds??[];
 const groups=bridgeInspectionKinds.map(kind=>{
  const units=[...bridge.groups[kind].values()];
  const count=units.filter(unit=>selected.includes(unit.id)).length;
  return {kind,units,count,required:requiredBridgeSamples(units.length)};
 });
 const validIds=new Set(groups.flatMap(group=>group.units.map(unit=>unit.id)));
 const issues=[...population.issues,...bridge.issues];
 if(!snapshot.confirmed)issues.push('Daftar penyerahan periode belum terkonfirmasi.');
 if(!validIds.size)issues.push('Populasi jembatan Rutin/Detail belum tersedia.');
 if(new Set(selected).size!==selected.length||selected.some(id=>!validIds.has(id)))issues.push('Sampel jembatan tidak sesuai penyerahan periode terkini.');
 for(const group of groups)if(group.count<group.required)issues.push(`Jembatan ${group.kind}: minimal ${group.required} sampel dari ${group.units.length} objek.`);
 return {groups,issues,confirmed:snapshot.confirmed};
}
export function bridgePeriodValidationIssues(state:OperationalWorkflowState):string[]{
 if(!state.project.surveyTypes.includes('Jembatan'))return [];
 const cycle=state.cycle;
 if(!cycle.bridgeFieldValidation||!cycle.bridgeValidationReport?.trim())return ['Validasi lapangan jembatan ≥10% dan referensi laporan wajib'];
 // Keep the previous aggregate readable for historical records without a submission snapshot.
 // A newly submitted period must provide actual per-kind sample identities.
 if(!cycle.submittedRecordIds?.length&&cycle.bridgeValidatedSampleIds===undefined)return (cycle.bridgeValidatedPercent??0)>=10?[]:['Validasi lapangan jembatan ≥10% dan referensi laporan wajib'];
 return bridgePeriodSampling(state).issues;
}
