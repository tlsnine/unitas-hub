import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { useProfiles } from '@/api/hooks'
import type { Profile } from '@/api/types'
import { useAuth } from '@/auth/AuthProvider'
import { humanError } from '@/lib/queryClient'

interface ProfileContextValue {
  profiles: Profile[]
  activeProfile: Profile | null
  setActiveProfile: (profile: Profile) => void
  loading: boolean
  error: string | null
  refresh: () => void
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

function storageKey(userId: string): string {
  return `unitas.portal.active-profile.${userId}`
}

export function ProfileProvider({ children }: PropsWithChildren) {
  const { user } = useAuth()
  const query = useProfiles(Boolean(user))
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  useEffect(() => {
    if (!user) {
      setActiveIndex(null)
      return
    }
    const stored = window.localStorage.getItem(storageKey(user.id))
    setActiveIndex(stored ? Number(stored) : null)
  }, [user])

  const profiles = useMemo(
    () => [...(query.data ?? [])].sort((a, b) => a.profile_index - b.profile_index),
    [query.data],
  )

  const activeProfile = useMemo(() => {
    if (!profiles.length) return null
    return profiles.find((profile) => profile.profile_index === activeIndex) ?? profiles[0] ?? null
  }, [profiles, activeIndex])

  const setActiveProfile = (profile: Profile) => {
    setActiveIndex(profile.profile_index)
    if (user) window.localStorage.setItem(storageKey(user.id), String(profile.profile_index))
  }

  const value = useMemo<ProfileContextValue>(
    () => ({
      profiles,
      activeProfile,
      setActiveProfile,
      loading: query.isLoading,
      error: query.error ? humanError(query.error) : null,
      refresh: () => void query.refetch(),
    }),
    [profiles, activeProfile, query],
  )

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useActiveProfile(): Profile | null {
  const value = useContext(ProfileContext)
  if (!value) throw new Error('useActiveProfile must be used inside ProfileProvider')
  return value.activeProfile
}

export function useProfileContext(): ProfileContextValue {
  const value = useContext(ProfileContext)
  if (!value) throw new Error('useProfileContext must be used inside ProfileProvider')
  return value
}
