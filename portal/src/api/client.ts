import { getSupabase } from '@/lib/supabase'

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args)
  if (error) throw error
  return data as T
}

export async function selectRows<T>(
  table: string,
  profileId: number,
  orderBy = 'sort_order',
): Promise<T[]> {
  const { data, error } = await getSupabase()
    .from(table)
    .select('*')
    .eq('profile_id', profileId)
    .order(orderBy, { ascending: true })
  if (error) throw error
  return (data ?? []) as T[]
}

export async function deleteById(table: string, id: string): Promise<void> {
  const { error } = await getSupabase().from(table).delete().eq('id', id)
  if (error) throw error
}

/**
 * `functions.invoke` reports only "Edge Function returned a non-2xx status code",
 * which is useless when the cause is a misconfigured deployment. The functions all
 * answer `{ error }` on failure, so read that out of the response and put it in the
 * message. Anything unreadable falls back to the SDK's own text.
 */
async function functionErrorDetail(response: Response): Promise<string | null> {
  try {
    const payload = (await response.clone().json()) as { error?: unknown; msg?: unknown }
    if (typeof payload?.error === 'string') return payload.error
    if (typeof payload?.msg === 'string') return payload.msg
  } catch {
    // A proxy error page, an HTML 502, or an empty body: nothing to extract.
  }
  return null
}

export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke(name, { body })
  if (!error) return data as T

  const context = (error as { context?: unknown }).context
  const response = context instanceof Response ? context : null
  const detail = response ? await functionErrorDetail(response) : null

  if (detail) throw new Error(`${name}: ${detail} (HTTP ${response?.status ?? 'error'})`)
  throw new Error(`${name}: ${error.message}`)
}
