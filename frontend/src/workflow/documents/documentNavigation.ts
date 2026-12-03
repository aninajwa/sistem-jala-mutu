import type { WorkflowRole } from "../model";
import type { RoleNavChild } from "../roleNavigation";
export type WorkView =
  | "tasks"
  | "prepare"
  | "history"
  | "queue"
  | "packages"
  | "audit"
  | "monitor"
  | "archive";
const provider = "Penyedia Jasa / Ketua Tim";
const balai = "PIC Balai / Pengguna Jasa";
const directorate = "Direktorat / Pusat";
export const roleViews: Record<
  WorkflowRole,
  { id: WorkView; label: string; summary: string }[]
> = {
  [provider]: [
    {
      id: "tasks",
      label: "Tugas Dokumen",
      summary: "Lanjutkan penyusunan, revisi, dan pemeriksaan internal.",
    },
    {
      id: "prepare",
      label: "Siapkan BA",
      summary: "Pilih paket, format BA, dan kegiatan.",
    },
    {
      id: "history",
      label: "Riwayat Dokumen",
      summary:
        "Lihat dokumen yang sudah diajukan, diperiksa, dan versi sebelumnya.",
    },
  ],
  [balai]: [
    {
      id: "queue",
      label: "Antrian Pemeriksaan",
      summary: "Dokumen yang menunggu pemeriksaan Balai.",
    },
    { id: "prepare", label: "Siapkan BA", summary: "Pilih paket dan dokumen yang menjadi kewenangan Anda." },
    {
      id: "packages",
      label: "Dokumen Paket",
      summary: "Pantau kelengkapan dokumen paket dalam kewenangan Balai.",
    },
    {
      id: "history",
      label: "Riwayat Pemeriksaan",
      summary: "Telusuri keputusan dan permintaan perbaikan dokumen.",
    },
  ],
  [directorate]: [
    {
      id: "audit",
      label: "Audit & Dokumen Pusat",
      summary: "Dokumen Audit Tingkat 3 dan tindak lanjut pemeriksaan pusat.",
    },
    {
      id: "monitor",
      label: "Monitoring Lintas Balai",
      summary: "Lihat dokumen lintas Balai sesuai cakupan akses.",
    },
    {
      id: "history",
      label: "Riwayat Audit",
      summary: "Telusuri arsip dan hasil pemeriksaan audit pusat.",
    },
  ],
  Admin: [
    {
      id: "monitor",
      label: "Monitoring Dokumen",
      summary:
        "Pantau status dan kelengkapan, tanpa mengubah keputusan teknis.",
    },
    {
      id: "archive",
      label: "Arsip & Lampiran",
      summary: "Telusuri versi dokumen dan lampiran paket.",
    },
  ],
};

export function documentNavigation(role: WorkflowRole): RoleNavChild[] {
  return roleViews[role].map(({label}) => ({label, href: "/documents", tab: label}));
}
