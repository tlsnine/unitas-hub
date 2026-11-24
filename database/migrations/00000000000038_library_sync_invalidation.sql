BEGIN;

-- ============================================================================
-- Notify players when the portal adds or removes library titles
--
-- The portal writes library rows through sync_push_library_items, but the
-- function did not emit a sync invalidation. Realtime clients only subscribe to
-- sync_invalidations, so a title added in the portal stayed invisible until the
-- next full/startup sync. Emit the shared "library" surface on actual changes.
--
-- origin_client_id lets a client ignore its own write while every other client
-- pulls the change immediately. sync_push_library_items already records the
-- origin in the transaction via sync_set_origin_client_id().
-- ============================================================================

ALTER TABLE public.sync_invalidations
    ADD COLUMN IF NOT EXISTS origin_client_id text;

CREATE OR REPLACE FUNCTION public.emit_sync_invalidation(
    p_user_id uuid,
    p_profile_id integer,
    p_surface text,
    p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
BEGIN
    IF p_user_id IS NULL THEN
        RETURN;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
        RETURN;
    END IF;

    INSERT INTO public.sync_invalidations (
        user_id, profile_id, surface, metadata, origin_client_id
    )
    VALUES (
        p_user_id,
        p_profile_id,
        p_surface,
        COALESCE(p_metadata, '{}'::jsonb),
        public.sync_current_origin_client_id()
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_push_library_items(p_items jsonb, p_profile_id integer DEFAULT 1, p_origin_client_id text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $function$
declare
    v_user_id uuid := public.get_sync_owner();
    v_changed integer := 0;
begin
    if p_profile_id is null or p_profile_id < 1 or p_profile_id > 6 then
        raise exception 'Invalid profile id';
    end if;

    perform public.sync_set_origin_client_id(p_origin_client_id);

    with normalized as (
        select
            e.ordinality,
            (e.item->>'content_id')::text as content_id,
            (e.item->>'content_type')::text as content_type,
            coalesce((e.item->>'name')::text, '') as name,
            (e.item->>'poster')::text as poster,
            coalesce((e.item->>'poster_shape')::text, 'POSTER') as poster_shape,
            (e.item->>'background')::text as background,
            nullif(btrim(e.item->>'logo'), '') as logo,
            (e.item->>'description')::text as description,
            (e.item->>'release_info')::text as release_info,
            nullif(e.item->>'imdb_rating', '')::real as imdb_rating,
            case
                when jsonb_typeof(e.item->'genres') = 'array'
                    then array(select jsonb_array_elements_text(e.item->'genres'))
                else '{}'::text[]
            end as genres,
            (e.item->>'addon_base_url')::text as addon_base_url,
            coalesce(nullif(e.item->>'added_at', '')::bigint, 0) as added_at
        from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
            with ordinality as e(item, ordinality)
        where btrim(coalesce(e.item->>'content_id', '')) <> ''
          and btrim(coalesce(e.item->>'content_type', '')) <> ''
    ), deduplicated as (
        select distinct on (content_id, content_type)
            content_id,
            content_type,
            name,
            poster,
            poster_shape,
            background,
            logo,
            description,
            release_info,
            imdb_rating,
            genres,
            addon_base_url,
            added_at
        from normalized
        order by content_id, content_type, ordinality desc
    )
    insert into public.library_items (
        user_id,
        profile_id,
        content_id,
        content_type,
        name,
        poster,
        poster_shape,
        background,
        logo,
        description,
        release_info,
        imdb_rating,
        genres,
        addon_base_url,
        added_at
    )
    select
        v_user_id,
        p_profile_id,
        d.content_id,
        d.content_type,
        d.name,
        d.poster,
        d.poster_shape,
        d.background,
        d.logo,
        d.description,
        d.release_info,
        d.imdb_rating,
        d.genres,
        d.addon_base_url,
        d.added_at
    from deduplicated d
    on conflict on constraint library_items_user_id_content_id_content_type_profile_id_key
    do update set
        name = excluded.name,
        poster = excluded.poster,
        poster_shape = excluded.poster_shape,
        background = excluded.background,
        logo = coalesce(excluded.logo, library_items.logo),
        description = excluded.description,
        release_info = excluded.release_info,
        imdb_rating = excluded.imdb_rating,
        genres = excluded.genres,
        addon_base_url = excluded.addon_base_url,
        added_at = excluded.added_at,
        updated_at = now()
    where library_items.name is distinct from excluded.name
       or library_items.poster is distinct from excluded.poster
       or library_items.poster_shape is distinct from excluded.poster_shape
       or library_items.background is distinct from excluded.background
       or library_items.logo is distinct from coalesce(excluded.logo, library_items.logo)
       or library_items.description is distinct from excluded.description
       or library_items.release_info is distinct from excluded.release_info
       or library_items.imdb_rating is distinct from excluded.imdb_rating
       or library_items.genres is distinct from excluded.genres
       or library_items.addon_base_url is distinct from excluded.addon_base_url
       or library_items.added_at is distinct from excluded.added_at;

    get diagnostics v_changed = row_count;
    if v_changed > 0 then
        perform public.emit_sync_invalidation(v_user_id, p_profile_id, 'library');
    end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_delete_library_items(
    p_keys jsonb,
    p_profile_id integer DEFAULT 1,
    p_origin_client_id text DEFAULT NULL::text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
    v_user_id uuid := public.get_sync_owner();
    v_deleted integer := 0;
begin
    if p_profile_id is null or p_profile_id < 1 or p_profile_id > 6 then
        raise exception 'Invalid profile id';
    end if;

    perform public.sync_set_origin_client_id(p_origin_client_id);

    with keys as (
        select distinct
            (e->>'content_id')::text as content_id,
            (e->>'content_type')::text as content_type
        from jsonb_array_elements(coalesce(p_keys, '[]'::jsonb)) e
        where btrim(coalesce(e->>'content_id', '')) <> ''
          and btrim(coalesce(e->>'content_type', '')) <> ''
    )
    delete from public.library_items li
    using keys k
    where li.user_id = v_user_id
      and li.profile_id = p_profile_id
      and li.content_id = k.content_id
      and li.content_type = k.content_type;

    get diagnostics v_deleted = row_count;
    if v_deleted > 0 then
        perform public.emit_sync_invalidation(v_user_id, p_profile_id, 'library');
    end if;
end;
$$;

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000038')
ON CONFLICT (version) DO NOTHING;

COMMIT;
