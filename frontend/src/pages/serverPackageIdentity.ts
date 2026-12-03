import type { PackageRoad } from './packageRoadMembership';

/** Provider name from GET /penyedia; the id stays visible when the name is missing or unreadable. */
export function providerLabel(providerId: number | null | undefined, providers: unknown): string {
  if (providerId == null) return 'Belum ditetapkan';
  const rows = Array.isArray(providers) ? providers : [];
  const match = rows.find(row => row && typeof row === 'object' && (row as { penyedia_id?: unknown }).penyedia_id === providerId) as
    | { nama?: unknown }
    | undefined;
  const name = typeof match?.nama === 'string' ? match.nama.trim() : '';
  return name || `Penyedia #${providerId}`;
}

/** Official package roads (GET /paket/:id/ruas-jalan) as one line; `null` means still loading. */
export function roadsLabel(roads: PackageRoad[] | null, limit = 5): string {
  if (!roads) return 'Memuat';
  if (!roads.length) return 'Belum ditetapkan';
  const names = [...roads]
    .sort((a, b) => (a.nomor_ruas ?? '').localeCompare(b.nomor_ruas ?? '') || a.ruas_id - b.ruas_id)
    .map(road => [road.nomor_ruas || `Ruas #${road.ruas_id}`, road.nama_ruas?.trim()].filter(Boolean).join(' '));
  const shown = names.slice(0, limit).join(', ');
  return names.length > limit ? `${shown} dan ${names.length - limit} ruas lain` : shown;
}
