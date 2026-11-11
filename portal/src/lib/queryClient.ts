import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        if (isMissingBackendError(error)) return false
        return failureCount < 2
      },
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
})

export function isMissingBackendError(error: unknown): boolean {
  const text = errorText(error).toLowerCase()
  return (
    text.includes('pgrst202') ||
    text.includes('42p01') ||
    text.includes('could not find the function') ||
    text.includes('does not exist') ||
    text.includes('schema cache')
  )
}

export function errorText(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (typeof error === 'object') {
    const record = error as Record<string, unknown>
    const parts = [record.message, record.details, record.hint, record.code]
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
    if (parts.length) return parts.join(' · ')
    try {
      return JSON.stringify(error)
    } catch {
      return 'Unknown error'
    }
  }
  return String(error)
}

export function isConflictError(error: unknown): boolean {
  return errorText(error).includes('40001') || errorText(error).includes('changed on another device')
}
