import type {SurveyType} from './model';
import {PRODUCTION_REFERENCE_CHECKS} from './surveyStandards';
/** Only checks explicitly referring to a documented result or a distinct evidence artifact. */
const evidenceRows:Partial<Record<SurveyType,readonly number[]>>={PCI:[0],Lendutan:[0],Jembatan:[1]};
export function productionReferenceUploadAllowed(type:SurveyType,label:string):boolean {
 const index=PRODUCTION_REFERENCE_CHECKS[type].indexOf(label);
 return index>=0 && (evidenceRows[type]?.includes(index)??false);
}
