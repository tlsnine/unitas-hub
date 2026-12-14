import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  UndoOutlined,
} from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Empty,
  Input,
  Space,
  Spin,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { rpc } from '@/api/client'
import {
  queryKeys,
  useAddonManifests,
  useCollections,
  useHomeCatalogSettings,
} from '@/api/hooks'
import type { HomeCatalogItem, HomeCatalogSettingsRow } from '@/api/types'
import {
  addHomeCatalogCandidate,
  buildHomeCatalogSettingsJson,
  candidatesFromCatalogs,
  homeCatalogCandidateLabel,
  homeCatalogCandidateMeta,
  homeCatalogItemKey,
  homeCatalogItemLabel,
  homeCatalogItemMeta,
  mergeHomeCatalogItems,
  moveHomeCatalogItem,
  normalizeHomeCatalogItems,
  parseHomeCatalogSettings,
  setHomeCatalogItemEnabled,
  setHomeCatalogItemTitle,
  type HomeCatalogCandidate,
} from '@/lib/homeCatalogs'
import { humanError } from '@/lib/queryClient'

const { Text } = Typography

const sameItems = (a: HomeCatalogItem[], b: HomeCatalogItem[]): boolean =>
  JSON.stringify(normalizeHomeCatalogItems(a)) === JSON.stringify(normalizeHomeCatalogItems(b))

interface HomeCatalogLayoutEditorProps {
  profileId: number
}

/**
 * CRUD for the shared home catalog layout. "Delete" is represented as hiding a
 * row because the TV clients re-add missing catalog keys on their next push.
 */
