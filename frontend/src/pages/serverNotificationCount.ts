import { useEffect, useState } from 'react';
import { apiRequest } from '../auth/client';

/** Open tasks from baca_notifikasi_saya: everything except finished ("success") rows. */
export function actionCount(rows: unknown): number {
  return Array.isArray(rows) ? rows.filter(row => (row as { nada?: unknown })?.nada !== 'success').length : 0;
}

export function badgeText(count: number): string {
  return count <= 0 ? '' : count > 99 ? '99+' : String(count);
}

/** Logged-in users only; re-reads when the page changes so the badge follows finished work. */
export function useServerTaskCount(enabled: boolean, location: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) { setCount(0); return; }
    const controller = new AbortController();
    apiRequest<{ data: unknown }>('/notifikasi', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setCount(actionCount(result?.data)); })
      .catch(() => { /* Badge is a hint; the notifications page shows the error. */ });
    return () => controller.abort();
  }, [enabled, location]);
  return count;
}
