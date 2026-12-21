import type { OperationalWorkflowState } from '../workflow/model';
export type ReportKind = 'activities' | 'reviews' | 'corrections' | 'stages' | 'criteria' | 'history';
export const REPORT_NAMES: Record<ReportKind,string> = {
 activities:'Rekap aktivitas survei', reviews:'Rekap pemeriksaan terkini', corrections:'Rekap tindakan perbaikan', stages:'Rekap status tahapan QA/QC', criteria:'Indikator checklist', history:'Riwayat dan referensi bukti',
};
export type ReportRow = {
 key:string; packageId:string; packageName:string; balai:string; survey:string;
 date:string; dateBasis:string; status:string; reference:string; context:string;
 stage?:string; road?:string; period?:number; auditLevel?:number; evidence?:string; selection?:string;
};
export type ReportSnapshot = {packages:Record<string,OperationalWorkflowState>; rows:Record<ReportKind,ReportRow[]>; warnings:string[]; denied:boolean};
export type ReportFilter = {start:string;end:string;packageId:string;balai:string;survey:string;status:string;stage?:string;road?:string};
export const EMPTY_FILTER:ReportFilter = {start:'',end:'',packageId:'',balai:'',survey:'',status:'',stage:''};
