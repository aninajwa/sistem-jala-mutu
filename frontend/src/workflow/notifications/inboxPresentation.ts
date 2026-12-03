import type {Notification} from './notificationEvents';
import type {OverdueInboxItem} from './overdueInbox';
/** KPI and mark-all share the inbox history scope; search/package/date filters
 * narrow the list only, not the account-wide unread total. */
export function inboxScope(all:Notification[],demo:OverdueInboxItem[],historical:boolean){
 const records=all.filter(n=>historical||n.relevance==='active');
 const cases=demo.filter(n=>historical||!n.resolved);
 return {records,demo:cases,unreadCount:records.filter(n=>!n.readAt).length+cases.filter(n=>!n.read).length};
}
/** Reminder sourceVersion is the original confirmed due date, not delivery time. */
export function reminderDueLabel(n:Pick<Notification,'obligationId'|'sourceVersion'>){
 if(!n.obligationId||!/^\d{4}-\d{2}-\d{2}$/.test(n.sourceVersion))return '';
 const d=new Date(n.sourceVersion+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==n.sourceVersion)return '';
 return d.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
}
