import { DeleteOutlined, DownOutlined, PlusOutlined, UpOutlined } from '@ant-design/icons'
import { Alert, App, Avatar, Button, List, Popconfirm, Progress, Rate, Space, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import {
  LIBRARY_PAGE_SIZE,
  useContentMeta,
  useDeleteLibraryItems,
  useLibrary,
  useSyncOverview,
  useWatched,
  useWatchProgress,
} from '@/api/hooks'
import type { ContentVideo, LibraryItem, WatchProgressRow } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { AddTitleModal } from '@/components/TitleBrowser'
import {
  buildLibraryRows,
  contentStateKey,
  libraryDeleteKeys,
  type LibraryRow,
} from '@/lib/libraryRows'
import { listCoverage } from '@/lib/listCoverage'
import { humanError } from '@/lib/queryClient'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

function progressPercent(row: WatchProgressRow): number {
  if (!row.duration) return 0
  return Math.min(100, Math.round((row.position / row.duration) * 100))
}

function episodeMeta(video: ContentVideo): string {
  const released = video.released ? dayjs(video.released).format('YYYY-MM-DD') : null
  return [released, video.runtime, video.rating ? `★ ${video.rating}` : null]
    .filter(Boolean)
    .join(' · ')
}

function StateCell({ percent, watched }: { percent: number | undefined; watched: boolean }) {
  if (watched) return <Tag color="green">Watched</Tag>
  if (percent != null) return <Progress percent={percent} size="small" />
  return <Text type="secondary">—</Text>
}

function EpisodeDetails({
  videos,
  contentId,
  progress,
  watched,
}: {
  videos: ContentVideo[]
  contentId: string
  progress: Map<string, number>
  watched: Set<string>
}) {
  const seasons = useMemo(() => {
    const grouped = new Map<number, ContentVideo[]>()
    for (const video of videos) {
      const list = grouped.get(video.season)
      if (list) list.push(video)
      else grouped.set(video.season, [video])
    }
    return [...grouped.entries()].sort((a, b) => a[0] - b[0])
  }, [videos])

  return (
    <div>
      {seasons.map(([season, episodes]) => (
        <div key={season} style={{ marginBottom: 16 }}>
          <Text strong>Season {season}</Text>
          <List
            size="small"
            dataSource={episodes}
            renderItem={(video) => {
              const key = contentStateKey(contentId, video.season, video.episode)
              return (
                <List.Item>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', width: '100%' }}>
                    {video.thumbnail ? (
                      <img
                        src={video.thumbnail}
                        alt=""
                        style={{
                          width: 112,
                          height: 63,
                          objectFit: 'cover',
                          borderRadius: 6,
                          background: '#1f1c15',
                          flex: '0 0 auto',
                        }}
                      />
                    ) : null}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <Text strong>
                        S{video.season}E{video.episode}
                        {video.title ? ` · ${video.title}` : ''}
                      </Text>
                      {episodeMeta(video) ? (
                        <div>
                          <Text type="secondary">{episodeMeta(video)}</Text>
                        </div>
                      ) : null}
                      {video.overview ? (
                        <Paragraph
                          type="secondary"
                          ellipsis={{ rows: 2 }}
                          style={{ margin: '4px 0 0' }}
                        >
                          {video.overview}
                        </Paragraph>
                      ) : null}
                    </div>
                    <div style={{ width: 150, textAlign: 'right', flex: '0 0 auto' }}>
                      <StateCell percent={progress.get(key)} watched={watched.has(key)} />
                    </div>
                  </div>
                </List.Item>
              )
            }}
          />
        </div>
      ))}
    </div>
  )
}

function CollectionDetails({
  items,
  progress,
  watched,
  onRemove,
}: {
  items: LibraryItem[]
  progress: Map<string, number>
  watched: Set<string>
  onRemove: (item: LibraryItem) => void
}) {
  return (
    <List
      size="small"
      dataSource={items}
      renderItem={(part) => {
        const key = contentStateKey(part.content_id, null, null)
        return (
          <List.Item>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', width: '100%' }}>
              <Avatar shape="square" size={44} src={part.poster ?? undefined} style={{ background: '#1f1c15' }}>
                {(part.name || '?').slice(0, 1).toUpperCase()}
              </Avatar>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Text strong>{part.name || part.content_id}</Text>
                {part.release_info ? (
                  <div>
                    <Text type="secondary">{part.release_info}</Text>
                  </div>
                ) : null}
              </div>
              <div style={{ width: 150, textAlign: 'right', flex: '0 0 auto' }}>
                <StateCell percent={progress.get(key)} watched={watched.has(key)} />
              </div>
              <Popconfirm
                title={`Remove “${part.name || part.content_id}” from your library?`}
                description="Watch progress and watched history are kept."
                okText="Remove"
                okButtonProps={{ danger: true }}
                onConfirm={() => onRemove(part)}
              >
                <Button
                  danger
                  type="text"
                  size="small"
                  icon={<DeleteOutlined />}
                  aria-label={`Remove ${part.name || part.content_id} from library`}
                />
              </Popconfirm>
            </div>
          </List.Item>
        )
      }}
    />
  )
}

export function LibraryPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const { message } = App.useApp()
  const [libraryLimit, setLibraryLimit] = useState(LIBRARY_PAGE_SIZE)
  const [addOpen, setAddOpen] = useState(false)
  const library = useLibrary(profileId, libraryLimit)
  const removeLibrary = useDeleteLibraryItems(profileId)
  const overview = useSyncOverview(profileId)
  const watchProgress = useWatchProgress(profileId)
  const watchedItems = useWatched(profileId)

  const libraryItems = library.data ?? []
  // Coverage of the fetch window against the account's real total (ADR-0011).
  const coverage = listCoverage(libraryItems.length, overview.data?.library_items?.[String(profileId)])
  const meta = useContentMeta(profileId, libraryItems)
  const rows = useMemo(
    () => buildLibraryRows(libraryItems, meta.data?.items ?? {}),
    [libraryItems, meta.data],
  )
  const visibleRows = rows

  const progress = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of watchProgress.data ?? []) {
      map.set(contentStateKey(row.content_id, row.season, row.episode), progressPercent(row))
    }
    return map
  }, [watchProgress.data])

  const watched = useMemo(() => {
    const set = new Set<string>()
    for (const row of watchedItems.data ?? []) {
      set.add(contentStateKey(row.content_id, row.season, row.episode))
    }
    return set
  }, [watchedItems.data])

  const removeItems = (keys: ReturnType<typeof libraryDeleteKeys>, label: string) => {
    if (!keys.length) return
    removeLibrary.mutate(keys, {
      onSuccess: () => message.success(`${label} removed from your library`),
      onError: (error) => message.error(humanError(error)),
    })
  }

  const removeOne = (item: LibraryItem) =>
    removeItems(
      [{ content_id: item.content_id, content_type: item.content_type }],
      `“${item.name || item.content_id}”`,
    )

  // Keep the expand control out of a leading icon column: it shifted the
  // poster and title right, so Library rows did not line up with Watch
  // progress. The chevron lives in the title cell instead, and the row itself
  // is still clickable.
  const [expandedKeys, setExpandedKeys] = useState<string[]>([])
  const rowExpandable = (row: LibraryRow) =>
    row.kind === 'collection' ||
    (row.kind === 'item' &&
      row.item?.content_type === 'series' &&
      (row.videos?.length ?? 0) > 0)
  const toggleExpanded = (id: string) =>
    setExpandedKeys((keys) =>
      keys.includes(id) ? keys.filter((key) => key !== id) : [...keys, id],
    )

  const columns: ColumnsType<LibraryRow> = [
    {
      title: '',
      key: 'poster',
      width: 64,
      render: (_, row) => (
        <Avatar shape="square" size={44} src={row.poster ?? undefined} style={{ background: '#1f1c15' }}>
          {(row.title || '?').slice(0, 1).toUpperCase()}
        </Avatar>
      ),
    },
    {
      title: 'Title',
      dataIndex: 'title',
      key: 'title',
      render: (value: string, row) => {
        const subtitle =
          row.kind === 'collection'
            ? `${row.items?.length ?? 0} parts`
            : row.releaseInfo
        const expandable = rowExpandable(row)
        const expanded = expandedKeys.includes(row.id)
        return (
          <div>
            <Text strong>{value || row.item?.content_id}</Text>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {subtitle ? <Text type="secondary">{subtitle}</Text> : null}
              {expandable ? (
                <Button
                  type="text"
                  size="small"
                  aria-label={expanded ? 'Hide details' : 'Show details'}
                  aria-expanded={expanded}
                  icon={expanded ? <UpOutlined /> : <DownOutlined />}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggleExpanded(row.id)
                  }}
                  style={{ padding: 0, height: 18, minWidth: 18 }}
                />
              ) : null}
            </div>
          </div>
        )
      },
    },
    {
      title: 'Type',
      dataIndex: 'contentType',
      key: 'contentType',
      width: 120,
      render: (value: string) => <Tag>{value}</Tag>,
    },
    {
      title: 'Rating',
      dataIndex: 'rating',
      key: 'rating',
      width: 160,
      render: (value: number | null) =>
        value ? (
          <Rate
            aria-label={`${value} out of 10`}
            disabled
            allowHalf
            count={5}
            size="small"
            value={value / 2}
          />
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Added',
      dataIndex: 'addedAt',
      key: 'addedAt',
      width: 160,
      render: (value: number) => (value ? dayjs(value).format('YYYY-MM-DD') : '—'),
    },
    {
      title: <span className="visually-hidden">Actions</span>,
      key: 'actions',
      width: 72,
      render: (_, row) => {
        const keys = libraryDeleteKeys(row)
        const title = row.title || row.item?.content_id || 'this title'
        return (
          <Popconfirm
            title={
              row.kind === 'collection'
                ? `Remove all ${keys.length} titles in this collection from your library?`
                : `Remove “${title}” from your library?`
            }
            description="Watch progress and watched history are kept."
            okText="Remove"
            okButtonProps={{ danger: true }}
            onConfirm={() =>
              removeItems(keys, row.kind === 'collection' ? 'Collection' : `“${title}”`)
            }
          >
            <Button
              danger
              type="text"
              icon={<DeleteOutlined />}
              aria-label={`Remove ${title} from library`}
            />
          </Popconfirm>
        )
      },
    },
  ]

  const showsMovies = libraryItems.some((item) => item.content_type === 'movie')

  return (
    <div>
      <PageHeader
        title="Library"
        description="Saved movies, series, and channels for this profile. Series expand into episodes; movie franchises group into one row. Use the trash action to remove a title or collection."

        extra={
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
              Add title
            </Button>
            {meta.isFetching ? (
              <Text type="secondary">Loading episode and collection details…</Text>
            ) : null}
          </Space>
        }
      />
      <AddTitleModal profileId={profileId} open={addOpen} onClose={() => setAddOpen(false)} />
      {meta.data && !meta.data.tmdb && showsMovies ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Franchise grouping is off"
          description="No TMDB key is available for this profile. Add one in Services, or set TMDB_API_KEY on the hub (a function secret on hosted, .env on self-hosted). Series episodes work without a key."
        />
      ) : null}
      <AsyncBoundary
        loading={library.isLoading}
        error={library.error}
        empty={!visibleRows.length}
        emptyText="Your library is empty. Add a title in one of the apps and it appears here."
        onRetry={() => void library.refetch()}
        what="library items"
      >
        <DataTable<LibraryRow>
          columns={columns}
          dataSource={visibleRows}
          totalCount={overview.data?.library_items?.[String(profileId)]}
          expandable={{
            showExpandColumn: false,
            expandRowByClick: true,
            expandedRowKeys: expandedKeys,
            onExpandedRowsChange: (keys) => setExpandedKeys(keys.map(String)),
            rowExpandable,
            expandedRowRender: (row) =>
              row.kind === 'collection' ? (
                <CollectionDetails
                  items={row.items ?? []}
                  progress={progress}
                  watched={watched}
                  onRemove={removeOne}
                />
              ) : row.item ? (
                <EpisodeDetails
                  videos={row.videos ?? []}
                  contentId={row.item.content_id}
                  progress={progress}
                  watched={watched}
                />
              ) : null,
          }}
        />
        {coverage.truncated ? (
          <div style={{ marginTop: 16, textAlign: 'center' }}>
            <Button
              onClick={() => setLibraryLimit((current) => current + LIBRARY_PAGE_SIZE)}
              loading={library.isFetching}
            >
              {coverage.loadMoreLabel}
            </Button>
          </div>
        ) : null}
      </AsyncBoundary>
    </div>
  )
}
