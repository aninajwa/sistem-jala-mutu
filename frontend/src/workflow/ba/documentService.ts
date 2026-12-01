import type {Principal} from '../repository/contracts';
import {requireDocumentAccess} from './documentAccess';
import {documentIdentityErrors} from './documentContext09';
import {baFieldErrors} from './fieldValidation';
import type {SurveyType} from '../model';
import {documentSourceSnapshot} from './documentSourceSnapshot';
import type {OperationalWorkflowState} from '../model';
import {documentRepository,type BaIdentity} from './documentRepository';
import {documentActors,documentActionErrors,documentFingerprint,type DocumentAction} from './documentWorkflow';
/** Frontend-only transaction boundary. Every transition checks actor, state, version and gate again. */
export function transitionDocument(state:OperationalWorkflowState,identity:BaIdentity,action:DocumentAction,fields:Record<string,string>,templateHash:string,missing:number,note:string,expectedVersion:number,principal:Principal){
 requireDocumentAccess(principal,state,identity,true);
 const identityErrors=documentIdentityErrors(state,identity);if(identityErrors.length)throw new Error(identityErrors.join(' '));
 const stored=documentRepository.read(identity),latest=stored.versions.at(-1);
 if((latest?.version??0)!==expectedVersion)throw new Error('Dokumen berubah di tab lain. Muat ulang sebelum melanjutkan.');
 const schemaErrors=action==='submit'?baFieldErrors(identity.kind,identity.survey as SurveyType,fields):action==='approve'?baFieldErrors(identity.kind,identity.survey as SurveyType,latest?.fields??{}):[];
 const errors=documentActionErrors(state,identity,action,latest,Math.max(missing,schemaErrors.length),note,fields);if(errors.length)throw new Error(errors.join(' '));
 const status=({submit:'submitted-local',revise:'revision-requested-local',reject:'rejected-local',approve:'reviewed-local',reopen:'local-draft'} as const)[action];
 const newDraft=action==='submit'||action==='reopen';
 if(action==='approve'&&latest?.templateHash!==templateHash)throw new Error('Template BA berubah setelah pengajuan; minta revisi dan ajukan ulang.');
 return documentRepository.addVersion(identity,{actor:state.role,templateHash:newDraft?templateHash:latest!.templateHash,status,fields:newDraft?fields:latest!.fields,sourceFingerprint:newDraft?documentFingerprint(state,identity):latest?.sourceFingerprint,sourceSnapshot:newDraft?documentSourceSnapshot(state,identity):latest?.sourceSnapshot,reviewNote:note.trim(),basedOnVersion:latest?.version});
}
export function saveDocumentDraft(state:OperationalWorkflowState,identity:BaIdentity,fields:Record<string,string>,principal:Principal){
 requireDocumentAccess(principal,state,identity,true);
 const errors=documentIdentityErrors(state,identity);if(errors.length)throw new Error(errors.join(' '));
 if(!documentActors(identity).authors.includes(state.role))throw new Error('Peran Anda hanya dapat membaca draft ini.');
 const latest=documentRepository.read(identity).versions.at(-1);
 if(latest?.status==='submitted-local'||latest?.status==='reviewed-local')throw new Error('Revisi ini terkunci. Buka revisi baru setelah pemeriksaan.');
 documentRepository.saveDraft(identity,fields);
}

/** Explicit immutable draft checkpoint; preview and download never change status or history. */
export function saveDraftVersion(state:OperationalWorkflowState,identity:BaIdentity,fields:Record<string,string>,templateHash:string,expectedVersion:number,principal:Principal){
 requireDocumentAccess(principal,state,identity,true);
 const latest=documentRepository.read(identity).versions.at(-1);
 if((latest?.version??0)!==expectedVersion)throw new Error('Dokumen berubah di tab lain. Muat ulang sebelum melanjutkan.');
 saveDocumentDraft(state,identity,fields,principal);
 return documentRepository.addVersion(identity,{actor:state.role,templateHash,status:'local-draft',fields,sourceFingerprint:documentFingerprint(state,identity),sourceSnapshot:documentSourceSnapshot(state,identity)});
}
