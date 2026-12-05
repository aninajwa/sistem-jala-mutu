import type { WorkflowRole } from "../model";
import type { listPackageDocuments } from "./documentCatalog";
import type { BaIdentity } from "../ba/documentIdentity";
import { roleViews, type WorkView } from "./documentNavigation";
export type DocumentRow = ReturnType<typeof listPackageDocuments>[number] & {
  packageName: string;
  balai: string;
};
const provider = "Penyedia Jasa / Ketua Tim";
const balai = "PIC Balai / Pengguna Jasa";
const directorate = "Direktorat / Pusat";
export const submitted = (r: DocumentRow) => r.localStatus === "submitted-local";
export const completed = (r: DocumentRow) => r.localStatus === "reviewed-local";
export const revision = (r: DocumentRow) =>
  r.localStatus === "revision-requested-local" ||
  r.localStatus === "rejected-local";
export const draft = (r: DocumentRow) => r.localStatus === "local-draft" || revision(r);
export const audit3 = (r: DocumentRow) =>
  r.identity.kind === "audit" && r.identity.auditLevel === 3;
export function desiredView(role: WorkflowRole, tab: string): WorkView {
  const allowed = roleViews[role];
  const hit = allowed.find((x) => x.label === tab);
  if (hit) return hit.id;
  if (tab === "Format dokumen" || tab === "Berita acara")
    return role === provider ? "prepare" : allowed[0].id;
  return allowed[0].id;
}
export function getVisible(rows: DocumentRow[], role: WorkflowRole, view: WorkView, readVersions: (identity: BaIdentity) => readonly {status: string}[]): DocumentRow[] {
  switch (view) {
    case "tasks":
      return rows.filter((r) => (r.authors.includes(role) && draft(r)) || (r.reviewer === role && submitted(r)));
    case "queue":
      return rows.filter((r) => r.reviewer === balai && submitted(r));
    case "audit":
      return rows.filter(audit3);
    case "history":
      return rows.filter((r) => {
        const versions = readVersions(r.identity);
        const decision = versions.some((v) =>
          [
            "revision-requested-local",
            "rejected-local",
            "reviewed-local",
          ].includes(v.status),
        );
        return role === directorate
          ? audit3(r) && decision
          : role === balai
            ? r.reviewer === balai && decision
            : r.authors.includes(role) && versions.some(v=>v.status !== "local-draft");
      });
    case "archive":
      return rows.filter(r => { const versions = readVersions(r.identity); return versions.length > 1 || versions.some(v => ["reviewed-local", "rejected-local", "decision-recorded-local"].includes(v.status)); });
    default:
      return rows;
  }
}
export function labelFor(row: DocumentRow, role: WorkflowRole) {
  if (role === "Admin") return "Lihat dokumen";
  if (row.authors.includes(role) && draft(row))
    return revision(row) ? "Perbaiki revisi" : row.version === 0 && row.status === "Belum dibuat" ? "Siapkan BA" : "Lanjutkan draft";
  if (row.reviewer === role && submitted(row) && role === provider) return "Periksa internal";
  if (role === provider) return "Lihat status";
  if (role === balai && row.reviewer === role && submitted(row))
    return "Periksa dokumen";
  if (
    role === directorate &&
    audit3(row) &&
    row.reviewer === role &&
    submitted(row)
  )
    return "Periksa audit";
  return "Lihat dokumen";
}
export function statusText(row: DocumentRow) {
  return row.stale ? "Data sumber berubah · " + row.status : row.status;
}
