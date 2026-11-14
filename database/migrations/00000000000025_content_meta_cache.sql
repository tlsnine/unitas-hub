BEGIN;

-- ============================================================================
-- Cache for portal content metadata
--
-- The portal expands a series into its episodes and groups movie franchises
-- (LOTR, Harry Potter, ...) into one row. Neither is stored in the sync tables:
-- episodes live in the addon that produced the library item, and a franchise is
-- a TMDB collection. Both are public metadata, so the hub caches them by content
-- identity rather than per user, and the `content-meta` edge function (service
-- role only) owns the reads and writes.
--
-- RLS is enabled with no policies and no API grants on purpose: nothing but the
-- service role may touch this table.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.content_meta_cache (
    content_type text NOT NULL CHECK (content_type IN ('movie', 'series')),
    content_key text NOT NULL,
    payload jsonb NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (content_type, content_key)
);

CREATE INDEX IF NOT EXISTS idx_content_meta_cache_fetched_at
    ON public.content_meta_cache (fetched_at);

ALTER TABLE public.content_meta_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.content_meta_cache FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.content_meta_cache IS
    'Public episode lists (from the item addon) and TMDB franchise lookups, written only by the content-meta edge function.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000025')
ON CONFLICT (version) DO NOTHING;

COMMIT;
