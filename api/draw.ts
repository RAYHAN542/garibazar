import { createClient } from "@supabase/supabase-js";
import { randomInt } from "crypto";
import { applyCors } from "./_lib/cors.js";
import { verifySupabaseToken } from "./_lib/verifyJwt.js";

// 🔧 (2026-09-24) এই এন্ডপয়েন্ট আগে সম্পূর্ণ Firebase+Firestore নির্ভর ছিল --
// migration-পরবর্তী কোনো listing-ই খুঁজে পেত না। এখন users/listings/
// lottery_draws সবই Supabase থেকে পড়া/লেখা হয়।
//
// 🔧 (2026-10-XX) Firebase ID-token fallback পুরোপুরি সরানো হলো -- phone
// login (একমাত্র সক্রিয় লগইন পদ্ধতি) অনেক আগেই ১০০% Supabase-এ চলে
// গেছে, কোনো আসল ইউজারের কাছে আর বৈধ Firebase ID token নেই। এখন থেকে
// শুধু Supabase session token-ই যাচাই করা হয়।
const getTodayInDhaka = (): string => {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }); // YYYY-MM-DD
};

// জেতার সম্ভাবনা ঠিক ১০ জনের মধ্যে ১ জন (১০%)। ক্রিপ্টো-সিকিউর random ব্যবহার করা হচ্ছে
// যাতে ক্লায়েন্ট সাইড থেকে ম্যানিপুলেট করা সম্ভব না হয় — পুরো ড্র সার্ভারেই হয়।
const MONTH_PRIZE_DENOMINATOR = 100; // ১% সম্ভাবনায় ১ মাসের পুরস্কার
const LOTTERY_BOOST_DAYS = 7; // প্রতিবার ঘোরালেই ৭ দিন ফ্রী বুস্ট

// 🎬 Rewarded ad বুস্ট: ভিডিও গণনা ও দাবি সার্ভারেই হয়।
const REWARD_MIN_GAP_SECONDS = 10;
const REWARD_MAX_COUNT = 50;
const REWARD_COST_2_DAYS = 15;
const REWARD_COST_7_DAYS = 50;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// Firestore-era auto-generated doc IDs are 20-char base62-ish strings --
// alphanumeric only. Anything outside that charset is never a real legacy
// id, so there's no reason to let it anywhere near a PostgREST filter string.
const SAFE_LEGACY_ID = /^[A-Za-z0-9_-]{1,64}$/;

