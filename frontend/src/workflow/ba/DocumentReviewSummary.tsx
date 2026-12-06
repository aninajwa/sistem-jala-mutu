import { useState } from "react";
import type { TemplateField } from "./baTemplateModel";
import { baFieldComplete, baFieldRequiredForDraft } from "./fieldValidation";
import { fieldLabel } from "./fieldPresentation";

/** Reading and review use the saved values, never a disabled author form. */
export function DocumentReviewSummary({ fields, values, automatic }: { fields: TemplateField[]; values: Record<string,string>; automatic: Record<string,string> }) {
  const [selection,setSelection] = useState("");
  const [query,setQuery] = useState("");
  const [missingOnly,setMissingOnly] = useState(false);
  const groups = new Map<string, TemplateField[]>();
  const required = (f:TemplateField) => baFieldRequiredForDraft(f,fields,values);
  const missing = (f:TemplateField) => required(f) && !baFieldComplete(f,values[f.id]);
  for (const field of fields) {
    if (missingOnly && !missing(field)) continue;
    if (query.trim() && !`${fieldLabel(field)} ${field.section ?? ""} ${values[field.id] ?? ""}`.toLocaleLowerCase("id-ID").includes(query.trim().toLocaleLowerCase("id-ID"))) continue;
    const section = field.section || "Identitas dokumen";
    groups.set(section,[...(groups.get(section) ?? []),field]);
  }
  const sections = [...groups.keys()];
  const active = groups.has(selection) ? selection : sections[0];
  const items = groups.get(active) ?? [];
  const totalMissing = fields.filter(missing).length;
  const totalRequired = fields.filter(required).length;
  return <div className="dm-review" data-testid="document-review-summary">
    <div className="dm-field-progress"><span>{totalRequired-totalMissing} dari {totalRequired} isian wajib lengkap</span><progress aria-label="Kelengkapan isi BA" max={Math.max(1,totalRequired)} value={totalRequired-totalMissing}/></div>
    <div className="wf-toolbar ba-field-controls">
      <label>Bagian dokumen<select aria-label="Bagian dokumen yang diperiksa" value={active ?? ""} onChange={e=>setSelection(e.target.value)} disabled={!sections.length}>{!sections.length && <option value="">Tidak ada hasil</option>}{sections.map(name=><option key={name}>{name}</option>)}</select></label>
      <label>Cari isian<input type="search" aria-label="Cari isi BA" value={query} onChange={e=>setQuery(e.target.value)} /></label>
      <label><input type="checkbox" checked={missingOnly} onChange={e=>setMissingOnly(e.target.checked)}/> Wajib dan belum diisi</label>
    </div>
    {items.length ? <section className="dm-review-section"><h3>{active}</h3><div className="document-summary-grid">{items.map(field=><dl key={field.id}><dt>{fieldLabel(field)}{field.tableRow!==undefined ? ` · baris ${field.tableRow}` : ""}</dt><dd>{baFieldComplete(field,values[field.id]) ? values[field.id] : <span className={missing(field)?"dm-missing-value":""}>{missing(field)?"Wajib dilengkapi":"Belum diisi"}</span>}{automatic[field.id] && <small>Dari data tahap paket</small>}</dd></dl>)}</div></section> : <p>Tidak ada isian yang sesuai.</p>}
  </div>;
}
