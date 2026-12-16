import { createClient } from "@supabase/supabase-js";

const SITE_URL = "https://garibazar.shop";

function escapeXml(str: string) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// 🔧 (2026-11-12) আগে এটা আলাদা Vercel ফাংশন (api/sitemap.ts) ছিল। Vercel Hobby প্ল্যানে
// ১২টার বেশি ফাংশন হয় না, তাই এটা এখন api/share-listing.ts এর একটা মোড (?mode=sitemap)।
// ঠিকানা একই আছে: /sitemap.xml (vercel.json এ রিরাইট করা) -- গুগলের কাছে কিছুই বদলায়নি।
//
// 🔧 (2026-09-26) Migrated off Firestore -- listings have lived in Supabase's
// `listings` table since the migration (see src/utils/listingsApi.ts), so
// the old db.collection("listings") query here always came back empty for
// anything posted after that point: every new listing has been silently
// missing from sitemap.xml since then, so Google was never seeing them.
// Now reads the same table the rest of the app already reads from.
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// 🔧 (2026-11-13) Supabase একবারে সর্বোচ্চ ১০০০ সারি ফেরত দেয় (.limit(5000) দিলেও), তাই ১০০০-এর
// পরের লিস্টিংগুলো সাইটম্যাপে আসছিল না। এখন ১০০০ করে পাতা ধরে সর্বোচ্চ ৫০০০ পর্যন্ত আনা হয়।
const PAGE_SIZE = 1000;
const MAX_LISTINGS = 5000;

// Builds a fresh sitemap.xml on every request (cached at the edge for an hour)
// so newly posted listings show up for Google without a manual redeploy.
export async function sitemapHandler(req: any, res: any) {
  const staticUrls = [
    { loc: `${SITE_URL}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${SITE_URL}/privacy-policy`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/terms`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/about`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/guides`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/guides/used-car-checklist`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/guides/car-battery-guide`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/guides/fake-motorcycle-parts`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/guides/engine-oil-guide`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/guides/tyre-buying-guide`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/contact`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/faq`, changefreq: "monthly", priority: "0.6" },
    { loc: `${SITE_URL}/data-deletion`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/browse`, changefreq: "daily", priority: "0.7" },
  ];

  let listingUrls: { loc: string; changefreq: string; priority: string; lastmod?: string }[] = [];

  try {
    if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
      const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      // is_sold can be null on older rows (never explicitly set) as well as
      // false -- .eq("is_sold", false) alone would silently exclude every
      // null row too (SQL: NULL = false is NULL, not true), so match both.
      const rows: any[] = [];
      for (let from = 0; from < MAX_LISTINGS; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from("listings")
          .select("id, created_at, price, images")
          .eq("is_deleted", false)
          .or("is_sold.is.null,is_sold.eq.false")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < PAGE_SIZE) break;
      }

      // 🔎 (2026-12-16) শুধু দাম আছে + ২টা বা বেশি ছবি আছে এমন পোস্ট সাইটম্যাপে (গুগল যেন ভালো পেজে মনোযোগ দেয়)। ভালো পোস্ট ১০০টার কম হলে নিরাপত্তার জন্য সব পোস্টই থাকবে।
      const good = rows.filter((r: any) => Number(r.price) > 0 && Array.isArray(r.images) && r.images.length >= 2);
      const picked = good.length >= 100 ? good : rows;
      listingUrls = picked.map((row: any) => {
        let lastmod: string | undefined;
        try {
          if (row.created_at) lastmod = new Date(row.created_at).toISOString().slice(0, 10);
        } catch {
          // ignore
        }
        return {
          loc: `${SITE_URL}/l/${row.id}`,
          changefreq: "weekly",
          priority: "0.8",
          lastmod,
        };
      });
    } else {
      console.error("[sitemap] Missing Supabase env vars -- serving static URLs only.");
    }
  } catch (e) {
    console.error("sitemap generation error:", e);
    // Fall through and still serve the static URLs so the sitemap never 500s.
  }

  const allUrls = [...staticUrls, ...listingUrls];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allUrls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${(u as any).lastmod ? `\n    <lastmod>${(u as any).lastmod}</lastmod>` : ""}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>`;

  res.setHeader("Content-Type", "application/xml");
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(xml);
}
