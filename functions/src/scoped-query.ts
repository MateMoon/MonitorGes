import { fail } from './platform.js';

// Filter on the server before returning any rows or totals. No shared cache and
// no offsets: scope checks also cover older authorized history after newer rows.
export async function scopedRows(query: FirebaseFirestore.Query, filter: (rows: FirebaseFirestore.DocumentData[]) => Promise<boolean[]>, maximum = Infinity) {
  const result: FirebaseFirestore.DocumentData[] = [];
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined, scanned = 0;
  for (;;) {
    const page = await (cursor ? query.startAfter(cursor) : query).limit(100).get();
    if (!page.size) return result;
    scanned += page.size;
    if (scanned > 5000) fail('SCOPE_QUERY_LIMIT', 'La consulta requiere demasiados antecedentes. Acota el historial.', 413);
    const rows = page.docs.map(d => d.data()), visible = await filter(rows);
    rows.forEach((row, index) => { if (visible[index]) result.push(row); });
    if (result.length >= maximum) return result.slice(0, maximum);
    if (page.size < 100) return result;
    cursor = page.docs.at(-1);
  }
}
export function scopedPagination(rows: FirebaseFirestore.DocumentData[], page: number, limit: number) {
  return { rows: rows.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: rows.length, totalPages: Math.ceil(rows.length / limit) } };
}
