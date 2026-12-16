/** Offset paging contract from GET /paket. Fail explicitly instead of rendering a truncated result. */
export async function loadPagedPackageRows<T extends { paket_id: number }>(read: (page: number) => Promise<{ data: T[]; page_size?: number }>, maxPages = 20): Promise<T[]> {
  if (!Number.isSafeInteger(maxPages) || maxPages < 1) throw new Error('Batas halaman paket tidak valid.');
  const rows: T[] = [];
  const ids = new Set<number>();
  for (let page = 1; page <= maxPages; page++) {
    const result = await read(page);
    const size = result.page_size;
    if (!Array.isArray(result.data) || typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0 || result.data.length > size) {
      throw new Error('Respons daftar paket dari server tidak sesuai kontrak.');
    }
    for (const row of result.data) {
      if (!Number.isSafeInteger(row?.paket_id) || row.paket_id <= 0 || ids.has(row.paket_id)) {
        throw new Error('Daftar paket berubah selama pemuatan. Muat ulang daftar paket.');
      }
      ids.add(row.paket_id);
      rows.push(row);
    }
    if (result.data.length < size) return rows;
  }
  // A full final page does not prove that all records have been returned.
  const extra = await read(maxPages + 1);
  if (!Array.isArray(extra.data) || extra.data.length) throw new Error('Daftar paket melebihi batas pemuatan. Hubungi pengelola sistem untuk paginasi lanjutan.');
  return rows;
}
