import { supabase } from "../supabase";
import { PartListing } from "../types";

// ---------------------------------------------------------------------------
// Phase 1 of the Firebase -> Supabase migration: the LISTINGS READ path only
// (homepage browse, "Load More", the boosted-ad banner). Nothing here writes
// yet -- creating/editing/deleting a listing, and view/click/save tracking,
// still go through Firestore/api/track-event.ts for now. This keeps the
// first cut small and independently testable: if something's wrong here,
// only the browse experience is affected, not listing creation, chat,
// payments, or auth.
//
// listings table columns are snake_case (Postgres convention); PartListing
// (src/types.ts) is camelCase and used by every existing component
// (ListingCard, ListingDetailModal, AdminPanel, etc.) -- mapRowToListing is
// the only place that needs to know about that difference, so nothing
// downstream of this file has to change in this phase.
// ---------------------------------------------------------------------------

const INITIAL_FETCH_LIMIT = 20;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
// Firestore-era auto-generated doc IDs are alphanumeric base62-ish strings.
// Anything outside this charset is never a real legacy id.
const SAFE_LEGACY_ID = /^[A-Za-z0-9_-]{1,64}$/;

function mapRowToListing(row: any): PartListing {
  const images: string[] = Array.isArray(row.images) ? row.images : [];
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    subCategory: row.sub_category ?? undefined,
    type: row.type ?? undefined,
    brand: row.brand ?? undefined,
    model: row.model,
    price: Number(row.price),
    description: row.description,
    sellerName: row.seller_name,
    image: images[0] || "",
    images,
    isVideo: row.is_video ?? undefined,
    hasVideo: row.has_video ?? undefined,
    videoUrl: row.video_url ?? undefined,
    isAd: !!row.is_ad,
    adTier: row.ad_tier || "none",
    createdAt: row.created_at,
    views: row.views ?? 0,
    commentCount: row.comment_count ?? 0,
    shopInfo: row.shop_info ?? undefined,
    clicks: row.clicks ?? 0,
    location: row.location,
    sellerId: row.seller_id,
    isSold: row.is_sold ?? undefined,
    reportCount: row.report_count ?? undefined,
    reportedBy: Array.isArray(row.reported_by) ? row.reported_by : undefined,
    adExpiresAt: row.ad_expires_at ?? undefined,
    expiresAt: row.expires_at ?? undefined,
    adImpressions: row.ad_impressions ?? 0,
    sellerRating: row.seller_rating != null ? Number(row.seller_rating) : undefined,
    sellerReviewCount: row.seller_review_count ?? undefined,
    dailyStats: row.daily_stats ?? undefined,
  } as PartListing;
}

export interface ListingsPage {
  listings: PartListing[];
  /** Cursor to pass as `before` on the next call; null once exhausted. */
  nextCursor: string | null;
  /** True if this page came back full (there may be more after it). */
  hasMore: boolean;
}

export interface CategoryFilters {
  /** "vehicles" | "spare_parts" | "all" (or undefined/omitted = no filter) */
  category?: string;
  /** e.g. "car" | "bike" | "truck" | "excavator" | "other_heavy_equipment" | "all" */
  subCategory?: string;
  /** brand name, "all", or "__other" (brand not known) */
  brand?: string;
}

