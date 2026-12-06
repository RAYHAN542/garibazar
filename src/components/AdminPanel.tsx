import React, { useState, useEffect } from "react";
import { supabase } from "../supabase";
import { fetchAdminListings } from "../utils/listingsApi";
import { ShieldAlert, CheckCircle2, XCircle, Coins, Loader2, Save, Check, Smartphone, User, Clock, Mail, Trash2, Search, TrendingUp, Grid, Inbox, Flag, Activity, Globe, Users, MapPin, Eye, RefreshCw } from "lucide-react";
import { SupportedLanguage } from "../types";

interface AdminPanelProps {
  language: SupportedLanguage;
  currentUser: any;
  listings: any[];
  isUserAdmin: boolean;
}

// Turns a raw document.referrer URL into a friendly traffic-source label
// (Facebook, Instagram, Google, WhatsApp, etc.) for the visitor log.
const getTrafficSource = (referrer: string | undefined, language: SupportedLanguage): string => {
  if (!referrer) return language === "bn" ? "সরাসরি" : "Direct";
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "").replace(/^m\./, "").replace(/^l\./, "");
    if (host.includes("facebook.com") || host.includes("fb.com") || host === "fb.watch") return "Facebook";
    if (host.includes("instagram.com")) return "Instagram";
    if (host.includes("messenger.com")) return "Messenger";
    if (host.includes("whatsapp.com") || host === "wa.me") return "WhatsApp";
    if (host.includes("google.")) return "Google";
    if (host.includes("youtube.com") || host === "youtu.be") return "YouTube";
    if (host.includes("twitter.com") || host === "x.com" || host === "t.co") return "Twitter/X";
    if (host.includes("tiktok.com")) return "TikTok";
    return host;
  } catch {
    return language === "bn" ? "সরাসরি" : "Direct";
  }
};

// Friendly label for the Play Install Referrer source recorded in app_installs.source
// (website = Play Store button on the site, facebook = Facebook ad link,
// organic = found inside Play Store, unknown = older app version / no referrer).
const getInstallSourceLabel = (source: string, language: SupportedLanguage): string => {
  const bn = language === "bn";
  switch (source) {
    case "website":
      return bn ? "ওয়েবসাইট বাটন" : "Website button";
    case "facebook":
      return bn ? "ফেসবুক অ্যাড" : "Facebook ads";
    case "organic":
      return bn ? "অর্গানিক (প্লে স্টোর)" : "Organic (Play Store)";
    case "unknown":
      return bn ? "অজানা (পুরোনো ভার্সন)" : "Unknown (old version)";
    case "other":
      return bn ? "অন্যান্য" : "Other";
    default:
      return source;
  }
};

// 🔧 (2026-09-25) refill_requests এখন Supabase-এ থাকে (snake_case কলাম) --
// এই ম্যাপার সেগুলোকে JSX-এর আগে থেকে ব্যবহৃত camelCase শেপে রূপান্তর করে,
// যাতে নিচের রেন্ডার/handler কোড প্রায় অপরিবর্তিত থাকতে পারে।
const mapRefillRow = (row: any) => ({
  id: row.id,
  userId: row.user_id,
  userName: row.user_name,
  userEmail: row.user_email,
  amount: Number(row.amount) || 0,
  status: row.status,
  type: row.type,
  listingId: row.listing_id,
  listingTitle: row.listing_title,
  adTier: row.ad_tier,
  durationDays: row.duration_days,
  txId: row.transaction_id,
  invoiceId: row.invoice_id,
  createdAt: row.created_at,
});

// support_tickets is also snake_case in Supabase -- same camelCase mapping approach.
const mapTicketRow = (row: any) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  message: row.message,
  status: row.status,
  createdAt: row.created_at,
  resolvedAt: row.resolved_at,
  category: row.category,
  contactPhone: row.contact_phone,
  adminReply: row.admin_reply,
  repliedAt: row.replied_at,
});

