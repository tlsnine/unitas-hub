// supabase/functions/content-search/index.ts
//
// Catalog search and discovery for the account dashboard.
//
// Two rules shape this function:
//
//   1. It never contacts a metadata service the profile has not configured. The
//      provider list comes from the same slots get_service_credentials reports
//      (provider_credentials for API keys, user_tracker_tokens for trackers), so
//      a profile with no TMDB key simply has no sources and the portal shows an
//      empty state. The request may narrow that list; it can never extend it.
//
//   2. It never talks to Stremio. The previous portal searched Cinemeta, which is
//      Stremio's own server; that is deliberately not reproduced here.
//
// TMDB keys are resolved the way content-meta resolves them: the hub-level
// TMDB_API_KEY function secret wins, otherwise the profile's Services key.
import "jsr:@supabase/functions-js@2.108.2/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { mapLimit, toInt, toText } from "../_shared/http.ts";
import { imdbIdFor, tmdbIdFor } from "../_shared/tmdb.ts";
import {
  discoverTmdb,
  providerFor,
  tmdbGenres,
  SEARCH_SLOTS,
  type GenreOption,
  type MediaType,
  type ProviderId,
  type SearchHit,
} from "../_shared/providers/index.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const HUB_TMDB_API_KEY = (Deno.env.get("TMDB_API_KEY") ?? "").trim();

/**
 * One client, one inferred type. `ReturnType<typeof createClient>` resolves to the
 * library's unparameterised default (row type `never`), so the type is taken from an
 * actual call instead.
 */
function adminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
type AdminClient = ReturnType<typeof adminClient>;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 200;
const IMDB_TITLE_LINK = /(?:^|[./])imdb\.com\/title\/(tt\d{5,})/i;
const IMDB_ID = /^tt\d{5,}$/i;

/** Accept a pasted IMDb title link as well as a bare tt id. */
function normalizeSearchQuery(value: string): string {
  const trimmed = value.trim();
  const link = trimmed.match(IMDB_TITLE_LINK);
  if (link?.[1]) return link[1].toLowerCase();
  if (IMDB_ID.test(trimmed)) return trimmed.toLowerCase();
  return trimmed;
}
/** One budget for the whole fan-out, so a slow provider cannot hold the page. */
const TOTAL_TIMEOUT_MS = 9_000;
const CONCURRENCY = 4;
/**
 * Bump when a provider's response mapping changes.
 *
 * Cached answers outlive a deploy, so a fixed mapping would keep serving the rows
 * the old code produced — exactly how a wrong `media_type` stayed sticky after it
 * was corrected. The version is part of the key, so a bump retires them at once.
 */
const CACHE_VERSION = 2;
const CACHE_TTL_MS: Record<string, number> = {
  search: 15 * 60 * 1000,
  discover: 30 * 60 * 1000,
};

interface Availability {
  id: ProviderId;
  available: boolean;
  reason?: string;
}