// 🔧 (2026-09-26) Applies the category/sub-category filter AT THE DATABASE,
// not after fetching. Before this, the homepage always pulled the newest 20
// listings of ANY type and filtered client-side -- for a minority
// sub-category like "excavator" (72 out of hundreds of listings, but every
// single one older than the last ~150 posts), that meant "Load More" had to
// scan hundreds of irrelevant newer car listings before finding even one
// match, so a filter like "Heavy Equip." looked almost empty even though
// plenty of matching listings genuinely existed. Now the query itself only
// asks Postgres for rows that already match, so the very first page is full
// of real results regardless of how old or rare that category is.
function applyCategoryFilters(query: any, filters?: CategoryFilters) {
  query = query.neq("category", "online_shop");
  query = query.not("is_sold", "is", true);
  if (!filters) return query;
  if (filters.category === "vehicles") {
    query = query.eq("category", "vehicles");
  } else if (filters.category === "spare_parts") {
    query = query.neq("category", "vehicles");
  }
  if (filters.subCategory && filters.subCategory !== "all") {
    if (filters.subCategory === "other_heavy_equipment") {
      // "Heavy Equip." is meant to surface every kind of heavy machinery at
      // once, not just whatever didn't fit a more specific sub-category.
      query = query.in("sub_category", ["other_heavy_equipment", "excavator", "crane", "bulldozer", "forklift"]);
    } else {
      const groups: Record<string, string[]> = { car: ["car", "microbus"], truck: ["truck", "bus"] };
      const g = groups[filters.subCategory];
      query = g ? query.in("sub_category", g) : query.eq("sub_category", filters.subCategory);
    }
  }
  if (filters.brand && filters.brand !== "all") {
    query =
      filters.brand === "__other"
        ? query.or("brand.is.null,brand.eq.")
        : query.eq("brand", filters.brand);
  }
  return query;
}

export async function fetchInitialListings(limit = INITIAL_FETCH_LIMIT, filters?: CategoryFilters): Promise<ListingsPage> {
  fairBag = null; // রিফ্রেশ/ফিল্টার বদলালে নতুন করে ঘোটানো হবে
  let query = supabase
    .from("listings")
    .select("*")
    .eq("is_deleted", false);
  query = applyCategoryFilters(query, filters);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);

  if (error) throw error;
  const rows = data || [];
  const listings = rows.map(mapRowToListing);
  return {
    listings,
    nextCursor: rows.length > 0 ? rows[rows.length - 1].created_at : null,
    hasMore: rows.length === limit,
  };
}

export async function fetchMoreListings(beforeCreatedAt: string, limit = 20, filters?: CategoryFilters): Promise<ListingsPage> {
  let query = supabase
    .from("listings")
    .select("*")
    .eq("is_deleted", false)
    .lt("created_at", beforeCreatedAt);
  query = applyCategoryFilters(query, filters);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);

  if (error) throw error;
  const rows = data || [];
  const listings = rows.map(mapRowToListing);
  return {
    listings,
    nextCursor: rows.length > 0 ? rows[rows.length - 1].created_at : beforeCreatedAt,
    hasMore: rows.length === limit,
  };
}

// ⚖️ "আরো দেখুন" ন্যায্য ফিড (shuffle bag): প্রথম পাতার পর বাকি সব পোস্টের আইডি একবার ঘুটিয়ে নেওয়া হয়,
// তারপর প্রতি চাপে পরের limit-টা আনা হয়। তালিকা শেষ না হওয়া পর্যন্ত কোনো পোস্ট দ্বিতীয়বার আসে না,
// আর কোনো পোস্ট বাদও পড়ে না, তাই সব পোস্ট সমান সুযোগ পায়। নতুন-পুরনো স্বাভাবিকভাবেই মিশে যায়।
let fairBag: { key: string; ids: string[]; pos: number } | null = null;

async function loadFairIds(filters?: CategoryFilters): Promise<string[]> {
  const all: string[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    let q: any = supabase.from("listings").select("id").eq("is_deleted", false);
    q = applyCategoryFilters(q, filters);
    const { data, error } = await q.order("created_at", { ascending: false }).range(from, from + 999);
    if (error) throw error;
    const rows = data || [];
    rows.forEach((r: any) => all.push(String(r.id)));
    if (rows.length < 1000) break;
  }
  return all;
}

