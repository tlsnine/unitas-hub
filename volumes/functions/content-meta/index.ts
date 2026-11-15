// supabase/functions/content-meta/index.ts
//
// Portal metadata for a title the portal only knows by id: the display fields
// (name, poster, background, logo) the catalog addon already has, the episode
// list of a series, and the TMDB collection a movie belongs to so the portal
// can group a franchise into one row. Watch progress delivered by an older
// client has no poster or title, which is what the display fields are for.
//
// Nothing here is user data: both lookups are public metadata, cached in
// public.content_meta_cache by content identity. The caller must still be a
// signed-in account, and an addon is only fetched when it is one of that
// account's own configured addons (the addon URL comes from the request, so
// without this check the hub would be an SSRF proxy).
import "jsr:@supabase/functions-js@2.108.2/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const HUB_TMDB_API_KEY = (Deno.env.get("TMDB_API_KEY") ?? "").trim();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_ITEMS = 100;
const MAX_ADDON_BYTES = 2_000_000;
const MAX_VIDEOS = 2000;
// A resume row has no addon of its own, so the function tries the account's
// own addons in order until one knows the title.
const MAX_ADDON_CANDIDATES = 5;
const FETCH_TIMEOUT_MS = 8_000;
const CONCURRENCY = 4;
const TTL_MS: Record<string, number> = {
  series: 7 * 24 * 60 * 60 * 1000,
  movie: 30 * 24 * 60 * 60 * 1000,
};
const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

interface ItemRequest {
  content_type: "movie" | "series";
  content_id: string;
  addon_base_url?: string | null;
}

interface Video {
  season: number;
  episode: number;
  title: string | null;
  overview: string | null;
  thumbnail: string | null;
  released: string | null;
  runtime: string | null;
  rating: string | null;
}

interface CollectionRef {
  id: number;
  name: string;
  poster: string | null;
}

interface DisplayMeta {
  name?: string | null;
  poster?: string | null;
  background?: string | null;
  logo?: string | null;
}

interface ItemResult extends DisplayMeta {
  videos?: Video[];
  collection?: CollectionRef | null;
}

interface CachedPayload extends DisplayMeta {
  videos?: Video[];
  collection?: CollectionRef | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function toText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 500) : null;
}

function toInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function toHttpsUrl(value: unknown): string | null {
  const text = toText(value);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString().slice(0, 2048) : null;
  } catch {
    return null;
  }
}

function isBlockedAddonHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "::1" || host === "0.0.0.0") return true;
  if (/^127\./.test(host)) return true;
  // Link-local is cloud metadata, never a media addon. LAN addons stay allowed:
  // the hub is self-hosted, so the operator's own network is the intended target.
  if (/^169\.254\./.test(host)) return true;
  return false;
}

function normalizeAddonBase(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (isBlockedAddonHost(url.hostname)) return null;
    const path = url.pathname.replace(/\/manifest\.json$/i, "").replace(/\/+$/, "");
    return `${url.origin}${path}`;
  } catch {
    return null;
  }
}

