import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { isConfigured, runtimeConfig } from '@/config/runtime'

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (!isConfigured) {
    throw new Error('Unitas is not configured. Set UNITAS_SUPABASE_URL and UNITAS_SUPABASE_ANON_KEY.')
  }
  if (!client) {
    client = createClient(runtimeConfig.supabaseUrl, runtimeConfig.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'unitas.portal.session',
      },
    })
  }
  return client
}

export function tryGetSupabase(): SupabaseClient | null {
  return isConfigured ? getSupabase() : null
}
