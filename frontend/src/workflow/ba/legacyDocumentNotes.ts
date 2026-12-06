import type { BaIdentity } from './documentIdentity';
import { localPersistence, type KeyValueRepository } from '../repository/localPersistence';
const labels: Record<string, string> = {
  nomor: 'Nomor BA', tanggal: 'Tanggal kegiatan', lokasi: 'Lokasi', tim: 'Tim pelaksana',
  dasar: 'Dasar kegiatan', penandatangan: 'Pihak penandatangan', catatan: 'Catatan tambahan',
};
export function legacyDocumentNoteKey(identity: BaIdentity): string | undefined {
  // Old drafts never distinguished activities or acceptance scopes. Do not attach
  // an ambiguous old note to a new scoped document.
  if (identity.activityRef !== undefined || identity.acceptanceScope !== undefined) return;
  return `jala-ba-draft-v1:${identity.packageId}:${identity.kind}:p${identity.period}:${identity.survey}${identity.kind === 'audit' ? `:audit-${identity.auditLevel}` : ''}`;
}
export function legacyDocumentNotes(identity: BaIdentity, repository: Pick<KeyValueRepository, 'getItem'> = localPersistence): { label: string; value: string }[] {
  const key = legacyDocumentNoteKey(identity);
  if (!key) return [];
  try {
    const data: unknown = JSON.parse(repository.getItem(key) ?? '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
    return Object.entries(data).flatMap(([field, value]) => typeof value === 'string' && value.trim() ? [{label: Object.hasOwn(labels, field) ? labels[field] : (field.startsWith('bagian-') ? field.slice(7) : 'Catatan lain'), value: value.trim()}] : []);
  } catch { return []; }
}
