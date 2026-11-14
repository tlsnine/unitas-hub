BEGIN;

-- ============================================================================
-- Keep the display metadata the clients already push with watch progress
--
-- The TV clients have always sent `name`, `poster`, `backdrop`, `logo` and
-- `episode_title` inside each `sync_push_watch_progress` entry
-- (WatchProgressSyncService.putProgressEntry), and `sync_push_watch_progress`
-- silently dropped them: `watch_progress` had nowhere to put them. The portal
-- therefore rendered the only thing the hub kept -- the content id
-- ("tt33764258") -- and a client could not show a resume row from a peer's
-- progress either.
--
-- The columns are nullable on purpose: an older client sends no metadata, and
-- a metadata-less push must never erase what a newer client already stored
-- (the upsert below uses coalesce), so the delta pull keeps its event-only
-- shape and is left alone.
--
-- Existing rows are backfilled from what the hub already knows: the synced
-- library (name + poster + backdrop + logo) and watched titles.
-- ============================================================================

ALTER TABLE public.watch_progress
    ADD COLUMN IF NOT EXISTS name text,
    ADD COLUMN IF NOT EXISTS poster text,
    ADD COLUMN IF NOT EXISTS backdrop text,
    ADD COLUMN IF NOT EXISTS logo text,
    ADD COLUMN IF NOT EXISTS episode_title text;

COMMENT ON COLUMN public.watch_progress.name IS
    'Title as the playing client knows it; null when the client sent no metadata.';
COMMENT ON COLUMN public.watch_progress.poster IS
    'Poster URL (http/https) for portal and cross-device resume rows; null when unknown.';

UPDATE public.watch_progress wp
SET
    name = coalesce(wp.name, li.name),
    poster = coalesce(wp.poster, li.poster),
    backdrop = coalesce(wp.backdrop, li.background),
    logo = coalesce(wp.logo, li.logo)
FROM (
    SELECT DISTINCT ON (user_id, profile_id, content_id)
        user_id, profile_id, content_id, name, poster, background, logo
    FROM public.library_items
    ORDER BY user_id, profile_id, content_id, updated_at DESC
) li
WHERE li.user_id = wp.user_id
  AND li.profile_id = wp.profile_id
  AND li.content_id = wp.content_id
  AND (
      wp.name IS NULL
      OR wp.poster IS NULL
      OR wp.backdrop IS NULL
      OR wp.logo IS NULL
  );

UPDATE public.watch_progress wp
SET name = coalesce(wp.name, wi.title)
FROM public.watched_items wi
WHERE wi.user_id = wp.user_id
  AND wi.profile_id = wp.profile_id
  AND wi.content_id = wp.content_id
  AND wp.name IS NULL
  AND coalesce(wi.title, '') <> '';

-- Completed rows were inserted with an empty title by the progress path; give
-- the portal something readable for history that predates the fix.
UPDATE public.watched_items wi
SET title = li.name
FROM (
    SELECT DISTINCT ON (user_id, profile_id, content_id)
        user_id, profile_id, content_id, name
    FROM public.library_items
    ORDER BY user_id, profile_id, content_id, updated_at DESC
) li
WHERE li.user_id = wi.user_id
  AND li.profile_id = wi.profile_id
  AND li.content_id = wi.content_id
  AND coalesce(wi.title, '') = ''
  AND coalesce(li.name, '') <> '';

UPDATE public.watched_items wi
SET title = wp.name
FROM public.watch_progress wp
WHERE wp.user_id = wi.user_id
  AND wp.profile_id = wi.profile_id
  AND wp.content_id = wi.content_id
  AND coalesce(wi.title, '') = ''
  AND coalesce(wp.name, '') <> '';

CREATE OR REPLACE FUNCTION public.sync_push_watch_progress(p_entries jsonb, p_profile_id integer DEFAULT 1)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth', 'extensions', 'pg_temp'
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
  v_headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_min_position_delta_ms constant bigint := 15000;
  v_min_progress_update_interval_ms constant bigint := 30000;
  v_min_watched_update_interval_ms constant bigint := 60000;
  v_incoming_count integer := 0;
  v_normalized_count integer := 0;
  v_inserted_progress_count integer := 0;
  v_updated_progress_count integer := 0;
  v_inserted_watched_count integer := 0;
  v_updated_watched_count integer := 0;
  v_inserted_watched_event_count integer := 0;
  v_payload_hash text;
