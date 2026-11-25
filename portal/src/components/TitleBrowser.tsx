import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  Segmented,
  Select,
  Skeleton,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import { useMemo, useState } from 'react'
import {
  useAddLibraryItems,
  useContentSearch,
  useDiscover,
  useLibrary,
  useResolveSearchHit,
} from '@/api/hooks'
import type { SearchMediaType, SearchProviderId } from '@/api/types'
import { hitContentId, mergeSearchHits, normalizeSearchQuery, toLibraryItem, type MergedSearchHit } from '@/lib/search'
import {
  imdbIdLookupUnavailable,
  searchSource,
  sortAvailability,
  unavailableReason,
  usableSources,
} from '@/lib/searchProviders'

const { Text, Paragraph } = Typography

interface TitleBrowserProps {
  profileId: number
  /** Called after a title is written to the library, so a host modal can close. */
  onAdded?: (title: string) => void
}

function ratingLabel(rating: number | null): string | null {
  return rating === null ? null : rating.toFixed(1)
}

function PosterCard({ hit, onOpen }: { hit: MergedSearchHit; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: 0,
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        textAlign: 'left',
        color: 'inherit',
        width: '100%',
      }}
    >
      <div
        style={{
          position: 'relative',
          aspectRatio: '2 / 3',
          width: '100%',
          borderRadius: 8,
          overflow: 'hidden',
          background: 'var(--unitas-surface)',
          border: '1px solid var(--unitas-border)',
        }}
      >
        {hit.poster ? (
          <img
            src={hit.poster}
            alt=""
            loading="lazy"
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <div
            style={{
              display: 'grid',
              placeItems: 'center',
              height: '100%',
              color: 'var(--unitas-muted)',
              fontSize: 12,
            }}
          >
            No artwork
          </div>
        )}
      </div>
      <Text strong style={{ fontSize: 13, lineHeight: 1.3 }}>
        {hit.title}
      </Text>
      <Text type="secondary" style={{ fontSize: 12 }}>
        {[hit.year, ratingLabel(hit.rating)].filter(Boolean).join(' · ') || hit.content_type}
      </Text>
    </button>
  )
}

/**
 * Catalog browse and search for one profile.
 *
 * This is the portal's replacement for the old console's Cinemeta explorer: the
 * same layout (type toggle, genre filter, debounced search, poster grid, detail
 * sheet with an add-to-library action), but the answers come from the hub and
 * only from credential slots this profile actually has. There is no mood or
 * recommendation panel — that engine is deliberately not ported.
 */
