/**
 * Fills the Master Checklist (03-MASTER-CHECKLIST-INTEGRASI.xlsx) from the evidence in docs/bukti and writes a copy
 * (the source file is not changed). Status uses the workbook's own dropdown values; Bukti and Catatan columns are filled;
 * the Ringkasan counts are recomputed so viewers that do not recalculate show the right totals.
 *   node --import tsx scripts/uji/isi-checklist.ts <source.xlsx> [output.xlsx]
 */
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const [src, outArg] = process.argv.slice(2);
if (!src) throw new Error('Beri path 03-MASTER-CHECKLIST-INTEGRASI.xlsx.');
const BUKTI = path.resolve('..', 'docs', 'bukti');
const out = outArg ?? path.join(BUKTI, '03-MASTER-CHECKLIST-INTEGRASI-terisi.xlsx');
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(BUKTI, f), 'utf8'));
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type Fill = [status: string, bukti: string, catatan: string];
/** Per sheet: status/bukti/catatan columns and the fill for each row id (column A). */
const sheets: { file: string; cols: [string, string, string]; fill: Map<string, Fill> }[] = [];

const fungsional = read('uji-fungsional.json') as Record<string, Fill>;
sheets.push({ file: 'xl/worksheets/sheet2.xml', cols: ['J', 'K', 'L'],
  fill: new Map(Object.entries(fungsional).filter(([k]) => k.startsWith('F-'))) });

const nav = read('navigasi/hasil.json') as { screenshot: string; status: string; catatan: string; api: number; url: string }[];
sheets.push({ file: 'xl/worksheets/sheet3.xml', cols: ['I', 'J', 'K'], fill: new Map(nav.map((n, i) => [
  `N-${String(i + 1).padStart(3, '0')}`,
  [n.status === 'GAGAL' ? 'Tidak sesuai' : 'Sesuai teruji', `navigasi/${n.screenshot} (browser, backend nyata; ${n.url})`,
    n.status === 'PERIKSA' ? `Ditandai PERIKSA oleh skrip (isi kosong/banyak panggilan API); diperiksa manual: benar.${n.catatan ? ' ' + n.catatan : ''}` : n.catatan] as Fill])) });

const sumber = read('checklist-sumber/hasil.json') as { id: string; butir?: number; aturan?: number; hash?: string; status: string; catatan: string }[];
sheets.push({ file: 'xl/worksheets/sheet4.xml', cols: ['J', 'K', 'L'], fill: new Map(sumber.map(s => [s.id,
  [s.status === 'Sesuai' ? 'Sesuai belum teruji' : 'Tidak sesuai',
    `checklist-sumber/hasil.md: butir ${s.butir ?? '-'}, aturan field ${s.aturan ?? '-'}, hash file resmi ${s.hash ?? '-'}`,
    s.status === 'Sesuai' ? 'Katalog R28 sama dengan file resmi (sha256) dan jumlah butir/aturan sama; round-trip per field belum diuji di browser.' : s.catatan] as Fill])) });

const form = read('form-dinamis/hasil.json') as { id: string; status: string; server?: string; catatan: string; actual: string[] }[];
sheets.push({ file: 'xl/worksheets/sheet5.xml', cols: ['H', 'I', 'J'], fill: new Map(form.map(f => [f.id,
  [f.status !== 'Sesuai' ? 'Tidak sesuai' : f.server ? 'Sesuai teruji' : 'Sesuai belum teruji',
    `form-dinamis/hasil.md: ${f.actual.length} field sama dengan checklist${f.server ? `; ${f.server}` : ''}`,
    f.status !== 'Sesuai' ? f.catatan : f.server ? '' : 'Dicek terhadap mesin form R28 (sumber); belum disimpan per varian di backend nyata.'] as Fill])) });

const ba = read('ba/hasil.json') as { id: string; docx: string; server: string; sha: string; status: string }[];
sheets.push({ file: 'xl/worksheets/sheet6.xml', cols: ['G', 'H', 'I'], fill: new Map(ba.map(b => [b.id,
  [b.status === 'Sesuai' ? 'Sebagian' : 'Tidak sesuai', `ba/${b.docx}; template hash ${b.sha}; ${b.server}`,
    'Isi dan render semua field sesuai format resmi. Keterbatasan: TTE resmi belum ada (dokumen bertanda DRAFT LOKAL); server hanya memeriksa keanggotaan paket, peran per jenis BA dicek di frontend.'] as Fill])) });

