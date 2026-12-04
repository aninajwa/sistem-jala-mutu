/** Read-only DTO for the ERD 07b security and backup screens. No credentials. */
export type SecurityAccount={id:string;username:string;mfaActive:boolean;failedLogins:number|null;locked:boolean};
export type LoginRecord={id:string;userId:string;waktu:string;berhasil:boolean;ipAddress:string};
export type BackupRecord={id:string;packageId:string;media:string;lokasi:string;waktu:string;berhasil:boolean};
export type AdminReadModel={accounts:SecurityAccount[];logins:LoginRecord[];backups:BackupRecord[]};
export const ADMIN_READ_FIXTURE_KEY='jala-admin-read-fixture-v1';
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const date=(v:unknown):v is string=>str(v)&&Number.isFinite(Date.parse(v));
const bool=(v:unknown):v is boolean=>typeof v==='boolean';
function array(v:unknown){if(!Array.isArray(v))throw new Error('Invalid admin read model');return v;}
/** Reject malformed data and project only whitelisted fields. */
export function parseAdminReadModel(raw:string|null):AdminReadModel|null {
 if(!raw)return null;
 try {
  const x=JSON.parse(raw);
  const accounts:SecurityAccount[]=array(x.accounts).map(a=>{if(!a||!str(a.id)||!str(a.username)||!bool(a.mfaActive)||!bool(a.locked)||!Number.isSafeInteger(a.failedLogins)||a.failedLogins<0)throw new Error();return {id:a.id,username:a.username,mfaActive:a.mfaActive,failedLogins:a.failedLogins,locked:a.locked};});
  const logins:LoginRecord[]=array(x.logins).map(a=>{if(!a||!str(a.id)||!str(a.userId)||!date(a.waktu)||!bool(a.berhasil)||!str(a.ipAddress))throw new Error();return {id:a.id,userId:a.userId,waktu:a.waktu,berhasil:a.berhasil,ipAddress:a.ipAddress};});
  const backups:BackupRecord[]=array(x.backups).map(a=>{if(!a||!str(a.id)||!str(a.packageId)||!str(a.media)||!str(a.lokasi)||!date(a.waktu)||!bool(a.berhasil))throw new Error();return {id:a.id,packageId:a.packageId,media:a.media,lokasi:a.lokasi,waktu:a.waktu,berhasil:a.berhasil};});
  for(const rows of [accounts,logins,backups])if(new Set(rows.map(a=>a.id)).size!==rows.length)throw new Error();
  return {accounts,logins,backups};
 }catch{return null;}
}
