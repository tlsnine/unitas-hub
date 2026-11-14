import {
  Alert,
  App,
  Button,
  Card,
  ColorPicker,
  Collapse,
  Input,
  InputNumber,
  Select,
  Slider,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { rpc } from '@/api/client'
import { useSettings } from '@/api/hooks'
import { PageHeader } from '@/components/PageHeader'
import { errorText } from '@/lib/queryClient'
import {
  allFields,
  changedFields,
  colorToHex,
  genericGroups,
  hexToColor,
  patchSetting,
  readValue,
  settingsGroups,
  type SettingField,
  type SettingsJson,
} from '@/lib/settingsSchema'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

const labels: Record<string, string> = {
  tv: 'TV',
  desktop: 'Desktop',
  mobile: 'Mobile',
}

const PLATFORMS = [
  { label: 'TV', value: 'tv' },
  { label: 'Desktop', value: 'desktop' },
  { label: 'Mobile', value: 'mobile' },
]

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: SettingField
  value: unknown
  onChange: (value: unknown) => void
}) {
  switch (field.control) {
    case 'switch':
      return <Switch checked={Boolean(value)} onChange={(checked) => onChange(checked)} />
    case 'slider': {
      const numeric = Number(value ?? 0)
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Slider
            min={field.min}
            max={field.max}
            step={field.step ?? 1}
            value={Number.isFinite(numeric) ? numeric : 0}
            onChange={(next) => onChange(next)}
            style={{ flex: 1 }}
          />
          <Text style={{ width: 64, textAlign: 'right' }}>
            {numeric}
            {field.unit ?? ''}
          </Text>
        </div>
      )
    }
    case 'number':
      return (
        <InputNumber
          min={field.min}
          max={field.max}
          step={field.step ?? 1}
          value={Number(value ?? 0)}
          onChange={(next) => onChange(typeof next === 'number' ? next : 0)}
          addonAfter={field.unit}
          style={{ width: '100%' }}
        />
      )
    case 'select':
      return (
        <Select
          value={String(value ?? '')}
          options={field.options ?? []}
          onChange={(next) => onChange(next)}
          style={{ width: '100%' }}
        />
      )
    case 'color':
      return (
        <Space>
          <ColorPicker
            value={colorToHex(value)}
            onChange={(color) => onChange(hexToColor(color.toHexString()))}
            showText
          />
          <Text type="secondary">{colorToHex(value)}</Text>
        </Space>
      )
    case 'tags': {
      const selected = Array.isArray(value) ? value.map(String) : []
      return (
        <Select
          mode="tags"
          allowClear
          value={selected}
          options={field.options ?? []}
          onChange={(next: string[]) => onChange(next)}
          placeholder="None"
          style={{ width: '100%' }}
        />
      )
    }
    case 'text':
    default:
      return (
        <Input
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          placeholder={field.type === 'string' ? 'Not set' : undefined}
        />
      )
  }
}

