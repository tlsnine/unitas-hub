import { runtimeConfig } from '@/config/runtime'
import { getSupabase } from '@/lib/supabase'

/**
 * The provider-auth function returns 4xx with a JSON body for provider errors,
 * so these wrappers read the body instead of relying on the client's error type.
 */
export interface CredentialResult {
  ok: boolean
  account?: string | null
  verified?: boolean
  message?: string
}

export interface DeviceSession {
  ok: boolean
  unsupported?: boolean
  device_code?: string
  user_code?: string
  verification_url?: string
  complete_url?: string
  interval?: number
  expires_in?: number
  message?: string
}

export interface DevicePoll {
  ok: boolean
  status?: 'authorized' | 'pending' | 'expired' | 'error'
  account?: string | null
  message?: string
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const supabase = getSupabase()
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) return { ok: false, message: 'Your session has expired. Sign in again.' } as T
  try {
    const response = await fetch(`${runtimeConfig.supabaseUrl}/functions/v1/provider-auth`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: runtimeConfig.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    })
    const payload = await response.json().catch(() => null)
    if (!payload) {
      return { ok: false, message: `Provider auth failed (HTTP ${response.status})` } as T
    }
    return payload as T
  } catch (error) {
    return { ok: false, message: (error as Error).message } as T
  }
}

export function saveProviderCredential(
  profileId: number,
  provider: string,
  value: string,
): Promise<CredentialResult> {
  return call<CredentialResult>({ action: 'save', profile_id: profileId, provider, value })
}

export function startProviderDevice(
  profileId: number,
  provider: string,
): Promise<DeviceSession> {
  return call<DeviceSession>({ action: 'device-start', profile_id: profileId, provider })
}

export function pollProviderDevice(
  profileId: number,
  provider: string,
  deviceCode: string,
): Promise<DevicePoll> {
  return call<DevicePoll>({
    action: 'device-poll',
    profile_id: profileId,
    provider,
    device_code: deviceCode,
  })
}
