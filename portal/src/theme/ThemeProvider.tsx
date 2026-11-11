import { App as AntdApp, ConfigProvider, theme } from 'antd'
import type { PropsWithChildren } from 'react'
import { unitasTheme } from '@/theme/tokens'

export function ThemeProvider({ children }: PropsWithChildren) {
  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        ...unitasTheme,
      }}
    >
      <AntdApp>{children}</AntdApp>
    </ConfigProvider>
  )
}
