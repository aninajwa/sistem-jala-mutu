import { correctionAttemptNumber } from "../../../workflow/correctionAttempt";
import { correctionResultReference, correctionExecutionSummary } from "../../../workflow/correctionFormEngine";
import { correctionRecordLink } from "../../../workflow/correctionRecordLink";
import { correctionDisplayStatus, correctionHasPendingWork } from "../../../workflow/correctionPresentation";
import { correctionNextStep } from "../../../workflow/checkpoint09Corrections";

import {
  ArrowLeft,
} from "lucide-react";
import type {
  CorrectionCase,
  OperationalWorkflowState,
} from "../../../workflow/model";
import { localPersistence } from "../../../workflow/repository/localPersistence";
import "./correctionCaseHeader.css";

type Props = {
  workflow: OperationalWorkflowState;
  onBack: () => void;
};

export function findOpenedCorrection(
  workflow: OperationalWorkflowState,
): CorrectionCase | undefined {
  const key = `jala-correction-selection:${workflow.project.id}`;

  let id = "";
  try {
    id = localPersistence.getItem(key) ?? "";
  } catch {
    // Preferensi pilihan kasus tidak selalu tersedia.
  }

  return workflow.corrections.find((item) => item.id === id);
}

export default function CorrectionCaseHeader({ workflow, onBack }: Props) {
  const item = findOpenedCorrection(workflow);
  const record = item && correctionRecordLink(workflow.dailyRecords, item.road, item.surveyType, item.linkedRecordId);
  const attempts = item ? correctionAttemptNumber(workflow.events, item.id, workflow.serverCorrections?.attempts) : 0;
  return (
    <header className="case-detail-header ui09-case-header">
      <button type="button" className="case-back" onClick={onBack}>
        <ArrowLeft size={15} /> Kembali ke Tindakan Perbaikan
      </button>
      <div className="case-heading">
        <div>
          <span className="case-eyebrow">{workflow.project.packageName}</span>
          <h2>{item?.id ?? "Detail Tindakan Perbaikan"}</h2>
          <p>
            {item?.source ?? "Belum ada kasus dipilih"} ·{" "}
            {item?.surveyType ?? "—"}
          </p>
        </div>
        <span className="case-status">{item ? correctionDisplayStatus(item) : "Belum dipilih"}</span>
      </div>
      {item && <div className="case-role-info" aria-label="Langkah berikutnya">
        <div><strong>{correctionHasPendingWork(item) ? `${workflow.role === correctionNextStep(item).actor ? "Tugas Anda" : "Penanggung jawab berikutnya"}: ${correctionNextStep(item).actor}` : "Kasus selesai"}</strong>
          <p>{correctionNextStep(item).label}</p></div>
      </div>}
      {/* Server cases are saved to the server; only local (demo) cases stay on this device. */}
      {!workflow.serverCorrections && <details className="corr-mode-local"><summary>Mode lokal</summary><p>Data dan lampiran tersimpan di perangkat ini, belum dikirim ke server atau pemeriksa lain.</p></details>}
      <details className="ui09-case-context">
        <summary>Asal temuan</summary>
        {item && <dl>
          <dt>Paket / Balai (konteks saat ini)</dt><dd>{workflow.project.id} · {workflow.project.balai || "Belum tersedia"}</dd>
          <dt>Ruas / lokasi</dt><dd>{item.road || "Belum tersedia"} · {item.stationing || "Belum tersedia"}</dd>
          <dt>Survei / metode</dt><dd>{item.surveyType}{item.surveyType === "PCI" ? ` · ${item.originPciMethod ?? "Metode asal belum tercatat"}` : ""}</dd>
          <dt>Tahap asal / kembali</dt><dd>{item.blockedStage} / {item.returnStage}</dd>
          <dt>Periode</dt><dd>{item.cyclePeriod ?? "Belum tercatat"}</dd>
          <dt>Rekaman tertaut</dt><dd>{item.linkedRecordId || "Belum tertaut"}{item.linkedRecordId && !record ? " (tidak ditemukan dalam cakupan saat ini)" : ""}</dd>
          {record && <><dt>Konteks rekaman saat ini (bukan snapshot asal)</dt><dd>{record.date} · lokasi {record.locationId ?? "belum tersedia"} · objek {record.objectId ?? "belum tersedia"}</dd></>}
          <dt>Referensi pemeriksaan asal</dt><dd>{item.originReference || "Belum tercatat"}</dd>
          <dt>Butir checklist asli / versi bukti / objek historis</dt><dd>Identitas butir dan snapshot historis yang otoritatif belum tersedia dalam kontrak kasus R28. Gunakan referensi pemeriksaan sumber; jangan samakan seluruh butir dalam satu rekaman.</dd>
          {item.stagedActivityFinding && <><dt>Kegiatan Verval / revisi bukti</dt><dd>{item.stagedActivityFinding.activityRef} / {item.stagedActivityFinding.evidenceRevision}</dd></>}
          {item.calibrationFinding && <><dt>Bagian kalibrasi / waktu review</dt><dd>{item.calibrationFinding.subject} / {item.calibrationFinding.reviewedAt}</dd></>}
        </dl>}
        <p>
          <strong>Temuan:</strong>{" "}
          {item?.rejectionReason ??
            "Pilih kasus dari daftar Tindakan Perbaikan."}
        </p>
      </details>
      {item && <details className="ui09-case-context" aria-label="Ringkasan bukti dan siklus">
        <summary>Usulan, bukti dan siklus perbaikan ({attempts} pengajuan)</summary>
        <dl>
          <dt>Referensi pemeriksaan asal (bukan snapshot bukti)</dt><dd>{item.originReference || "Belum tercatat"}</dd>
          <dt>Rencana dan bukti usulan</dt><dd>{item.proposedPlan || "Belum diajukan"} · {item.evidence || "Referensi bukti belum dicatat"}</dd>
          <dt>Persetujuan / catatan pemeriksa</dt><dd>{item.approval} · {item.reviewNote || "Belum ada catatan"}</dd>
          <dt>Referensi hasil pelaksanaan</dt><dd>{correctionResultReference(item) || "Belum ada pelaksanaan"}</dd>
          <dt>Hasil uji ulang / referensi</dt><dd>{item.retest} · {item.retestReference || "Belum tersedia"}</dd>
          {item.retest === "Gagal" && <><dt>Alasan kegagalan uji ulang</dt><dd>{item.retestFailureReason || "Belum tercatat"}</dd></>}
          {correctionExecutionSummary(item).map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
        </dl>
        <p>Riwayat perubahan dan lampiran pada modul Tindakan Perbaikan adalah bukti pendukung; status ini bukan pengesahan elektronik. Bukti setelah pelaksanaan tidak menggantikan bukti temuan sebelum perbaikan.</p>
      </details>}
    </header>
  );
}