export function SettingsPage({ platform }: { platform: 'tv' | 'desktop' | 'mobile' }) {
  const navigate = useNavigate()
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useSettings(profileId, platform)
  const row = query.data?.[0]
  const settings = useMemo(() => (row?.settings_json ?? {}) as SettingsJson, [row])
  const [draft, setDraft] = useState<SettingsJson | null>(null)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const { message } = App.useApp()

  useEffect(() => {
    setDraft(null)
    setConflict(false)
  }, [row?.updated_at, platform, profileId])

  const curated = useMemo(() => settingsGroups(platform), [platform])
  const effective = draft ?? settings
  const generic = useMemo(() => genericGroups(effective, curated), [effective, curated])
  const groups = useMemo(() => [...curated, ...generic], [curated, generic])
  const fields = useMemo(() => allFields(groups), [groups])
  const changes = useMemo(
    () => changedFields(settings, effective, fields),
    [settings, effective, fields],
  )

  const update = (field: SettingField, value: unknown) => {
    setDraft((previous) => patchSetting(previous ?? settings, field, value))
  }

  const refresh = () => {
    setDraft(null)
    setConflict(false)
    void query.refetch()
  }

  const save = async () => {
    if (!changes.length) return
    setSaving(true)
    try {
      await rpc('sync_push_profile_settings_blob_guarded', {
        p_profile_id: profileId,
        p_settings_json: draft ?? settings,
        p_platform: platform,
        p_expected_updated_at: row?.updated_at ?? null,
      })
      message.success('Settings saved. Devices pull them on the next sync.')
      setDraft(null)
      setConflict(false)
      await query.refetch()
    } catch (error) {
      const text = errorText(error)
      if (/changed on another device|PT409/i.test(text)) {
        setConflict(true)
      } else {
        message.error(text)
      }
    } finally {
      setSaving(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(effective, null, 2))
      message.success('Settings JSON copied')
    } catch {
      message.warning('Copy failed')
    }
  }

  const isTv = platform === 'tv'
  const hasRow = Boolean(row)
  const nothingToShow = !query.isLoading && !query.error && !hasRow && !curated.length

  return (
    <div>
      <PageHeader
        title={`${labels[platform] ?? platform} settings`}
        description={`The settings blob this profile's ${labels[platform] ?? platform} app reads and writes.`}
        extra={
          <Space wrap>
            <Select
              value={platform}
              options={PLATFORMS}
              onChange={(next) => navigate(`/settings/${next}`)}
              style={{ width: 120 }}
            />
            {changes.length ? <Tag color="gold">{changes.length} unsaved</Tag> : null}
            <Button onClick={refresh} loading={query.isFetching}>
              Refresh
            </Button>
            <Button onClick={() => setDraft(null)} disabled={!changes.length || saving}>
              Discard
            </Button>
            <Button
              type="primary"
              onClick={() => void save()}
              loading={saving}
              disabled={!changes.length}
            >
              Save changes
            </Button>
          </Space>
        }
      />

      {conflict ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Settings changed on another device"
          description="Reload the latest blob, then apply your change again. Nothing was overwritten."
          action={
            <Button size="small" onClick={refresh}>
              Reload
            </Button>
          }
        />
      ) : null}

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Two-way settings"
        description={
          isTv
            ? 'Saved changes go through the same guarded path the TV uses; the device pulls them over Realtime and applies them within seconds. Device-specific values (player engine, buffers, HDR conversion) stay on the device and are not listed here.'
            : 'Saved changes go to the same blob the app reads; it pulls them over Realtime on its next sync. Only keys the app already synced are editable here.'
        }
      />

      {query.error ? (
        <Alert
          type="error"
          showIcon
          message="Could not load settings"
          description={errorText(query.error)}
          action={
            <Button size="small" onClick={refresh}>
              Retry
            </Button>
          }
        />
      ) : null}

      {query.isLoading ? <Card loading /> : null}

      {nothingToShow ? (
        <Card>
          <Paragraph type="secondary" style={{ margin: 0 }}>
            No {labels[platform] ?? platform} settings have synced for this profile yet. Change a
            setting in the app on that platform and it appears here.
          </Paragraph>
        </Card>
      ) : null}

      {!query.isLoading && !query.error
        ? groups.map((group) => (
            <Card
              key={group.id}
              title={group.title}
              style={{ marginBottom: 16 }}
              extra={
                <Text type="secondary">
                  {group.fields.filter((field) => changes.includes(field)).length
                    ? `${group.fields.filter((field) => changes.includes(field)).length} changed`
                    : ''}
                </Text>
              }
            >
              {group.description ? (
                <Paragraph type="secondary" style={{ marginTop: 0 }}>
                  {group.description}
                </Paragraph>
              ) : null}
              {group.fields.map((field, index) => (
                <div
                  key={`${field.feature}.${field.key}`}
                  style={{
                    display: 'flex',
                    gap: 24,
                    alignItems: 'center',
                    padding: '12px 0',
                    borderTop: index === 0 ? undefined : '1px solid rgba(255, 255, 255, 0.06)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text strong>{field.label}</Text>
                    {field.description ? (
                      <div>
                        <Text type="secondary">{field.description}</Text>
                      </div>
                    ) : null}
                  </div>
                  <div style={{ width: 340, flex: '0 0 auto' }}>
                    <FieldControl
                      field={field}
                      value={readValue(effective, field)}
                      onChange={(value) => update(field, value)}
                    />
                  </div>
                </div>
              ))}
            </Card>
          ))
        : null}

      {hasRow ? (
        <Collapse
          style={{ marginBottom: 16 }}
          items={[
            {
              key: 'raw',
              label: 'Raw settings JSON',
              children: (
                <div>
                  <Space style={{ marginBottom: 12 }}>
                    <Button size="small" onClick={() => void copy()}>
                      Copy JSON
                    </Button>
                    <Text type="secondary">
                      Last updated{' '}
                      {row?.updated_at ? new Date(row.updated_at).toLocaleString() : 'unknown'}
                    </Text>
                  </Space>
                  <pre className="json-block">{JSON.stringify(effective, null, 2)}</pre>
                </div>
              ),
            },
          ]}
        />
      ) : null}
    </div>
  )
}
