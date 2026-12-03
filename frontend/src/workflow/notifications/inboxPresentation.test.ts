import test from 'node:test';
import assert from 'node:assert/strict';
import {inboxScope,reminderDueLabel} from './inboxPresentation';
import type {Notification} from './notificationEvents';
import type {OverdueInboxItem} from './overdueInbox';
test('unread KPI excludes hidden history by default and includes it when requested',()=>{
 const all=[{id:'a',relevance:'active',readAt:null},{id:'b',relevance:'resolved',readAt:null},{id:'c',relevance:'active',readAt:'read'},{id:'d',relevance:'unavailable',readAt:null}] as Notification[];
 const demo=[{id:'e',resolved:false,read:false},{id:'f',resolved:true,read:false}] as OverdueInboxItem[];
 const active=inboxScope(all,demo,false);assert.equal(active.unreadCount,2);assert.deepEqual(active.records.map(n=>n.id),['a','c']);assert.deepEqual(active.demo.map(n=>n.id),['e']);
 assert.equal(inboxScope(all,demo,true).unreadCount,5);
});
test('reminder deadline is the confirmed source date, not notification time',()=>{
 assert.equal(reminderDueLabel({obligationId:'term',sourceVersion:'2026-12-25'}),'25 Desember 2026');
 assert.equal(reminderDueLabel({sourceVersion:'2026-12-25'}),'');
 assert.equal(reminderDueLabel({obligationId:'term',sourceVersion:'2026-02-30'}),'');
});