begin
  set local statement_timeout = '30s';

  v_owner := public.get_sync_owner();

  with normalized as (
    select
      incoming.content_id,
      incoming.content_type,
      incoming.video_id,
      incoming.season,
      incoming.episode,
      incoming.position,
      incoming.duration,
      incoming.last_watched,
      incoming.name,
      incoming.poster,
      incoming.backdrop,
      incoming.logo,
      incoming.episode_title,
      coalesce(
        nullif(incoming.payload_progress_key, ''),
        case
          when incoming.season is not null and incoming.episode is not null
            then incoming.content_id || '_s' || incoming.season || 'e' || incoming.episode
          else incoming.content_id
        end
      ) as progress_key
    from (
      select
        (e->>'content_id')::text as content_id,
        coalesce((e->>'content_type')::text, '') as content_type,
        coalesce((e->>'video_id')::text, '') as video_id,
        nullif(e->>'season', '')::integer as season,
        nullif(e->>'episode', '')::integer as episode,
        coalesce(nullif(e->>'position', '')::bigint, 0) as position,
        coalesce(nullif(e->>'duration', '')::bigint, 0) as duration,
        coalesce(nullif(e->>'last_watched', '')::bigint, 0) as last_watched,
        nullif((e->>'progress_key')::text, '') as payload_progress_key,
        nullif(left(btrim(coalesce(e->>'name', '')), 512), '') as name,
        nullif(left(btrim(coalesce(e->>'episode_title', '')), 512), '') as episode_title,
        case
          when btrim(coalesce(e->>'poster', '')) ~* '^https?://'
            then left(btrim(e->>'poster'), 2048)
          else null
        end as poster,
        case
          when btrim(coalesce(e->>'backdrop', '')) ~* '^https?://'
            then left(btrim(e->>'backdrop'), 2048)
          else null
        end as backdrop,
        case
          when btrim(coalesce(e->>'logo', '')) ~* '^https?://'
            then left(btrim(e->>'logo'), 2048)
          else null
        end as logo
      from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) as e
      where coalesce((e->>'content_id')::text, '') <> ''
    ) incoming
  ), dedup as (
    select distinct on (progress_key)
      content_id,
      content_type,
      video_id,
      season,
      episode,
      position,
      duration,
      last_watched,
      name,
      poster,
      backdrop,
      logo,
      episode_title,
      progress_key
    from normalized
    where coalesce(progress_key, '') <> ''
    order by progress_key, last_watched desc
  ), dedup_count as (
    select count(*)::integer as count from dedup
  ), eligible as (
    select d.*
    from dedup d
    cross join lateral (
      select case
        when d.content_id in ('tmdb', 'kitsu')
          and d.content_type = 'movie'
          and d.video_id ~ '^\d+$'
          then d.content_id || ':' || d.video_id
        else d.content_id
      end as content_id
    ) identity
    cross join lateral (
      select case
        when d.season is not null and d.episode is not null
          then identity.content_id || '_s' || d.season || 'e' || d.episode
        else identity.content_id
      end as progress_key
    ) canonical
    left join public.watch_progress current_progress
      on current_progress.user_id = v_owner
      and current_progress.profile_id = p_profile_id
      and current_progress.progress_key = canonical.progress_key
    where (
      current_progress.progress_key is null
      or d.last_watched >= current_progress.last_watched
    )
      and (
        (d.duration > 0 and d.position >= d.duration * 0.9)
        or not exists (
          select 1
          from public.watched_items watched
          where watched.user_id = v_owner
            and watched.profile_id = p_profile_id
            and watched.content_id = identity.content_id
            and coalesce(watched.season, -1) = coalesce(d.season, -1)
            and coalesce(watched.episode, -1) = coalesce(d.episode, -1)
            and watched.watched_at >= d.last_watched
        )
      )
      and case
        when current_progress.progress_key is not null then true
        else not exists (
          select 1
          from public.watch_progress_events event
          where event.user_id = v_owner
            and event.profile_id = p_profile_id
            and event.progress_key = canonical.progress_key
            and event.operation = 'delete'
            and event.created_at >= to_timestamp(d.last_watched / 1000.0)
        )
      end
  ), inserted_progress as (
    insert into public.watch_progress (
      user_id,
      content_id,
      content_type,
      video_id,
      season,
      episode,
      position,
      duration,
      last_watched,
      progress_key,
      profile_id,
      name,
      poster,
      backdrop,
      logo,
      episode_title
    )
    select
      v_owner,
      d.content_id,
      d.content_type,
      d.video_id,
      d.season,
      d.episode,
      d.position,
      d.duration,
      d.last_watched,
      d.progress_key,
      p_profile_id,
      d.name,
      d.poster,
      d.backdrop,
      d.logo,
      d.episode_title
    from eligible d
    on conflict (user_id, profile_id, progress_key) do nothing
    returning 1
  ), updated_progress as (
    update public.watch_progress wp
    set
      content_id = d.content_id,
      content_type = d.content_type,
      video_id = d.video_id,
      season = d.season,
      episode = d.episode,
      position = d.position,
      duration = d.duration,
      last_watched = d.last_watched,
      name = coalesce(d.name, wp.name),
      poster = coalesce(d.poster, wp.poster),
      backdrop = coalesce(d.backdrop, wp.backdrop),
      logo = coalesce(d.logo, wp.logo),
      episode_title = coalesce(d.episode_title, wp.episode_title)
    from eligible d
    where wp.user_id = v_owner
      and wp.profile_id = p_profile_id
      and wp.progress_key = d.progress_key
      and d.last_watched >= wp.last_watched
      and (
        wp.content_id is distinct from d.content_id
        or wp.content_type is distinct from d.content_type
        or wp.video_id is distinct from d.video_id
        or wp.season is distinct from d.season
        or wp.episode is distinct from d.episode
        or wp.duration is distinct from d.duration
        or (d.name is not null and wp.name is distinct from d.name)
        or (d.poster is not null and wp.poster is distinct from d.poster)
        or (d.backdrop is not null and wp.backdrop is distinct from d.backdrop)
        or (d.logo is not null and wp.logo is distinct from d.logo)
        or (d.episode_title is not null and wp.episode_title is distinct from d.episode_title)
        or (
          (
            wp.position is distinct from d.position
            or wp.last_watched is distinct from d.last_watched
          )
          and (
            abs(wp.position - d.position) >= v_min_position_delta_ms
            or d.last_watched >= wp.last_watched + v_min_progress_update_interval_ms
            or (
              d.duration >= 60000
              and d.position >= (d.duration * 0.9)
              and not (
                wp.duration >= 60000
                and wp.position >= (wp.duration * 0.9)
              )
            )
          )
        )
      )
    returning 1
  ), completed as (
    select distinct on (content_id, coalesce(season, -1), coalesce(episode, -1))
      content_id,
      case
        when coalesce(nullif(content_type, ''), '') <> '' then content_type
        when season is not null and episode is not null then 'series'
        else 'movie'
      end as content_type,
      season,
      episode,
      name,
      case
        when last_watched between 946684800000
          and (extract(epoch from (now() + interval '1 day')) * 1000)::bigint
          then last_watched
        else (extract(epoch from now()) * 1000)::bigint
      end as watched_at
    from eligible
    where duration >= 60000
      and position >= (duration * 0.9)
    order by content_id, coalesce(season, -1), coalesce(episode, -1), last_watched desc
  ), inserted_watched as (
    insert into public.watched_items (
      user_id,
      content_id,
      content_type,
      title,
      season,
      episode,
      watched_at,
      profile_id
    )
    select
      v_owner,
      c.content_id,
      c.content_type,
      -- A finished title needs no second push to be readable in the portal.
      coalesce(c.name, ''),
      c.season,
      c.episode,
      c.watched_at,
      p_profile_id
    from completed c
    on conflict (user_id, content_id, coalesce(season, -1), coalesce(episode, -1), profile_id) do nothing
    returning
      user_id,
      profile_id,
      content_id,
      content_type,
      title,
      season,
      episode,
      watched_at
  ), updated_watched as (
    update public.watched_items wi
    set
      content_type = c.content_type,
      watched_at = greatest(wi.watched_at, c.watched_at),
      -- Older clients pushed completion without a title; fill it when we learn one.
      title = case
        when coalesce(wi.title, '') = '' and c.name is not null then c.name
        else wi.title
      end
    from completed c
    where wi.user_id = v_owner
      and wi.profile_id = p_profile_id
      and wi.content_id = c.content_id
      and coalesce(wi.season, -1) = coalesce(c.season, -1)
      and coalesce(wi.episode, -1) = coalesce(c.episode, -1)
      and (
        wi.content_type is distinct from c.content_type
        or c.watched_at >= wi.watched_at + v_min_watched_update_interval_ms
        or (coalesce(wi.title, '') = '' and c.name is not null)
      )
    returning
      wi.user_id,
      wi.profile_id,
      wi.content_id,
      wi.content_type,
      wi.title,
      wi.season,
      wi.episode,
      wi.watched_at
  ), watched_changes as (
    select * from inserted_watched
    union all
    select * from updated_watched
  ), inserted_watched_events as (
    insert into public.watched_item_events (
      user_id,
      profile_id,
      operation,
      content_id,
      content_type,
      title,
      season,
      episode,
      watched_at
    )
    select
      w.user_id,
      w.profile_id,
      'upsert',
      w.content_id,
      w.content_type,
      w.title,
      w.season,
      w.episode,
      w.watched_at
    from watched_changes w
    returning 1
  )
  select
    (select count from dedup_count),
    (select count(*)::integer from inserted_progress),
    (select count(*)::integer from updated_progress),
    (select count(*)::integer from inserted_watched),
    (select count(*)::integer from updated_watched),
    (select count(*)::integer from inserted_watched_events)
  into
    v_normalized_count,
    v_inserted_progress_count,
    v_updated_progress_count,
    v_inserted_watched_count,
    v_updated_watched_count,
    v_inserted_watched_event_count;
end;
$function$;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000024')
ON CONFLICT (version) DO NOTHING;

COMMIT;
