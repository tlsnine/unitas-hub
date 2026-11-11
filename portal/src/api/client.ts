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
