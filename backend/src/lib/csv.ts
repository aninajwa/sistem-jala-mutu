export type CsvTable = { headers: string[]; records: Array<{ line: number; cells: string[] }> };

const maxRecords = 10_001; // heading + 10,000 rows
const maxColumns = 128;

/** Same reading rules as the R28 screen (frontend/src/workflow/intake/surveyCsv.ts), so both accept the same files. */
export function parseCsv(input: string): CsvTable {
  if (input.includes('\0')) throw new Error('Berkas bukan CSV teks UTF-8.');
  const text = input.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const counts = new Map([[';', 0], [',', 0], ['\t', 0]]);
  let quoted = false;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    if (quoted) continue;
    if (character === '\n') break;
    const count = counts.get(character);
    if (count !== undefined) counts.set(character, count + 1);
  }
  const delimiter = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const records: CsvTable['records'] = [];
  let cells: string[] = [];
  let cell = '';
  let state: 'plain' | 'quoted' | 'closed' = 'plain';
  let line = 1;
  let start = 1;

  const finishCell = () => {
    cells.push(cell);
    if (cells.length > maxColumns) throw new Error('CSV melebihi 128 kolom.');
    cell = '';
    state = 'plain';
  };
  const finishRecord = () => {
    finishCell();
    if (cells.length > 1 || cells[0].trim() !== '') records.push({ line: start, cells });
    if (records.length > maxRecords) throw new Error('CSV melebihi 10.000 baris data.');
    cells = [];
    start = line + 1;
  };

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (state === 'quoted') {
      if (character === '"' && text[index + 1] === '"') { cell += '"'; index++; }
      else if (character === '"') state = 'closed';
      else cell += character;
    } else if (character === delimiter) finishCell();
    else if (character === '\n') finishRecord();
    else if (state === 'closed') throw new Error(`Pemisah kolom tidak sah pada baris ${line}.`);
    else if (character === '"') {
      if (cell) throw new Error(`Tanda kutip tidak sah pada baris ${line}.`);
      state = 'quoted';
    } else cell += character;
    if (character === '\n') line++;
  }
  if (state === 'quoted') throw new Error(`Tanda kutip belum ditutup pada baris ${start}.`);
  finishRecord();
  const headers = records.shift()?.cells.map(value => value.trim());
  if (!headers || !records.length) throw new Error('CSV harus memuat judul kolom dan sedikitnya satu baris data.');
  return { headers, records };
}
