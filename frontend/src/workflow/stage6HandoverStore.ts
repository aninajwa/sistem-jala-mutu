/**
 * Tahap 6 handover records ("penyerahan data") per package. Logged in: kept on the server in the R28 links store
 * (scope "<paket_id>:stage6-handover", PUT /paket/:id/lampiran-tautan), so Penyedia and PIC Balai on different
 * devices see the same records. Demo mode: this browser.
 */
import { readLocal, writeLocal } from './repository/localPersistence';
import { serverAttachments, serverAttachmentsOn } from './repository/serverAttachments';
import type { EvidenceLink } from './repository/evidenceLinks';
import { stage6HandoverKey, type HandoverRecord } from './stage6Handover';

export const HANDOVER_CHANGED = 'jala-evidence-link-changed';
const scope = (packageId: string) => `${packageId}:stage6-handover`;

export function readHandovers(packageId: string): HandoverRecord[] {
  if (!serverAttachmentsOn()) return readLocal<HandoverRecord[]>(stage6HandoverKey(packageId), []);
  const data = serverAttachments.links(scope(packageId)) as unknown as { records?: HandoverRecord[] };
  return Array.isArray(data.records) ? data.records : [];
}

/** Server: shown at once, then saved; a failed save throws after the server copy is read again. */
export async function writeHandovers(packageId: string, records: HandoverRecord[]): Promise<void> {
  if (!serverAttachmentsOn()) { writeLocal(stage6HandoverKey(packageId), records); return; }
  await serverAttachments.writeLinks(scope(packageId), { records } as unknown as Record<string, EvidenceLink>);
}
