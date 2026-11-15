import { DownloadOutlined, UploadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Divider, Space, Typography, Upload } from 'antd'
import { useState } from 'react'
import { rpc } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'

const { Paragraph, Text } = Typography

export function BackupPage() {
  const { message, modal } = App.useApp()
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setBusy(true)
    try {
      const backup = await rpc<Record<string, unknown>>('sync_export_account_backup')
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `unitas-backup-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      message.success('Backup downloaded')
    } catch (error) {
      message.error(humanError(error))
    } finally {
      setBusy(false)
    }
  }

  const restore = async (file: File) => {
    const text = await file.text()
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      message.error('That file is not a Unitas backup. Choose the JSON file you downloaded from this page.')
      return
    }

    modal.confirm({
      title: 'Replace this account with the backup?',
      content:
        'Restore runs in replace mode. Profiles, library, progress, collections, addons, and settings in the backup overwrite the current account. Credentials and sessions are not restored.',
      okText: 'Restore',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          const result = await rpc('sync_restore_account_backup', {
            p_backup: parsed,
            p_mode: 'replace',
          })
          message.success('Backup restored')
          return result
        } catch (error) {
          message.error(humanError(error))
          throw error
        }
      },
    })
  }

  return (
    <div>
      <PageHeader
        title="Backup"
        description="Export or restore the account's synced data."
      />

      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
        message="Credentials are never included"
        description="Backups exclude provider credentials, tracker tokens, sessions, and devices. Restore is destructive: it replaces the current account data."
      />

      <Card title="Download a backup">
        <Paragraph>Exports profiles, library, watch progress, watched items, collections, addons, plugins, and settings.</Paragraph>
        <Button type="primary" icon={<DownloadOutlined />} loading={busy} onClick={() => void download()}>
          Download JSON
        </Button>
      </Card>

      <Divider />

      <Card title="Restore from a backup">
        <Paragraph>
          Select a backup produced by this hub or a compatible Nuvio account export. Only
          <Text code>replace</Text> mode is supported.
        </Paragraph>
        <Upload
          accept="application/json,.json"
          showUploadList={false}
          beforeUpload={(file) => {
            void restore(file)
            return false
          }}
        >
          <Button icon={<UploadOutlined />}>Choose backup file</Button>
        </Upload>
      </Card>

      <Space style={{ marginTop: 16 }}>
        <Text type="secondary">
          Test a restore against a fresh account before using it on a live profile.
        </Text>
      </Space>
    </div>
  )
}
