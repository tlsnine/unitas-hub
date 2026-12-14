import {
  Alert,
  App,
  Button,
  ColorPicker,
  Collapse,
  Input,
  InputNumber,
  Select,
  Slider,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import { UndoOutlined } from '@ant-design/icons'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { rpc } from '@/api/client'
import { useAddonManifests, useSettings } from '@/api/hooks'
import type { HomeCatalogSettingsRow } from '@/api/types'
import { HomeCatalogLayoutEditor } from '@/components/HomeCatalogLayoutEditor'
import { PageHeader } from '@/components/PageHeader'
import { catalogRowKey, buildHomeCatalogSettingsJson, parseHomeCatalogSettings } from '@/lib/homeCatalogs'
import { errorText, humanError } from '@/lib/queryClient'
import {
  allFields,
  changedFields,
  colorToHex,
  genericGroups,
  hexToColor,
  isFieldVisible,
  patchSetting,
  readValue,
  resetField,
  resetFields,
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

function isValidJsonText(value: string): boolean {
  if (!value.trim()) return true
  try {
    JSON.parse(value)
    return true
  } catch {
    return false
  }
}

function readOpenSections(storageKey: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey)
    const parsed = JSON.parse(raw ?? '[]') as unknown
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : []
  } catch {
    return []
  }
}

