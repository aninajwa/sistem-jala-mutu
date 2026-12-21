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

// jsonb changes object-key order. Array order remains significant for records and event history.
function comparable(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    : item);
}

const pending = new Set<string>();

/** Compare against a fresh server read before writing; deployment currently has the version gate off. */
export async function writeHandovers(packageId: string, records: HandoverRecord[], expected?: HandoverRecord[]): Promise<void> {
  if (pending.has(packageId)) throw new Error('Penyerahan sebelumnya masih diperiksa.');
  pending.add(packageId);
  try {
    const onServer = serverAttachmentsOn();
    const versioned = onServer && await serverAttachments.versioningAvailable(packageId);
    if (onServer) await ensureServerPackage(packageId, true);
    if (expected && comparable(readHandovers(packageId)) !== comparable(expected)) {
      throw new Error('Riwayat penyerahan berubah. Periksa data terbaru sebelum menyimpan.');
    }
    if (onServer) {
      await serverAttachments.writeLinks(scope(packageId), { records } as unknown as Record<string, EvidenceLink>, false, versioned);
      await ensureServerPackage(packageId, true);
      if (comparable(readHandovers(packageId)) !== comparable(records))
        throw new Error('Penyerahan belum dapat dikonfirmasi. Periksa riwayat terbaru sebelum mencoba lagi.');
    } else {
      writeLocal(stage6HandoverKey(packageId), records);
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(HANDOVER_CHANGED));
  } finally {
    pending.delete(packageId);
  }
}