function validContentId(value: string): boolean {
  return /^[A-Za-z0-9:_-]{1,128}$/.test(value);
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const response = await fetch(url, {
    headers: { accept: "application/json", ...headers },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  const text = await response.text();
  if (text.length > MAX_ADDON_BYTES) throw new Error(`Response too large from ${new URL(url).host}`);
  return JSON.parse(text);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function tmdbUrl(apiKey: string, path: string, params: Record<string, string>): string {
  const url = new URL(`${TMDB_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (!apiKey.startsWith("eyJ")) url.searchParams.set("api_key", apiKey);
  return url.toString();
}

async function tmdbFetch(
  apiKey: string,
  path: string,
  params: Record<string, string> = {},
): Promise<any> {
  if (!apiKey) return null;
  const headers: Record<string, string> = apiKey.startsWith("eyJ")
    ? { Authorization: `Bearer ${apiKey}` }
    : {};
  try {
    return await fetchJson(tmdbUrl(apiKey, path, params), headers);
  } catch {
    return null;
  }
}

function tmdbPoster(path: unknown): string | null {
  const value = typeof path === "string" ? path.trim() : "";
  return value.startsWith("/") ? `${TMDB_IMAGE_BASE}${value}` : null;
}

async function resolveMovieCollection(
  contentId: string,
  tmdbKey: string,
): Promise<CollectionRef | null> {
  if (!tmdbKey) return null;

  let tmdbId: number | null = null;
  const direct = /^(?:tmdb:)?(\d+)$/.exec(contentId);
  if (direct) {
    tmdbId = Number.parseInt(direct[1], 10);
  } else if (/^tt\d+$/.test(contentId)) {
    const found = await tmdbFetch(tmdbKey, `/find/${contentId}`, { external_source: "imdb_id" });
    tmdbId = toInt(found?.movie_results?.[0]?.id);
  }
  if (!tmdbId) return null;

  const details = await tmdbFetch(tmdbKey, `/movie/${tmdbId}`);
  const collection = details?.belongs_to_collection;
  const collectionId = toInt(collection?.id);
  if (!collectionId) return null;

  return {
    id: collectionId,
    name: toText(collection?.name) ?? `Collection ${collectionId}`,
    poster: tmdbPoster(collection?.poster_path),
  };
}

function normalizeVideos(meta: any): Video[] {
  const raw = Array.isArray(meta?.videos) ? meta.videos : [];
  const videos: Video[] = [];
  for (const entry of raw.slice(0, MAX_VIDEOS)) {
    const season = toInt(entry?.season);
    const episode = toInt(entry?.episode ?? entry?.number);
    if (season == null || episode == null) continue;
    videos.push({
      season,
      episode,
      title: toText(entry?.title ?? entry?.name),
      overview: toText(entry?.overview ?? entry?.description),
      thumbnail: toHttpsUrl(entry?.thumbnail),
      released: toText(entry?.released ?? entry?.firstAired),
      runtime: toText(entry?.runtime),
      rating: toText(entry?.rating),
    });
  }
  videos.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return videos;
}

async function addonMeta(
  addonBase: string,
  type: "movie" | "series",
  contentId: string,
): Promise<any | null> {
  const payload = await fetchJson(`${addonBase}/meta/${type}/${contentId}.json`);
  return payload?.meta ?? null;
}

function displayMeta(meta: any): DisplayMeta {
  return {
    name: toText(meta?.name),
    poster: toHttpsUrl(meta?.poster),
    background: toHttpsUrl(meta?.background ?? meta?.backdrop),
    logo: toHttpsUrl(meta?.logo),
  };
}

/** Nothing useful was resolved: retrying later is better than caching an empty. */
function hasDisplay(payload: CachedPayload): boolean {
  return Boolean(
    payload.name ||
      payload.poster ||
      payload.background ||
      payload.logo ||
      payload.collection ||
      (payload.videos && payload.videos.length > 0),
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: { profile_id?: unknown; items?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const profileId = toInt(body?.profile_id);
  if (profileId == null || profileId < 1 || profileId > 6) {
    return json({ error: "profile_id must be between 1 and 6" }, 400);
  }

  const rawItems = Array.isArray(body?.items) ? body.items : null;
  if (!rawItems) return json({ error: "items must be an array" }, 400);
  if (rawItems.length > MAX_ITEMS) {
    return json({ error: `at most ${MAX_ITEMS} items per request` }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return json({ error: "Missing bearer token" }, 401);

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: "Invalid or expired session" }, 401);

  // A linked device acts as the account it is linked to. Every sync_* RPC resolves
  // the caller through get_sync_owner() -> sync_effective_owner(); reading the raw
  // auth.uid() here looked up the *device's* addons, which do not exist, so
  // enrichment silently returned nothing for a linked TV.
  const { data: ownerId, error: ownerError } = await admin.rpc("sync_effective_owner", {
    p_user_id: userData.user.id,
  });
  if (ownerError) return json({ error: "Could not resolve the account" }, 500);
  const userId = typeof ownerId === "string" && ownerId ? ownerId : userData.user.id;

  // The hub-level secret is for the operator; a key saved on the portal's
  // Services page lives in provider_credentials for one profile. The secret wins
  // when both exist, but the profile's key is what makes the Services field take
  // effect without asking an operator to set a function secret.
  let tmdbKey = HUB_TMDB_API_KEY;
  if (!tmdbKey) {
    const { data, error } = await admin
      .from("provider_credentials")
      .select("credential_json")
      .eq("user_id", userId)
      .eq("profile_id", profileId)
      .eq("provider", "tmdb")
      .maybeSingle();
    if (!error) {
      const raw = (data?.credential_json as Record<string, unknown> | null)?.api_key;
      tmdbKey = typeof raw === "string" ? raw.trim() : "";
    }
  }

  // Only addons this account configured for this profile may be fetched.
  const { data: addonRows, error: addonError } = await admin
    .from("addons")
    .select("url")
    .eq("user_id", userId)
    .eq("profile_id", profileId)
    .order("sort_order", { ascending: true });
  if (addonError) return json({ error: "Could not read addons" }, 500);

  const allowedAddons = new Set<string>();
  const allowedAddonList: string[] = [];
  for (const row of addonRows ?? []) {
    const base = normalizeAddonBase(row?.url as string);
    if (!base || allowedAddons.has(base)) continue;
    allowedAddons.add(base);
    allowedAddonList.push(base);
  }

  const items: { type: "movie" | "series"; id: string; addonBase: string | null }[] = [];
  for (const raw of rawItems) {
    const type = raw?.content_type;
    const id = typeof raw?.content_id === "string" ? raw.content_id.trim() : "";
    if ((type !== "movie" && type !== "series") || !validContentId(id)) continue;
    const addonBase = normalizeAddonBase(raw?.addon_base_url);
    items.push({
      type,
      id,
      addonBase: addonBase && allowedAddons.has(addonBase) ? addonBase : null,
    });
  }

  const errors: string[] = [];

  const results = await mapLimit(items, CONCURRENCY, async (item): Promise<[string, ItemResult]> => {
    const responseKey = `${item.type}:${item.id}`;
    // A movie enriched without a TMDB key cached `collection: null` for 30 days.
    // Namespace those rows so adding a key reads a fresh entry instead of being
    // shadowed by the keyless answer; the payload is public either way.
    const cacheKey = item.type === "series" && item.addonBase
      ? `${item.id}|${new URL(item.addonBase).host}`
      : item.type === "movie" && tmdbKey
        ? `${item.id}|tmdb`
        : item.id;

    const { data: cached } = await admin
      .from("content_meta_cache")
      .select("payload, fetched_at")
      .eq("content_type", item.type)
      .eq("content_key", cacheKey)
      .maybeSingle();

    const age = cached?.fetched_at ? Date.now() - new Date(cached.fetched_at).getTime() : Infinity;
    // A payload cached by an older build can be empty (`{collection:null}` for a
    // movie, written with a 30-day TTL). Treat that as a miss so the new
    // resolution replaces it instead of being shadowed until the TTL expires.
    if (
      cached?.payload &&
      hasDisplay(cached.payload as CachedPayload) &&
      age < (TTL_MS[item.type] ?? 0)
    ) {
      return [responseKey, cached.payload as CachedPayload];
    }

    let payload: CachedPayload | null = null;

    // A resume row carries no addon, so fall back to the account's own addons in
    // order. The allowlist check above is what keeps this from being an SSRF
    // proxy; an unknown addon still resolves to null and asks nobody.
    const candidates = item.addonBase
      ? [item.addonBase]
      : allowedAddonList.slice(0, MAX_ADDON_CANDIDATES);

    if (item.type === "series" && candidates.length === 0) {
      // No catalog addon at all: nothing to ask, and no point caching it.
      return [responseKey, { videos: [] }];
    }

    let meta: any = null;
    for (const base of candidates) {
      try {
        meta = await addonMeta(base, item.type, item.id);
      } catch (error) {
        // An explicit addon that fails is worth reporting; a fallback probe that
        // misses is the normal case (not every addon carries every title).
        if (item.addonBase) errors.push(`${item.id}: ${(error as Error).message}`);
        meta = null;
      }
      if (meta) break;
    }

    // The addons are unreachable or no longer carry this title: a stale answer
    // beats an empty row, as long as it actually carries something.
    if (!meta && cached?.payload && hasDisplay(cached.payload as CachedPayload)) {
      return [responseKey, cached.payload as CachedPayload];
    }

    if (item.type === "series") {
      payload = { ...displayMeta(meta), videos: normalizeVideos(meta) };
    } else {
      payload = {
        ...displayMeta(meta),
        collection: await resolveMovieCollection(item.id, tmdbKey),
      };
    }

    if (payload && hasDisplay(payload)) {
      const { error: writeError } = await admin
        .from("content_meta_cache")
        .upsert(
          {
            content_type: item.type,
            content_key: cacheKey,
            payload,
            fetched_at: new Date().toISOString(),
          },
          { onConflict: "content_type,content_key" },
        );
      if (writeError) errors.push(`${item.id}: cache write failed`);
    }

    return [responseKey, payload ?? {}];
  });

  const itemResults: Record<string, ItemResult> = {};
  for (const [key, value] of results) itemResults[key] = value;

  return json({
    ok: true,
    tmdb: Boolean(tmdbKey),
    items: itemResults,
    errors,
  });
});
