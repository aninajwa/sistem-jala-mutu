/**
 * Master Checklist sheet "Tujuh BA" (BA-01..07). For each official format:
 *  - the served template is byte-identical to the catalog hash (sha256),
 *  - field count, and per survey type the fields R28 offers (fieldsFor),
 *  - every field filled and rendered with the official template (fillDocx) for every survey type it applies to;
 *    the IRI (or Survei Pendahuluan) file is kept as evidence,
 *  - a draft with every field saved on the backend (paket JM_BA_PAKET, default 31) by the BA's owner role and read back.
 * Writes docs/bukti/ba/.   node --import tsx scripts/uji/ba.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { JSDOM } from 'jsdom';
import { unzipSync, strFromU8 } from 'fflate';
import { apiAs, type RoleKey } from './lib';

const { window } = new JSDOM('');
Object.assign(globalThis, { DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer });
const { BA_TEMPLATES, fieldsFor, fillDocx } = await import('../../src/workflow/ba/docxEngine');
const { baOwner } = await import('../../src/workflow/ba/baRules');
const { SURVEY_TYPES } = await import('../../src/workflow/model');

const OUT = path.resolve('..', 'docs', 'bukti', 'ba');
fs.mkdirSync(OUT, { recursive: true });
const PAKET = process.env.JM_BA_PAKET ?? '31'; // paket 31 UJI MULTI SURVEI · IRI + PCI
const ROLE_KEY: Record<string, RoleKey> = { 'Penyedia Jasa / Ketua Tim': 'PROVIDER', 'PIC Balai / Pengguna Jasa': 'PIC', 'Direktorat / Pusat': 'DIREKTORAT' };
const apis = new Map<RoleKey, Awaited<ReturnType<typeof apiAs>>>();
const api = async (role: RoleKey) => { if (!apis.has(role)) apis.set(role, await apiAs(role)); return apis.get(role)!; };

type Row = { id: string; kind: string; title: string; fields: number; sha: string; surveys: string; docx: string; server: string; status: string };
const rows: Row[] = [];
for (const [i, t] of BA_TEMPLATES.entries()) {
  const bytes = new Uint8Array(fs.readFileSync(path.resolve('public', 'ba-templates', t.filename)));
  const sha = crypto.createHash('sha256').update(bytes).digest('hex') === t.sha256 ? 'cocok' : 'BEDA';
  const scopes = [...SURVEY_TYPES, 'Survei Pendahuluan' as const].filter(s => fieldsFor(t, s).length);
  const problems: string[] = [];
  let evidence = '';
  let valuesForServer: Record<string, string> = {};
  for (const survey of scopes) {
    const values = Object.fromEntries(fieldsFor(t, survey).map((f, n) => [f.id, f.choices?.[0] ?? `UJI-${n + 1}`]));
    try {
      const out = fillDocx(bytes, t, values, survey);
      const text = strFromU8(unzipSync(out)['word/document.xml']);
      if (!text.includes('DRAFT LOKAL')) problems.push(`${survey}: tanda draft tidak ada`);
      if (!evidence) {
        evidence = `${t.id}-${survey.replace(/ /g, '_')}.docx`;
        fs.writeFileSync(path.join(OUT, evidence), out);
        valuesForServer = values;
      }
    } catch (e) { problems.push(`${survey}: ${(e as Error).message}`); }
  }
  // Server: the owner role saves a draft with every field, then reads it back.
  const level = 1 as const;
  const owner = ROLE_KEY[baOwner(t.id, level)] ?? 'PROVIDER';
  const kunci = `${PAKET}:${t.id}:1:${scopes[0]}:${level}`;
  const client = await api(owner);
  const before = await client<any>(`/paket/${PAKET}/ba`);
  const current = (before.body?.data ?? []).find((r: any) => r.kunci === kunci);
  const data = { draft: valuesForServer, versions: current?.data?.versions ?? [] };
  const saved = await client<any>(`/paket/${PAKET}/ba`, { method: 'PUT', body: JSON.stringify({ kunci, data, versi: current?.versi ?? null }) });
  let server: string;
  if (saved.status >= 400) server = `simpan ${saved.status}: ${JSON.stringify(saved.body).slice(0, 120)}`;
  else {
    const again = await (await api(owner === 'PIC' ? 'PROVIDER' : 'PIC'))<any>(`/paket/${PAKET}/ba`);
    const back = (again.body?.data ?? []).find((r: any) => r.kunci === kunci)?.data?.draft ?? {};
    const lost = Object.keys(valuesForServer).filter(k => back[k] !== valuesForServer[k]);
    server = lost.length ? `${lost.length} field hilang setelah dibaca ulang` : `${Object.keys(valuesForServer).length} field tersimpan (${owner}) & terbaca role lain, versi ${saved.body.data.versi}`;
    if (lost.length) problems.push(server);
  }
  if (sha !== 'cocok') problems.push('hash template beda');
  rows.push({ id: `BA-0${i + 1}`, kind: t.id, title: t.title, fields: t.fields.length, sha, surveys: scopes.join(', '), docx: evidence,
    server, status: problems.length ? `Tidak sesuai: ${problems.join('; ')}` : 'Sesuai' });
  console.log(`${rows.at(-1)!.id} ${t.id.padEnd(12)} field ${t.fields.length} sha ${sha} | ${scopes.length} lingkup | ${server} | ${rows.at(-1)!.status}`);
}
fs.writeFileSync(path.join(OUT, 'hasil.json'), JSON.stringify(rows, null, 2));
fs.writeFileSync(path.join(OUT, 'hasil.md'), ['| ID | Format | Field | Hash template | Lingkup survei | DOCX bukti | Backend nyata | Status |', '|---|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.id} | ${r.title} | ${r.fields} | ${r.sha} | ${r.surveys} | ${r.docx} | ${r.server} | ${r.status} |`),
  '', 'Keterbatasan: TTE resmi belum ada (dokumen bertanda "DRAFT LOKAL — BELUM DITANDATANGANI / DISAHKAN"). Server (simpan_ba_r28) hanya memeriksa keanggotaan paket, bukan peran per jenis BA; kewenangan per jenis dicek di frontend (documentAccess/documentWorkflow). Setiap simpan tercatat di audit_trail.'].join('\n') + '\n');