interface ProviderEntry {
  id: ProviderId;
  secret: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

/**
 * Build the providers this profile can actually use. `wanted` narrows the set;
 * an id that is not backed by a populated slot is ignored, never added.
 */
async function resolveProviders(
  admin: AdminClient,
  userId: string,
  profileId: number,
  wanted: Set<ProviderId> | null,
): Promise<{ providers: ProviderEntry[]; available: Availability[] }> {
  const providers: ProviderEntry[] = [];
  const available: Availability[] = [];

  const { data: credentialRows, error: credentialError } = await admin
    .from("provider_credentials")
    .select("provider, credential_json")
    .eq("user_id", userId)
    .eq("profile_id", profileId);
  if (credentialError) throw new Error("Could not read service credentials");

  const { data: trackerRows, error: trackerError } = await admin
    .from("user_tracker_tokens")
    .select("tracker, access_token")
    .eq("user_id", userId)
    .eq("profile_id", profileId);
  if (trackerError) throw new Error("Could not read tracker tokens");

  const secrets = new Map<ProviderId, string>();
  for (const slot of SEARCH_SLOTS) {
    let secret: string | null = null;
    if (slot.kind === "credential") {
      const row = (credentialRows ?? []).find((candidate) => candidate.provider === slot.slot);
      secret = toText((row?.credential_json as Record<string, unknown> | null)?.api_key, 512);
    } else {
      const row = (trackerRows ?? []).find((candidate) => candidate.tracker === slot.slot);
      secret = toText(row?.access_token, 4096);
    }

    // The hub-level TMDB secret stands in for a profile key, exactly as in
    // content-meta: an operator can enable search without per-profile setup.
    if (!secret && slot.provider === "tmdb") secret = HUB_TMDB_API_KEY || null;

    if (secret) secrets.set(slot.provider, secret);
  }

  for (const slot of SEARCH_SLOTS) {
    const secret = secrets.get(slot.provider);
    const selected = !wanted || wanted.has(slot.provider);
    if (!selected) continue;
    if (!secret) {
      available.push({ id: slot.provider, available: false, reason: "no-credential" });
      continue;
    }
    available.push({ id: slot.provider, available: true });
    providers.push({ id: slot.provider, secret });
  }

  return { providers, available };
}

/**
 * Merge provider results into one list. The first hit for a key wins its display
 * fields, but a later hit fills the gaps it leaves (an MDBList row has the IMDb
 * id a TMDB row lacks, a TMDB row has the poster MDBList may not).
 */
function mergeHits(hits: SearchHit[], limit = 60): SearchHit[] {
  // Indexed by every id a hit carries so the same title collapses even when the
  // providers report different id sets: an MDBList by-id answer knows only the
  // IMDb id, while a TMDB by-id answer knows both.
  const byKey = new Map<string, SearchHit>();

  const keysOf = (hit: SearchHit): string[] => {
    const keys: string[] = [];
    if (hit.tmdb_id) keys.push(`tmdb:${hit.tmdb_id}`);
    if (hit.imdb_id) keys.push(`imdb:${hit.imdb_id}`);
    if (keys.length === 0) keys.push(`${hit.source}:${hit.source_id}`);
    return keys;
  };

  const index = (hit: SearchHit) => {
    for (const key of keysOf(hit)) byKey.set(key, hit);
  };

  for (const hit of hits) {
    let target: SearchHit | undefined;
    for (const key of keysOf(hit)) {
      const found = byKey.get(key);
      if (found) {
        target = found;
        break;
      }
    }

    if (!target) {
      const created: SearchHit = { ...hit };
      index(created);
      continue;
    }

    target.imdb_id = target.imdb_id ?? hit.imdb_id;
    target.tmdb_id = target.tmdb_id ?? hit.tmdb_id;
    target.poster = target.poster ?? hit.poster;
    target.background = target.background ?? hit.background;
    target.overview = target.overview ?? hit.overview;
    target.rating = target.rating ?? hit.rating;
    target.year = target.year ?? hit.year;
    index(target);
  }

  return [...new Set(byKey.values())]
    .sort((a, b) => {
      // Posters first: a result with artwork is a better row than one without.
      if (Boolean(a.poster) !== Boolean(b.poster)) return a.poster ? -1 : 1;
      return (b.rating ?? 0) - (a.rating ?? 0);
    })
    .slice(0, limit);
}

function parseMediaType(value: unknown): MediaType | null {
  return value === "movie" || value === "series" ? value : null;
}

function parseWanted(value: unknown): Set<ProviderId> | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const known = new Set(SEARCH_SLOTS.map((slot) => slot.provider));
  const wanted = new Set<ProviderId>();
  for (const entry of value) {
    if (typeof entry === "string" && known.has(entry as ProviderId)) {
      wanted.add(entry as ProviderId);
    }
  }
  return wanted.size > 0 ? wanted : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: {
    profile_id?: unknown;
    action?: unknown;
    query?: unknown;
    content_type?: unknown;
    genre?: unknown;
    page?: unknown;
    providers?: unknown;
    source?: unknown;
    source_id?: unknown;
    tmdb_id?: unknown;
    imdb_id?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const profileId = toInt(body?.profile_id);
  if (profileId == null || profileId < 1 || profileId > 6) {
    return json({ error: "profile_id must be between 1 and 6" }, 400);
  }

  const admin = adminClient();

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return json({ error: "Missing bearer token" }, 401);

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: "Invalid or expired session" }, 401);

  // A linked device acts as the account it is linked to, the same resolution
  // content-meta performs; auth.uid() alone would look up the device's rows.
  const { data: ownerId, error: ownerError } = await admin.rpc("sync_effective_owner", {
    p_user_id: userData.user.id,
  });
  if (ownerError) return json({ error: "Could not resolve the account" }, 500);
  const userId = typeof ownerId === "string" && ownerId ? ownerId : userData.user.id;

  const action = body?.action === "discover" || body?.action === "resolve" ? body.action : "search";
  const mediaType = parseMediaType(body?.content_type);
  const type: MediaType = mediaType ?? "movie";

  let providers: ProviderEntry[];
  let available: Availability[];
  try {
    ({ providers, available } = await resolveProviders(
      admin,
      userId,
      profileId,
      parseWanted(body?.providers),
    ));
  } catch (error) {
    return json({ error: (error as Error).message }, 500);
  }

  const tmdbSecret = providers.find((entry) => entry.id === "tmdb")?.secret ?? HUB_TMDB_API_KEY;
  const errors: string[] = [];

  // ---------------------------------------------------------------- resolve --
  // Called immediately before an add: fills the IMDb id the native clients key
  // their library on, so a portal add is not stranded as `tmdb:603`.
  if (action === "resolve") {
    if (!tmdbSecret) return json({ ok: true, action, imdb_id: null, tmdb_id: toInt(body?.tmdb_id) });
    const signal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
    try {
      let tmdbId = toInt(body?.tmdb_id);
      const imdbCandidate = toText(body?.imdb_id, 32);
      const imdb = imdbCandidate && /^tt\d+$/.test(imdbCandidate) ? imdbCandidate : null;

      if (!tmdbId && imdb) tmdbId = await tmdbIdFor(tmdbSecret, type, imdb, signal);
      const resolvedImdb = imdb ?? (tmdbId ? await imdbIdFor(tmdbSecret, type, tmdbId, signal) : null);

      return json({ ok: true, action, imdb_id: resolvedImdb, tmdb_id: tmdbId });
    } catch (error) {
      return json({ ok: true, action, imdb_id: null, tmdb_id: toInt(body?.tmdb_id), error: String(error) });
    }
  }

  // --------------------------------------------------------------- discover --
  if (action === "discover") {
    if (!tmdbSecret) {
      return json({ ok: true, action, hits: [], genres: [], available, errors });
    }
    const genre = toInt(body?.genre);
    const page = toInt(body?.page) ?? 1;
    const cacheKey = `v${CACHE_VERSION}:discover:${type}:${genre ?? 0}:${page}`;
    const signal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);

    const cached = await readCache(admin, "discover", cacheKey);
    if (cached) {
      return json({ ok: true, action, hits: cached.hits, genres: cached.genres ?? [], available, errors, cached: true });
    }

    try {
      const [hits, genres] = await Promise.all([
        discoverTmdb(tmdbSecret, type, { genre, page }, signal),
        tmdbGenres(tmdbSecret, type, signal).catch((): GenreOption[] => []),
      ]);
      const merged = mergeHits(hits);
      await writeCache(admin, "discover", cacheKey, { hits: merged, genres });
      return json({ ok: true, action, hits: merged, genres, available, errors });
    } catch (error) {
      errors.push(String(error));
      return json({ ok: true, action, hits: [], genres: [], available, errors });
    }
  }

  // ----------------------------------------------------------------- search --
  const query = normalizeSearchQuery((toText(body?.query, MAX_QUERY_LENGTH) ?? "").replace(/\s+/g, " "));
  if (query.length < MIN_QUERY_LENGTH) {
    return json({ ok: true, action, hits: [], available, errors, query });
  }

  const cacheKey = `v${CACHE_VERSION}:search:${type}:${providers.map((entry) => entry.id).sort().join("+")}:${query.toLowerCase()}`;
  const cached = await readCache(admin, "search", cacheKey);
  if (cached) {
    return json({ ok: true, action, hits: cached.hits, available, errors, query, cached: true });
  }

  const signal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);

  const perProvider = await mapLimit(providers, CONCURRENCY, async (entry): Promise<SearchHit[]> => {
    const provider = providerFor(entry.id);
    if (!provider) return [];
    if (!provider.supports.includes(type)) return [];
    try {
      return await provider.search(query, type, { secret: entry.secret, signal });
    } catch (error) {
      errors.push(`${entry.id}: ${(error as Error).message}`);
      return [];
    }
  });

  const hits = mergeHits(perProvider.flat());
  await writeCache(admin, "search", cacheKey, { hits });

  return json({ ok: true, action, hits, available, errors, query });
});

