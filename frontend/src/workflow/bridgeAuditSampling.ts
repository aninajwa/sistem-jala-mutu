import type {AuditSampleUnit,DailySurveyRecord} from './model';
export const bridgeInspectionKinds = ['Rutin','Detail'] as const;
export type BridgeInspectionKind = typeof bridgeInspectionKinds[number];
export type BridgeCoverage = Partial<Record<BridgeInspectionKind,{populationUnits:number;sampledUnits:number}>>;
// KAK 2026 11.4: 10% of bridges inspected in each category, not of daily rows.
export function bridgeAuditPopulation(units:readonly AuditSampleUnit[],records:readonly DailySurveyRecord[]) {
 const groups:Record<BridgeInspectionKind,Map<string,AuditSampleUnit>>={Rutin:new Map(),Detail:new Map()};
 const issues:string[]=[];
 for(const unit of units.filter(u=>u.surveyType==='Jembatan')){
  const record=records.find(r=>r.id===unit.sourceRecordId);
  const kind=record?.technicalData?.inspection;
  if(kind==='Inventarisasi'||kind==='Khusus')continue;
  if(kind!=='Rutin'&&kind!=='Detail'){issues.push(`Jembatan ${unit.unitKey}: jenis pemeriksaan sumber belum jelas.`);continue;}
  if(unit.unitType!=='object'||!unit.unitKey.trim()){issues.push(`Jembatan ${unit.unitKey}: identitas objek sampling belum valid.`);continue;}
  const key=JSON.stringify([unit.road,unit.unitKey.trim()]);
  const old=groups[kind].get(key);
  if(!old||`${unit.date??''}:${unit.id}`>`${old.date??''}:${old.id}`)groups[kind].set(key,{...unit,groupKey:kind});
 }
 return {groups,issues};
}
export function requiredBridgeSamples(population:number){return Math.ceil(population/10);}

/** Direktorat counts physical bridge objects, even if a bridge was recorded more than once. */
export function uniqueBridgeObjects(units: readonly AuditSampleUnit[]): AuditSampleUnit[] {
  const objects = new Map<string, AuditSampleUnit>();
  for (const unit of units) {
    if (unit.unitType !== 'object' || !unit.unitKey.trim()) continue;
    const key = JSON.stringify([unit.road, unit.unitKey.trim()]);
    const old = objects.get(key);
    if (!old || `${unit.date ?? ''}:${unit.id}` > `${old.date ?? ''}:${old.id}`) objects.set(key, unit);
  }
  return [...objects.values()];
}
