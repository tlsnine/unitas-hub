BEGIN;

-- ============================================================================
-- Cache for the radar-fixtures edge function (TheSportsDB proxy)
--
-- The apps' Sports tab calls `radar-fixtures` for the league catalog, league and
-- team search, fixtures, and broadcaster listings. The hub did not implement the
-- function at all, so those calls 404'd. The proxy caches upstream payloads here
-- (service role only) to stay inside TheSportsDB's rate limits.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.radar_fixtures_cache (
    cache_key text PRIMARY KEY,
    payload jsonb NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_radar_fixtures_cache_fetched_at
    ON public.radar_fixtures_cache (fetched_at);

ALTER TABLE public.radar_fixtures_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.radar_fixtures_cache FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.radar_fixtures_cache IS
    'TheSportsDB responses cached by the public radar-fixtures edge function.';

NOTIFY pgrst, 'reload schema';

INSERT INTO nuvio_migrations.schema_migrations (version)
VALUES ('00000000000031')
ON CONFLICT (version) DO NOTHING;

COMMIT;