export function HomeCatalogLayoutEditor({ profileId }: HomeCatalogLayoutEditorProps) {
  const client = useQueryClient()
  const { message } = App.useApp()
  const query = useHomeCatalogSettings(profileId)
  const manifests = useAddonManifests(profileId)
  const collectionsQuery = useCollections(profileId)
  const [draft, setDraft] = useState<HomeCatalogItem[] | null>(null)
  const [showHidden, setShowHidden] = useState(true)

  const row = query.data?.[0]
  const parsed = useMemo(() => parseHomeCatalogSettings(row), [row])
  const collections = useMemo(
    () => collectionsQuery.data?.[0]?.collections_json ?? [],
    [collectionsQuery.data],
  )
  const collectionNames = useMemo(
    () => new Map(collections.map((collection) => [collection.id, collection.title || collection.id])),
    [collections],
  )
  const catalogs = useMemo(() => manifests.data?.catalogs ?? [], [manifests.data])
  const candidates = useMemo(
    () => candidatesFromCatalogs(catalogs, collections),
    [catalogs, collections],
  )
  const discoveredItems = useMemo(
    () => mergeHomeCatalogItems([], candidates),
    [candidates],
  )
  const initialItems = parsed.items.length ? parsed.items : discoveredItems
  const items = draft ?? initialItems
  const dirty = !sameItems(items, parsed.items)
  const candidateByKey = useMemo(
    () => new Map(candidates.map((candidate) => [candidate.key, candidate])),
    [candidates],
  )
  const available = candidates.filter(
    (candidate) => !items.some((item) => homeCatalogItemKey(item) === candidate.key),
  )
  const visibleRows = showHidden ? items : items.filter((item) => item.enabled)

  useEffect(() => {
    setDraft(null)
  }, [row?.updated_at, profileId])

  const edit = (next: HomeCatalogItem[]) => setDraft(next)

  const save = useMutation({
    mutationFn: async () => {
      const latest = await rpc<HomeCatalogSettingsRow[]>('sync_pull_home_catalog_settings', {
        p_profile_id: profileId,
        p_platform: 'home_catalog_shared',
      })
      const settingsJson = buildHomeCatalogSettingsJson(latest[0]?.settings_json, items)
      await rpc('sync_push_home_catalog_settings', {
        p_profile_id: profileId,
        p_platform: 'home_catalog_shared',
        p_settings_json: settingsJson,
        p_origin_client_id: 'unitas-portal',
      })
    },
    onSuccess: () => {
      setDraft(null)
      void client.invalidateQueries({ queryKey: queryKeys.homeCatalogSettings(profileId) })
      message.success('Home catalog layout saved. Devices pull it on the next sync.')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const addCandidate = (candidate: HomeCatalogCandidate) => {
    edit(addHomeCatalogCandidate(items, candidate))
  }

  const addAll = () => {
    edit(available.reduce((next, candidate) => addHomeCatalogCandidate(next, candidate), items))
  }

  const rebuild = () => {
    edit(mergeHomeCatalogItems(parsed.items, candidates))
  }

  const columns: ColumnsType<HomeCatalogItem> = [
    {
      title: '#',
      key: 'order',
      width: 52,
      render: (_, item) => <Text type="secondary">{item.order + 1}</Text>,
    },
    {
      title: 'Row',
      key: 'row',
      render: (_, item) => {
        const label = homeCatalogItemLabel(item, candidates, collectionNames)
        return (
          <div>
            <Space size={6} wrap>
              <Text strong>{label}</Text>
              {item.custom_title ? <Tag color="blue">Renamed</Tag> : null}
              {!item.enabled ? <Tag>Hidden</Tag> : null}
              {item.is_collection ? <Tag color="geekblue">Collection</Tag> : null}
            </Space>
            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {homeCatalogItemMeta(item, candidates)}
              </Text>
            </div>
          </div>
        )
      },
    },
    {
      title: 'Visible',
      key: 'enabled',
      width: 92,
      render: (_, item) => (
        <Switch
          size="small"
          checked={item.enabled}
          aria-label={`Show ${homeCatalogItemLabel(item, candidates, collectionNames)}`}
          onChange={(enabled) =>
            edit(setHomeCatalogItemEnabled(items, homeCatalogItemKey(item), enabled))
          }
        />
      ),
    },
    {
      title: 'Custom title',
      key: 'title',
      render: (_, item) => (
        <Space.Compact style={{ width: '100%' }}>
          <Input
            size="small"
            value={item.custom_title}
            maxLength={80}
            placeholder={
              candidateByKey.get(homeCatalogItemKey(item))?.catalogName ||
              (item.is_collection
                ? collectionNames.get(item.collection_id)
                : item.catalog_id) ||
              'Default'
            }
            aria-label="Custom row title"
            onChange={(event) =>
              edit(
                setHomeCatalogItemTitle(
                  items,
                  homeCatalogItemKey(item),
                  event.target.value,
                ),
              )
            }
          />
          {item.custom_title ? (
            <Tooltip title="Reset title">
              <Button
                size="small"
                icon={<UndoOutlined />}
                aria-label="Reset custom title"
                onClick={() => edit(setHomeCatalogItemTitle(items, homeCatalogItemKey(item), ''))}
              />
            </Tooltip>
          ) : null}
        </Space.Compact>
      ),
    },
    {
      title: 'Order',
      key: 'move',
      width: 104,
      render: (_, item) => {
        const index = items.findIndex((entry) => homeCatalogItemKey(entry) === homeCatalogItemKey(item))
        return (
          <Space size={2}>
            <Tooltip title="Move up">
              <Button
                size="small"
                type="text"
                icon={<ArrowUpOutlined />}
                aria-label="Move row up"
                disabled={index <= 0}
                onClick={() =>
                  edit(moveHomeCatalogItem(items, homeCatalogItemKey(item), -1))
                }
              />
            </Tooltip>
            <Tooltip title="Move down">
              <Button
                size="small"
                type="text"
                icon={<ArrowDownOutlined />}
                aria-label="Move row down"
                disabled={index < 0 || index >= items.length - 1}
                onClick={() => edit(moveHomeCatalogItem(items, homeCatalogItemKey(item), 1))}
              />
            </Tooltip>
          </Space>
        )
      },
    },
    {
      title: <span className="visually-hidden">Actions</span>,
      key: 'actions',
      width: 76,
      render: (_, item) => (
        <Tooltip title={item.enabled ? 'Hide from home' : 'Show on home'}>
          <Button
            size="small"
            type="text"
            danger={item.enabled}
            icon={item.enabled ? <EyeInvisibleOutlined /> : <EyeOutlined />}
            aria-label={item.enabled ? 'Hide row' : 'Show row'}
            onClick={() =>
              edit(setHomeCatalogItemEnabled(items, homeCatalogItemKey(item), !item.enabled))
            }
          />
        </Tooltip>
      ),
    },
  ]

  if (query.isLoading) return <Spin />

  if (query.error) {
    return (
      <Alert
        type="error"
        showIcon
        message="Could not load the home catalog layout"
        description={humanError(query.error)}
        action={
          <Button size="small" onClick={() => void query.refetch()}>
            Refresh
          </Button>
        }
      />
    )
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={save.isPending}
          disabled={!dirty}
          onClick={() => save.mutate()}
        >
          Save catalog layout
        </Button>
        <Button icon={<ReloadOutlined />} disabled={!dirty || save.isPending} onClick={() => setDraft(null)}>
          Discard
        </Button>
        <Button icon={<PlusOutlined />} disabled={!available.length} onClick={addAll}>
          Add all available
        </Button>
        <Button disabled={!candidates.length} onClick={rebuild}>
          Rebuild from installed addons
        </Button>
        <Space size={6}>
          <Switch size="small" checked={showHidden} onChange={setShowHidden} />
          <Text type="secondary">Show hidden rows</Text>
        </Space>
        {dirty ? <Tag color="gold">Unsaved layout changes</Tag> : null}
      </Space>

      <Alert
        type="info"
        showIcon
        message="Hiding replaces deleting"
        description="The TV and desktop clients re-add missing catalog rows from installed addons. Hide a row to keep it off the home screen; the stored order and custom title are kept."
      />

      {manifests.data?.errors.length ? (
        <Alert
          type="warning"
          showIcon
          message="Some addon manifests could not be read"
          description={
            <Space direction="vertical" size={2}>
              {manifests.data.errors.map((error) => (
                <Text key={`${error.addonId}-${error.url}`} type="secondary">
                  {error.addonName}: {error.message}
                </Text>
              ))}
            </Space>
          }
        />
      ) : null}

      {visibleRows.length ? (
        <Table
          size="small"
          rowKey={homeCatalogItemKey}
          columns={columns}
          dataSource={visibleRows}
          pagination={false}
          scroll={{ x: 720 }}
        />
      ) : (
        <Empty
          description={
            items.length
              ? 'Every row is hidden. Turn on “Show hidden rows” to manage them.'
              : 'No catalogs are in the layout yet.'
          }
        />
      )}

      <div>
        <Text strong>Available catalogs and collections</Text>
        <div>
          <Text type="secondary">
            Discovered from enabled addon manifests and the profile&apos;s collections.
          </Text>
        </div>
      </div>

      {manifests.isLoading ? (
        <Space>
          <Spin size="small" />
          <Text type="secondary">Loading addon manifests…</Text>
        </Space>
      ) : available.length ? (
        <Table
          size="small"
          rowKey={(candidate) => candidate.key}
          pagination={false}
          dataSource={available}
          scroll={{ x: 620 }}
          columns={[
            {
              title: 'Catalog',
              key: 'name',
              render: (_, candidate) => (
                <div>
                  <Text strong>{homeCatalogCandidateLabel(candidate)}</Text>
                  <div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {homeCatalogCandidateMeta(candidate)}
                    </Text>
                  </div>
                </div>
              ),
            },
            {
              title: <span className="visually-hidden">Actions</span>,
              key: 'add',
              width: 90,
              render: (_, candidate) => (
                <Button
                  size="small"
                  type="text"
                  icon={<PlusOutlined />}
                  aria-label={`Add ${homeCatalogCandidateLabel(candidate)}`}
                  onClick={() => addCandidate(candidate)}
                >
                  Add
                </Button>
              ),
            },
          ]}
        />
      ) : (
        <Text type="secondary">Every discovered catalog and collection is already in the layout.</Text>
      )}
    </Space>
  )
}