function FieldControl({
  field,
  value,
  onChange,
  catalogOptions,
}: {
  field: SettingField
  value: unknown
  onChange: (value: unknown) => void
  catalogOptions: { label: string; value: string }[]
}) {
  switch (field.control) {
    case 'switch':
      return (
        <Switch
          aria-label={field.label}
          checked={Boolean(value)}
          onChange={(checked) => onChange(checked)}
        />
      )
    case 'slider': {
      const numeric = Number(value ?? 0)
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Slider
            aria-label={field.label}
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
          aria-label={field.label}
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
          aria-label={field.label}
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
            aria-label={field.label}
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
          aria-label={field.label}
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
    case 'catalog-keys': {
      const selected = Array.isArray(value) ? value.map(String) : []
      return (
        <Select
          aria-label={field.label}
          mode="multiple"
          allowClear
          showSearch
          optionFilterProp="label"
          value={selected}
          options={catalogOptions}
          placeholder={catalogOptions.length ? 'Choose catalogs' : 'No catalogs discovered yet'}
          onChange={(next: string[]) => onChange(next)}
          style={{ width: '100%' }}
        />
      )
    }
    case 'csv-multiselect': {
      const selected = Array.isArray(value) ? value.map(String) : []
      return (
        <Select
          aria-label={field.label}
          mode="multiple"
          allowClear
          value={selected}
          options={field.options ?? []}
          onChange={(next: string[]) => onChange(next)}
          style={{ width: '100%' }}
        />
      )
    }
    case 'json': {
      const text = String(value ?? '')
      const invalid = !isValidJsonText(text)
      return (
        <Space direction="vertical" size={2} style={{ width: '100%' }}>
          <Input.TextArea
            aria-label={field.label}
            value={text}
            autoSize={{ minRows: 4, maxRows: 12 }}
            status={invalid ? 'error' : undefined}
            onChange={(event) => onChange(event.target.value)}
          />
          {invalid ? <Text type="danger">Invalid JSON</Text> : null}
        </Space>
      )
    }
    case 'text':
    default:
      return (
        <Input
          aria-label={field.label}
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
  const manifests = useAddonManifests(profileId, platform === 'tv')

  const isTv = platform === 'tv'
  const sectionStorageKey = `unitas.portal.settings-sections.${platform}.${profileId}`
  const [openSections, setOpenSections] = useState<string[]>(() =>
    readOpenSections(sectionStorageKey),
  )

  useEffect(() => {
    setDraft(null)
    setConflict(false)
  }, [row?.updated_at, platform, profileId])

  useEffect(() => {
    setOpenSections(readOpenSections(sectionStorageKey))
  }, [sectionStorageKey])

  useEffect(() => {
    try {
      window.localStorage.setItem(sectionStorageKey, JSON.stringify(openSections))
    } catch {
      // Private browsing or a full quota: collapsing is a preference, not data.
    }
  }, [openSections, sectionStorageKey])

  const curated = useMemo(() => settingsGroups(platform), [platform])
  const effective = draft ?? settings
  const generic = useMemo(() => genericGroups(effective, curated), [effective, curated])
  const groups = useMemo(() => [...curated, ...generic], [curated, generic])
  const fields = useMemo(() => allFields(groups), [groups])
  const changes = useMemo(
    () => changedFields(settings, effective, fields),
    [settings, effective, fields],
  )

  const catalogOptions = useMemo(
    () =>
      (manifests.data?.catalogs ?? []).map((catalog) => ({
        label: `${catalog.addonName} · ${catalog.catalogName}`,
        value: catalogRowKey(catalog.addonId, catalog.type, catalog.catalogId),
      })),
    [manifests.data],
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
    const invalidJson = changes.find(
      (field) => field.control === 'json' && !isValidJsonText(String(readValue(effective, field) ?? '')),
    )
    if (invalidJson) {
      message.error(`${invalidJson.label} is not valid JSON`)
      return
    }

    const hideUnreleasedField = fields.find(
      (field) => field.feature === 'layout_settings' && field.key === 'hide_unreleased_content',
    )
    const nextHideUnreleased =
      hideUnreleasedField && changes.includes(hideUnreleasedField)
        ? Boolean(readValue(effective, hideUnreleasedField))
        : null

    let payload = draft ?? settings
    const widthField = fields.find(
      (field) => field.feature === 'layout_settings' && field.key === 'poster_card_width_dp',
    )
    if (widthField && changes.includes(widthField)) {
      const width = Number(readValue(effective, widthField))
      if (Number.isFinite(width) && width > 0) {
        payload = patchSetting(
          payload,
          {
            feature: 'layout_settings',
            key: 'poster_card_height_dp',
            label: 'Card height',
            control: 'number',
            type: 'int',
            default: 189,
          },
          Math.round((width * 3) / 2),
        )
      }
    }

    setSaving(true)
    try {
      await rpc('sync_push_profile_settings_blob_guarded', {
        p_profile_id: profileId,
        p_settings_json: payload,
        p_platform: platform,
        p_expected_updated_at: row?.updated_at ?? null,
      })

      if (nextHideUnreleased !== null) {
        try {
          const latest = await rpc<HomeCatalogSettingsRow[]>('sync_pull_home_catalog_settings', {
            p_profile_id: profileId,
            p_platform: 'home_catalog_shared',
          })
          if (latest[0]) {
            const parsed = parseHomeCatalogSettings(latest[0])
            await rpc('sync_push_home_catalog_settings', {
              p_profile_id: profileId,
              p_platform: 'home_catalog_shared',
              p_settings_json: buildHomeCatalogSettingsJson(
                latest[0].settings_json,
                parsed.items,
                nextHideUnreleased,
              ),
              p_origin_client_id: 'unitas-portal',
            })
          }
        } catch (mirrorError) {
          message.warning(
            `TV settings saved, but the shared catalog value was not updated: ${humanError(mirrorError)}`,
          )
        }
      }

      message.success('Settings saved. Devices pull them on the next sync.')
      setDraft(null)
      setConflict(false)
      await query.refetch()
    } catch (error) {
      const text = errorText(error)
      if (/changed on another device|PT409/i.test(text)) {
        setConflict(true)
      } else {
        message.error(humanError(error))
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

  const noSettingsYet = !query.isLoading && !query.error && !row
  const hasRow = Boolean(row)

  const sectionLabel = (title: string, description: string | undefined, count: number) => (
    <div>
      <Space size={8} wrap>
        <Text strong>{title}</Text>
        {count ? <Tag color="gold">{count} unsaved</Tag> : null}
      </Space>
      {description ? (
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {description}
          </Text>
        </div>
      ) : null}
    </div>
  )

  const sectionItems = groups.map((group) => {
    const sectionChanges = group.fields.filter((field) => changes.includes(field)).length
    const visibleFields = group.fields.filter((field) => isFieldVisible(field, effective))
    return {
      key: group.id,
      label: sectionLabel(group.title, group.description, sectionChanges),
      children: (
        <div>
          {visibleFields.length ? (
            visibleFields.map((field, index) => {
              const changed = changes.includes(field)
              return (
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
                  <div style={{ width: 360, flex: '0 0 auto', display: 'flex', gap: 6 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <FieldControl
                        field={field}
                        value={readValue(effective, field)}
                        onChange={(value) => update(field, value)}
                        catalogOptions={catalogOptions}
                      />
                    </div>
                    {changed ? (
                      <Tooltip title="Reset to default">
                        <Button
                          size="small"
                          type="text"
                          icon={<UndoOutlined />}
                          aria-label={`Reset ${field.label} to default`}
                          onClick={() => setDraft((previous) => resetField(previous ?? settings, field))}
                        />
                      </Tooltip>
                    ) : null}
                  </div>
                </div>
              )
            })
          ) : (
            <Text type="secondary">No options apply to the current selection.</Text>
          )}
          <Space style={{ marginTop: 12 }}>
            <Button
              size="small"
              onClick={() => setDraft((previous) => resetFields(previous ?? settings, group.fields))}
            >
              Reset section to defaults
            </Button>
          </Space>
        </div>
      ),
    }
  })

  if (isTv) {
    const catalogItem = {
      key: 'home-catalogs',
      label: sectionLabel(
        'Home catalog layout',
        'Order, hide, or rename the catalogs and collections shown on home.',
        0,
      ),
      children: <HomeCatalogLayoutEditor profileId={profileId} />,
    }
    const homeContentIndex = sectionItems.findIndex((item) => item.key === 'home-content')
    if (homeContentIndex >= 0) sectionItems.splice(homeContentIndex + 1, 0, catalogItem)
    else sectionItems.push(catalogItem)
  }

  if (hasRow) {
    sectionItems.push({
      key: 'raw',
      label: sectionLabel('Raw settings JSON', 'The complete blob as it will be saved.', 0),
      children: (
        <div>
          <Space style={{ marginBottom: 12 }}>
            <Button size="small" onClick={() => void copy()}>
              Copy JSON
            </Button>
            <Text type="secondary">
              Last updated {row?.updated_at ? new Date(row.updated_at).toLocaleString() : 'unknown'}
            </Text>
          </Space>
          <pre className="json-block">{JSON.stringify(effective, null, 2)}</pre>
        </div>
      ),
    })
  }

  return (
    <div>
      <PageHeader
        title={`${labels[platform] ?? platform} settings`}
        description={`The settings this profile's ${labels[platform] ?? platform} app syncs.`}
        extra={
          <Space wrap>
            <Select
              value={platform}
              options={PLATFORMS}
              onChange={(next) => navigate(`/settings/${next}`)}
              style={{ width: 120 }}
            />
            {changes.length ? (
              <Tag color="gold">
                {changes.length} unsaved {changes.length === 1 ? 'change' : 'changes'}
              </Tag>
            ) : null}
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
          description="Refresh the latest settings, then apply your change again. Nothing was overwritten."
          action={
            <Button size="small" onClick={refresh}>
              Refresh
            </Button>
          }
        />
      ) : null}

      {noSettingsYet ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="No synced settings yet"
          description="This profile has not synced settings for this platform. The controls below show server defaults; saving creates the settings blob."
        />
      ) : null}

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Device-only settings stay on the device"
        description="The Modern/Grid/Classic layout style, player engine, buffers, HDR conversion, and decode settings are not synced. Set those on the TV itself. Changes here sync on the device's next pull."
      />

      {query.error ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Could not load settings"
          description={humanError(query.error)}
          action={
            <Button size="small" onClick={refresh}>
              Refresh
            </Button>
          }
        />
      ) : null}

      {query.isLoading ? (
        <Collapse
          items={[{ key: 'loading', label: 'Loading settings…', children: <Paragraph>Loading…</Paragraph> }]}
        />
      ) : (
        <Collapse
          items={sectionItems}
          activeKey={openSections}
          onChange={(keys) => setOpenSections(Array.isArray(keys) ? keys : [keys])}
        />
      )}
    </div>
  )
}
