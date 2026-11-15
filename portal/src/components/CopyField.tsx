import { CopyOutlined } from '@ant-design/icons'
import { App, Button, Input, Space } from 'antd'

export function CopyField({ value, label }: { value: string; label?: string }) {
  const { message } = App.useApp()

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      message.success(`${label ?? 'Value'} copied`)
    } catch {
      message.warning('Copy failed - select the value and copy it manually')
    }
  }

  return (
    <Space.Compact style={{ width: '100%' }}>
      <Input aria-label={label ?? 'Copy value'} value={value} readOnly />
      <Button icon={<CopyOutlined />} onClick={copy} aria-label="Copy">
        Copy
      </Button>
    </Space.Compact>
  )
}
