import {sourceQuestionSelection,type SourceQuestion} from './sourceDocumentModel';
/** A concern requests review; it is not an audit decision. An explicit empty
 * mapping preserves source-specific informational choices. */
export function sourceQuestionConcern(question:SourceQuestion,value:string,active:boolean,explicit?:readonly string[]):boolean {
 if(!active)return false;
 const selected=sourceQuestionSelection(question,value);
 return selected.some(option=>explicit!==undefined?explicit.includes(option):/^(tidak(?! ada data| relevan| diperlukan)|belum|rusak|terlambat|perlu perbaikan|ditolak)\b/i.test(option));
}

/** Non-blocking clarification/reviewer attention, plus actual concerns.
 * This drives the existing review filter, not BA or audit readiness. */
export function sourceQuestionNeedsAttention(question:SourceQuestion,value:string,active:boolean,explicit?:readonly string[],attention?:readonly string[]):boolean {
 return sourceQuestionConcern(question,value,active,explicit)||(active&&sourceQuestionSelection(question,value).some(option=>attention?.includes(option)??false));
}
