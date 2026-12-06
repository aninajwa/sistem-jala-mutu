/**
 * Master Checklist sheet "Checklist sumber" (S-001..S-055): for each official source checklist, the R28 catalog document
 * with that id must have the same number of choice items (documentQuestions) and field rules (sourceFieldRules) as the
 * checklist, and its sha256 must equal the official file in the source ZIP (derived sections: their parent file).
 *   node --import tsx scripts/uji/sumber.ts <checklist dump.txt> <folder with the unzipped source ZIP>
 * Writes docs/bukti/checklist-sumber/.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import catalog from '../../src/workflow/sourceChecklistCatalog.json';
import { documentQuestions, type SourceDocument } from '../../src/workflow/sourceDocumentModel';
import { sourceFieldRules } from '../../src/workflow/sourceFormValidation';

const [dump, sourceDir] = process.argv.slice(2);
if (!dump || !sourceDir) throw new Error('Beri path dump checklist dan folder sumber.');
const OUT = path.resolve('..', 'docs', 'bukti', 'checklist-sumber');
fs.mkdirSync(OUT, { recursive: true });
const docs = catalog as SourceDocument[];
const sha = (file: string) => fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : '';

const rows = fs.readFileSync(dump, 'utf8').split(/\r?\n/).filter(l => /^A:S-\d{3}/.test(l)).map(line => {
  const col = (k: string) => (line.split(' | ').find(c => c.startsWith(k + ':')) ?? '').slice(2).trim();
  const id = col('A'), docId = col('B'), butir = Number(col('F')), aturan = Number(col('G')), file = col('H').split(', bagian')[0];
  const doc = docs.find(d => d.id === docId);
  if (!doc) return { id, docId, survey: col('C'), phase: col('D'), status: 'Tidak sesuai', catatan: 'dokumen tidak ada di katalog R28' };
  const q = documentQuestions(doc).length, r = sourceFieldRules(doc).length;
  const official = sha(path.join(sourceDir, file));
  const parent = doc.derivedFrom ? docs.find(d => d.id === doc.derivedFrom) : undefined;
  const hashOk = !official ? 'file sumber tidak ditemukan' : (doc.sha256 === official || parent?.sha256 === official) ? 'cocok' : 'BEDA';
  const notes = [q !== butir && `butir ${q} (checklist ${butir})`, r !== aturan && `aturan ${r} (checklist ${aturan})`, hashOk !== 'cocok' && `hash ${hashOk}`].filter(Boolean);
  return { id, docId, survey: col('C'), phase: col('D'), butir: q, aturan: r, hash: hashOk, status: notes.length ? 'Tidak sesuai' : 'Sesuai', catatan: notes.join('; ') };
});
fs.writeFileSync(path.join(OUT, 'hasil.json'), JSON.stringify(rows, null, 2));
fs.writeFileSync(path.join(OUT, 'hasil.md'), ['| ID | Dokumen | Survei | Fase | Butir | Aturan field | Hash sumber | Status | Catatan |', '|---|---|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.id} | ${r.docId} | ${r.survey} | ${r.phase} | ${'butir' in r ? r.butir : '-'} | ${'aturan' in r ? r.aturan : '-'} | ${'hash' in r ? r.hash : '-'} | ${r.status} | ${r.catatan} |`)].join('\n') + '\n');
for (const r of rows.filter(r => r.status !== 'Sesuai')) console.log(`✘ ${r.id} ${r.docId} — ${r.catatan}`);
console.log(`Total ${rows.length}: sesuai ${rows.filter(r => r.status === 'Sesuai').length}`);
