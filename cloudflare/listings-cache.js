// GariBazar listings cache -- Cloudflare Worker (deployed as gb-listings-cache, domain cache.garibazar.shop)
//
// Why: every app open reads the public listings from Supabase, and each of those
// reads counts as Supabase "egress" (free plan: 5 GB). This Worker sits in front
// of ONE public read endpoint and keeps the answer at Cloudflare's edge for TTL
// seconds, so many people asking for the same page cost Supabase one request.
//
// Rules:
//  - Only GET /rest/v1/listings is served. Everything else is 404 (not an open proxy).
//  - The user's login token is never forwarded; the request always goes as the public
//    (anon) role. listings are public-read anyway (RLS policy listings_select_all).
//  - Cache key = full URL (filters, cursor, limit all included). The Accept header does
//    not matter: lists are always fetched as JSON; only single-object requests
//    (pgrst.object) skip the cache.
//  - Uses the Cache API (caches.default). Notes learned the hard way:
//      * needs a CUSTOM DOMAIN on the zone (does nothing on *.workers.dev);
//      * the cache is PER DATA CENTER (a phone can switch between e.g. DAC and CGP,
//        each has its own copy), so a first request in a new data center is a MISS;
//      * fetch(..., {cf:{cacheEverything}}) does NOT work here: Supabase is another
//        Cloudflare zone, the subrequest comes back DYNAMIC.
//  - Debug headers: x-gb-cache (HIT/MISS), x-gb-colo, x-gb-put (stored / error).

const ORIGIN = "https://opppnxkrnhyzjzbbiity.supabase.co";
const TTL = 30; // seconds a page stays fresh at the edge

// Public (anon) key of the project. It is already inside the app, not a secret.
// Can be overridden with a Worker variable named SUPABASE_KEY.
const ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9wcHBueGtybmh5emp6YmJpaXR5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgzNjkzNzAsImV4cCI6MjEwMzk0NTM3MH0.EMrADGPkStAo7uIXuisb3sAkUOK6wYwN4Ceqw_SbhXg";

function corsHeaders(request) {
  const h = new Headers();
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  h.set("Access-Control-Allow-Headers", request.headers.get("Access-Control-Request-Headers") || "*");
  h.set("Access-Control-Expose-Headers", "content-range, x-gb-cache, x-gb-put, x-gb-colo");
  h.set("Access-Control-Max-Age", "86400");
  return h;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/rest/v1/listings") {
      return new Response("not found", { status: 404, headers: corsHeaders(request) });
    }

    const accept = request.headers.get("Accept") || "";
    const cacheable = !accept.includes("pgrst.object");
    const upAccept = cacheable ? "application/json" : accept;

    const target = ORIGIN + url.pathname + url.search;
    const cache = caches.default;
    const cacheKey = new Request(url.toString());
    const colo = (request.cf && request.cf.colo) || "?";

    if (cacheable) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const h = corsHeaders(request);
        h.set("Content-Type", hit.headers.get("Content-Type") || "application/json");
        h.set("Cache-Control", "no-store"); // the phone must not keep its own copy
        h.set("X-GB-Cache", "HIT");
        h.set("X-GB-Colo", colo);
        return new Response(hit.body, { status: 200, headers: h });
      }
    }

    const key = env.SUPABASE_KEY || ANON_KEY;
    const up = await fetch(target, {
      headers: { apikey: key, Authorization: "Bearer " + key, Accept: upAccept },
    });

    const h = corsHeaders(request);
    h.set("Content-Type", up.headers.get("Content-Type") || "application/json");
    const range = up.headers.get("Content-Range");
    if (range) h.set("Content-Range", range);
    h.set("X-GB-Cache", "MISS");
    h.set("X-GB-Colo", colo);
    h.set("Cache-Control", "no-store");

    if (up.status === 200 && cacheable) {
      const body = await up.arrayBuffer();
      const toStore = new Response(body, {
        status: 200,
        headers: {
          "Content-Type": h.get("Content-Type"),
          "Cache-Control": "public, max-age=" + TTL + ", s-maxage=" + TTL,
        },
      });
      try {
        await cache.put(cacheKey, toStore);
        const check = await cache.match(cacheKey);
        h.set("X-GB-Put", check ? "stored" : "put-ok-but-not-found");
      } catch (e) {
        h.set("X-GB-Put", "err:" + String((e && e.message) || e).slice(0, 80));
      }
      return new Response(body, { status: 200, headers: h });
    }

    return new Response(up.body, { status: up.status, headers: h });
  },
};
