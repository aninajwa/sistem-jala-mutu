/**
 * Server adapter for the R28 notes "Catatan Direktorat" (Tahap 0-4) and "Catatan Pengawasan Lapangan" (Tahap 3A):
 * /paket/:id/catatan. R28 keeps these notes in the browser; logged-in users read and write them here. The server
 * decides who writes, who sees which note and who may mark it read; this file only maps its rows to R28's note shapes.
 */
import { apiRequest } from '../auth/client';
import type { WorkflowRole } from '../workflow/model';
import type { NoteContext } from '../workflow/comments/noteAuthoringPolicy';
import type { ApiRequest } from './serverPreparation';

type ServerHistory = Array<{ action: 'edit' | 'withdraw'; at: string; priorText: string; reason?: string }>;
export type ServerNote = {
  id: number; konteks: string; subkonteks: string; peran_penulis: 'direktorat' | 'pic_balai';
  peran_penerima: 'penyedia_jasa' | 'pic_balai'; milik_saya: boolean; objek: string; fase: 'awal' | 'hasil'; teks: string;
  dibuat_pada: string; diubah_pada: string | null; ditarik_pada: string | null; alasan_tarik: string | null;
  riwayat: ServerHistory; untuk_saya: boolean; dibaca_pada: string | null;
};
export type ServerNotes = { pengguna_id: number; peran: string[]; catatan: ServerNote[] };

/** R28 ContextNotes note. */
export type ContextNote = {
  id: string; authorId: string; authorLabel: string; recipientId: string; recordedAt: string; text: string;
  objectRef?: string; notePhase?: 'awal' | 'hasil'; readAt?: string; editedAt?: string; withdrawnAt?: string;
  withdrawnReason?: string; history?: ServerHistory;
};
/** R28 Tahap 2 directorate note. */
export type Stage2Note = {
  id: string; surveyType: string; text: string; recordedAt: string; author: 'Direktorat / Pusat'; authorId?: string;
  readAt?: string; editedAt?: string; withdrawnAt?: string; withdrawnReason?: string; history?: ServerHistory;
};

const AUTHOR: Record<ServerNote['peran_penulis'], WorkflowRole> = { direktorat: 'Direktorat / Pusat', pic_balai: 'PIC Balai / Pengguna Jasa' };

export function serverNoteContext(context: NoteContext, period: number): { konteks: string; subkonteks: string } | null {
  if (context === 'audit2') return null; // R28 Tahap 5 notes are not wired
  if (context === 'stage3b') return { konteks: 'tahap3b', subkonteks: String(period) };
  const konteks = { stage0: 'tahap0', stage1: 'tahap1', stage3a: 'tahap3a', 'stage3a-field': 'tahap3a-lapangan', stage4: 'tahap4' }[context];
  return { konteks, subkonteks: '' };
}

const shared = (n: ServerNote, principalId: string) => ({
  id: String(n.id), text: n.teks, recordedAt: n.dibuat_pada,
  ...(n.dibaca_pada ? { readAt: n.dibaca_pada } : {}), ...(n.diubah_pada ? { editedAt: n.diubah_pada } : {}),
  ...(n.ditarik_pada ? { withdrawnAt: n.ditarik_pada, withdrawnReason: n.alasan_tarik ?? '' } : {}),
  ...(n.riwayat.length ? { history: n.riwayat } : {}),
  authorId: n.milik_saya ? principalId : `server-penulis:${n.id}`,
});

export function contextNotesFor(data: ServerNotes, context: NoteContext, period: number, principalId: string): ContextNote[] {
  const target = serverNoteContext(context, period);
  if (!target) return [];
  return data.catatan.filter(n => n.konteks === target.konteks && n.subkonteks === target.subkonteks).map(n => ({
    ...shared(n, principalId), authorLabel: AUTHOR[n.peran_penulis],
    recipientId: n.untuk_saya ? principalId : `server-penerima:${n.peran_penerima}`,
    notePhase: n.fase, ...(n.objek ? { objectRef: n.objek } : {}),
  }));
}

export function stage2NotesFor(data: ServerNotes, principalId: string): Stage2Note[] {
  return data.catatan.filter(n => n.konteks === 'tahap2')
    .map(n => ({ ...shared(n, principalId), surveyType: n.subkonteks, author: 'Direktorat / Pusat' as const }));
}

export type NoteWrite = { konteks: string; subkonteks: string; peran_penerima: 'penyedia_jasa' | 'pic_balai'; objek: string; fase: 'awal' | 'hasil'; teks: string };
export type NoteOperation =
  | { kind: 'read' }
  | { kind: 'write'; body: NoteWrite }
  | { kind: 'edit'; id: string; teks: string }
  | { kind: 'withdraw'; id: string; alasan: string }
  | { kind: 'markRead'; id: string };

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

/** Runs one note operation; every operation answers with the package's notes as the server now holds them. */
export async function contextNotesRequest(packageId: string, op: NoteOperation, request: ApiRequest = browserRequest): Promise<ServerNotes> {
  const base = `/paket/${packageId}/catatan`;
  const result = await (op.kind === 'read' ? request<{ data: ServerNotes }>(base)
    : op.kind === 'write' ? request<{ data: ServerNotes }>(base, { method: 'POST', body: JSON.stringify(op.body) })
    : op.kind === 'markRead' ? request<{ data: ServerNotes }>(`${base}/${op.id}/dibaca`, { method: 'POST', body: '{}' })
    : request<{ data: ServerNotes }>(`${base}/${op.id}`, { method: 'PATCH',
      body: JSON.stringify(op.kind === 'edit' ? { teks: op.teks } : { alasan: op.alasan }) }));
  if (!result.data || !Array.isArray(result.data.catatan)) throw new Error('Respons catatan dari server tidak sesuai kontrak.');
  return result.data;
}
