import { createClient } from "@supabase/supabase-js";

// বিক্রেতার দোকানের শেয়ার লিংক: /s/:id (vercel.json rewrite -> api/share-listing?seller=:id)
const SITE_URL = "https://garibazar.shop";
const DEFAULT_IMAGE = `${SITE_URL}/og-banner.jpg`;
const CRAWLER_UA = /facebookexternalhit|Facebot|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Slackbot|Pinterest|Discordbot|redditbot|Googlebot|bingbot|DuckDuckBot|Applebot|YandexBot|Baiduspider/i;
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

const esc = (str: string) =>
  String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function sellerShareHandler(req: any, res: any, sellerId: string) {
  const valid = SAFE_ID.test(sellerId);
  const appUrl = valid ? `${SITE_URL}/?seller=${encodeURIComponent(sellerId)}` : SITE_URL;
  const shareUrl = valid ? `${SITE_URL}/s/${encodeURIComponent(sellerId)}` : SITE_URL;
  const ua = req.headers["user-agent"] || "";

  // সাধারণ ভিজিটরকে সরাসরি দোকান পেজে পাঠানো হয়
  if (!CRAWLER_UA.test(ua)) {
    res.writeHead(302, { Location: appUrl });
    return res.end();
  }

  let title = "গাড়ি বাজার (Gari Bazar) - Auto Spares Marketplace";
  let description = "খুব সহজেই এবং নিরাপদে গাড়ি ও বাইকের জেনুইন স্পেয়ার পার্টস কেনা-বেচা করুন গাড়ি বাজার-এ।";
  let image = DEFAULT_IMAGE;
  let bodyHtml = "";

  try {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (valid && supabaseUrl && key) {
      const supabase = createClient(supabaseUrl, key, { auth: { autoRefreshToken: false, persistSession: false } });
      const { data, error } = await supabase
        .from("listings")
        .select("id, title, price, location, images, seller_name, is_sold, is_deleted, expires_at")
        .eq("seller_id", sellerId)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) {
        console.error("share-seller lookup error:", error.message);
      } else if (data && data.length) {
        const rows = data as any[];
        const now = Date.now();
        const live = rows.filter((r) => !r.is_sold && (!r.expires_at || new Date(r.expires_at).getTime() > now));
        let total = live.length;
        try {
          const { data: allRows } = await supabase
            .from("listings")
            .select("is_sold, expires_at")
            .eq("seller_id", sellerId)
            .eq("is_deleted", false)
            .limit(2000);
          if (allRows) {
            total = (allRows as any[]).filter((r) => !r.is_sold && (!r.expires_at || new Date(r.expires_at).getTime() > now)).length;
          }
        } catch (_) {}
        if (live.length) {
          const shopName = String(live[0].seller_name || rows[0].seller_name || "").trim() || "বিক্রেতা";
          title = `${shopName}-এর দোকান: ${total}টি গাড়ি ও পার্টস | গাড়ি বাজার`;
          description = `${shopName}-এর সব গাড়ি, বাইক ও পার্টস এক জায়গায় দেখুন এবং সরাসরি যোগাযোগ করুন।`;
          const firstImg = live
            .map((r) => (Array.isArray(r.images) ? r.images[0] : ""))
            .find((s) => typeof s === "string" && /^https?:\/\//.test(s));
          if (firstImg) image = firstImg;
          const items = live
            .slice(0, 12)
            .map((r) => {
              const price = Number(r.price) > 0 ? `৳${Number(r.price).toLocaleString("en-BD")}` : "মূল্য জানতে যোগাযোগ করুন";
              return `<li><a href="${SITE_URL}/l/${esc(String(r.id))}">${esc(String(r.title || ""))}</a> - ${esc(price)}${r.location ? " | " + esc(String(r.location)) : ""}</li>`;
            })
            .join("\n");
          bodyHtml = `<h1>${esc(shopName)}</h1>\n<p>${total}টি সক্রিয় বিজ্ঞাপন</p>\n<ul>\n${items}\n</ul>`;
        }
      }
    }
  } catch (err) {
    console.error("share-seller failed:", err);
  }

  const html = `<!DOCTYPE html>
<html lang="bn">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${esc(shareUrl)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${esc(shareUrl)}" />
<meta property="og:image" content="${esc(image)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${esc(image)}" />
</head>
<body>
<header><a href="${SITE_URL}/">গাড়ি বাজার</a></header>
<main>
${bodyHtml || `<h1>${esc(title)}</h1><p>${esc(description)}</p>`}
<p><a href="${esc(appUrl)}">গাড়ি বাজারে দোকানটি দেখুন</a></p>
</main>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.status(200).send(html);
}
