BEGIN;

-- ============================================================================
-- Sports Centre follows + app announcements
--
-- The native clients push a full-replace set of followed leagues/teams and
-- preferences, and read them back with direct RLS-scoped selects. Announcements
-- are server-authored rows returned by a small anon-callable RPC.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.radar_follows (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profile_id integer NOT NULL CHECK (profile_id BETWEEN 1 AND 6),
    league_id text NOT NULL,
    sport text NOT NULL DEFAULT '',
    name text,
    badge text,
    banner text,
    keywords text[] NOT NULL DEFAULT '{}'::text[],
    custom boolean NOT NULL DEFAULT false,
    sort_order integer NOT NULL DEFAULT 0,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, profile_id, league_id)
);

CREATE INDEX IF NOT EXISTS idx_radar_follows_profile_order
    ON public.radar_follows (user_id, profile_id, sort_order);

CREATE TABLE IF NOT EXISTS public.radar_team_follows (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profile_id integer NOT NULL CHECK (profile_id BETWEEN 1 AND 6),
    team_id text NOT NULL,
    name text NOT NULL DEFAULT '',
    sport text NOT NULL DEFAULT '',
    badge text,
    league_id text,
    league text,
    keywords text[] NOT NULL DEFAULT '{}'::text[],
    sort_order integer NOT NULL DEFAULT 0,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, profile_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_radar_team_follows_profile_order
    ON public.radar_team_follows (user_id, profile_id, sort_order);

CREATE TABLE IF NOT EXISTS public.radar_prefs (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profile_id integer NOT NULL CHECK (profile_id BETWEEN 1 AND 6),
    featured_event_id text NOT NULL DEFAULT '',
    opt_in_state text NOT NULL DEFAULT 'unset',
    promo_dismissed boolean NOT NULL DEFAULT false,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, profile_id)
);

CREATE TABLE IF NOT EXISTS public.app_announcements (
    id text PRIMARY KEY,
    title text NOT NULL DEFAULT '',
    body text NOT NULL DEFAULT '',
    cta_label text,
    cta_url text,
    kind text,
    starts_at timestamp with time zone NOT NULL DEFAULT now(),
    ends_at timestamp with time zone,
    active boolean NOT NULL DEFAULT true,
    platforms text[],
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_announcements_window
    ON public.app_announcements (active, starts_at DESC, ends_at);

CREATE TABLE IF NOT EXISTS public.app_announcement_reads (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    announcement_id text NOT NULL REFERENCES public.app_announcements(id) ON DELETE CASCADE,
    read_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, announcement_id)
);

ALTER TABLE public.radar_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_team_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_announcement_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS radar_follows_owner_read ON public.radar_follows;
CREATE POLICY radar_follows_owner_read ON public.radar_follows
    FOR SELECT TO authenticated
    USING (user_id = public.get_sync_owner());

DROP POLICY IF EXISTS radar_team_follows_owner_read ON public.radar_team_follows;
CREATE POLICY radar_team_follows_owner_read ON public.radar_team_follows
    FOR SELECT TO authenticated
    USING (user_id = public.get_sync_owner());

DROP POLICY IF EXISTS radar_prefs_owner_read ON public.radar_prefs;
CREATE POLICY radar_prefs_owner_read ON public.radar_prefs
    FOR SELECT TO authenticated
    USING (user_id = public.get_sync_owner());

DROP POLICY IF EXISTS app_announcement_reads_owner_all ON public.app_announcement_reads;
CREATE POLICY app_announcement_reads_owner_all ON public.app_announcement_reads
    FOR ALL TO authenticated
    USING (user_id = public.get_sync_owner())
    WITH CHECK (user_id = public.get_sync_owner());

REVOKE ALL ON TABLE public.radar_follows FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.radar_team_follows FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.radar_prefs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.app_announcements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.app_announcement_reads FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.radar_follows TO authenticated;
GRANT SELECT ON TABLE public.radar_team_follows TO authenticated;
GRANT SELECT ON TABLE public.radar_prefs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_announcement_reads TO authenticated;

