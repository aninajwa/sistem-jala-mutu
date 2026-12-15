/** Fail closed rather than presenting a partial package inventory as complete. */
export async function readAllPackagePages<T extends { paket_id: number }>(
  request: (page: number) => Promise<{ data: T[]; page_size: number }>, maxPages = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<number>();
  for (let page = 1; page <= maxPages; page++) {
    const result = await request(page);
    if (!Array.isArray(result.data) || !Number.isInteger(result.page_size) || result.page_size < 1 || result.data.length > result.page_size) {
      throw new Error('Respons daftar paket dari server tidak sesuai kontrak.');
    }
    for (const row of result.data) {
      if (!row || !Number.isSafeInteger(row.paket_id) || row.paket_id < 1 || seen.has(row.paket_id)) {
        throw new Error('Daftar paket berubah saat dimuat. Muat ulang untuk mendapatkan daftar lengkap.');
      }
      seen.add(row.paket_id);
      rows.push(row);
    }
    if (result.data.length < result.page_size) return rows;
  }
  throw new Error('Daftar paket melebihi batas pemuatan aman. Daftar parsial tidak ditampilkan.');
}
