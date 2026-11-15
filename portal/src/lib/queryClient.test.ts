import { describe, expect, it } from 'vitest'
import {
  errorText,
  humanError,
  isConflictError,
  isMissingBackendError,
} from '@/lib/queryClient'

describe('error helpers', () => {
  it('reads a postgrest error object', () => {
    expect(
      errorText({
        code: 'PGRST202',
        message: 'Could not find the function public.sync_push_radar',
        details: 'Searched the schema cache',
      }),
    ).toContain('PGRST202')
  })

  it('drops codes from what a person sees', () => {
    expect(
      humanError({
        code: 'PGRST202',
        message: 'Could not find the function public.sync_push_radar',
      }),
    ).toBe('Could not find the function public.sync_push_radar')
    expect(humanError({ code: '40001' })).toBe('Something went wrong. Try again.')
  })

  it('recognises a missing backend RPC', () => {
    expect(isMissingBackendError({ code: 'PGRST202', message: 'Could not find the function' })).toBe(
      true,
    )
    expect(isMissingBackendError({ code: '42P01', message: 'relation "radar_follows" does not exist' })).toBe(
      true,
    )
    expect(isMissingBackendError(new Error('network down'))).toBe(false)
  })

  it('recognises a settings conflict', () => {
    expect(isConflictError({ code: '40001', message: 'Settings changed on another device' })).toBe(
      true,
    )
  })
})
