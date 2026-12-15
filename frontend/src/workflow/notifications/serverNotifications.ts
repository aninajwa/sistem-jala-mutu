/**
 * Logged-in users keep notification read status (per user) and the Admin notification settings on the server
 * (/notifikasi/dibaca, /notifikasi/pengaturan) instead of this browser. notificationRepository switches here once a
 * transport is set. Both are read after login and kept in memory; read receipts are refreshed after the server acknowledges a write.
 * Settings revision 0 here means "none saved yet" (null on the server).
 */
import type { AttachmentTransport } from '../repository/serverAttachments';
import { emptyConfig, type NotificationConfig } from './notificationEvents';

export const SERVER_NOTIFICATIONS_CHANGED = 'jala-notification-changed';
export const NOTIFICATION_SAVE_FAILED = 'jala-notification-save-failed';
type Settings = { data: NotificationConfig; revisi: number } | null;

let session = 0;
let transport: Pick<AttachmentTransport, 'json'> | null = null;
let readAt: Record<string, string> = {};
let readLoaded = false;
const pendingRead = new Set<string>();
let config: { revision: number; config: NotificationConfig } = { revision: 0, config: emptyConfig() };
let loading: Promise<void> | null = null;

/** null = demo mode (this browser). Clears everything read for the previous user. */
export function setServerNotificationTransport(next: Pick<AttachmentTransport, 'json'> | null) {
  session++;
  transport = next;
  readAt = {}; readLoaded = false; pendingRead.clear(); config = { revision: 0, config: emptyConfig() }; loading = null;
}
export const serverNotificationsOn = () => transport !== null;

function emit(event: string, detail?: Record<string, string>) {
  if (typeof window !== 'undefined') window.dispatchEvent(detail ? new CustomEvent(event, { detail }) : new Event(event));
}
function required() {
  if (!transport) throw new Error('Notifikasi server tidak aktif.');
  return transport;
}

/** Reads read status and settings; again with force (after a failed save). */
export function ensureServerNotifications(force = false): Promise<void> {
  if (loading && !force) return loading;
  const api = required();
  const currentSession = session;
  const pending = Promise.all([
    api.json<{ data: Record<string, string> }>('/notifikasi/dibaca'),
    api.json<{ data: Settings }>('/notifikasi/pengaturan'),
  ]).then(([read, settings]) => {
    if (currentSession !== session || loading !== pending) return;
    if (!read.data || typeof read.data !== 'object' || Array.isArray(read.data) || Object.values(read.data).some(value => typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) throw new Error('Respons status baca dari server tidak sesuai kontrak.');
    readAt = read.data;
    readLoaded = true;
    config = settings.data ? { revision: settings.data.revisi, config: settings.data.data } : { revision: 0, config: emptyConfig() };
    emit(SERVER_NOTIFICATIONS_CHANGED);
  });
  loading = pending;
  void pending.catch(() => { if (loading === pending) loading = null; });
  return pending;
}

export const serverReadAt = (): Record<string, string> => readAt;
export const serverReadStatus = (key: string) => pendingRead.has(key) ? 'Menyimpan status baca…'
  : !readLoaded ? 'Status baca belum tersedia' : Object.hasOwn(readAt,key) ? 'Sudah dibaca' : 'Belum dibaca';
export const serverConfig = () => structuredClone(config);

export function markServerRead(ids: string[]): void {
  const api = required();
  const currentSession = session;
  const fresh = [...new Set(ids)].filter(id => id.length > 0 && id.length <= 300 && !Object.hasOwn(readAt,id) && !pendingRead.has(id));
  if (!fresh.length) return;
  for (const id of fresh) pendingRead.add(id);
  emit(SERVER_NOTIFICATIONS_CHANGED);
  void (async () => {
    try {
      for (let i = 0; currentSession === session && i < fresh.length; i += 500) {
        await api.json('/notifikasi/dibaca', { method: 'POST', body: JSON.stringify({ kunci: fresh.slice(i, i + 500) }) });
      }
      if (currentSession === session) await ensureServerNotifications(true);
    } catch (error) {
      if (currentSession === session) {
        emit(NOTIFICATION_SAVE_FAILED, { message: error instanceof Error ? error.message : 'Status baca gagal disimpan.' });
        void ensureServerNotifications(true).catch(() => undefined);
      }
    } finally {
      if (currentSession === session) {
        fresh.forEach(id => pendingRead.delete(id));
        emit(SERVER_NOTIFICATIONS_CHANGED);
      }
    }
  })();
}

/** Admin only (the server checks too). Shows the new settings at once; a rejected save reads the server again. */
export function saveServerConfig(value: NotificationConfig, expectedRevision: number): void {
  const api = required();
  const currentSession = session;
  config = { revision: expectedRevision + 1, config: structuredClone(value) };
  emit(SERVER_NOTIFICATIONS_CHANGED);
  void api.json<{ data: { revisi: number } }>('/notifikasi/pengaturan', {
    method: 'PUT', body: JSON.stringify({ data: value, revisi: expectedRevision === 0 ? null : expectedRevision }),
  }).then(({ data }) => { if (currentSession === session) config.revision = data.revisi; }).catch(error => {
    if (currentSession !== session) return;
    emit(NOTIFICATION_SAVE_FAILED, { message: error instanceof Error ? error.message : 'Pengaturan gagal disimpan.' });
    void ensureServerNotifications(true).catch(() => undefined);
  });
}