export async function fetchMoreListingsFair(beforeCreatedAt: string, limit = 20, filters?: CategoryFilters): Promise<ListingsPage> {
  const key = JSON.stringify(filters || {});
  if (!fairBag || fairBag.key !== key) {
    const ids = (await loadFairIds(filters)).slice(INITIAL_FETCH_LIMIT); // প্রথম পাতার (সবচেয়ে নতুন) পোস্ট আগেই দেখানো হয়েছে
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = ids[i];
      ids[i] = ids[j];
      ids[j] = t;
    }
    fairBag = { key, ids, pos: 0 };
  }
  const bag = fairBag;
  const chunk = bag.ids.slice(bag.pos, bag.pos + limit);
  bag.pos += chunk.length;
  let listings: PartListing[] = [];
  if (chunk.length > 0) {
    const { data, error } = await supabase.from("listings").select("*").eq("is_deleted", false).in("id", chunk);
    if (error) {
      bag.pos -= chunk.length;
      throw error;
    }
    const byId = new Map((data || []).map((r: any) => [String(r.id), mapRowToListing(r)] as [string, PartListing]));
    listings = chunk.map((id) => byId.get(id)).filter((x): x is PartListing => !!x);
  }
  return { listings, nextCursor: beforeCreatedAt, hasMore: bag.pos < bag.ids.length };
}

// 🔀 "আরো দেখুন" মিশ্র ফিড (পুরনো, এখন ব্যবহার হয় না): মোট limit-টা পোস্ট (আগের মতোই ২০), অর্ধেক ক্রম ধরে পরের পুরনো পোস্ট,
// বাকি অর্ধেক পুরনো অংশের এলোমেলো জায়গা থেকে। ডাটাবেস থেকে পড়া পোস্টের সংখ্যা বাড়ে না।
// আগে দেখানো পোস্ট আবার এলে App.tsx-এর merge সেটা বাদ দেয়।
export async function fetchMoreListingsMixed(beforeCreatedAt: string, limit = 20, filters?: CategoryFilters): Promise<ListingsPage> {
  const half = Math.max(1, Math.floor(limit / 2));
  const seq = await fetchMoreListings(beforeCreatedAt, half, filters);
  let extra: PartListing[] = [];
  if (seq.hasMore) {
    try {
      let cq: any = supabase
        .from("listings")
        .select("id", { count: "exact", head: true })
        .eq("is_deleted", false)
        .lt("created_at", beforeCreatedAt);
      cq = applyCategoryFilters(cq, filters);
      const { count } = await cq;
      const total = Number(count) || 0;
      if (total >= half * 2) {
        const offset = half + Math.floor(Math.random() * (total - half * 2 + 1));
        let rq: any = supabase
          .from("listings")
          .select("*")
          .eq("is_deleted", false)
          .lt("created_at", beforeCreatedAt);
        rq = applyCategoryFilters(rq, filters);
        const { data } = await rq.order("created_at", { ascending: false }).range(offset, offset + half - 1);
        extra = (data || []).map(mapRowToListing);
      }
    } catch (_) {
      // এলোমেলো অংশ না এলেও ক্রমের অংশ ঠিকই দেখানো হবে
    }
  }
  return { listings: [...seq.listings, ...extra], nextCursor: seq.nextCursor, hasMore: seq.hasMore };
}

// 🔧 (2026-09-28) The caller used to pass 20, which silently capped the
// boosted-ad pool at 20 -- with fair rotation (src/utils/adRotation.ts)
// every boosted ad must be able to take its turn, so the pool has to hold
// ALL of them. Callers can still ask for fewer, but never less than this
// floor.
const AD_POOL_MIN_LIMIT = 300;

// 🎬 "গাড়ির ভিডিও দেখুন" ফিডের জন্য: ডাটাবেস থেকে সরাসরি ভিডিওওয়ালা পোস্ট (নতুন থেকে পুরনো)।
// আগে ফিড শুধু হোমপেজে লোড হওয়া ২০টা পোস্টের মধ্য থেকে ভিডিও খুঁজত, তাই নতুন পোস্ট এলে পুরনো ভিডিও হারিয়ে যেত।
export async function fetchVideoListings(limit = 60): Promise<PartListing[]> {
  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .eq("is_deleted", false)
    .eq("has_video", true)
    .not("video_url", "is", null)
    .neq("video_url", "")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data || []).map(mapRowToListing).filter((l) => !l.isSold);
}

