import { App as AntdApp, ConfigProvider, theme } from 'antd'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { PropsWithChildren } from 'react'
import {
  accentByKey,
  accents,
  mix,
  themeFor,
  withAlpha,
  type AccentChoice,
} from '@/theme/tokens'

const STORAGE_KEY = 'unitas.portal.accent'

interface AccentContextValue {
  accent: AccentChoice
  options: AccentChoice[]
  setAccent: (key: string) => void
}

const AccentContext = createContext<AccentContextValue>({
  accent: accents[0] as AccentChoice,
  options: accents,
  setAccent: () => {},
})

export function useAccent(): AccentContextValue {
  return useContext(AccentContext)
}

function storedAccent(): AccentChoice {
  try {
    return accentByKey(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return accentByKey(null)
  }
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const [accent, setAccentState] = useState<AccentChoice>(storedAccent)

  // The CSS variables are the source of truth for everything outside antd
  // (borders, glows, gradients); antd gets the same colour through its tokens.
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--unitas-accent', accent.hex)
    root.style.setProperty('--unitas-accent-soft', withAlpha(accent.hex, 0.14))
    root.style.setProperty('--unitas-accent-ring', withAlpha(accent.hex, 0.28))
    root.style.setProperty('--unitas-accent-strong', mix(accent.hex, '#000000', 0.3))
    root.style.setProperty('--unitas-accent-tint', mix(accent.hex, '#0b0b0d', 0.86))
    try {
      window.localStorage.setItem(STORAGE_KEY, accent.key)
    } catch {
      // Private mode: the choice just does not survive a reload.
    }
  }, [accent])

  const value = useMemo<AccentContextValue>(
    () => ({
      accent,
      options: accents,
      setAccent: (key: string) => setAccentState(accentByKey(key)),
    }),
    [accent],
  )

  const themeConfig = useMemo(() => themeFor(accent), [accent])

  return (
    <AccentContext.Provider value={value}>
      <ConfigProvider
        theme={{
          algorithm: theme.darkAlgorithm,
          ...themeConfig,
        }}
      >
        <AntdApp>{children}</AntdApp>
      </ConfigProvider>
    </AccentContext.Provider>
  )
}
