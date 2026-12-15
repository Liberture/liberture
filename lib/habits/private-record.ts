import { getDb } from "./db"

/** Separate from tracker sync and exports. Serialize each owner's read-modify-write. */
export async function privateRecord<T, R>(
  owner: number,
  kind: string,
  initial: T,
  action: (data: T) => R,
  write = true,
): Promise<R> {
  const sql = getDb()
  const result = await sql.begin(async (tx) => {
    if (write)
      await tx`INSERT INTO tracker_private VALUES (${owner}, ${kind}, ${JSON.stringify(initial)}::jsonb) ON CONFLICT DO NOTHING`
    const [row] =
      await tx`SELECT value FROM tracker_private WHERE owner=${owner} AND kind=${kind} ${write ? tx`FOR UPDATE` : tx``}`
    const data = row?.value ?? initial
    const output = action(data)
    if (write)
      await tx`UPDATE tracker_private SET value=${JSON.stringify(data)}::jsonb WHERE owner=${owner} AND kind=${kind}`
    return { output }
  })
  return result.output
}
