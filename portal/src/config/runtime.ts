export interface RuntimeConfig {
  supabaseUrl: string
  supabaseAnonKey: string
  siteUrl: string
  iptvBaseUrl: string
}

declare global {
  interface Window {
    __UNITAS_CONFIG__?: Partial<RuntimeConfig>
  }
}

const runtime = window.__UNITAS_CONFIG__ ?? {}
const env = import.meta.env

export const runtimeConfig: RuntimeConfig = {
  supabaseUrl: runtime.supabaseUrl?.trim() || env.VITE_SUPABASE_URL?.trim() || '',
  supabaseAnonKey: runtime.supabaseAnonKey?.trim() || env.VITE_SUPABASE_ANON_KEY?.trim() || '',
  siteUrl: runtime.siteUrl?.trim() || env.VITE_SITE_URL?.trim() || window.location.origin,
  iptvBaseUrl: runtime.iptvBaseUrl?.trim() || '',
}

export const isConfigured = Boolean(runtimeConfig.supabaseUrl && runtimeConfig.supabaseAnonKey)
