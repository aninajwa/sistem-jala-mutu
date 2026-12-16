import {submittedPciMethod,submittedCalibrationAnswers} from '../pciCalibrationMethod';
import type {SurveyType} from '../model';
import {scopedEvidenceFor} from './scopedEvidence';
import {itemEvidenceLinkFor} from '../repository/itemEvidence';
import {readEvidenceLinks} from '../repository/evidenceLinks';
import {baAttachmentScope} from './documentIdentity';
import {readLendutanPeriod} from '../repository/lendutanPeriod';
import {attachmentRepository} from '../repository/attachmentRepository';
import {STAGE3B_DOCX_CANDIDATES} from '../stage3bChecklistData.docx-candidate';
import type {OperationalWorkflowState} from '../model';
import type {BaIdentity} from './documentRepository';
import {sourceDocument,sourceDocumentKey} from '../sourceDocumentModel';
import {readLocal} from '../repository/localPersistence';
export function documentSourceSnapshot(state:OperationalWorkflowState,identity:BaIdentity){
 if(identity.activityRef!==undefined||identity.acceptanceScope!==undefined){
  const prefix=`${baAttachmentScope(identity)}:documents:`;
  const ba=readEvidenceLinks(`${baAttachmentScope(identity)}`);
  const metadata=attachmentRepository.metadata();
  const referencedAttachments=Object.fromEntries(Object.values(ba).filter(link=>!link.detached&&link.fileKey?.startsWith(prefix)).map(link=>[link.fileKey!,metadata[link.fileKey!]??null]));
  const attachments=Object.fromEntries(Object.entries(metadata).filter(([key])=>key.startsWith(prefix)&&!Object.values(ba).some(link=>link.fileKey===key&&link.detached)).map(([key,value])=>[key,{name:value.name,size:value.size,mimeType:value.mimeType,digest:value.digest}]));
  return {scopedEvidence:structuredClone(scopedEvidenceFor(state,identity)??null),answers:{},attachments,attachmentLinks:{ba,form:{},lendutan:{}},referencedAttachments,legacyAnswers:{},lendutanPeriod:undefined,sourceTemplateHash:undefined};
 }
 const preliminary=identity.kind==='penerimaan'&&identity.survey==='Survei Pendahuluan';
 const phase=identity.kind==='audit'?'audit':identity.kind==='bertahap'?'staged':identity.kind==='kalibrasi'?'calibration':identity.kind==='duaMingguan'?'periodic14':identity.kind==='internal'?'internal':identity.kind==='konsistensi'?'consistency':identity.kind==='penerimaan'?'acceptance':undefined;
 const officialCalibration=phase==='calibration'&&!!(state.serverStage1Review||state.serverCalibration);
 const method=officialCalibration&&identity.survey==='PCI'?submittedPciMethod(state.serverStage1Review?.submittedAnswers?.PCI):undefined;
 const unknownMethod=officialCalibration&&identity.survey==='PCI'&&!method;
 const document=phase&&!unknownMethod?sourceDocument(identity.survey,phase,method?method==='manual':state.productionTests.PCI.pciManual!==false,identity.auditLevel):undefined;
 const scope=identity.kind==='audit'?`${identity.packageId}::audit-${identity.auditLevel}`:identity.packageId;
 const periodScope=identity.period===1?identity.packageId:`${identity.packageId}::period-${identity.period}`;
 const phase3b=identity.kind==='duaMingguan'?'periodic14':identity.kind==='internal'?'internal':'consistency';
 const template=STAGE3B_DOCX_CANDIDATES.find(item=>item.survey===(identity.survey==='PCI'?(state.productionTests.PCI.pciManual!==false?'PCI Manual':'PCI AI'):identity.survey)&&item.phase===phase3b);
 const periodAnswers=identity.period>0?readLocal<Record<string,string>>(`jala-mutu-stage3b-docx-${periodScope}-v1`,{}):{};
 const documentScope=['periodic14','internal','consistency'].includes(phase??'')?periodScope:scope;
 const answers=officialCalibration?submittedCalibrationAnswers(state,identity.survey as SurveyType)??{}:document?readLocal(sourceDocumentKey(documentScope,document.id),document.derivedFrom?readLocal(sourceDocumentKey(documentScope,document.derivedFrom),{}):{}):Object.fromEntries(Object.entries(periodAnswers).filter(([key])=>template&&key.includes(`::${template.id}::`)));
 const stagePrefix=preliminary?'stage0':identity.kind==='kalibrasi'?'stage1-':identity.kind==='bertahap'?'stage4-':identity.kind==='audit'?'stage5-':identity.kind==='penerimaan'?'stage6-':'stage3b-';
 const formScope=document?`${documentScope}:form-${document.id}`:undefined;
 const periodItemLinks=formScope&&['periodic14','internal','consistency'].includes(phase??'')?Object.fromEntries(Object.keys(attachmentRepository.metadata()).filter(key=>key.startsWith(`${formScope}:documents:item:`)).map(key=>[key,itemEvidenceLinkFor(formScope,key)??{category:'Dokumen pendukung',status:'Belum tertaut',detached:true}])):{};
 const lendutanScope=identity.survey==='Lendutan'&&['internal','periodic14'].includes(phase??'')?`${periodScope}:lendutan-${phase}`:undefined;
 const lendutanItemLinks=lendutanScope?Object.fromEntries(Object.keys(attachmentRepository.metadata()).filter(key=>key.startsWith(`${lendutanScope}:documents:item:`)).map(key=>[key,itemEvidenceLinkFor(lendutanScope,key)??{category:'Dokumen pendukung',status:'Belum tertaut',detached:true}])):{};
 const attachmentLinks={form:preliminary?readEvidenceLinks(`${identity.packageId}:stage0`):document?{...readEvidenceLinks(`${documentScope}:form-${document.id}`),...periodItemLinks}:{},lendutan:lendutanScope?{...readEvidenceLinks(lendutanScope),...lendutanItemLinks}:{},ba:readEvidenceLinks(`${baAttachmentScope(identity)}`)};
 const referencedAttachments=Object.fromEntries(Object.values(attachmentLinks).flatMap(value=>Object.values(value as Record<string,{fileKey?:string;detached?:boolean}>)).filter(link=>!!link.fileKey&&!link.detached).map(link=>[link.fileKey!,attachmentRepository.metadata()[link.fileKey!]??null]));
 const isDetached=(key:string)=>Object.values(attachmentLinks).some(value=>(value as Record<string,{detached?:boolean}>)[key]?.detached);
 const attachments=Object.fromEntries(Object.entries(attachmentRepository.metadata()).filter(([key])=>!isDetached(key)&&((!!lendutanScope&&key.startsWith(`${lendutanScope}:documents:`))||key.startsWith(`${documentScope}:form-${document?.id}:documents:`)||key.startsWith(`${baAttachmentScope(identity)}:documents:`)||(identity.period>0?key.startsWith(`${periodScope}:${template?.id}:`)||key.startsWith(`${identity.packageId}:${stagePrefix}`)&&key.endsWith(`-${identity.period}`):key.startsWith(`${identity.packageId}:${stagePrefix}`)))).map(([key,value])=>[key,{name:value.name,size:value.size,mimeType:value.mimeType,digest:value.digest}]));

 const lendutanPeriod=identity.survey==='Lendutan'&&['internal','periodic14'].includes(phase??'')?readLendutanPeriod(periodScope,phase!):undefined;
 return {lendutanPeriod,referencedAttachments,attachmentLinks,sourceTemplateHash:document?.sha256,answers,legacyAnswers:Object.fromEntries(Object.entries(periodAnswers).filter(([key])=>template&&key.includes(`::${template.id}::`))),attachments};
}
