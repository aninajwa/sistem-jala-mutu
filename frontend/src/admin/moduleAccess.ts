import {canPerformAction} from '../workflow/workflowPermissions';
import type { AdminAccessRole } from './accessPolicy';

// ERD 07b supplies module names and the three boolean columns, not their values.
// These summaries describe intended frontend responsibilities, never grant access.
export const moduleAreas = [
 ['master','Data Master'], ['entry','Entry data'], ['kalibrasi','Kalibrasi'],
 ['verval','Verifikasi & validasi'], ['audit','Audit'], ['perbaikan','Tindakan Perbaikan'],
 ['dokumen','Dokumen Mutu'], ['notifikasi','Notifikasi'], ['analisis','Analisis & Kepatuhan'], ['keamanan','Keamanan & Administrasi'],
] as const;
export type ModuleId = typeof moduleAreas[number][0];
export type ModuleAccess = { baca:boolean; tulis:boolean; setujui:boolean; scope:string };
const provider='Penyedia Jasa / Ketua Tim', balai='PIC Balai / Pengguna Jasa', pusat='Direktorat / Pusat';
export function moduleAccess(role:AdminAccessRole, module:ModuleId):ModuleAccess {
 const admin=role==='Admin', p=role===provider,b=role===balai,d=role===pusat;
 const scope=p?'Paket yang ditugaskan':b?'Lingkup penugasan Balai':d?'Lingkup pengawasan Direktorat':'Administrasi dan pemantauan';
 const access=(baca:boolean,tulis:boolean,setujui:boolean,detail=scope)=>({baca,tulis,setujui,scope:baca?detail:'—'});
 switch(module){
 case 'master': return access(admin,admin,false,'Referensi sistem');
 case 'entry': return access(true,canPerformAction(role,'daily.record'),canPerformAction(role,'production.review'),p?'Pencatatan survei dan pengajuan produksi':b?'Pemeriksaan produksi; bukan mengubah data survei':scope);
 case 'kalibrasi': return access(true,canPerformAction(role,'calibration.edit')||canPerformAction(role,'calibration.review'),canPerformAction(role,'calibration.review'),p?'Input bukti dan tanggapan kalibrasi':b?'Pemeriksaan bukti kalibrasi':scope);
 case 'verval': return access(true,canPerformAction(role,'periodic.internal')||canPerformAction(role,'periodic.review'),canPerformAction(role,'periodic.approve'),p?'Verval internal dan pengajuan periode':b?'Verval Pengguna Jasa dan keputusan periode':scope);
 case 'audit': {const canAudit=['audit.internal','audit.balai','audit.directorate'].some(a=>canPerformAction(role,a as 'audit.internal'|'audit.balai'|'audit.directorate'));return access(true,canAudit,canAudit,p?'Audit internal dan tanggapan Audit 2':b?'Audit 2 dan tanggapan Audit 3':d?'Audit 3':'Pemantauan; tanpa keputusan teknis');}
 case 'perbaikan': return access(true,p||b||d,b,p?'Usulan, pelaksanaan; uji ulang Audit 1':b?'Persetujuan usulan; uji ulang sesuai sumber':d?'Uji ulang dan penutupan Audit 3; bukan persetujuan usulan':'Pemantauan; tanpa keputusan teknis');
 case 'dokumen': return access(true,p||b||d,p||b||d,p?'BA milik Penyedia; pemeriksaan lokal sesuai format':b?'BA bersama dan milik Balai; sesuai format':d?'BA Audit 3; pemeriksaan lokal sesuai format':'Pemantauan; tanpa pengesahan BA');
 case 'notifikasi': return access(true,true,false,admin?'Konfigurasi penerima dan jadwal':'Pemberitahuan milik pengguna; sesuai penugasan');
 case 'analisis': return access(b||d,false,false);
 case 'keamanan': return access(true,admin,false,admin?'Administrasi akun; data keamanan dari server':'Akun sendiri; pengelolaan oleh Admin');
 }
}