// ------------------------------------------------------------------- cache --
// Public metadata, cached by query rather than by user: the answer for a query
// does not depend on who asked. Writes are best-effort — a cache miss costs a
// provider round trip, not a failed request.

interface CachePayload {
  hits: SearchHit[];
  genres?: GenreOption[];
}

async function readCache(
  admin: AdminClient,
  kind: string,
  cacheKey: string,
): Promise<CachePayload | null> {
  const { data, error } = await admin
    .from("content_search_cache")
    .select("payload, fetched_at")
    .eq("kind", kind)
    .eq("cache_key", cacheKey)
    .maybeSingle();
  if (error || !data?.payload) return null;

  const age = data.fetched_at ? Date.now() - new Date(data.fetched_at as string).getTime() : Infinity;
  if (age >= (CACHE_TTL_MS[kind] ?? 0)) return null;

  const payload = data.payload as CachePayload;
  return Array.isArray(payload?.hits) ? payload : null;
}

async function writeCache(
  admin: AdminClient,
  kind: string,
  cacheKey: string,
  payload: CachePayload,
): Promise<void> {
  await admin
    .from("content_search_cache")
    .upsert(
      { kind, cache_key: cacheKey, payload, fetched_at: new Date().toISOString() },
      { onConflict: "kind,cache_key" },
    )
    .then(() => undefined, () => undefined);
}