export function AdminPanel({ language, currentUser, listings: listingsProp, isUserAdmin }: AdminPanelProps) {
  // Local mirror of the listings prop so we can optimistically remove
  // deleted items instantly without waiting for a full page reload.
  const [listings, setListings] = useState<any[]>(listingsProp);
  useEffect(() => {
    setListings(listingsProp);
  }, [listingsProp]);

  // Admin needs the REAL, complete count/list of every listing in the database —
  // not just whatever the Market page happens to have paginated in via "Load More".
  // This is a dedicated, independent fetch so it's always accurate.
  const [adminListings, setAdminListings] = useState<any[]>([]);
  // Accurate site-wide listing count, via a cheap head-only count query (no
  // rows downloaded). Total views is summed from the up-to-300 most recent
  // listings loaded below -- an approximation over very old, rarely-viewed
  // listings, same tolerance the old Firestore aggregate's error-fallback
  // path already accepted.
  const [aggListingCount, setAggListingCount] = useState<number>(0);

  // 🔧 (2026-09-26) Migrated off Firestore -- listings have lived in
  // Supabase since the migration, so the old collection(db,"listings")
  // query here always came back empty, meaning the entire "Manage
  // Listings" tab (and the reported-only filter, and the listing counts
  // in the stat cards) has been showing nothing for any listing posted
  // since then. fetchAdminListings() reuses the same Supabase read/mapping
  // logic as the rest of the app (listingsApi.ts).
  useEffect(() => {
    const loadListings = async () => {
      try {
        const all = await fetchAdminListings(300);
        setAdminListings(all);
      } catch (err) {
        console.error("Could not fetch listings for admin:", err);
      }
    };
    loadListings();

    const loadCount = async () => {
      try {
        const { count, error } = await supabase
          .from("listings")
          .select("*", { count: "exact", head: true })
          .eq("is_deleted", false);
        if (error) throw error;
        setAggListingCount(count || 0);
      } catch (err) {
        console.error("Could not fetch listings count for admin:", err);
      }
    };
    loadCount();
  }, []);

  // Enforce secure lock immediately
  if (!isUserAdmin) {
    return (
      <div className="p-8 text-center bg-red-500/10 border border-red-500/20 rounded-2xl">
        <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <p className="text-sm font-black text-slate-800 dark:text-red-400 uppercase tracking-wider font-sans">
          {language === "bn" ? "অননুমোদিত অ্যাক্সেস!" : "Unauthorized Access!"}
        </p>
        <p className="text-xs text-slate-500 mt-1 font-semibold">
          {language === "bn"
            ? "শুধুমাত্র অনুমোদিত এডমিন অ্যাকাউন্টসমূহ এই পৃষ্ঠাটি পরিচালনা করতে পারবে।"
            : "Only authorized admin accounts can manage this dashboard."}
        </p>
      </div>
    );
  }

  const [saveLoading, setSaveLoading] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Refill requests states
  const [requests, setRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState("");

  // Sub-tabs for the Admin Panel itself to make it exceptionally organized and professional
  const [adminSubTab, setAdminSubTab] = useState<"requests" | "listings" | "tickets" | "analytics">("requests");

  // কে কোন বিজ্ঞাপন রিপোর্ট করেছে ও কেন (listing_reports -- RLS-এ শুধু অ্যাডমিন দেখতে পায়)
  const [reportsByListing, setReportsByListing] = useState<Record<string, any[]>>({});
  useEffect(() => {
    if (adminSubTab !== "listings") return;
    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("listing_reports")
          .select("listing_id, reporter_name, reason, created_at")
          .order("created_at", { ascending: false })
          .limit(1000);
        if (error || !data || !active) return;
        const grouped: Record<string, any[]> = {};
        for (const r of data as any[]) (grouped[r.listing_id] = grouped[r.listing_id] || []).push(r);
        setReportsByListing(grouped);
      } catch (_) {}
    })();
    return () => {
      active = false;
    };
  }, [adminSubTab]);

  // Visitor / login / signup analytics states
  const [visitEvents, setVisitEvents] = useState<any[]>([]);
  const [loadingVisits, setLoadingVisits] = useState(true);
  const [analyticsStats, setAnalyticsStats] = useState<{ totalVisits?: number; totalLogins?: number; totalSignups?: number; totalInstalls?: number; totalAppInstalls?: number; appInstallsToday?: number; appInstallsYesterday?: number; appInstalls7d?: number }>({});
  const [dailySeries, setDailySeries] = useState<any[]>([]);
  const [analyticsPeriod, setAnalyticsPeriod] = useState<"today" | "yesterday" | "d7" | "d30" | "total">("today");
  const [chartMetric, setChartMetric] = useState<"visits" | "logins" | "appInstalls">("visits");
  const [chartRange, setChartRange] = useState<"days" | "months">("days");
  // Per-period counts (today / yesterday / 7 days / 30 days / total) for the analytics table
  const [periodStats, setPeriodStats] = useState<Record<string, { today: number; yesterday: number; d7: number; d30: number; total: number }>>({});
  // Where Play Store app installs came from (website / facebook / organic ...)
  const [installSources, setInstallSources] = useState<{ source: string; total: number; today: number; last7d: number }[]>([]);
  // আলাদা ভিজিটর (IP ধরে): আজ/গতকাল (দিন ধরে), ৭ ও ৩০ দিন (পুরো সময়ে আলাদা)
  const [uniqueVisitors, setUniqueVisitors] = useState<{ daily: Record<string, number>; d7: number; d30: number }>({ daily: {}, d7: 0, d30: 0 });

  // দেশ অনুযায়ী ভিজিটর (আলাদা ডিভাইস): আজ / ৭ / ৩০ দিন
  const [countryStats, setCountryStats] = useState<Record<string, any>>({});
  const [countryPeriod, setCountryPeriod] = useState<"today" | "d7" | "d30">("today");

  // Support tickets states
  const [ticketsList, setTicketsList] = useState<any[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [ticketActionLoadingId, setTicketActionLoadingId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Listings search and action states
  const [listingsSearch, setListingsSearch] = useState("");
  const [showOnlyReported, setShowOnlyReported] = useState(false);
  const [deleteLoadingId, setDeleteLoadingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);



  // 🔧 (2026-09-25) refill_requests আগে Firestore-এ ছিল, কিন্তু payment flow
  // migration-এর পর client (useAdPromotion.ts/PromoteAdModal.tsx) এখন এই
  // টেবিলে সরাসরি Supabase-এ লেখে, আর api/payment/webhook.ts approve করে
  // সেখানেই। এই পুরনো Firestore listener কখনো নতুন কোনো রিকোয়েস্টই দেখতে
  // পেত না -- Admin Panel-এ "Payment Requests" ট্যাব তাই সবসময় খালি দেখাত।
  const REFILL_PAGE_SIZE = 20;
  const [refillHasMore, setRefillHasMore] = useState(true);
  const [refillLastDoc, setRefillLastDoc] = useState<string | null>(null);
  const [refillLoadingMore, setRefillLoadingMore] = useState(false);

  const fetchRefillRequests = async () => {
    try {
      const { data, error } = await supabase
        .from("refill_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(REFILL_PAGE_SIZE);
      if (error) throw error;
      const rows = data || [];
      setRequests(rows.map(mapRefillRow));
      setRefillLastDoc(rows.length > 0 ? rows[rows.length - 1].created_at : null);
      setRefillHasMore(rows.length === REFILL_PAGE_SIZE);
    } catch (err) {
      console.error("Could not fetch refill requests:", err);
    } finally {
      setLoadingRequests(false);
    }
  };

  useEffect(() => {
    fetchRefillRequests();
    // Realtime: re-fetch the first page whenever any refill_requests row
    // changes (a new one created, or one approved/rejected by the webhook
    // or another admin), so the panel stays live without manual refresh.
    const channel = supabase
      .channel("admin_refill_requests")
      .on("postgres_changes", { event: "*", schema: "public", table: "refill_requests" }, () => {
        fetchRefillRequests();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // 🔧 (2026-09-26) Migrated off Firestore's support_tickets collection --
  // api/account-actions.ts now writes tickets into a Supabase table of the
  // same name. This was the last Firestore onSnapshot listener left in the
  // app; replaced with a one-time fetch + a Realtime subscription (same
  // pattern as refill_requests just above).
  const fetchTickets = async () => {
    try {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      setTicketsList((data || []).map(mapTicketRow));
    } catch (err) {
      console.error("Could not fetch support tickets:", err);
    } finally {
      setLoadingTickets(false);
    }
  };

  useEffect(() => {
    fetchTickets();
    const channel = supabase
      .channel("admin_support_tickets")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_tickets" }, () => {
        fetchTickets();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Live summary counters -- total visits / logins / signups. Backed by
  // Supabase (`analytics_daily` rollup + `site_visits` log), written by
  // /api/track-event.
  //
  // আগে এই দুটো effect প্রতি 30 সেকেন্ডে নিজে থেকে re-fetch করত (setInterval) --
  // এখন শুধু ট্যাব খোলার সময় একবার fetch হয়, আর নিচের রিফ্রেশ বাটনে চাপলে আবার
  // fetch হয় -- অটো-পোলিং নেই।
  const fetchAnalyticsStats = async () => {
    try {
      // Sum every day's row in analytics_daily to get the all-time total
      // (this table is auto-maintained by a DB trigger on site_visits insert).
      const { data: dailyRows, error: dailyErr } = await supabase
        .from("analytics_daily")
        .select("day,total_visits,total_logins,total_signups,total_installs,total_app_installs");
      if (dailyErr) throw dailyErr;

      const dayStr = (offset: number) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
    const todayUtc = dayStr(0), yesterdayUtc = dayStr(1), weekAgoUtc = dayStr(6);
    const totals = { totalVisits: 0, totalLogins: 0, totalSignups: 0, totalInstalls: 0, totalAppInstalls: 0, appInstallsToday: 0, appInstallsYesterday: 0, appInstalls7d: 0 };
      (dailyRows || []).forEach((row: any) => {
        totals.totalVisits += row.total_visits || 0;
        totals.totalLogins += row.total_logins || 0;
        totals.totalSignups += row.total_signups || 0;
        totals.totalInstalls += row.total_installs || 0;
      const appN = row.total_app_installs || 0;
      totals.totalAppInstalls += appN;
      if (row.day === todayUtc) totals.appInstallsToday += appN;
      if (row.day === yesterdayUtc) totals.appInstallsYesterday += appN;
      if (row.day >= weekAgoUtc) totals.appInstalls7d += appN;
      });

      // Add any pre-migration legacy totals carried over from Firestore, if present.
      const { data: offsetRows } = await supabase.from("analytics_legacy_offset").select("type,count");
      (offsetRows || []).forEach((row: any) => {
        if (row.type === "visit") totals.totalVisits += row.count || 0;
        if (row.type === "login") totals.totalLogins += row.count || 0;
        if (row.type === "signup") totals.totalSignups += row.count || 0;
        if (row.type === "install") totals.totalInstalls += row.count || 0;
      });

      setAnalyticsStats(totals);

      const monthAgoUtc = dayStr(29);
      const mk = (key: string) => {
        const o = { today: 0, yesterday: 0, d7: 0, d30: 0, total: 0 };
        (dailyRows || []).forEach((r: any) => {
          const n = r[key] || 0;
          o.total += n;
          if (r.day === todayUtc) o.today += n;
          if (r.day === yesterdayUtc) o.yesterday += n;
          if (r.day >= weekAgoUtc) o.d7 += n;
          if (r.day >= monthAgoUtc) o.d30 += n;
        });
        return o;
      };
      setPeriodStats({ visits: mk("total_visits"), logins: mk("total_logins"), signups: mk("total_signups"), appInstalls: mk("total_app_installs") });
      setDailySeries(dailyRows || []);

      // Per-source breakdown of Play Store app installs (website / facebook /
      // organic ...). Separate try so a failure here never hides the totals above.
      try {
        const { data: srcRows, error: srcErr } = await supabase.rpc("get_app_install_sources");
        if (srcErr) throw srcErr;
        setInstallSources(
          (srcRows || []).map((r: any) => ({
            source: String(r.source || "unknown"),
            total: Number(r.total) || 0,
            today: Number(r.today) || 0,
            last7d: Number(r.last7d) || 0,
          }))
        );
      } catch (srcCatch) {
        console.error("Could not fetch install sources:", srcCatch);
      }

      // আলাদা ভিজিটর (distinct IP) -- আলাদা try, ব্যর্থ হলেও ওপরের সংখ্যা ঠিক থাকে।
      try {
        const { data: uv, error: uvErr } = await supabase.rpc("get_unique_visitors");
        if (uvErr) throw uvErr;
        setUniqueVisitors({
          daily: (uv && uv.daily) || {},
          d7: Number(uv && uv.d7) || 0,
          d30: Number(uv && uv.d30) || 0,
        });
      } catch (uvCatch) {
        console.error("Could not fetch unique visitors:", uvCatch);
      }

      // দেশ অনুযায়ী ভিজিটর -- আলাদা try, ব্যর্থ হলেও ওপরের সংখ্যা ঠিক থাকে।
      try {
        const { data: cs, error: csErr } = await supabase.rpc("get_country_stats");
        if (csErr) throw csErr;
        setCountryStats((cs as any) || {});
      } catch (csCatch) {
        console.error("Could not fetch country stats:", csCatch);
      }
    } catch (err) {
      console.error("Could not fetch analytics summary:", err);
    }
  };

  const fetchSiteVisits = async () => {
    try {
      const { data, error } = await supabase
        .from("site_visits")
        .select("id,type,ip,city,region,country,isp,user_agent,referrer,path,identifier,created_at")
        .order("created_at", { ascending: false })
        .limit(25);
      if (error) throw error;

      const list = (data || []).map((row: any) => ({
        ...row,
        userAgent: row.user_agent,
        createdAt: row.created_at ? new Date(row.created_at) : null,
      }));
      setVisitEvents(list);
    } catch (err) {
      console.error("Could not fetch site visits:", err);
    } finally {
      setLoadingVisits(false);
    }
  };

  const [analyticsRefreshing, setAnalyticsRefreshing] = useState(false);
  const refreshAnalytics = async () => {
    setAnalyticsRefreshing(true);
    await Promise.all([fetchAnalyticsStats(), fetchSiteVisits()]);
    setAnalyticsRefreshing(false);
  };

  useEffect(() => {
    fetchAnalyticsStats();
    fetchSiteVisits();
  }, []);

  const loadMoreRefillRequests = async () => {
    if (!refillLastDoc || refillLoadingMore) return;
    setRefillLoadingMore(true);
    try {
      const { data, error } = await supabase
        .from("refill_requests")
        .select("*")
        .lt("created_at", refillLastDoc)
        .order("created_at", { ascending: false })
        .limit(REFILL_PAGE_SIZE);
      if (error) throw error;
      const rows = data || [];
      setRequests((prev) => [...prev, ...rows.map(mapRefillRow)]);
      setRefillLastDoc(rows.length > 0 ? rows[rows.length - 1].created_at : refillLastDoc);
      setRefillHasMore(rows.length === REFILL_PAGE_SIZE);
    } catch (err) {
      console.error("Could not load more refill requests:", err);
    } finally {
      setRefillLoadingMore(false);
    }
  };
  // TODO (Jesmin): refill_requests-এর তালিকা যেখানে JSX-এ রেন্ডার হয়, তার নিচে
  // {refillHasMore && <button onClick={loadMoreRefillRequests}>আরও দেখুন</button>}
  // বসিয়ে দিন - state/handler এখানে রেডি করে রাখা হলো, শুধু বাটনটা UI-তে বসানো বাকি।

  const handleReplyTicket = async (ticketId: string) => {
    const text = (replyDrafts[ticketId] || "").trim();
    if (!text) return;
    setTicketActionLoadingId(ticketId);
    try {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from("support_tickets")
        .update({ admin_reply: text, replied_at: now, status: "resolved", resolved_at: now })
        .eq("id", ticketId);
      if (error) throw error;
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: "" }));
      await fetchTickets();
    } catch (err) {
      console.error("Could not reply to ticket:", err);
    } finally {
      setTicketActionLoadingId(null);
    }
  };

  const handleResolveTicket = async (ticketId: string) => {
    setTicketActionLoadingId(ticketId);
    try {
      const { error } = await supabase
        .from("support_tickets")
        .update({ status: "resolved", resolved_at: new Date().toISOString() })
        .eq("id", ticketId);
      if (error) throw error;
      await fetchTickets();
    } catch (err) {
      console.error("Could not resolve ticket:", err);
    } finally {
      setTicketActionLoadingId(null);
    }
  };

  const handleReopenTicket = async (ticketId: string) => {
    setTicketActionLoadingId(ticketId);
    try {
      const { error } = await supabase.from("support_tickets").update({ status: "open" }).eq("id", ticketId);
      if (error) throw error;
      await fetchTickets();
    } catch (err) {
      console.error("Could not reopen ticket:", err);
    } finally {
      setTicketActionLoadingId(null);
    }
  };


  // 🔧 (2026-09-25) নিচের দুটো handler এখন Supabase-এ লেখে -- অধিকাংশ
  // ad_promotion রিকোয়েস্ট এমনিতেই api/payment/webhook.ts স্বয়ংক্রিয়ভাবে
  // approve করে দেয় (UddoktaPay payment verify হওয়ার পর), তাই এই বাটনগুলো
  // এখন মূলত ম্যানুয়াল/এজ-কেস রিভিউয়ের জন্য (যেমন webhook miss হলে) --
  // approve করলে ঠিক ওই একই logic (listing-এ ad চালু, বা ওয়ালেটে টাকা যোগ)
  // আবার নিরাপদভাবে চালানো হয়।
  const handleApproveRequest = async (request: any) => {
    setActionLoadingId(request.id);
    setActionSuccessMsg("");

    try {
      if (request.type === "ad_promotion" && request.listingId) {
        const duration = Number(request.durationDays || 3);
        const { error: listingErr } = await supabase
          .from("listings")
          .update({
            is_ad: true,
            ad_tier: request.adTier || "basic",
            ad_duration_days: duration,
            ad_expires_at: new Date(Date.now() + duration * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq("id", request.listingId);
        if (listingErr) throw listingErr;
      } else {
        const { error: creditErr } = await supabase.rpc("increment_simulated_credits", {
          p_uid: request.userId,
          p_amount: Number(request.amount),
        });
        if (creditErr) throw creditErr;
      }

      const { error: reqErr } = await supabase
        .from("refill_requests")
        .update({
          status: "approved",
          approved_at: new Date().toISOString(),
          reviewed_by: currentUser?.phoneNumber || currentUser?.email || "Admin",
        })
        .eq("id", request.id);
      if (reqErr) throw reqErr;

      await fetchRefillRequests();

      setActionSuccessMsg(
        language === "bn" 
          ? (request.type === "ad_promotion" 
              ? `সফলভাবে বিজ্ঞাপন প্রমোশন রিকোয়েস্ট অনুমোদিত হয়েছে!` 
              : `সফলভাবে ${request.userName}-এর ওয়ালেটে ৳${request.amount.toLocaleString()} যোগ করা হয়েছে!`) 
          : (request.type === "ad_promotion"
              ? `Ad promotion request successfully approved & listing promoted!`
              : `Successfully added ৳${request.amount.toLocaleString()} to ${request.userName}'s wallet!`)
      );
    } catch (err: any) {
      console.error("Failed to approve refill request:", err);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRejectRequest = async (request: any) => {
    setActionLoadingId(request.id);
    setActionSuccessMsg("");

    try {
      const { error: reqErr } = await supabase
        .from("refill_requests")
        .update({
          status: "rejected",
          rejected_at: new Date().toISOString(),
          reviewed_by: currentUser?.phoneNumber || currentUser?.email || "Admin",
        })
        .eq("id", request.id);
      if (reqErr) throw reqErr;

      await fetchRefillRequests();

      setActionSuccessMsg(
        language === "bn" 
          ? "রিকোয়েস্ট বাতিল করা হয়েছে!" 
          : "Refill request rejected successfully!"
      );
    } catch (err: any) {
      console.error("Failed to reject refill request:", err);
    } finally {
      setActionLoadingId(null);
    }
  };

  // 🔧 (2026-09-26) Migrated off Firestore's deleteDoc() -- listings live
  // in Supabase. chats.listing_id has NO ACTION on delete (not CASCADE,
  // verified against the live schema -- see api/cron/maintenance.ts's
  // comment for the same finding), so a listing with an active chat thread
  // is nulled out there first, or the delete would throw a foreign-key
  // violation.
  const handleDeleteListing = async (listingId: string) => {
    const confirmDelete = window.confirm(
      language === "bn" 
        ? "আপনি কি নিশ্চিতভাবে এই লিস্টিংটি ডিলিট করতে চান?" 
        : "Are you sure you want to delete this listing permanently from the marketplace?"
    );
    if (!confirmDelete) return;

    setDeleteLoadingId(listingId);
    setActionSuccessMsg("");

    try {
      const { error: chatsErr } = await supabase.from("chats").update({ listing_id: null }).eq("listing_id", listingId);
      if (chatsErr) console.error("chats.listing_id cleanup error:", chatsErr.message);

      const { error } = await supabase.from("listings").delete().eq("id", listingId);
      if (error) throw error;

      // Remove instantly from the local list so the admin sees the
      // updated count/grid without needing to reload the page.
      setListings((prev) => prev.filter((l) => l.id !== listingId));
      setAdminListings((prev) => prev.filter((l) => l.id !== listingId));
      setActionSuccessMsg(
        language === "bn"
          ? "লিস্টিংটি সফলভাবে গেটওয়ে ও ডাটাবেস থেকে মুছে ফেলা হয়েছে!"
          : "Listing successfully removed from the marketplace database!"
      );
    } catch (err: any) {
      console.error("Error deleting listing:", err);
      setActionSuccessMsg(
        language === "bn"
          ? "লিস্টিং মুছে ফেলতে সমস্যা হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।"
          : "Failed to delete listing. Please try again."
      );
    } finally {
      setDeleteLoadingId(null);
    }
  };

  // Calculate stats
  const totalRevenue = requests
    .filter((req) => req.status === "approved")
    .reduce((sum, req) => sum + (Number(req.amount) || 0), 0);
  const totalListings = aggListingCount || adminListings?.length || 0;
  const pendingRequestsCount = requests.filter(r => r.status === 'pending').length;
  const totalViews = (adminListings || []).reduce((sum, l: any) => sum + (Number(l.views) || 0), 0);

  return (
    <div className="space-y-6">
      
      {/* Upper Panel Banner */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 text-amber-500/5 select-none pointer-events-none">
          <ShieldAlert className="w-36 h-36" />
        </div>
        <div className="max-w-xl">
          <span className="text-red-500 text-xs font-black tracking-widest uppercase block mb-1">
            {language === "bn" ? "অ্যাডমিন প্যানেল (মালিক)" : "ADMIN CONTROL PANEL"}
          </span>
          <h4 className="text-lg font-black text-white font-sans tracking-tight">
            {language === "bn" ? "পেমেন্ট নম্বর ও রিচার্জ আবোদন কন্ট্রোল" : "Payment Numbers & Refill Controls"}
          </h4>
          <p className="text-slate-400 text-xs mt-1.5 leading-relaxed">
            {language === "bn"
              ? "আপনি এই অ্যাপের সম্মানিত মালিক। এখান থেকে ব্যবহারকারীদের পাঠানো টাকা চেক করে তাদের বাজেট ব্যালেন্স ভেরিফাই করুন।"
              : "As the official owner of this application, you can manage payment routes and authorize user balances safely."}
          </p>
        </div>
      </div>

      {/* Dynamic Admin Stats Bento Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {/* Total Revenue card */}
        <div className="bg-emerald-500/5 dark:bg-emerald-500/[0.03] border border-emerald-500/20 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black tracking-widest text-slate-450 dark:text-slate-400 uppercase block mb-1">
              {language === "bn" ? "মোট সর্বমোট রাজস্ব" : "TOTAL REVENUE (APPROVED)"}
            </span>
            <span className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tracking-tight">
              ৳{totalRevenue.toLocaleString()}
            </span>
          </div>
          <div className="p-3 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-xl">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        {/* Total Listings posts count */}
        <div className="bg-blue-500/5 dark:bg-blue-500/[0.03] border border-blue-500/20 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black tracking-widest text-slate-455 dark:text-slate-400 uppercase block mb-1">
              {language === "bn" ? "মোট পার্টস লিস্টিং সংখ্যা" : "TOTAL MARKET LISTINGS"}
            </span>
            <span className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 font-mono tracking-tight">
              {totalListings}
            </span>
          </div>
          <div className="p-3 bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-xl">
            <Grid className="w-5 h-5" />
          </div>
        </div>

        {/* Total views across all listings */}
        <div className="bg-purple-500/5 dark:bg-purple-500/[0.03] border border-purple-500/20 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black tracking-widest text-slate-450 dark:text-slate-400 uppercase block mb-1">
              {language === "bn" ? "মোট ভিউ" : "TOTAL VIEWS"}
            </span>
            <span className="text-xl sm:text-2xl font-black text-purple-600 dark:text-purple-400 font-mono tracking-tight">
              {totalViews.toLocaleString()}
            </span>
          </div>
          <div className="p-3 bg-purple-500/15 text-purple-600 dark:text-purple-400 rounded-xl">
            <Eye className="w-5 h-5" />
          </div>
        </div>

        {/* Pending payment request verification cases */}
        <div className="bg-amber-500/5 dark:bg-amber-500/[0.03] border border-amber-500/20 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black tracking-widest text-slate-450 dark:text-slate-400 uppercase block mb-1">
              {language === "bn" ? "অপেক্ষমান পেমেন্ট রিকোয়েস্ট" : "PENDING VERIFICATIONS"}
            </span>
            <span className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 font-mono tracking-tight">
              {pendingRequestsCount}
            </span>
          </div>
          <div className="p-3 bg-amber-500/15 text-amber-600 dark:text-amber-400 rounded-xl">
            <Inbox className="w-5 h-5 animate-pulse" />
          </div>
        </div>
      </div>

      {/* Admin Panel Sub-Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-1.5 pt-1 overflow-x-auto [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          onClick={() => setAdminSubTab("requests")}
          className={`pb-2.5 px-4 font-bold text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
            adminSubTab === "requests"
              ? "border-amber-500 text-amber-500"
              : "border-transparent text-slate-400 hover:text-slate-300"
          }`}
        >
          {language === "bn" ? `পেমেন্ট রিকোয়েস্টস (${pendingRequestsCount})` : `Payment Requests (${pendingRequestsCount})`}
        </button>

        <button
          onClick={() => setAdminSubTab("listings")}
          className={`pb-2.5 px-4 font-bold text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
            adminSubTab === "listings"
              ? "border-amber-500 text-amber-500"
              : "border-transparent text-slate-400 hover:text-slate-300"
          }`}
        >
          {language === "bn" ? `লিস্টিং কন্ট্রোল প্যানেল (${totalListings})` : `Manage Listings (${totalListings})`}
        </button>

        <button
          onClick={() => setAdminSubTab("tickets")}
          className={`pb-2.5 px-4 font-bold text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
            adminSubTab === "tickets"
              ? "border-amber-500 text-amber-500"
              : "border-transparent text-slate-400 hover:text-slate-300"
          }`}
        >
          {language === "bn"
            ? `সাপোর্ট টিকেট (${ticketsList.filter(t => t.status !== "resolved").length})`
            : `Support Tickets (${ticketsList.filter(t => t.status !== "resolved").length})`}
        </button>

        <button
          onClick={() => setAdminSubTab("analytics")}
          className={`pb-2.5 px-4 font-bold text-xs uppercase tracking-wider border-b-2 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
            adminSubTab === "analytics"
              ? "border-amber-500 text-amber-500"
              : "border-transparent text-slate-400 hover:text-slate-300"
          }`}
        >
          {language === "bn" ? "ভিজিটর ও লগইন" : "Visitors & Logins"}
        </button>
      </div>

      {/* SUCCESS ALERTS */}
      {actionSuccessMsg && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl text-xs font-bold animate-fade-in flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            <span>{actionSuccessMsg}</span>
          </div>
          <button 
            onClick={() => setActionSuccessMsg("")}
            className="text-[10px] uppercase font-black tracking-widest text-slate-400 hover:text-slate-350"
          >
            {language === "bn" ? "বন্ধ করুন" : "Dismiss"}
          </button>
        </div>
      )}

      {/* PANEL CONTENTS */}
      {adminSubTab === "listings" ? (
        
        /* 2. MANAGE MARKETPLACE LISTINGS INVENTORY */
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-850 p-4 rounded-2xl">
            <div>
              <h5 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
                <Grid className="w-5 h-5 text-red-500 animate-pulse" />
                {language === "bn" ? "মার্কেটপ্লেস লিস্টিং ম্যানেজমেন্ট" : "Active Marketplace Postings"}
              </h5>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                {language === "bn" ? "যেকোনো পোস্ট মার্কেটপ্লেস থেকে সরাসরি মুছে ফেলে শৃঙ্খলা বজায় রাখুন।" : "Audit active posts on the hub. Delete any inappropriate listings or fraud attempts instantly."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Reported Filter Toggle */}
              <button
                type="button"
                onClick={() => setShowOnlyReported(!showOnlyReported)}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                  showOnlyReported
                    ? "bg-red-500/15 border-red-500/30 text-red-400 hover:bg-red-500/20"
                    : "bg-slate-50 border-slate-200 text-slate-650 hover:bg-slate-100 dark:bg-slate-950 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-850"
                }`}
              >
                <Flag className={`w-3.5 h-3.5 ${showOnlyReported ? "text-red-500 animate-pulse" : "text-slate-450"}`} />
                <span>
                  {language === "bn" 
                    ? `অভিযোগ প্রাপ্ত বিজ্ঞাপন (${adminListings.filter(i => (i.reportCount || 0) > 0).length})` 
                    : `Reported Only (${adminListings.filter(i => (i.reportCount || 0) > 0).length})`}
                </span>
              </button>

              {/* Search Input Filter */}
              <div className="relative max-w-xs w-full shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={listingsSearch}
                  onChange={(e) => setListingsSearch(e.target.value)}
                  placeholder={language === "bn" ? "পার্টস বা আইডি দিয়ে খুঁজুন..." : "Search parts or advertiser..."}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-red-500/25 text-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>


          {/* Filtered Posts Grid */}
          {(() => {
            const queryClean = listingsSearch.toLowerCase().trim();
            let filtered = adminListings.filter(item => 
              item.title?.toLowerCase().includes(queryClean) ||
              item.category?.toLowerCase().includes(queryClean) ||
              item.location?.toLowerCase().includes(queryClean) ||
              item.sellerName?.toLowerCase().includes(queryClean) ||
              item.id?.toLowerCase().includes(queryClean)
            );

            if (showOnlyReported) {
              filtered = filtered.filter(item => (item.reportCount || 0) > 0 || (item.reportedBy && item.reportedBy.length > 0));
            }

            if (filtered.length === 0) {
              return (
                <div className="bg-slate-50 dark:bg-slate-950 border border-dashed rounded-2xl p-12 text-center text-slate-500">
                  <Search className="w-8 h-8 text-slate-350 mx-auto mb-2" />
                  <p className="text-xs font-medium">
                    {language === "bn" ? "কোন লিস্টিং পাওয়া যায় নি!" : "No active listings found matching your search query."}
                  </p>
                </div>
              );
            }

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" id="admin-listings-grid">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    className={`bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between transition relative ${
                      (item.reportCount || 0) > 0
                        ? "border-red-500/50 shadow-[0_2px_10px_-1px_rgba(239,68,68,0.12)] bg-red-500/[0.005]"
                        : item.isAd 
                          ? "border-amber-400 shadow-[0_2px_8px_-1px_rgba(245,158,11,0.08)] bg-amber-500/[0.005]" 
                          : "border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    {/* Badge Alert for Promotions or Reports */}
                    <div className="absolute top-2 left-2 flex flex-col gap-1">
                      {item.isAd && (
                        <span className="bg-amber-500 text-slate-950 px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider shadow-sm">
                          {item.adTier ? `${item.adTier} ad` : "Promoted"}
                        </span>
                      )}
                      {(item.reportCount || 0) > 0 && (
                        <span className="bg-red-600 text-white px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider flex items-center gap-1 shadow-md">
                          <Flag className="w-2.5 h-2.5" />
                          <span>
                            {language === "bn" ? `${item.reportCount}টি অভিযোগ` : `${item.reportCount} Reports`}
                          </span>
                        </span>
                      )}
                    </div>

                    {/* Listing Image Header + Overview */}
                    <div className="p-4 space-y-3 cursor-pointer" onClick={() => window.dispatchEvent(new CustomEvent("gari_admin_open_listing", { detail: item }))}>
                      <div className="flex gap-3">
                        <img
                          src={
                            item.image ||
                            (item.images && item.images.length > 0 ? item.images[0] : "") ||
                            "https://images.unsplash.com/photo-1506015391300-4802dc74de2e?w=200&auto=format&fit=crop&q=60"
                          }
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://images.unsplash.com/photo-1506015391300-4802dc74de2e?w=200&auto=format&fit=crop&q=60";
                          }}
                          className="w-16 h-16 rounded-xl object-cover border border-slate-250 dark:border-slate-800 bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-black text-slate-800 dark:text-white truncate">
                            {item.title}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                            ID: <span className="select-all">{item.id}</span>
                          </p>
                          <span className="inline-block mt-1 px-1.5 py-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[9px] text-slate-500 font-bold rounded">
                            {item.category}
                          </span>
                        </div>
                      </div>

                      {/* Detail lines list */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-850 space-y-1 text-[11px] font-sans">
                        <div className="flex justify-between">
                          <span className="text-slate-400">{language === "bn" ? "মূল্য (৳):" : "Price:"}</span>
                          <span className="font-extrabold text-slate-700 dark:text-slate-200 font-mono">
                            ৳{item.price?.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">{language === "bn" ? "মডেল:" : "Model:"}</span>
                          <span className="font-bold text-slate-700 dark:text-slate-300">{item.model || "N/A"}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">{language === "bn" ? "অবস্থান:" : "Location:"}</span>
                          <span className="text-slate-700 dark:text-slate-300 font-semibold">{item.location}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">{language === "bn" ? "বিক্রেতা:" : "Seller:"}</span>
                          <span className="text-slate-700 dark:text-slate-300 font-black">{item.sellerName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">{language === "bn" ? "ভিউ কাউন্টার:" : "Views:"}</span>
                          <span className="text-amber-550 dark:text-amber-400 font-bold font-mono">{item.views || 0} views</span>
                        </div>
                      </div>
                    </div>

                    {(item.reportCount || 0) > 0 && (
                      <div className="mx-4 mb-3 p-3 rounded-xl bg-red-500/5 border border-red-500/20 space-y-1.5">
                        <p className="text-[10px] font-black uppercase tracking-wider text-red-500">
                          {language === "bn" ? "যারা রিপোর্ট করেছেন" : "Reported by"}
                        </p>
                        {(reportsByListing[item.id] || []).length === 0 ? (
                          <p className="text-[11px] font-semibold text-slate-500">
                            {language === "bn" ? "বিস্তারিত পাওয়া যায়নি" : "No details recorded"}
                          </p>
                        ) : (
                          (reportsByListing[item.id] || []).map((r: any, i: number) => {
                            const labels: Record<string, [string, string]> = {
                              spam: ["ভুয়া বা স্প্যাম পোস্ট", "Fake Price / Spam"],
                              abusive: ["অনুপযুক্ত বা গালিগালাজ", "Abusive detail"],
                              wrong_model: ["ভুল মডেল ফিটিং", "Wrong car compatibility"],
                              out_of_service: ["মোবাইল বন্ধ / সংযোগহীন", "Seller unreachable"],
                              other: ["অন্যান্য", "Other"],
                            };
                            const lab = r.reason && labels[r.reason] ? labels[r.reason][language === "bn" ? 0 : 1] : (language === "bn" ? "কারণ জানা নেই (পুরনো রিপোর্ট)" : "Reason unknown (old report)");
                            return (
                              <div key={i} className="text-[11px] leading-snug">
                                <span className="font-black text-slate-800 dark:text-slate-200">{r.reporter_name || (language === "bn" ? "অজানা ব্যবহারকারী" : "Unknown user")}</span>
                                <span className="text-slate-500"> — {lab}</span>
                                <span className="text-slate-400"> · {new Date(r.created_at).toLocaleDateString()}</span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Footer: Delete Button */}
                    <div className="p-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-850 flex items-center justify-end">
                      <button
                        onClick={() => handleDeleteListing(item.id)}
                        disabled={deleteLoadingId === item.id}
                        className="p-1.5 px-3 bg-red-610 hover:bg-red-700 text-red-500 hover:text-white bg-red-500/10 rounded-lg border border-red-500/20 font-extrabold text-[10px] uppercase tracking-wider flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                      >
                        {deleteLoadingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>{language === "bn" ? "ডিলিট করুন" : "Delete Post"}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>

      ) : adminSubTab === "tickets" ? (

        /* SUPPORT TICKETS PANEL */
        <div className="space-y-4">
          <h5 className="text-sm font-black text-slate-850 dark:text-white mb-2 flex items-center gap-2">
            <Mail className="w-5 h-5 text-amber-500" />
            {language === "bn" ? "গ্রাহক সাপোর্ট টিকেট" : "Customer Support Tickets"}
          </h5>

          {loadingTickets ? (
            <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-slate-900 border rounded-2xl">
              <Loader2 className="w-8 h-8 animate-spin text-amber-500 mb-2" />
            </div>
          ) : ticketsList.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-center">
              <Inbox className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-xs font-bold text-slate-500">
                {language === "bn" ? "এখনো কোনো সাপোর্ট টিকেট আসেনি।" : "No support tickets yet."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {ticketsList.map((ticket) => (
                <div
                  key={ticket.id}
                  className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="flex items-center gap-1 text-xs font-black text-slate-800 dark:text-white">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          {ticket.name || "Anonymous"}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            ticket.status === "resolved"
                              ? "bg-emerald-500/15 text-emerald-500"
                              : "bg-amber-500/15 text-amber-500"
                          }`}
                        >
                          {ticket.status === "resolved"
                            ? (language === "bn" ? "সমাধান হয়েছে" : "Resolved")
                            : (language === "bn" ? "খোলা" : "Open")}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-1">
                        <Mail className="w-3 h-3" />
                        <span className="truncate">{ticket.email || "—"}</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-2 whitespace-pre-wrap">
                        {ticket.message}
                      </p>
                      {(ticket.category || ticket.contactPhone) && (
                        <div className="flex items-center gap-2 flex-wrap mt-1.5">
                          {ticket.category && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {({ login: "লগইন", payment: "পেমেন্ট", listing: "লিস্টিং", other: "অন্যান্য" } as Record<string, string>)[ticket.category] || ticket.category}
                            </span>
                          )}
                          {ticket.contactPhone && (
                            <a href={`tel:${ticket.contactPhone}`} className="text-[11px] font-bold font-mono text-blue-500 underline">
                              {ticket.contactPhone}
                            </a>
                          )}
                        </div>
                      )}

                      {ticket.adminReply && (
                        <div className="mt-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-400 font-medium whitespace-pre-wrap">
                          {ticket.adminReply}
                        </div>
                      )}

                      <div className="mt-2 flex gap-2 items-end">
                        <textarea
                          rows={2}
                          value={replyDrafts[ticket.id] || ""}
                          onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                          placeholder={language === "bn" ? "রিপ্লাই লিখুন..." : "Write a reply..."}
                          className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 py-1.5 px-3 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 dark:text-white font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => handleReplyTicket(ticket.id)}
                          disabled={ticketActionLoadingId !== null || !(replyDrafts[ticket.id] || "").trim()}
                          className="shrink-0 px-3 py-2 text-[10px] font-black text-slate-950 bg-amber-500 hover:bg-amber-600 rounded-xl disabled:opacity-40 cursor-pointer"
                        >
                          {language === "bn" ? "রিপ্লাই" : "Reply"}
                        </button>
                      </div>

                      {ticket.createdAt && (
                        <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-2">
                          <Clock className="w-3 h-3" />
                          <span>{new Date(ticket.createdAt).toLocaleString(language === "bn" ? "bn-BD" : "en-US")}</span>
                        </div>
                      )}
                    </div>

                    <div className="shrink-0">
                      {ticket.status === "resolved" ? (
                        <button
                          onClick={() => handleReopenTicket(ticket.id)}
                          disabled={ticketActionLoadingId !== null}
                          className="p-1 px-2.5 text-[10px] font-bold text-amber-500 hover:text-white bg-amber-500/10 hover:bg-amber-500 rounded-lg border border-amber-500/20 transition flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          {ticketActionLoadingId === ticket.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <span>{language === "bn" ? "আবার খুলুন" : "Reopen"}</span>
                          )}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleResolveTicket(ticket.id)}
                          disabled={ticketActionLoadingId !== null}
                          className="p-1 px-2.5 text-[10px] font-bold text-emerald-500 hover:text-white bg-emerald-500/10 hover:bg-emerald-500 rounded-lg border border-emerald-500/20 transition flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          {ticketActionLoadingId === ticket.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{language === "bn" ? "সমাধান হয়েছে" : "Resolve"}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      ) : adminSubTab === "analytics" ? (

        /* VISITOR / LOGIN / SIGNUP ANALYTICS PANEL */
        <div className="space-y-4">
          <h5 className="text-sm font-black text-slate-850 dark:text-white mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-amber-500" />
              {language === "bn" ? "ভিজিটর ও লগইন পরিসংখ্যান" : "Visitor & Login Analytics"}
            </span>
            <button
              onClick={refreshAnalytics}
              disabled={analyticsRefreshing}
              className="flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-bold uppercase rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${analyticsRefreshing ? "animate-spin" : ""}`} />
              {language === "bn" ? "রিফ্রেশ" : "Refresh"}
            </button>
          </h5>

          {(() => {
            const bn = language === "bn";
            const keyMap: Record<string, string> = { visits: "total_visits", logins: "total_logins", signups: "total_signups", appInstalls: "total_app_installs" };
            const dayStr = (off: number) => new Date(Date.now() - off * 86400000).toISOString().slice(0, 10);
            const sumDays = (metric: string, fromOff: number, toOff: number) => {
              const a = dayStr(fromOff), b = dayStr(toOff);
              return dailySeries.reduce((t: number, r: any) => (r.day >= a && r.day <= b ? t + (r[keyMap[metric]] || 0) : t), 0);
            };
            const periods = [
              { id: "today", label: bn ? "আজ" : "Today", pf: 1, pt: 1 },
              { id: "yesterday", label: bn ? "গতকাল" : "Yesterday", pf: 2, pt: 2 },
              { id: "d7", label: bn ? "৭ দিন" : "7 days", pf: 13, pt: 7 },
              { id: "d30", label: bn ? "৩০ দিন" : "30 days", pf: 59, pt: 30 },
              { id: "total", label: bn ? "মোট" : "All time", pf: 0, pt: 0 },
            ];
            const per = periods.find((p) => p.id === analyticsPeriod) || periods[0];
            const zero = { today: 0, yesterday: 0, d7: 0, d30: 0, total: 0 };
            const cards = [
              { k: "visits", label: bn ? "ভিজিটর" : "Visitors", Icon: Globe, color: "text-blue-500", bg: "bg-blue-500/10" },
              { k: "appInstalls", label: bn ? "অ্যাপ ইনস্টল" : "App installs", Icon: Smartphone, color: "text-purple-500", bg: "bg-purple-500/10" },
              { k: "logins", label: bn ? "লগইন" : "Logins", Icon: User, color: "text-emerald-500", bg: "bg-emerald-500/10" },
              { k: "signups", label: bn ? "নতুন ইউজার" : "New signups", Icon: Users, color: "text-amber-500", bg: "bg-amber-500/10" },
            ];
            const chartTabs = [
              { k: "visits", l: bn ? "ভিজিটর" : "Visitors" },
              { k: "appInstalls", l: bn ? "ইনস্টল" : "Installs" },
              { k: "logins", l: bn ? "লগইন" : "Logins" },
            ];
            const monthNames = bn ? ["জানু","ফেব্রু","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টে","অক্টো","নভে","ডিসে"] : ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
            const nowD = new Date();
            const chartDays = chartRange === "months"
              ? Array.from({ length: 6 }, (_, i) => {
                  const off = 5 - i;
                  const md = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - off, 1));
                  const m = md.toISOString().slice(0, 7);
                  const v = dailySeries.reduce((t: number, r: any) => (String(r.day).slice(0, 7) === m ? t + (r[keyMap[chartMetric]] || 0) : t), 0);
                  return { d: m, off, v, lbl: monthNames[md.getUTCMonth()] };
                })
              : Array.from({ length: 14 }, (_, i) => {
                  const off = 13 - i;
                  const d = dayStr(off);
                  const row = dailySeries.find((r: any) => r.day === d);
                  return { d, off, v: row ? (row[keyMap[chartMetric]] || 0) : 0, lbl: String(Number(d.slice(8, 10))) };
                });
            const chartMax = Math.max(1, ...chartDays.map((x) => x.v));
            const srcMax = Math.max(1, ...installSources.map((x) => x.total));
            return (
              <>
                <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {periods.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setAnalyticsPeriod(p.id as any)}
                      className={"shrink-0 px-3.5 py-1.5 rounded-full text-xs font-black transition cursor-pointer " + (analyticsPeriod === p.id ? "bg-amber-500 text-slate-950" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300")}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {cards.map((c) => {
                    const stat = periodStats[c.k] || zero;
                    const cur = stat[analyticsPeriod];
                    let sub = "";
                    let subColor = "text-slate-400";
                    if (analyticsPeriod === "today") {
                      sub = (bn ? "গতকাল " : "Yesterday ") + stat.yesterday.toLocaleString();
                    } else if (analyticsPeriod === "total") {
                      sub = bn ? "শুরু থেকে এ পর্যন্ত" : "Since launch";
                    } else {
                      const prev = sumDays(c.k, per.pf, per.pt);
                      if (prev > 0) {
                        const d = Math.round(((cur - prev) / prev) * 100);
                        sub = (d >= 0 ? "▲ " : "▼ ") + Math.abs(d) + "% " + (bn ? "আগের তুলনায়" : "vs previous");
                        subColor = d >= 0 ? "text-emerald-500" : "text-red-500";
                      } else {
                        sub = bn ? "আগের ডেটা নেই" : "No earlier data";
                      }
                    }
                    return (
                      <div key={c.k} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-400 uppercase">{c.label}</span>
                          <span className={"p-1.5 rounded-lg " + c.bg}>
                            <c.Icon className={"w-4 h-4 " + c.color} />
                          </span>
                        </div>
                        <p className="text-2xl font-black text-slate-850 dark:text-white mt-2">{cur.toLocaleString()}</p>
                        <p className={"text-[10px] font-bold mt-0.5 " + subColor}>{sub}</p>
                        {c.k === "visits" && (() => {
                          const u =
                            analyticsPeriod === "today" ? uniqueVisitors.daily[dayStr(0)]
                            : analyticsPeriod === "yesterday" ? uniqueVisitors.daily[dayStr(1)]
                            : analyticsPeriod === "d7" ? uniqueVisitors.d7
                            : analyticsPeriod === "d30" ? uniqueVisitors.d30
                            : undefined;
                          return u === undefined ? null : (
                            <p className="text-[10px] font-bold mt-0.5 text-blue-500">
                              {(bn ? "আলাদা ব্যবহারকারী (ডিভাইস) " : "Unique users (device) ") + u.toLocaleString()}
                            </p>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-black text-slate-700 dark:text-slate-200">{chartRange === "months" ? (bn ? "গত ৬ মাস" : "Last 6 months") : (bn ? "গত ১৪ দিন" : "Last 14 days")}</p>
                    <div className="flex gap-1">
                      {chartTabs.map((t) => (
                        <button
                          key={t.k}
                          onClick={() => setChartMetric(t.k as any)}
                          className={"px-2.5 py-1 rounded-full text-[10px] font-black cursor-pointer " + (chartMetric === t.k ? "bg-slate-800 text-white dark:bg-white dark:text-slate-900" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300")}
                        >
                          {t.l}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-1 mt-2">
                    {([["days", bn ? "দিন" : "Days"], ["months", bn ? "মাস" : "Months"]] as const).map(([k, l]) => (
                      <button key={k} onClick={() => setChartRange(k)} className={"px-3 py-1 rounded-full text-[10px] font-black cursor-pointer " + (chartRange === k ? "bg-amber-500 text-slate-950" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300")}>{l}</button>
                    ))}
                  </div>
                  <div className="flex items-end gap-1 h-32 mt-3">
                    {chartDays.map((x) => (
                      <div key={x.d} className="flex-1 flex flex-col items-center justify-end h-full">
                        <span className="text-[8px] font-bold text-slate-400 leading-none mb-0.5">{chartRange === "months" && x.v >= 1000 ? (x.v / 1000).toFixed(1) + "k" : x.v}</span>
                        <div
                          className={"w-full rounded-t " + (x.off === 0 ? "bg-amber-500" : "bg-blue-500/70")}
                          style={{ height: Math.max(2, Math.round((x.v / chartMax) * 80)) + "%" }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1 mt-1">
                    {chartDays.map((x) => (
                      <span key={x.d} className="flex-1 text-center text-[8px] text-slate-400">{x.lbl}</span>
                    ))}
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
                  <p className="text-xs font-black text-slate-700 dark:text-slate-200 mb-3">{bn ? "ইনস্টল কোথা থেকে আসছে" : "Where installs come from"}</p>
                  {installSources.length === 0 ? (
                    <p className="text-xs text-slate-400 font-semibold">{bn ? "এখনো কোনো ডেটা নেই" : "No data yet"}</p>
                  ) : (
                    <div className="space-y-3">
                      {installSources.map((sr) => (
                        <div key={sr.source}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{getInstallSourceLabel(sr.source, language)}</span>
                            <span className="text-sm font-black text-slate-850 dark:text-white">{sr.total.toLocaleString()}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-1 overflow-hidden">
                            <div className="h-full rounded-full bg-amber-500" style={{ width: Math.round((sr.total / srcMax) * 100) + "%" }} />
                          </div>
                          <p className="text-[9px] text-slate-400 mt-1">{(bn ? "আজ " : "Today ") + sr.today.toLocaleString() + "  ·  " + (bn ? "৭ দিন " : "7 days ") + sr.last7d.toLocaleString()}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(() => {
                  const cs: any = (countryStats as any)[countryPeriod];
                  const total = cs ? Number(cs.devices) || 0 : 0;
                  const bdN = cs ? Number(cs.bd) || 0 : 0;
                  const unk = cs ? Number(cs.unknown) || 0 : 0;
                  const abroad = Math.max(0, total - bdN - unk);
                  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
                  const rows: any[] = cs && Array.isArray(cs.rows) ? cs.rows.filter((r: any) => r.country !== "Unknown" && r.country !== "Bangladesh").slice(0, 12) : [];
                  const maxD = Math.max(1, ...rows.map((r: any) => Number(r.devices) || 0));
                  const countryBn: Record<string, string> = { "Saudi Arabia": "সৌদি আরব", "United Arab Emirates": "সংযুক্ত আরব আমিরাত", "Malaysia": "মালয়েশিয়া", "Singapore": "সিঙ্গাপুর", "Qatar": "কাতার", "Kuwait": "কুয়েত", "Oman": "ওমান", "India": "ভারত", "Italy": "ইতালি", "United Kingdom": "যুক্তরাজ্য", "United States": "যুক্তরাষ্ট্র", "Maldives": "মালদ্বীপ", "Japan": "জাপান" };
                  return (
                    <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <p className="text-xs font-black text-slate-700 dark:text-slate-200">{bn ? "দেশ অনুযায়ী ভিজিটর (আলাদা ডিভাইস)" : "Visitors by country (unique devices)"}</p>
                        <div className="flex gap-1">
                          {([["today", bn ? "আজ" : "Today"], ["d7", bn ? "৭ দিন" : "7d"], ["d30", bn ? "৩০ দিন" : "30d"]] as const).map(([k, l]) => (
                            <button key={k} onClick={() => setCountryPeriod(k)} className={"px-2.5 py-1 rounded-full text-[10px] font-black cursor-pointer " + (countryPeriod === k ? "bg-amber-500 text-slate-950" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300")}>{l}</button>
                          ))}
                        </div>
                      </div>
                      {!cs ? (
                        <p className="text-xs text-slate-400 font-semibold">{bn ? "এখনো কোনো ডেটা নেই" : "No data yet"}</p>
                      ) : (
                        <>
                          <div className="grid grid-cols-3 gap-2 mb-3 text-center">
                            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950">
                              <p className="text-[9px] font-bold text-slate-400 uppercase">{bn ? "মোট" : "Total"}</p>
                              <p className="text-lg font-black text-slate-850 dark:text-white">{total.toLocaleString()}</p>
                            </div>
                            <div className="p-2 rounded-xl bg-emerald-500/10">
                              <p className="text-[9px] font-bold text-emerald-600 uppercase">{bn ? "বাংলাদেশ" : "Bangladesh"}</p>
                              <p className="text-lg font-black text-emerald-600">{bdN.toLocaleString()}</p>
                              <p className="text-[9px] font-bold text-emerald-600">{pct(bdN)}%</p>
                            </div>
                            <div className="p-2 rounded-xl bg-blue-500/10">
                              <p className="text-[9px] font-bold text-blue-500 uppercase">{bn ? "বিদেশ" : "Abroad"}</p>
                              <p className="text-lg font-black text-blue-500">{abroad.toLocaleString()}</p>
                              <p className="text-[9px] font-bold text-blue-500">{pct(abroad)}%</p>
                            </div>
                          </div>
                          {rows.length === 0 ? (
                            <p className="text-xs text-slate-400 font-semibold">{bn ? "বিদেশের কোনো ভিজিটর নেই" : "No visitors from abroad"}</p>
                          ) : (
                            <div className="space-y-2.5">
                              {rows.map((r: any) => (
                                <div key={r.country}>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{bn ? (countryBn[r.country] || r.country) : r.country}</span>
                                    <span className="text-sm font-black text-slate-850 dark:text-white">{Number(r.devices).toLocaleString()}</span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-1 overflow-hidden">
                                    <div className="h-full rounded-full bg-blue-500" style={{ width: Math.round(((Number(r.devices) || 0) / maxD) * 100) + "%" }} />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          {unk > 0 && <p className="text-[9px] text-slate-400 mt-2">{(bn ? "দেশ জানা যায়নি: " : "Unknown country: ") + unk.toLocaleString()}</p>}
                          <p className="text-[9px] text-slate-400 mt-2">{bn ? "দেশ আইপি ঠিকানা থেকে ধরা হয়, VPN ব্যবহার করলে ভুল দেশ আসতে পারে।" : "Country comes from the IP address; VPN users may show a wrong country."}</p>
                        </>
                      )}
                    </div>
                  );
                })()}

                <p className="text-[9px] text-slate-400">{bn ? "দিন গণনা UTC অনুযায়ী (বাংলাদেশ সময় সকাল ৬টায় নতুন দিন শুরু)" : "Days are counted in UTC"}</p>
              </>
            );
          })()}

        <h6 className="text-xs font-black text-slate-500 uppercase tracking-wider pt-2">
            {language === "bn" ? "সাম্প্রতিক ভিজিট লগ" : "Recent Visit Log"}
          </h6>

          {loadingVisits ? (
            <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-slate-900 border rounded-2xl">
              <Loader2 className="w-8 h-8 animate-spin text-amber-500 mb-2" />
            </div>
          ) : visitEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-center">
              <Inbox className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-xs font-bold text-slate-500">
                {language === "bn" ? "এখনো কোনো ভিজিট রেকর্ড হয়নি।" : "No visits recorded yet."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {visitEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`shrink-0 text-[9px] font-black uppercase px-2 py-1 rounded-full ${
                        ev.type === "signup"
                          ? "bg-amber-500/15 text-amber-500"
                          : ev.type === "login"
                          ? "bg-emerald-500/15 text-emerald-500"
                          : "bg-blue-500/15 text-blue-500"
                      }`}
                    >
                      {ev.type === "signup"
                        ? (language === "bn" ? "নতুন ইউজার" : "Signup")
                        : ev.type === "login"
                        ? (language === "bn" ? "লগইন" : "Login")
                        : (language === "bn" ? "ভিজিট" : "Visit")}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        {ev.city || "Unknown"}{ev.country ? `, ${ev.country}` : ""}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">{ev.ip || "-"}</p>
                      {(ev.type === "login" || ev.type === "signup") && ev.identifier && (
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold truncate flex items-center gap-1">
                          <Mail className="w-3 h-3 shrink-0" />
                          {ev.identifier}
                        </p>
                      )}
                      <p className="text-[10px] text-indigo-500 dark:text-indigo-400 font-bold truncate">
                        {language === "bn" ? "সোর্স: " : "Source: "}{getTrafficSource(ev.referrer, language)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[9px] text-slate-400 font-mono shrink-0">
                    {ev.createdAt instanceof Date
                      ? ev.createdAt.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
                      : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      ) : (

        /* 2. REFILL PENDING LISTINGS CONTROL PANEL */
        <div className="space-y-4">
          <h5 className="text-sm font-black text-slate-850 dark:text-white mb-2 flex items-center gap-2">
            <Coins className="w-5 h-5 text-amber-500" />
            {language === "bn" ? "ব্যবহারকারীদের অপেক্ষমান রিচার্জ পেমেন্ট তালিকা" : "All Promotional Wallet Refill Applications"}
          </h5>

          {loadingRequests ? (
            <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-slate-900 border rounded-2xl">
              <Loader2 className="w-8 h-8 animate-spin text-amber-500 mb-2" />
              <p className="text-xs text-slate-400">{language === "bn" ? "রিচার্য আবেদন লোড হচ্ছে..." : "Loading refill requests..."}</p>
            </div>
          ) : requests.length === 0 ? (
            <div className="bg-slate-50 dark:bg-slate-950 border border-dashed rounded-2xl p-10 text-center text-slate-500">
              <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-medium">{language === "bn" ? "কোনো রিচার্জের আবেদন পাওয়া যায়নি" : "No budget refill requests submitted yet."}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" id="all-refill-requests">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm space-y-4 relative overflow-hidden flex flex-col justify-between ${
                    req.status === "pending"
                      ? "border-amber-500/40 bg-amber-500/[0.015]"
                      : req.status === "approved"
                      ? "border-slate-200 dark:border-slate-800 opacity-80"
                      : "border-slate-200 dark:border-slate-800 opacity-60 bg-slate-50/30"
                  }`}
                >
                  {/* Status Indicator Band */}
                  <div className="absolute top-0 right-0">
                    {req.status === "pending" ? (
                      <span className="inline-block px-3 py-1 text-[8px] font-extrabold uppercase bg-amber-500 text-slate-950 font-sans rounded-bl-xl tracking-wider">
                        {language === "bn" ? "পেন্ডিং" : "Pending"}
                      </span>
                    ) : req.status === "approved" ? (
                      <span className="inline-block px-3 py-1 text-[8px] font-extrabold uppercase bg-emerald-500 text-white font-sans rounded-bl-xl tracking-wider">
                        {language === "bn" ? "অনুমোদিত" : "Approved"}
                      </span>
                    ) : (
                      <span className="inline-block px-3 py-1 text-[8px] font-extrabold uppercase bg-red-500 text-white font-sans rounded-bl-xl tracking-wider">
                        {language === "bn" ? "বাতিল" : "Rejected"}
                      </span>
                    )}
                  </div>

                  {/* Top segment: User info */}
                  <div className="space-y-3 min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-700 dark:text-slate-300 text-xs shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h6 className="text-xs font-black text-slate-800 dark:text-white truncate">
                          {req.userName}
                        </h6>
                        <span className="text-[10px] text-slate-400 font-medium font-mono truncate block flex items-center gap-1">
                          <Mail className="w-3 h-3 text-slate-400" />
                          {req.userEmail}
                        </span>
                      </div>
                    </div>

                    {/* Money & Account numbers */}
                    <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-850 rounded-xl space-y-2 font-sans">
                      {req.type === "ad_promotion" ? (
                        <>
                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-slate-400 font-bold uppercase tracking-wider">
                              {language === "bn" ? "প্রোমোশন প্যাকেজ:" : "Promo Package:"}
                            </span>
                            <span className="font-extrabold text-amber-500 font-mono">
                              {req.packageName || (req.adTier === "featured" ? "Diamond Top Spot" : req.adTier === "premium" ? "Premium Slider" : "Basic Boost")}
                            </span>
                          </div>

                          <div className="flex justify-between items-center text-[11px] border-t border-slate-200/40 dark:border-slate-800/40 pt-1.5">
                            <span className="text-slate-400">
                              {language === "bn" ? "পার্ট টাইটেল:" : "Listing Part:"}
                            </span>
                            <span className="font-black text-slate-700 dark:text-slate-300 truncate max-w-[130px]" title={req.listingTitle}>
                              {req.listingTitle || "Ad Listing"}
                            </span>
                          </div>

                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-slate-400">
                              {language === "bn" ? "মেয়াদকাল:" : "Ad Duration:"}
                            </span>
                            <span className="font-bold text-slate-700 dark:text-slate-300">
                              {req.durationDays || (req.adTier === "featured" ? 12 : req.adTier === "premium" ? 6 : 3)} Days
                            </span>
                          </div>

                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-slate-400">
                              {language === "bn" ? "পেমেন্ট প্রাপ্তি:" : "Amount paid:"}
                            </span>
                            <span className="font-extrabold text-emerald-500 font-mono">
                              ৳{req.amount?.toLocaleString() || "0"}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">{language === "bn" ? "অনুরোধকৃত বাজেট:" : "Requested Wallet:"}</span>
                            <span className="text-sm font-black text-amber-500 font-mono">৳{req.amount.toLocaleString()}</span>
                          </div>
                        </>
                      )}

                      <div className="flex justify-between items-center text-[11px] border-t border-slate-200/40 dark:border-slate-800/40 pt-1.5">
                        <span className="text-slate-400">
                          {language === "bn" ? "UddoktaPay লেনদেন আইডি:" : "UddoktaPay Transaction ID:"}
                        </span>
                        <span className="font-extrabold text-slate-850 dark:text-slate-200 font-mono select-all shrink-0 uppercase truncate max-w-[130px]" title={req.txId}>
                          {req.txId || "—"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions segment */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-850 flex items-center justify-between gap-2.5 mt-3">
                    <span className="text-[9px] text-slate-400 font-mono">
                      {new Date(req.createdAt).toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>

                    {req.status === "pending" && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => handleRejectRequest(req)}
                          disabled={actionLoadingId !== null}
                          className="p-1 px-2.5 text-[10px] font-bold text-red-500 hover:text-white bg-red-500/10 hover:bg-red-500 rounded-lg border border-red-500/20 transition flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          title={language === "bn" ? "বাতিল" : "Reject"}
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{language === "bn" ? "বাতিল" : "Reject"}</span>
                        </button>
                        <button
                          onClick={() => handleApproveRequest(req)}
                          disabled={actionLoadingId !== null}
                          className="p-1 px-2.5 text-[10px] font-bold text-emerald-500 hover:text-white bg-emerald-500/10 hover:bg-emerald-500 rounded-lg border border-emerald-500/20 transition flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          title={language === "bn" ? "অনুমোদন করুন" : "Approve and Add Budget"}
                        >
                          {actionLoadingId === req.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>{language === "bn" ? "মঞ্জুর" : "Approve"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