-- ----------------------------------------------------------------------------
-- Full-replace Radar push. p_teams missing = leave teams alone; p_teams = []
-- is an explicit "I follow no teams" and clears them.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sync_push_radar(
    p_profile_id integer,
    p_follows jsonb,
    p_prefs jsonb,
    p_teams jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
DECLARE
    v_user_id uuid := public.get_sync_owner();
BEGIN
    IF p_profile_id < 1 OR p_profile_id > 6 THEN
        RAISE EXCEPTION 'Invalid profile id' USING ERRCODE = '22023';
    END IF;
    IF p_follows IS NOT NULL AND jsonb_typeof(p_follows) <> 'array' THEN
        RAISE EXCEPTION 'p_follows must be a JSON array' USING ERRCODE = '22023';
    END IF;
    IF p_teams IS NOT NULL AND jsonb_typeof(p_teams) <> 'array' THEN
        RAISE EXCEPTION 'p_teams must be a JSON array' USING ERRCODE = '22023';
    END IF;
    IF p_prefs IS NOT NULL AND jsonb_typeof(p_prefs) <> 'object' THEN
        RAISE EXCEPTION 'p_prefs must be a JSON object' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.radar_follows
    WHERE user_id = v_user_id AND profile_id = p_profile_id;

    INSERT INTO public.radar_follows (
        user_id, profile_id, league_id, sport, name, badge, banner, keywords,
        custom, sort_order, updated_at
    )
    SELECT
        v_user_id,
        p_profile_id,
        e->>'league_id',
        COALESCE(e->>'sport', ''),
        NULLIF(e->>'name', ''),
        NULLIF(e->>'badge', ''),
        NULLIF(e->>'banner', ''),
        COALESCE(
            ARRAY(SELECT jsonb_array_elements_text(e->'keywords')),
            '{}'::text[]
        ),
        COALESCE((e->>'custom')::boolean, false),
        COALESCE((e->>'sort_order')::integer, 0),
        now()
    FROM jsonb_array_elements(COALESCE(p_follows, '[]'::jsonb)) AS t(e)
    WHERE NULLIF(e->>'league_id', '') IS NOT NULL;

    IF p_teams IS NOT NULL THEN
        DELETE FROM public.radar_team_follows
        WHERE user_id = v_user_id AND profile_id = p_profile_id;

        INSERT INTO public.radar_team_follows (
            user_id, profile_id, team_id, name, sport, badge, league_id, league,
            keywords, sort_order, updated_at
        )
        SELECT
            v_user_id,
            p_profile_id,
            e->>'team_id',
            COALESCE(e->>'name', ''),
            COALESCE(e->>'sport', ''),
            NULLIF(e->>'badge', ''),
            NULLIF(e->>'league_id', ''),
            NULLIF(e->>'league', ''),
            COALESCE(
                ARRAY(SELECT jsonb_array_elements_text(e->'keywords')),
                '{}'::text[]
            ),
            COALESCE((e->>'sort_order')::integer, 0),
            now()
        FROM jsonb_array_elements(p_teams) AS t(e)
        WHERE NULLIF(e->>'team_id', '') IS NOT NULL;
    END IF;

    IF p_prefs IS NOT NULL THEN
        INSERT INTO public.radar_prefs (
            user_id, profile_id, featured_event_id, opt_in_state, promo_dismissed, updated_at
        )
        VALUES (
            v_user_id,
            p_profile_id,
            COALESCE(p_prefs->>'featured_event_id', ''),
            COALESCE(p_prefs->>'opt_in_state', 'unset'),
            COALESCE((p_prefs->>'promo_dismissed')::boolean, false),
            now()
        )
        ON CONFLICT (user_id, profile_id) DO UPDATE
        SET featured_event_id = EXCLUDED.featured_event_id,
            opt_in_state = EXCLUDED.opt_in_state,
            promo_dismissed = EXCLUDED.promo_dismissed,
            updated_at = now();
    END IF;

    PERFORM public.emit_sync_invalidation(
        v_user_id, p_profile_id, 'radar',
        jsonb_build_object('source', 'sync_push_radar')
    );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_push_radar(integer, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_push_radar(integer, jsonb, jsonb, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- Announcements
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_app_announcements(
    p_platform text DEFAULT NULL
)
RETURNS TABLE (
    id text,
    title text,
    body text,
    cta_label text,
    cta_url text,
    kind text,
    starts_at timestamp with time zone
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, pg_temp
AS $$
    SELECT
        a.id,
        a.title,
        a.body,
        a.cta_label,
        a.cta_url,
        a.kind,
        a.starts_at
    FROM public.app_announcements a
    WHERE a.active
      AND a.starts_at <= now()
      AND (a.ends_at IS NULL OR a.ends_at > now())
      AND (
          a.platforms IS NULL
          OR p_platform IS NULL
          OR p_platform = ANY(a.platforms)
      )
    ORDER BY a.starts_at DESC
    LIMIT 3;
$$;

REVOKE ALL ON FUNCTION public.get_app_announcements(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_app_announcements(text) TO anon, authenticated;

COMMENT ON TABLE public.radar_follows IS
    'Sports Centre followed leagues, one full-replace set per profile.';
COMMENT ON TABLE public.radar_team_follows IS
    'Sports Centre followed teams, one full-replace set per profile.';
COMMENT ON TABLE public.app_announcements IS
    'Server-authored announcements returned by get_app_announcements().';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000013')
ON CONFLICT (version) DO NOTHING;

COMMIT;
