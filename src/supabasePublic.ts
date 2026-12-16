import { createClient } from "@supabase/supabase-js";
import { nativeFetch } from "./utils/nativeFetch";

// Public listing reads go through a Cloudflare Worker cache (cloudflare/listings-cache.js).
// If the Worker is down or answers with an error, the same request is repeated straight
// to Supabase, so the app keeps working either way.

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
const CACHE_BASE = "https://cache.garibazar.shop";

const cachedFetch: typeof fetch = async (input, init) => {
  try {
    const req = new Request(input as any, init);
    const u = new URL(req.url);
    if (req.method === "GET" && u.origin === new URL(SUPABASE_URL).origin && u.pathname === "/rest/v1/listings") {
      const res = await nativeFetch(CACHE_BASE + u.pathname + u.search, { method: "GET", headers: req.headers, signal: req.signal });
      if (res.ok) return res;
    }
  } catch (e) {
    if ((e as any)?.name === "AbortError") throw e;
  }
  return nativeFetch(input as any, init);
};

export const supabasePublic = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  global: { fetch: cachedFetch },
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
