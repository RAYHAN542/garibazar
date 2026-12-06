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
          title = `${shopName}-এর ${Number(total).toLocaleString("bn-BD")}টি গাড়ি ও পার্টস, অ্যাপে ফ্রি দেখুন`;
          description = `📲 গাড়ি বাজার অ্যাপ ইনস্টল করুন: ${shopName}-এর সব গাড়ি, বাইক ও পার্টসের ছবি, দাম ও বিস্তারিত ফ্রিতে দেখুন।`;
          const firstImg = live
            .map((r) => (Array.isArray(r.images) ? r.images[0] : ""))
            .find((s) => typeof s === "string" && /^https?:\/\//.test(s));
          if (firstImg) image = firstImg;
          const imgCount = live.filter((r) => Array.isArray(r.images) && typeof r.images[0] === "string" && /^https?:\/\//.test(r.images[0])).length;
          if (imgCount >= 2) image = `${SITE_URL}/s/${encodeURIComponent(sellerId)}/collage.jpg`;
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
<meta property="og:site_name" content="গাড়ি বাজার" />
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

// দোকানের কোলাজ ছবি: /s/:id/collage.jpg (vercel.json rewrite -> api/share-listing?mode=collage&seller=:id)
export async function sellerCollageHandler(req: any, res: any) {
  const sellerId = (req.query?.seller || "").toString();
  if (!SAFE_ID.test(sellerId)) {
    res.writeHead(302, { Location: DEFAULT_IMAGE });
    return res.end();
  }

  const urls: string[] = [];
  try {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (supabaseUrl && key) {
      const supabase = createClient(supabaseUrl, key, { auth: { autoRefreshToken: false, persistSession: false } });
      const { data } = await supabase
        .from("listings")
        .select("images, is_sold, expires_at")
        .eq("seller_id", sellerId)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(40);
      const now = Date.now();
      for (const r of (data || []) as any[]) {
        if (r.is_sold || (r.expires_at && new Date(r.expires_at).getTime() <= now)) continue;
        const u = Array.isArray(r.images) ? r.images[0] : "";
        if (typeof u === "string" && /^https?:\/\//.test(u) && !urls.includes(u)) urls.push(u);
        if (urls.length >= 4) break;
      }
    }
  } catch (err) {
    console.error("share-collage lookup failed:", err);
  }

  const fallback = () => {
    res.writeHead(302, { Location: urls[0] || DEFAULT_IMAGE });
    return res.end();
  };
  if (urls.length < 2) return fallback();

  const fetchBuf = async (u: string): Promise<Buffer | null> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    try {
      const r = await fetch(u, { signal: ctrl.signal });
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    // @ts-ignore - sharp শুধু Vercel-এ ইনস্টল হয় (package.json)
    const mod: any = await import("sharp");
    const sharp = mod.default || mod;
    const W = 1200;
    const H = 630;
    const G = 4;

    const fetched = (await Promise.all(urls.map(fetchBuf))).filter((b): b is Buffer => !!b);
    if (fetched.length < 2) return fallback();

    const n = Math.min(fetched.length, 4);
    const rects =
      n === 2
        ? [[0, 0, 600, 630], [600, 0, 600, 630]]
        : n === 3
          ? [[0, 0, 600, 630], [600, 0, 600, 315], [600, 315, 600, 315]]
          : [[0, 0, 600, 315], [600, 0, 600, 315], [0, 315, 600, 315], [600, 315, 600, 315]];

    const layers: any[] = [];
    for (let i = 0; i < n; i++) {
      const [l, t, w, h] = rects[i];
      const tile = await sharp(fetched[i])
        .rotate()
        .resize(w - G, h - G, { fit: "cover", position: (sharp as any).strategy?.attention || "centre" })
        .toBuffer();
      layers.push({ input: tile, left: l + G / 2, top: t + G / 2 });
    }

    const logoBuf = await fetchBuf(`${SITE_URL}/logo-white.jpg`);
    if (logoBuf) {
      try {
        const LS = 130;
        const mask = Buffer.from(`<svg width="${LS}" height="${LS}"><circle cx="${LS / 2}" cy="${LS / 2}" r="${LS / 2}" fill="#fff"/></svg>`);
        const logo = await sharp(logoBuf).resize(LS, LS).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
        layers.push({ input: logo, left: W - LS - 20, top: H - LS - 20 });
      } catch (_) {}
    }

    const out = await sharp({ create: { width: W, height: H, channels: 3, background: "#0f172a" } })
      .composite(layers)
      .jpeg({ quality: 82 })
      .toBuffer();

    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).send(out);
  } catch (err) {
    console.error("share-collage failed:", err);
    return fallback();
  }
}
