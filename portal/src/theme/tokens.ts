import type { ThemeConfig } from 'antd'

export const unitasTokens: ThemeConfig['token'] = {
  colorPrimary: '#f5b301',
  colorInfo: '#f5b301',
  colorSuccess: '#2f9e6f',
  colorWarning: '#e2a336',
  colorError: '#d9534f',
  colorBgBase: '#0e0e10',
  colorBgContainer: '#151417',
  colorBgElevated: '#1a1916',
  colorBgLayout: '#0e0e10',
  colorBorder: '#2b2924',
  colorBorderSecondary: '#211f1b',
  colorText: '#faf8f2',
  colorTextSecondary: '#b9b3a6',
  colorTextTertiary: '#8a8578',
  colorTextQuaternary: '#6b675e',
  borderRadius: 8,
  borderRadiusLG: 12,
  borderRadiusSM: 6,
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
  fontFamilyCode: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
  controlHeight: 36,
}

export const unitasTheme: ThemeConfig = {
  token: unitasTokens,
  components: {
    Layout: {
      siderBg: '#0b0b0d',
      headerBg: '#0e0e10',
      bodyBg: '#0e0e10',
    },
    Menu: {
      darkItemBg: '#0b0b0d',
      darkItemSelectedBg: '#1f1c15',
      darkItemSelectedColor: '#f5b301',
      darkItemColor: '#b9b3a6',
    },
    Table: {
      headerBg: '#151417',
      rowHoverBg: '#1a1916',
      borderColor: '#2b2924',
    },
    Card: {
      colorBgContainer: '#151417',
    },
  },
}