export function TitleBrowser({ profileId, onAdded }: TitleBrowserProps) {
  const { message } = App.useApp()
  const [contentType, setContentType] = useState<SearchMediaType>('movie')
  const [genre, setGenre] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [providerFilter, setProviderFilter] = useState<SearchProviderId[]>([])
  const [selected, setSelected] = useState<MergedSearchHit | null>(null)

  const library = useLibrary(profileId)
  const discover = useDiscover(profileId, { contentType, genre })
  const search = useContentSearch(profileId, {
    query,
    contentType,
    providers: providerFilter,
  })
  const resolve = useResolveSearchHit(profileId)
  const addItems = useAddLibraryItems(profileId)

  const searching = query.trim().length >= 2
  const active = searching ? search : discover

  const available = sortAvailability(search.data?.available ?? discover.data?.available)
  const usable = usableSources(available)
  const blockedReason = unavailableReason(available)

  const hits = useMemo(
    () => mergeSearchHits(active.data?.hits ?? []),
    [active.data],
  )

  const libraryIds = useMemo(
    () => new Set((library.data ?? []).map((item) => item.content_id)),
    [library.data],
  )

  const genres = discover.data?.genres ?? []

  const imdbLookupUnavailable = imdbIdLookupUnavailable(query, available)

  const isInLibrary = (hit: MergedSearchHit): boolean => {
    if (libraryIds.has(hitContentId(hit))) return true
    return Boolean(hit.imdb_id && libraryIds.has(hit.imdb_id))
  }

  const addToLibrary = async (hit: MergedSearchHit) => {
    try {
      const resolved = await resolve.mutateAsync(hit)
      const item = toLibraryItem(hit, resolved)
      await addItems.mutateAsync([item])
      message.success(`Added “${hit.title}” to your library`)
      setSelected(null)
      onAdded?.(hit.title)
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Could not add that title')
    }
  }

  const toggleProvider = (id: SearchProviderId) => {
    setProviderFilter((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    )
  }

  return (
    <div>
      <Space wrap size={12} style={{ marginBottom: 16 }}>
        <Segmented
          value={contentType}
          onChange={(value) => {
            setContentType(value as SearchMediaType)
            setGenre(null)
          }}
          options={[
            { label: 'Movies', value: 'movie' },
            { label: 'Series', value: 'series' },
          ]}
        />
        <Select
          value={genre ?? 0}
          onChange={(value) => setGenre(value === 0 ? null : Number(value))}
          style={{ minWidth: 190 }}
          options={[{ value: 0, label: 'All genres' }, ...genres.map((entry) => ({ value: entry.id, label: entry.name }))]}
          disabled={genres.length === 0}
          placeholder="All genres"
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search titles or paste an IMDb id/link"
          value={query}
          onChange={(event) => setQuery(normalizeSearchQuery(event.target.value))}
          style={{ width: 320 }}
          aria-label="Search titles"
        />
        {usable.length > 1 ? (
          <Space size={4} wrap>
            {available.map((entry) => (
              <Tooltip key={entry.id} title={searchSource(entry.id).note}>
                <Tag
                  color={entry.available && providerFilter.includes(entry.id) ? 'blue' : undefined}
                  style={{
                    cursor: entry.available ? 'pointer' : 'not-allowed',
                    opacity: entry.available ? 1 : 0.5,
                  }}
                  onClick={() => entry.available && toggleProvider(entry.id)}
                >
                  {searchSource(entry.id).label}
                </Tag>
              </Tooltip>
            ))}
            {providerFilter.length > 0 ? (
              <Button size="small" type="link" onClick={() => setProviderFilter([])}>
                All sources
              </Button>
            ) : null}
          </Space>
        ) : null}
      </Space>

      {imdbLookupUnavailable && !blockedReason ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="IMDb id search needs TMDB or MDBList"
          description="None of the connected sources can look up an id such as tt1877830. Add a TMDB or MDBList key in Services, or search by title instead."
          action={
            <Button size="small" href="/services">
              Open Services
            </Button>
          }
        />
      ) : null}

      {blockedReason ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Search needs a metadata source"
          description="Add a TMDB or MDBList key in Services (or set TMDB_API_KEY on the hub), then reopen this page. Nothing is fetched from any service until a key exists."
          action={
            <Button size="small" href="/services">
              Open Services
            </Button>
          }
        />
      ) : null}

      {active.error ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Search failed"
          description={active.error instanceof Error ? active.error.message : 'The hub could not answer.'}
          action={<Button size="small" onClick={() => void active.refetch()}>Retry</Button>}
        />
      ) : null}

      {active.isLoading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : hits.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            searching
              ? `Nothing found for “${query.trim()}”.`
              : 'No titles to show. Pick another genre or search by name.'
          }
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: 16,
          }}
        >
          {hits.map((hit) => (
            <PosterCard
              key={`${hit.source}:${hit.source_id}`}
              hit={hit}
              onOpen={() => setSelected(hit)}
            />
          ))}
        </div>
      )}

      <Modal
        open={selected !== null}
        onCancel={() => setSelected(null)}
        footer={null}
        width={720}
        styles={{
          body: {
            background: selected?.background
              ? `linear-gradient(180deg, rgba(0,0,0,0.35), rgba(0,0,0,0.9)), url(${selected.background}) center/cover`
              : undefined,
          },
        }}
      >
        {selected ? (
          <div>
            <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
              {selected.poster ? (
                <img
                  src={selected.poster}
                  alt=""
                  style={{ width: 130, borderRadius: 8, flex: '0 0 auto' }}
                />
              ) : null}
              <div style={{ minWidth: 0 }}>
                <Text strong style={{ fontSize: 20 }}>
                  {selected.title}
                </Text>
                <div style={{ marginTop: 6 }}>
                  <Space size={6} wrap>
                    <Tag>{selected.content_type === 'movie' ? 'Movie' : 'Series'}</Tag>
                    {selected.year ? <Tag>{selected.year}</Tag> : null}
                    {selected.rating !== null ? <Tag color="gold">★ {ratingLabel(selected.rating)}</Tag> : null}
                    {selected.sources.map((source) => (
                      <Tag key={source} color="blue">
                        {searchSource(source as SearchProviderId).label}
                      </Tag>
                    ))}
                  </Space>
                </div>
                {selected.overview ? (
                  <Paragraph style={{ marginTop: 10, marginBottom: 0 }} ellipsis={{ rows: 5 }}>
                    {selected.overview}
                  </Paragraph>
                ) : null}
              </div>
            </div>

            <Space style={{ marginTop: 20 }} wrap>
              {isInLibrary(selected) ? (
                <Tag color="green" style={{ padding: '6px 12px' }}>In library</Tag>
              ) : (
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  loading={resolve.isPending || addItems.isPending}
                  onClick={() => void addToLibrary(selected)}
                >
                  Add to library
                </Button>
              )}
              <Button
                icon={<ReloadOutlined />}
                onClick={() => {
                  void active.refetch()
                }}
              >
                Refresh results
              </Button>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {hitContentId(selected)}
              </Text>
            </Space>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}

/** Modal wrapper so the Library page can offer the same search without leaving it. */
export function AddTitleModal({
  profileId,
  open,
  onClose,
}: {
  profileId: number
  open: boolean
  onClose: () => void
}) {
  return (
    <Modal
      title="Add a title to the library"
      open={open}
      onCancel={onClose}
      footer={null}
      width={980}
      destroyOnHidden
    >
      <Card styles={{ body: { paddingTop: 12 } }} variant="borderless">
        <TitleBrowser profileId={profileId} onAdded={() => onClose()} />
      </Card>
    </Modal>
  )
}
