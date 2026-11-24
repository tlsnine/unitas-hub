BEGIN;

-- ============================================================================
-- Cache for portal catalog search
--
-- content-search fans out to whatever metadata providers the profile has
-- credentials for (TMDB, MDBList, AniList, Kitsu). The answers are public
-- metadata and identical for every account asking the same question, so they
-- are cached by query rather than per user. The function (service role only)
-- owns every read and write.
--
-- Deliberately no profile_id column: search results do not depend on who asked,
-- and a profile-scoped table here would have to join the erasure registry for no
-- benefit.
--
-- RLS is enabled with no policies and no API grants on purpose: nothing but the
-- service role may touch this table.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.content_search_cache (
    kind text NOT NULL CHECK (kind IN ('search', 'discover')),
    cache_key text NOT NULL,
    payload jsonb NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (kind, cache_key)
);

CREATE INDEX IF NOT EXISTS idx_content_search_cache_fetched_at
    ON public.content_search_cache (fetched_at);

ALTER TABLE public.content_search_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.content_search_cache FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.content_search_cache IS
    'Public catalog search results (TMDB, MDBList, AniList, Kitsu), written only by the content-search edge function.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000037')
ON CONFLICT (version) DO NOTHING;

COMMIT;
