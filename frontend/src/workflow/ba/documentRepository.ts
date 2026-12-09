import {captureDocumentCommit} from '../notifications/notificationService';
export const BA_DOCUMENT_CHANGED='jala-ba-document-changed';
function notify(){if(typeof window!=='undefined')window.dispatchEvent(new Event(BA_DOCUMENT_CHANGED));}
import {readLocal,writeLocal} from '../repository/localPersistence';
import {baKey,type BaIdentity} from './documentIdentity';
import {readServerBa,serverBaOn,writeServerBa} from './serverBa';
type BaStore={draft:Record<string,string>;versions:BaVersion[]};
/** Logged in: the server (serverBa). Demo mode: this browser. */
const load=(key:string):BaStore=>serverBaOn()?readServerBa<BaVersion>(key):readLocal<BaStore>(key,{draft:{},versions:[]});
const store=(key:string,value:BaStore)=>serverBaOn()?writeServerBa(key,value):writeLocal(key,value);
export {baKey,type BaIdentity} from './documentIdentity';
export type BaVersion={id:string;version:number;createdAt:string;actor:string;templateHash:string;status:'local-draft'|'submitted-local'|'decision-recorded-local'|'revision-requested-local'|'rejected-local'|'reviewed-local';sourceSnapshot?:unknown;sourceFingerprint?:string;reviewNote?:string;basedOnVersion?:number;fields:Record<string,string>;officiallySigned:false;};
export const documentRepository={
 read:(identity:BaIdentity)=>load(baKey(identity)),
 saveDraft(identity:BaIdentity,draft:Record<string,string>){const old=this.read(identity);store(baKey(identity),{...old,draft});notify();},
 addVersion(identity:BaIdentity,value:Omit<BaVersion,'id'|'version'|'createdAt'|'officiallySigned'>){const old=this.read(identity);const next:BaVersion={...value,id:crypto.randomUUID(),version:old.versions.length+1,createdAt:new Date().toISOString(),officiallySigned:false};store(baKey(identity),{draft:old.draft,versions:[...old.versions,next]});captureDocumentCommit(identity,next,old.versions.at(-1)?.version??0);notify();return next;},
};
