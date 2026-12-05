import { useState } from "react";
import type { PageProps } from "../../types";
import { documentRepository } from "../ba/documentRepository";
import { documentActors, DOCUMENT_STATUS_LABELS } from "../ba/documentWorkflow";
import { BA_TEMPLATES, type BaKind } from "../ba/baTemplateModel";
import { documentIdentityErrors } from "../ba/documentContext09";
import { baKey, type BaIdentity } from "../ba/documentIdentity";
import { documentScopeChoices, documentScopeLabel } from "./documentScopeChoices";
import {
  availablePeriods,
  documentStages,
  isPeriodicBa,
  documentPurposes,
  documentTitles,
} from "./documentCatalog";

type Props = {
  packages: PageProps["packages"];
  openPackageBA: PageProps["openPackageBA"];
  role: string;
};

export function DocumentPicker({ packages, openPackageBA, role }: Props) {
  const items = Object.values(packages);
  const [packageId, setPackage] = useState(items[0]?.project.id ?? "");
  const [chosenKind, setKind] = useState<BaKind>("kalibrasi");
  const [survey, setSurvey] = useState("");
  const [period, setPeriod] = useState(0);
  const [level, setLevel] = useState(1);
  const [scope, setScope] = useState("");

  const state = packages[packageId] ?? items[0];
  if (!state) return <p>Belum ada paket dalam cakupan akses Anda.</p>;
  const selectedSurvey = state.project.surveyTypes.includes(
    survey as (typeof state.project.surveyTypes)[number],
  )
    ? survey
    : chosenKind === "penerimaan" && survey === "Survei Pendahuluan" ? survey : (state.project.surveyTypes[0] ?? "");
  const periods = availablePeriods(state);
  const effectivePeriod = periods.includes(period)
    ? period
    : (state.activeCyclePeriod ?? 1);

  // Daftar pekerjaan harus berasal dari pemilik tindakan dokumen,
  // bukan dari label sidebar atau asumsi bahwa semua BA milik Penyedia.
  const available = BA_TEMPLATES.flatMap((template) => {
    const kind = template.id;
    const levels = kind === "audit" ? [1, 2, 3] : [1];
    return levels.flatMap((auditLevel) => {
      const actors = documentActors({
        packageId: state.project.id,
        kind,
        survey: selectedSurvey,
        period: isPeriodicBa(kind) ? effectivePeriod : 0,
        auditLevel,
      });
      return actors.authors.includes(role as never)
        ? [
            {
              kind,
              auditLevel,
              title: `${documentTitles[kind]}${kind === "audit" ? ` · Tingkat ${auditLevel}` : ""}`,
            },
          ]
        : [];
    });
  });

  const selected =
    available.find(
      (option) =>
        option.kind === chosenKind &&
        (chosenKind !== "audit" || option.auditLevel === level),
    ) ?? available[0];

  if (!selected) {
    return (
      <div className="document-picker b-document-picker">
        <p>Tidak ada format BA yang dapat Anda siapkan untuk paket ini.</p>
        <p className="wf-note">
          Dokumen yang di luar kewenangan tetap dapat ditelusuri melalui halaman
          monitoring atau arsip sesuai hak akses.
        </p>
      </div>
    );
  }

  const kind = selected.kind;
  const baseIdentity: BaIdentity = {
    packageId: state.project.id,
    kind,
    survey: selectedSurvey,
    period: isPeriodicBa(kind) ? effectivePeriod : 0,
    auditLevel: selected.auditLevel,
  };
  const baseRecord = documentRepository.read(baseIdentity);
  const baseExists = !!(baseRecord.versions.length || Object.keys(baseRecord.draft).length);
  const options = documentScopeChoices(state,baseIdentity,baseExists);
  const identity = options.find(id => baKey(id) === scope) ?? options[0];
  const errors = documentIdentityErrors(state, identity);
  const record = documentRepository.read(identity);
  const actors = documentActors(identity);
  const exists = Boolean(
    record.versions.length || Object.keys(record.draft).length,
  );

  return (
    <div className="document-picker b-document-picker">
      <div className="document-filters">
        <label>
          Paket
          <select
            aria-label="Paket BA"
            value={state.project.id}
            onChange={(e) => {
              setPackage(e.target.value);
              setPeriod(0);
              setSurvey("");
              setKind("kalibrasi");
              setLevel(1);
              setScope("");
            }}
          >
            {items.map((item) => (
              <option key={item.project.id} value={item.project.id}>
                {item.project.packageName}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kegiatan / jenis dokumen
          <select
            aria-label="Jenis dokumen BA"
            value={`${selected.kind}:${selected.auditLevel}`}
            onChange={(e) => {
              const [nextKind, nextLevel] = e.target.value.split(":");
              setKind(nextKind as BaKind);
              if (nextKind !== "penerimaan" && survey === "Survei Pendahuluan") setSurvey("");
              setScope("");
              setLevel(Number(nextLevel));
              setPeriod(0);
            }}
          >
            {available.map((option) => (
              <option
                key={`${option.kind}:${option.auditLevel}`}
                value={`${option.kind}:${option.auditLevel}`}
              >
                {option.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Jenis survei dalam paket
          <select
            aria-label="Survei pilihan BA"
            value={selectedSurvey}
            onChange={(e) => { setSurvey(e.target.value); setScope(""); }}
          >
            {[...state.project.surveyTypes,...(kind === "penerimaan" ? ["Survei Pendahuluan"] : [])].map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
        {options.some(id=>id.activityRef || id.acceptanceScope) && <label>Cakupan kegiatan<select aria-label="Cakupan BA" value={baKey(identity)} onChange={e => setScope(e.target.value)}>{options.map(id => <option key={baKey(id)} value={baKey(id)}>{documentScopeLabel(id)}</option>)}</select></label>}
        {isPeriodicBa(kind) && (
          <label>
            Periode kegiatan
            <select
              aria-label="Periode pilihan BA"
              value={effectivePeriod}
              onChange={(e) => setPeriod(Number(e.target.value))}
            >
              {periods.map((n) => (
                <option key={n} value={n}>
                  Periode {n}
                  {n === (state.activeCyclePeriod ?? 1) ? " · aktif" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <section
        aria-label="Ringkasan dokumen yang dipilih"
        className="wf-panel"
        style={{ marginTop: 12 }}
      >
        <div className="wf-body">
          <strong>
            {documentTitles[kind]}
            {kind === "audit" ? ` · Tingkat ${selected.auditLevel}` : ""}
          </strong>
          <details className="dm-picker-purpose"><summary>Ketentuan format</summary><p>{documentPurposes[kind]}</p></details>
          <p className="wf-note">
            Paket: {state.project.packageName} · Survei: {selectedSurvey} ·{" "}
            {selectedSurvey === "Survei Pendahuluan" && kind === "penerimaan" ? "Tahap 0" : documentStages[kind].label}
            {isPeriodicBa(kind)
              ? ` · Periode ${effectivePeriod}`
              : ""}
            {identity.activityRef ? ` · Kegiatan ${identity.activityRef}` : identity.acceptanceScope === "final" ? " · Penerimaan akhir" : identity.acceptanceScope ? ` · Termin ${identity.acceptanceScope}` : ""}
          </p>
          <p className="wf-note">
            Penanggung jawab: {actors.authors.join(" / ")} · Pemeriksa dokumen:{" "}
            {actors.reviewer}
          </p>
          <p role="status">
            {exists
              ? DOCUMENT_STATUS_LABELS[
                  record.versions.at(-1)?.status ?? "local-draft"
                ]
              : "Belum dibuat"}
          </p>
          {!!errors.length && <p role="status" className="wf-callout warn">{errors.join(" ")}</p>}
          <button
            type="button"
            className="btn primary"
            disabled={!selectedSurvey || (!!errors.length && !exists)}
            onClick={() =>
              openPackageBA(state.project.id, kind, {
                ...identity,
                returnTo: role === "Direktorat / Pusat" ? "/documents:Audit & Dokumen Pusat" : "/documents:Siapkan BA",
              })
            }
          >
            {exists ? "Buka / lengkapi BA" : "Mulai siapkan BA"}
          </button>
        </div>
      </section>
    </div>
  );
}
