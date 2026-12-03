import type { Obligation } from '../workflow/notifications/notificationEvents';

type ServerRow = { paket_id: number; nama_paket: string; judul: string; pesan: string; nada: string; tautan: string; tenggat: string | null };

const kindOf = (tautan: string): Obligation['kind'] =>
  tautan.includes('Verval') ? 'cycle14' : tautan.includes('Kalibrasi') ? 'calibration' : tautan.includes('Koreksi') ? 'correction' : 'long-term';

/** "Jadwal & Pengingat" for logged-in users: every server notification with a due date becomes a calendar item in Dira's calendar. */
export function toServerAgenda(rows: ServerRow[]): Obligation[] {
  return rows.flatMap((row, index) => {
    const due = /^\d{4}-\d{2}-\d{2}/.exec(row.tenggat ?? '')?.[0];
    if (!due) return [];
    const packageId = String(row.paket_id);
    return [{
      id: `${packageId}-${index}-${row.judul}`, packageId: row.nama_paket || packageId, title: row.judul, kind: kindOf(row.tautan), dueDate: due,
      completed: row.nada === 'success', cancelled: false, role: 'Penyedia Jasa / Ketua Tim', duty: 'lead',
      target: { module: 'workflow', packageId, selection: row.tautan }, reference: row.pesan,
      subject: { kind: 'period', id: packageId },
    } satisfies Obligation];
  });
}

export type ScheduleItem = { paket_id: number; nama_paket: string; jenis: string; judul: string; tanggal: string | null; selesai: boolean; tautan: string };

/** GET /jadwal (baca_jadwal_saya): all key dates, finished ones as history for the calendar's "kegiatan selesai" toggle. */
export function toScheduleAgenda(items: ScheduleItem[] | null | undefined): Obligation[] {
  if (!Array.isArray(items)) return [];
  return toServerAgenda(items.map(item => ({ paket_id: item.paket_id, nama_paket: item.nama_paket, judul: item.judul, pesan: item.jenis,
    nada: item.selesai ? 'success' : 'action', tautan: item.tautan, tenggat: item.tanggal })));
}