export async function fetchAdListings(limit = 20): Promise<PartListing[]> {
  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .eq("is_deleted", false)
    .eq("is_ad", true)
    .order("created_at", { ascending: false })
    .limit(Math.max(limit, AD_POOL_MIN_LIMIT));

  if (error) throw error;
  return (data || []).map(mapRowToListing);
}

// 🔧 (2026-09-24) Added: App.tsx's "My Own Listings" (Dashboard, My Shop,
// the lottery's list of eligible posts) was still querying Firestore's
// `listings` collection by sellerId. Every listing created after the
// Supabase migration lives only in Postgres now (see AddPartForm.tsx), so
// that Firestore query always came back empty for any post made since the
// migration -- Dashboard/My Shop showed "0 posts" even right after a
// successful post, even though the listing was live on the homepage (which
// *does* read from Supabase). This fetches a seller's own listings from the
// same table the rest of the app already reads from.
export async function fetchMyListings(sellerId: string, limit = 100): Promise<PartListing[]> {
  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .eq("seller_id", sellerId)
    .eq("is_deleted", false)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data || []).map(mapRowToListing);
}

// 🔧 (2026-09-26) Added for AdminPanel.tsx's "Manage Listings" tab, which
// was still querying Firestore (collection(db,"listings")) and so always
// came back empty for anything posted since the Supabase migration. Same
// mapping as everything else in this file, just without a seller filter and
// with a larger default limit (the admin panel manages the whole
// marketplace, not one seller's posts).
export async function fetchAdminListings(limit = 300): Promise<PartListing[]> {
  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .eq("is_deleted", false)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data || []).map(mapRowToListing);
}

// 🔧 (2026-09-27) Added for App.tsx's shared-link direct-open path
// (?listing=<id>), which was still doing a Firestore getDoc() -- listings
// live in Supabase now, so that always found nothing for a listing created
// since the migration. Same dual id/legacy_firestore_id lookup pattern
// used server-side (api/share-listing.ts, api/get-seller-contact.ts,
// api/draw.ts), since an older shared link may carry a pre-migration id.
//
// 🔧 (2026-10-01 security audit) `id` is interpolated straight into a
// PostgREST .or() filter string below -- supabase-js does not escape raw
// .or() strings, so a crafted comma could previously append an unintended
// extra OR condition. RLS still only ever allows public listing fields to
// be read either way, so this was never a private-data exposure, but
// validating the id's shape here closes the injection vector directly
// instead of relying on that being coincidentally harmless.
export async function fetchListingById(id: string): Promise<PartListing | null> {
  const isUuid = UUID_RE.test(id);
  if (!isUuid && !SAFE_LEGACY_ID.test(id)) return null;
  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .or(isUuid ? `legacy_firestore_id.eq.${id},id.eq.${id}` : `legacy_firestore_id.eq.${id}`)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return mapRowToListing(data);
}

export async function fetchShopProducts(subCategory?: string, limit = 60): Promise<PartListing[]> {
  let q: any = supabase.from("listings").select("*").eq("is_deleted", false).eq("category", "online_shop").or("is_sold.is.null,is_sold.eq.false");
  if (subCategory && subCategory !== "all") q = q.eq("sub_category", subCategory);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return (data || []).map(mapRowToListing);
}

export async function fetchSoldListings(beforeCreatedAt?: string, limit = 40): Promise<PartListing[]> {
  let q: any = supabase.from("listings").select("*").eq("is_deleted", false).eq("is_sold", true).neq("category", "online_shop");
  if (beforeCreatedAt) q = q.lt("created_at", beforeCreatedAt);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return (data || []).map(mapRowToListing);
}
