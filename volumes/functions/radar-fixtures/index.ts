// supabase/functions/radar-fixtures/index.ts
//
// The Sports Centre data endpoint the clients already call. The hub did not
// implement it, so the Sports tab had no catalog search, fixtures, or TV
// listings. This is a small TheSportsDB proxy with a Postgres cache:
//
//   ?catalog=1                       curated league catalog (same list as the app)
//   ?league_country=&league_sport=   leagues in a country/sport
//   ?league_search=                  free-text league search
//   ?team_search=                    free-text club search
//   ?league_ids=a,b&team_ids=c&livescore_sports=Soccer
//                                    fixtures per followed league/team. The big US
//                                    leagues merge ESPN's full slate because the
//                                    TheSportsDB test key caps lists at 15 events
//                                    (one NHL game on a slate day).
//   ?tv_event_ids=1,2                broadcaster listings per event
//
// Public GET (verify_jwt = false): the clients call it signed out.
import "jsr:@supabase/functions-js@2.108.2/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { RADAR_CATALOG_JSON } from "./catalog.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SPORTSDB_KEY = (Deno.env.get("THESPORTSDB_API_KEY") ?? "").trim() || "123";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const SPORTSDB_BASE = `https://www.thesportsdb.com/api/v1/json/${SPORTSDB_KEY}`;
const FETCH_TIMEOUT_MS = 9_000;
const MAX_RESPONSE_BYTES = 3_000_000;
const CACHE_TTL_MS = {
  fixtures: 10 * 60 * 1000,
  leagues: 24 * 60 * 60 * 1000,
  search: 12 * 60 * 60 * 1000,
  tv: 12 * 60 * 60 * 1000,
};
const MAX_IDS = 24;

// TheSportsDB's test key truncates list endpoints to 15 events (one NHL game on a
// slate day). ESPN's public scoreboard has the full major-league schedule, so the
// four US leagues are merged from there; the TheSportsDB league id is kept so the
// client's follow list still matches.
const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports";
const ESPN_LEAGUES: Record<string, { path: string; league: string; sport: string }> = {
  "4380": { path: "hockey/nhl", league: "NHL", sport: "Ice Hockey" },
  "4391": { path: "football/nfl", league: "NFL", sport: "American Football" },
  "4387": { path: "basketball/nba", league: "NBA", sport: "Basketball" },
  "4424": { path: "baseball/mlb", league: "MLB", sport: "Baseball" },
  "4516": { path: "basketball/wnba", league: "WNBA", sport: "Basketball" },
};
const ESPN_WINDOW_DAYS = 6;

const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const catalog = JSON.parse(RADAR_CATALOG_JSON);

interface RadarLeague {
  id: string;
  name: string;
  sport: string | null;
  badge: string | null;
  banner: string | null;
  keywords: string[];
}

interface RadarTeam {
  id: string;
  name: string;
  sport: string | null;
  country: string | null;
  badge: string | null;
  leagueId: string | null;
  league: string | null;
  keywords: string[];
}

function text(value: unknown, max = 500): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function keywordsOf(...values: unknown[]): string[] {
  const words = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    for (const part of value.split(",")) {
      const cleaned = part.trim().toLowerCase();
      if (cleaned) words.add(cleaned.slice(0, 80));
    }
  }
  return [...words].slice(0, 24);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