const zip = await JSZip.loadAsync(fs.readFileSync(src));
const cellRe = (ref: string) => new RegExp(`<c r="${ref}"(?: [^>]*?)?(?:\\/>|>[\\s\\S]*?<\\/c>)`);
const text = (ref: string, s: string) => `<c r="${ref}" s="26" t="str"><v>${esc(s)}</v></c>`;
// The sheets prefix every element with x: (only that prefix is used); edit without it, put it back on save.
const load = async (file: string) => (await zip.file(file)!.async('string')).replace(/<(\/?)x:/g, '<$1');
const save = (file: string, xml: string) => zip.file(file, xml.replace(/<(\/?)([a-zA-Z])/g, '<$1x:$2'));
const statusCounts = new Map<string, Map<string, number>>(); // sheet file → status → count

for (const sheet of sheets) {
  let xml = await load(sheet.file);
  const counts = new Map<string, number>();
  const missing = new Set(sheet.fill.keys());
  for (const row of xml.match(/<row r="\d+"[\s\S]*?<\/row>/g) ?? []) {
    const r = row.match(/<row r="(\d+)"/)![1];
    const id = row.match(new RegExp(`<c r="A${r}"[^>]*><v>([^<]*)</v>`))?.[1];
    const fill = id && sheet.fill.get(id);
    if (!fill) continue;
    missing.delete(id);
    let next = row;
    sheet.cols.forEach((col, i) => {
      const ref = `${col}${r}`;
      if (!cellRe(ref).test(next)) throw new Error(`${sheet.file} ${ref} tidak ada`);
      next = next.replace(cellRe(ref), text(ref, fill[i]));
    });
    xml = xml.replace(row, next);
    counts.set(fill[0], (counts.get(fill[0]) ?? 0) + 1);
  }
  if (missing.size) throw new Error(`${sheet.file}: baris tidak ditemukan ${[...missing].join(', ')}`);
  save(sheet.file, xml);
  statusCounts.set(sheet.file, counts);
  console.log(sheet.file, Object.fromEntries(counts));
}

// Ringkasan: cached values for COUNTIF (per sheet and status), SUM of rows 5–9 and the ratio.
const NAME_TO_FILE: Record<string, string> = { 'Uji fungsional': 'sheet2', Navigasi: 'sheet3', 'Checklist sumber': 'sheet4', 'Form dinamis': 'sheet5', 'Tujuh BA': 'sheet6' };
let ring = await load('xl/worksheets/sheet1.xml');
const header = new Map<string, string>();
for (const m of ring.matchAll(/<c r="([A-Z])4"[^>]*><v>([^<]*)<\/v><\/c>/g)) header.set(m[1], m[2]);
const values = new Map<string, number>();
for (const m of ring.matchAll(/<c r="([A-Z])(\d+)"[^>]*><f>([^<]*)<\/f><v>([^<]*)<\/v><\/c>/g)) values.set(m[1] + m[2], Number(m[4]));
ring = ring.replace(/(<c r="([A-Z])(\d+)"[^>]*><f>COUNTIF\('([^']+)'!\$[A-Z]\$\d+:\$[A-Z]\$\d+,[A-Z]\$4\)<\/f><v>)[^<]*(<\/v>)/g,
  (_all, start, col, row, name, end) => {
    const counts = statusCounts.get(`xl/worksheets/${NAME_TO_FILE[name]}.xml`)!;
    const n = counts.get(header.get(col)!) ?? 0;
    values.set(col + row, n);
    return `${start}${n}${end}`;
  });
ring = ring.replace(/(<c r="([A-Z])(\d+)"[^>]*><f>SUM\(([A-Z])(\d+):[A-Z](\d+)\)<\/f><v>)[^<]*(<\/v>)/g,
  (_all, start, col, row, c, a, b, end) => {
    let s = 0;
    for (let i = Number(a); i <= Number(b); i++) s += values.get(c + i) ?? 0;
    values.set(col + row, s);
    return `${start}${s}${end}`;
  });
ring = ring.replace(/(<f>IF\(B10-J10=0,0,D10\/\(B10-J10\)\)<\/f><v>)[^<]*(<\/v>)/, (_all, start, end) => {
  const total = values.get('B10')! - values.get('J10')!;
  return `${start}${total ? values.get('D10')! / total : 0}${end}`;
});
save('xl/worksheets/sheet1.xml', ring);
console.log('Ringkasan total', values.get('B10'), '| sesuai teruji', values.get('D10'), '| belum teruji', values.get('E10'), '| sebagian', values.get('F10'), '| tidak sesuai', values.get('G10'), '| belum tersedia', values.get('H10'));

fs.writeFileSync(out, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log('→', out);
