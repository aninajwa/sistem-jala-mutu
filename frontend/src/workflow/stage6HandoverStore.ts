/**
 * Tahap 6 handover records ("penyerahan data") per package. Logged in: kept on the server in the R28 links store
 * (scope "<paket_id>:stage6-handover", PUT /paket/:id/lampiran-tautan), so Penyedia and PIC Balai on different
 * devices see the same records. Demo mode: this browser.
 */
import { readLocal, writeLocal } from './repository/localPersistence';
import { ensureServerPackage, serverAttachments, serverAttachmentsOn } from './repository/serverAttachments';
import type { EvidenceLink } from './repository/evidenceLinks';
import { stage6HandoverKey, type HandoverRecord } from './stage6Handover';

export const HANDOVER_CHANGED = 'jala-evidence-link-changed';
const scope = (packageId: string) => `${packageId}:stage6-handover`;

export function readHandovers(packageId: string): HandoverRecord[] {
  if (!serverAttachmentsOn()) return readLocal<HandoverRecord[]>(stage6HandoverKey(packageId), []);
  const data = serverAttachments.links(scope(packageId)) as unknown as { records?: HandoverRecord[] };
  return Array.isArray(data.records) ? data.records : [];
}

/** Compare against a fresh server read before writing. The links API does not have server-side CAS. */
export async function writeHandovers(packageId: string, records: HandoverRecord[], expected?: HandoverRecord[]): Promise<void> {
  const onServer = serverAttachmentsOn();
  if (onServer) await ensureServerPackage(packageId, true);
  if (expected && JSON.stringify(readHandovers(packageId)) !== JSON.stringify(expected)) {
    throw new Error('Riwayat penyerahan berubah. Periksa data terbaru sebelum menyimpan.');
  }
  if (onServer) {
    await serverAttachments.writeLinks(scope(packageId), { records } as unknown as Record<string, EvidenceLink>, false);
  } else {
    writeLocal(stage6HandoverKey(packageId), records);
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(HANDOVER_CHANGED));
}