async function sportsDb(path: string, params: Record<string, string> = {}): Promise<any> {
  const url = new URL(`${SPORTSDB_BASE}/${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  const response = await fetch(url.toString(), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const body = await response.text();
  if (body.length > MAX_RESPONSE_BYTES) throw new Error("TheSportsDB response too large");
  if (!response.ok) throw new Error(`TheSportsDB HTTP ${response.status}`);
  const parsed = JSON.parse(body);
  if (typeof parsed === "string") throw new Error(String(parsed).slice(0, 200));
  return parsed;
}

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T | null> {
  const { data } = await admin
    .from("radar_fixtures_cache")
    .select("payload, fetched_at")
    .eq("cache_key", key)
    .maybeSingle();
  const age = data?.fetched_at ? Date.now() - new Date(data.fetched_at).getTime() : Infinity;
  if (data?.payload && age < ttlMs) return data.payload as T;
  try {
    const payload = await load();
    const { error } = await admin.from("radar_fixtures_cache").upsert(
      {
        cache_key: key,
        payload,
        fetched_at: new Date().toISOString(),
      },
      { onConflict: "cache_key" },
    );
    if (error) console.error("cache write failed", key, error.message);
    return payload;
  } catch (error) {
    console.error("upstream failed", key, (error as Error).message);
    // A stale value beats a blank Sports tab.
    return (data?.payload as T) ?? null;
  }
}

function leagueFromDb(raw: any): RadarLeague | null {
  const id = text(raw?.idLeague ?? raw?.id);
  const name = text(raw?.strLeague ?? raw?.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    sport: text(raw?.strSport ?? raw?.sport, 60),
    badge: text(raw?.strBadge ?? raw?.strLeagueBadge ?? raw?.badge, 300),
    banner: text(raw?.strBanner ?? raw?.banner, 300),
    keywords: keywordsOf(name, raw?.strLeagueAlternate, raw?.strLeagueShort),
  };
}

function teamFromDb(raw: any): RadarTeam | null {
  const id = text(raw?.idTeam ?? raw?.id);
  const name = text(raw?.strTeam ?? raw?.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    sport: text(raw?.strSport, 60),
    country: text(raw?.strCountry, 80),
    badge: text(raw?.strTeamBadge ?? raw?.strBadge ?? raw?.badge, 300),
    leagueId: text(raw?.idLeague),
    league: text(raw?.strLeague, 120),
    keywords: keywordsOf(name, raw?.strTeamShort, raw?.strTeamAlternate),
  };
}

function fixtureFromDb(raw: any): any | null {
  const id = text(raw?.idEvent);
  if (!id) return null;
  const timestamp =
    text(raw?.strTimestamp) ??
    (text(raw?.dateEvent) && text(raw?.strTime) ? `${raw.dateEvent}T${raw.strTime}` : text(raw?.dateEvent));
  return {
    id,
    leagueId: text(raw?.idLeague),
    league: text(raw?.strLeague, 120),
    sport: text(raw?.strSport, 60),
    home: text(raw?.strHomeTeam, 120),
    away: text(raw?.strAwayTeam, 120),
    homeId: text(raw?.idHomeTeam),
    awayId: text(raw?.idAwayTeam),
    event: text(raw?.strEvent, 200),
    homeBadge: text(raw?.strHomeTeamBadge, 300),
    awayBadge: text(raw?.strAwayTeamBadge, 300),
    leagueBadge: text(raw?.strLeagueBadge, 300),
    ts: timestamp,
    round: raw?.intRound != null ? String(raw.intRound) : null,
    venue: text(raw?.strVenue, 160),
    status: text(raw?.strStatus, 40),
    postponed: text(raw?.strPostponed, 10),
    homeScore: raw?.intHomeScore != null ? String(raw.intHomeScore) : null,
    awayScore: raw?.intAwayScore != null ? String(raw.intAwayScore) : null,
    banner: text(raw?.strBanner, 300),
    thumb: text(raw?.strThumb, 300),
    country: text(raw?.strCountry, 80),
  };
}

function dedupeFixtures(lists: any[][], limit = 30): any[] {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const list of lists) {
    for (const raw of list ?? []) {
      const fixture = fixtureFromDb(raw);
      if (!fixture || seen.has(fixture.id)) continue;
      seen.add(fixture.id);
      out.push(fixture);
      if (out.length >= limit) return out;
    }
  }
  return out;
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

function idList(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => /^[A-Za-z0-9_-]{1,40}$/.test(part))
    .slice(0, MAX_IDS);
}

function espnDates(): string[] {
  const dates: string[] = [];
  const now = new Date();
  for (let offset = 0; offset <= ESPN_WINDOW_DAYS; offset += 1) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
    dates.push(
      `${day.getUTCFullYear()}${String(day.getUTCMonth() + 1).padStart(2, "0")}${String(day.getUTCDate()).padStart(2, "0")}`,
    );
  }
  return dates;
}

function espnFixture(event: any, leagueId: string, meta: { league: string; sport: string }): any | null {
  const competition = event?.competitions?.[0];
  const competitors: any[] = competition?.competitors ?? [];
  const home = competitors.find((team) => team?.homeAway === "home");
  const away = competitors.find((team) => team?.homeAway === "away");
  if (!home?.team || !away?.team) return null;
  const state = event?.status?.type?.state;
  const score = (team: any) => (state && state !== "pre" && team?.score != null ? String(team.score) : null);
  return {
    id: `espn:${event.id}`,
    leagueId,
    league: meta.league,
    sport: meta.sport,
    home: text(home.team.displayName, 120),
    away: text(away.team.displayName, 120),
    homeId: text(home.team.id),
    awayId: text(away.team.id),
    event: text(event?.name, 200),
    homeBadge: text(home.team.logo, 300),
    awayBadge: text(away.team.logo, 300),
    leagueBadge: null,
    ts: text(event?.date),
    round: null,
    venue: text(competition?.venue?.fullName, 160),
    status: text(event?.status?.type?.description, 40),
    postponed: event?.status?.type?.name === "STATUS_POSTPONED" ? "yes" : "no",
    homeScore: score(home),
    awayScore: score(away),
    banner: null,
    thumb: null,
    country: null,
  };
}

async function espnDay(path: string, date: string): Promise<any[]> {
  const payload = await cached(`espn:${path}:${date}`, CACHE_TTL_MS.fixtures, async () => {
    const response = await fetch(`${ESPN_BASE}/${path}/scoreboard?dates=${date}`, {
      // ESPN 403s the Deno user agent; a browser UA is allowed.
      headers: {
        accept: "application/json",
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const body = await response.text();
    if (body.length > MAX_RESPONSE_BYTES) throw new Error("ESPN response too large");
    if (!response.ok) throw new Error(`ESPN HTTP ${response.status}`);
    return JSON.parse(body);
  });
  return Array.isArray(payload?.events) ? payload.events : [];
}

/** A club's schedule from ESPN, for the leagues ESPN covers. */
async function espnLeagueFixtures(leagueId: string): Promise<any[]> {
  const meta = ESPN_LEAGUES[leagueId];
  if (!meta) return [];
  const days = espnDates();
  const dayEvents = await mapLimit(days, 3, (date) => espnDay(meta.path, date));
  const fixtures = dayEvents
    .flat()
    .map((event) => espnFixture(event, leagueId, meta))
    .filter(Boolean);
  return fixtures as any[];
}

/** Prefer the richer source, but never list the same match twice. */
function mergeFixtures(primary: any[], secondary: any[]): any[] {
  const key = (fixture: any) =>
    [
      String(fixture?.ts ?? "").slice(0, 10),
      ...[fixture?.home ?? "", fixture?.away ?? ""].map((name) => String(name).toLowerCase()).sort(),
    ].join("|");
  const seen = new Set<string>();
  const merged: any[] = [];
  for (const fixture of [...primary, ...secondary]) {
    const id = key(fixture);
    if (!fixture || seen.has(id)) continue;
    seen.add(id);
    merged.push(fixture);
  }
  return merged.sort((a, b) => String(a.ts ?? "").localeCompare(String(b.ts ?? "")));
}

async function leagueFixtures(leagueId: string): Promise<any[]> {
  const next = await cached(`league:next:${leagueId}`, CACHE_TTL_MS.fixtures, () =>
    sportsDb("eventsnextleague.php", { id: leagueId }),
  );
  const past = await cached(`league:past:${leagueId}`, CACHE_TTL_MS.fixtures, () =>
    sportsDb("eventspastleague.php", { id: leagueId }),
  );
  const sportsDbFixtures = dedupeFixtures([next?.events ?? [], past?.events ?? []], 60);
  if (!ESPN_LEAGUES[leagueId]) return sportsDbFixtures;
  const espn = await espnLeagueFixtures(leagueId);
  return mergeFixtures(espn, sportsDbFixtures).slice(0, 60);
}

async function teamSchedule(teamId: string): Promise<any[]> {
  const next = await cached(`team:next:${teamId}`, CACHE_TTL_MS.fixtures, () =>
    sportsDb("eventsnext.php", { id: teamId }),
  );
  const past = await cached(`team:last:${teamId}`, CACHE_TTL_MS.fixtures, () =>
    sportsDb("eventslast.php", { id: teamId }),
  );
  return dedupeFixtures([next?.events ?? [], past?.events ?? []]);
}

async function tvStations(eventId: string): Promise<Array<{ country: string | null; channel: string | null }>> {
  const payload = await cached(`tv:${eventId}`, CACHE_TTL_MS.tv, () =>
    sportsDb("lookuptv.php", { id: eventId }),
  );
  const rows = Array.isArray(payload?.tvevent)
    ? payload.tvevent
    : payload?.tvevent
      ? [payload.tvevent]
      : [];
  return rows
    .map((row: any) => ({ country: text(row?.strCountry, 80), channel: text(row?.strChannel, 120) }))
    .filter((row: any) => row.channel);
}

async function leagueSearch(query: string): Promise<RadarLeague[]> {
  if (!query) return [];
  const all = await cached("leagues:all", CACHE_TTL_MS.leagues, () => sportsDb("all_leagues.php"));
  const needle = query.toLowerCase();
  return (all?.leagues ?? [])
    .filter((raw: any) => String(raw?.strLeague ?? "").toLowerCase().includes(needle))
    .map(leagueFromDb)
    .filter(Boolean)
    .slice(0, 50) as RadarLeague[];
}

async function leaguesByCountry(country: string, sport: string): Promise<RadarLeague[]> {
  const payload = await cached(
    `leagues:country:${country.toLowerCase()}:${sport.toLowerCase()}`,
    CACHE_TTL_MS.search,
    () => sportsDb("search_all_leagues.php", { c: country, s: sport }),
  );
  return (payload?.countries ?? []).map(leagueFromDb).filter(Boolean).slice(0, 80) as RadarLeague[];
}

async function teamSearch(query: string): Promise<RadarTeam[]> {
  if (!query) return [];
  const payload = await cached(`teams:search:${query.toLowerCase()}`, CACHE_TTL_MS.search, () =>
    sportsDb("searchteams.php", { t: query }),
  );
  return (payload?.teams ?? []).map(teamFromDb).filter(Boolean).slice(0, 50) as RadarTeam[];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const url = new URL(req.url);
  const q = url.searchParams;

  if (q.get("catalog") === "1") {
    return json({ version: 1, payload: catalog, updatedAt: null });
  }

  const leagueSearchText = text(q.get("league_search"), 120) ?? "";
  const country = text(q.get("league_country"), 80) ?? "";
  const sport = text(q.get("league_sport"), 60) ?? "";
  const teamSearchText = text(q.get("team_search"), 120) ?? "";
  const leagueIds = idList(q.get("league_ids"));
  const teamIds = idList(q.get("team_ids"));
  const tvEventIds = idList(q.get("tv_event_ids"));

  if (leagueSearchText || (country && !leagueIds.length)) {
    const leagues = leagueSearchText
      ? await leagueSearch(leagueSearchText)
      : await leaguesByCountry(country, sport);
    return json({ leagues });
  }

  if (teamSearchText && !leagueIds.length && !teamIds.length) {
    return json({ teams: await teamSearch(teamSearchText) });
  }

  if (tvEventIds.length && !leagueIds.length && !teamIds.length) {
    const tvEntries = await mapLimit(tvEventIds, 4, async (eventId) => {
      const stations = await tvStations(eventId);
      return [eventId, stations] as const;
    });
    const tv: Record<string, unknown> = {};
    for (const [eventId, stations] of tvEntries) tv[eventId] = stations;
    return json({ fixtures: {}, livescore: {}, teamFixtures: {}, tv, fetchedAt: new Date().toISOString() });
  }

  if (leagueIds.length || teamIds.length) {
    const leagueEntries = await mapLimit(leagueIds, 4, async (leagueId) => {
      const fixtures = await leagueFixtures(leagueId);
      return [leagueId, fixtures] as const;
    });
    const teamEntries = await mapLimit(teamIds, 4, async (teamId) => {
      const fixtures = await teamSchedule(teamId);
      return [teamId, fixtures] as const;
    });
    const fixtureMap: Record<string, unknown> = {};
    for (const [leagueId, list] of leagueEntries) fixtureMap[leagueId] = list;
    const teamFixtureMap: Record<string, unknown> = {};
    for (const [teamId, list] of teamEntries) teamFixtureMap[teamId] = list;
    return json({
      fixtures: fixtureMap,
      // The free TheSportsDB plan rate-limits livescore (HTTP 429); clients treat
      // an empty map as "use the fixture timestamps" and keep working.
      livescore: {},
      teamFixtures: teamFixtureMap,
      tv: {},
      fetchedAt: new Date().toISOString(),
    });
  }

  return json({ error: "missing query" }, 400);
});