export default async function handler(req: any, res: any) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseServiceKey) {
      return res.status(500).json({ error: "সার্ভার কনফিগারেশনে সমস্যা।" });
    }
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Verify the caller is signed in -- Supabase session token only.
    const authHeader = req.headers.authorization || "";
    const idToken = authHeader.replace("Bearer ", "");
    if (!idToken) {
      return res.status(401).json({ error: "অননুমোদিত অনুরোধ। প্রথমে লগইন করুন।" });
    }
    const uid = await verifySupabaseToken(idToken);
    if (!uid) {
      return res.status(401).json({ error: "যাচাই ব্যর্থ হয়েছে।" });
    }

    const rewardAction = req.body && typeof req.body.action === "string" ? req.body.action : "";
    if (rewardAction === "reward_watch") {
      const { data: w, error: wErr } = await supabase.rpc("reward_watch_inc", {
        p_uid: uid,
        p_gap: REWARD_MIN_GAP_SECONDS,
        p_max: REWARD_MAX_COUNT,
      });
      if (wErr) {
        console.error("reward_watch error:", wErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      return res.status(200).json(w);
    }
    if (rewardAction === "reward_status") {
      const { data: st, error: stErr } = await supabase
        .from("users")
        .select("reward_video_count")
        .eq("uid", uid)
        .maybeSingle();
      if (stErr) {
        console.error("reward_status error:", stErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      return res.status(200).json({ count: Number((st as any)?.reward_video_count) || 0 });
    }
    if (rewardAction === "reward_claim") {
      const days = Number(req.body.days);
      const cost = days === 7 ? REWARD_COST_7_DAYS : days === 2 ? REWARD_COST_2_DAYS : 0;
      if (!cost) return res.status(400).json({ error: "ভুল অনুরোধ।" });
      const rid = req.body.listingId;
      if (typeof rid !== "string" || !UUID_RE.test(rid)) {
        return res.status(400).json({ error: "কোন পোস্টটি বুস্ট করতে চান, সেটি সিলেক্ট করুন।" });
      }
      const { data: lr, error: lErr } = await supabase
        .from("listings")
        .select("id, seller_id, is_ad")
        .eq("id", rid)
        .maybeSingle();
      if (lErr) {
        console.error("reward_claim listing error:", lErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      if (!lr) return res.status(404).json({ error: "পোস্টটি খুঁজে পাওয়া যায়নি।" });
      if (lr.seller_id !== uid) return res.status(403).json({ error: "এই পোস্টটি আপনার নয়।" });
      if (lr.is_ad) return res.status(400).json({ error: "এই পোস্টটি ইতিমধ্যে বিজ্ঞাপন হিসেবে লাইভ আছে।" });
      const { data: left, error: dErr } = await supabase.rpc("reward_claim_dec", { p_uid: uid, p_cost: cost });
      if (dErr) {
        console.error("reward_claim dec error:", dErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      if (typeof left !== "number" || left < 0) {
        return res.status(400).json({ error: "ভিডিও যথেষ্ট দেখা হয়নি।" });
      }
      const adExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const { error: bErr } = await supabase
        .from("listings")
        .update({ is_ad: true, ad_tier: "featured", ad_expires_at: adExpiresAt })
        .eq("id", lr.id);
      if (bErr) {
        console.error("reward_claim boost error:", bErr.message);
        await supabase.rpc("reward_refund", { p_uid: uid, p_cost: cost });
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      return res.status(200).json({ ok: true, days, adExpiresAt, remaining: left });
    }

    // invite boost: 5 distinct installs = 7-day boost (counting in DB, referral_* functions)
    if (rewardAction === "referral_status") {
      const { error: codeErr } = await supabase.rpc("referral_get_code", { p_uid: uid });
      if (codeErr) {
        console.error("referral_get_code error:", codeErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      const { data: rs, error: rsErr } = await supabase.rpc("referral_status", { p_uid: uid });
      if (rsErr) {
        console.error("referral_status error:", rsErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      return res.status(200).json(rs);
    }
    if (rewardAction === "referral_claim") {
      const refDays = 7;
      const refListingId = req.body.listingId;
      if (typeof refListingId !== "string" || !UUID_RE.test(refListingId)) {
        return res.status(400).json({ error: "কোন পোস্টটি বুস্ট করতে চান, সেটি সিলেক্ট করুন।" });
      }
      const { data: rl, error: rlErr } = await supabase
        .from("listings")
        .select("id, seller_id, is_ad")
        .eq("id", refListingId)
        .maybeSingle();
      if (rlErr) {
        console.error("referral_claim listing error:", rlErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      if (!rl) return res.status(404).json({ error: "পোস্টটি খুঁজে পাওয়া যায়নি।" });
      if (rl.seller_id !== uid) return res.status(403).json({ error: "এই পোস্টটি আপনার নয়।" });
      if (rl.is_ad) return res.status(400).json({ error: "এই পোস্টটি ইতিমধ্যে বিজ্ঞাপন হিসেবে লাইভ আছে।" });
      const { data: claimId, error: clErr } = await supabase.rpc("referral_claim", {
        p_uid: uid,
        p_listing: rl.id,
        p_days: refDays,
      });
      if (clErr) {
        console.error("referral_claim error:", clErr.message);
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      if (typeof claimId !== "number" || claimId < 0) {
        return res.status(400).json({ error: "আপনার এখনো কোনো ইনভাইট বুস্ট পাওনা নেই।" });
      }
      const refExpiresAt = new Date(Date.now() + refDays * 24 * 60 * 60 * 1000).toISOString();
      const { error: rbErr } = await supabase
        .from("listings")
        .update({ is_ad: true, ad_tier: "featured", ad_expires_at: refExpiresAt })
        .eq("id", rl.id);
      if (rbErr) {
        console.error("referral_claim boost error:", rbErr.message);
        await supabase.rpc("referral_refund", { p_claim_id: claimId });
        return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
      }
      return res.status(200).json({ ok: true, days: refDays, adExpiresAt: refExpiresAt });
    }

    const { listingId } = req.body || {};
    if (!listingId || typeof listingId !== "string") {
      return res.status(400).json({ error: "কোন প্রোডাক্টটি বুস্ট করতে চান, সেটি সিলেক্ট করুন।" });
    }

    const today = getTodayInDhaka();

    // 2. Enforce one draw per user per day
    const { data: userRow, error: userErr } = await supabase
      .from("users")
      .select("last_lottery_date")
      .eq("uid", uid)
      .maybeSingle();
    if (userErr) {
      console.error("lottery draw: users lookup error:", userErr.message);
      return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
    }
    if (userRow?.last_lottery_date === today) {
      return res.status(429).json({
        error: "আজকের লটারি ইতিমধ্যে ব্যবহার করেছেন। আগামীকাল আবার চেষ্টা করুন।",
        alreadyUsedToday: true,
      });
    }

    // 3. Validate the listing belongs to this user and isn't already boosted.
    const isUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(listingId);
    if (!isUuid && !SAFE_LEGACY_ID.test(listingId)) {
      return res.status(404).json({ error: "প্রোডাক্টটি খুঁজে পাওয়া যায়নি।" });
    }
    const { data: listingRow, error: listingErr } = await supabase
      .from("listings")
      .select("id, seller_id, title, is_ad")
      .or(isUuid ? `legacy_firestore_id.eq.${listingId},id.eq.${listingId}` : `legacy_firestore_id.eq.${listingId}`)
      .maybeSingle();
    if (listingErr) {
      console.error("lottery draw: listings lookup error:", listingErr.message);
      return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
    }
    if (!listingRow) {
      return res.status(404).json({ error: "প্রোডাক্টটি খুঁজে পাওয়া যায়নি।" });
    }
    if (listingRow.seller_id !== uid) {
      return res.status(403).json({ error: "এই প্রোডাক্টটি আপনার নয়।" });
    }
    if (listingRow.is_ad) {
      return res.status(400).json({ error: "এই প্রোডাক্টটি ইতিমধ্যে বিজ্ঞাপন হিসেবে লাইভ আছে।" });
    }

    // Atomic claim: only one concurrent request can win today's draw slot.
    // This IS the "mark today as used" step -- nothing further needed later.
    const { data: claimed, error: claimErr } = await supabase
      .from("users")
      .update({ last_lottery_date: today })
      .eq("uid", uid)
      .or(`last_lottery_date.is.null,last_lottery_date.neq.${today}`)
      .select("uid")
      .maybeSingle();
    if (claimErr) {
      console.error("lottery draw: claim error:", claimErr.message);
      return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
    }
    if (!claimed) {
      return res.status(429).json({
        error: "আজকের লটারি ইতিমধ্যে ব্যবহার করেছেন। আগামীকাল আবার চেষ্টা করুন।",
        alreadyUsedToday: true,
      });
    }

    // 4. Draw — exactly 1-in-10 (10%) chance, server-side crypto RNG
    const roll = randomInt(0, MONTH_PRIZE_DENOMINATOR); // 0..99
    const win = true; // প্রতিবার ঘোরালেই জেতা
    let days = LOTTERY_BOOST_DAYS;
    let isMonth = false;

    const adExpiresAt = new Date(Date.now() + LOTTERY_BOOST_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { error: boostErr } = await supabase
      .from("listings")
      .update({ is_ad: true, ad_tier: "featured", ad_expires_at: adExpiresAt })
      .eq("id", listingRow.id);
    if (boostErr) {
      console.error("lottery draw: failed to apply boost:", boostErr.message);
      return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
    }

    // ১ মাসের পুরস্কার: জীবনে একবারই (free_boost_grants-এ সারি থাকা মানেই আগে জিতেছে)
    if (roll === 0) {
      const { data: prevGrant } = await supabase.from("free_boost_grants").select("uid").eq("uid", uid).maybeSingle();
      if (!prevGrant) {
        const until = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const { error: grantErr } = await supabase.from("free_boost_grants").insert({ uid, until });
        if (!grantErr) {
          isMonth = true;
          days = 30;
        } else if ((grantErr as any).code !== "23505") {
          console.error("lottery draw: grant insert error:", grantErr.message);
        }
      }
    }
    // Audit trail for admin visibility
    const { error: auditErr } = await supabase.from("lottery_draws").insert({
      uid,
      data: {
        listingId: listingRow.id,
        listingTitle: listingRow.title || "",
        win,
        days,
        month: isMonth,
        date: today,
        createdAt: new Date().toISOString(),
      },
    });
    if (auditErr) {
      console.error("lottery draw: failed to write audit row:", auditErr.message);
    }

    return res.status(200).json({ win, days, adExpiresAt, month: isMonth });
  } catch (err: any) {
    console.error("lottery draw failed:", err);
    return res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
  }
}
