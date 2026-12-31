import type { createServerSupabaseAdmin } from '@/lib/server/adminAccess';

export type AdminClient = NonNullable<ReturnType<typeof createServerSupabaseAdmin>>;
export type UnknownRecord = Record<string, unknown>;

const WRITE_CHUNK_SIZE = 200;

export function chunks<T>(items: T[], size = WRITE_CHUNK_SIZE) {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

export async function upsertRows(
  admin: AdminClient,
  table: string,
  rows: UnknownRecord[],
  onConflict: string,
  selectColumn: string,
) {
  if (rows.length === 0) return { ok: true, count: 0 };
  let count = 0;
  for (const batch of chunks(rows)) {
    const result = await admin.from(table).upsert(batch, { onConflict }).select(selectColumn);
    if (result.error) return { ok: false, count };
    count += result.data?.length ?? batch.length;
  }
  return { ok: true, count };
}

/** Stamps that differ on every run and say nothing new about the news. */
const RUN_STAMPS = new Set(['updated_at', 'fetched_at', 'ingestion_run_id', 'rejected_at', 'fetchedAt']);
export const READ_CHUNK_SIZE = 50;

/** One text for one meaning, whatever the key order or the way a time is written. */
export function comparable(value: unknown): string {
  return JSON.stringify(value, (key, entry: unknown) => {
    if (RUN_STAMPS.has(key)) return undefined;
    // Score columns keep four decimals.
    if (typeof entry === 'number') return Math.round(entry * 10_000) / 10_000;
    if (typeof entry === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(entry)) return Number.isNaN(Date.parse(entry)) ? entry : Date.parse(entry);
    return entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([left], [right]) => left < right ? -1 : 1)) : entry;
  });
}

/**
 * The rows that are new or differ from what is stored. The same feeds return the same
 * stories every fifteen minutes, and rewriting one row touches every index of its table,
 * which slowed the whole database for the length of a run. A row that cannot be read is written.
 */
export async function changedRows(admin: AdminClient, table: string, rows: UnknownRecord[], key: string): Promise<UnknownRecord[]> {
  if (rows.length === 0) return rows;
  const columns = Object.keys(rows[0]).filter(column => !RUN_STAMPS.has(column)), stored = new Map<string, string>();
  const answers = await Promise.all(chunks(rows, READ_CHUNK_SIZE).map(batch => admin.from(table).select(columns.join(',')).in(key, batch.map(row => row[key] as string))));
  for (const { data } of answers) for (const row of (data ?? []) as unknown as UnknownRecord[]) stored.set(String(row[key]), comparable(row));
  return rows.filter(row => stored.get(String(row[key])) !== comparable(row));
}
