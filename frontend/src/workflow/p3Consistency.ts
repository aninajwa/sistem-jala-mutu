import type {DailySurveyRecord,SurveyType,VervalCycle} from './model';
/** KAK 2026 IRI repeatability CV <=5; PCI AI SD <=8; PCI Manual source checklist <=10%.
 * These are result tolerances, not sampling percentages. */
export function periodicMetricLimit(type:'IRI'|'PCI',pciAi:boolean){return type==='IRI'?5:pciAi?8:10;}
export function periodicMetricStatus(value:number|null|undefined,limit:number):'pending'|'pass'|'fail'{
 return value==null?'pending':Number.isFinite(value)&&value>=0&&value<=limit?'pass':'fail';
}
export function periodicConsistency(types:readonly SurveyType[],iri:number|null|undefined,pci:number|null|undefined,reRating:VervalCycle['reRatingStatus'],pciAi:boolean):VervalCycle['consistency']{
 if(!types.length)return 'Belum Diperiksa';
 const results=[...(types.includes('IRI')?[periodicMetricStatus(iri,periodicMetricLimit('IRI',pciAi))]:[]),...(types.includes('PCI')?[periodicMetricStatus(pci,periodicMetricLimit('PCI',pciAi))]:[])];
 if(results.includes('fail')||reRating==='Tidak Sesuai')return 'Tidak Konsisten';
 if(results.includes('pending')||reRating!=='Sesuai')return 'Belum Diperiksa';
 return 'Konsisten';
}
/** A hold is scoped to a chosen survey, period and exact tool or operator name.
 * A missing match is never interpreted as permission to hold unrelated records. */
export function periodicHoldIds(records:readonly DailySurveyRecord[],type:SurveyType,routes:readonly string[],start:string,end:string,personOrTool:string){
 if(!start||!end||start>end)return [];
 const name=personOrTool.trim();
 return records.filter(r=>r.state==='Tercatat'&&r.surveyType===type&&routes.includes(r.road)&&r.date>=start&&r.date<=end&&(!name||r.tool===name||r.operator===name)).map(r=>r.id);
}
