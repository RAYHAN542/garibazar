import { useEffect, useMemo, useRef, useState } from "react";
import { X, Gift, Loader2, PlayCircle, Zap, ArrowLeft, ChevronRight, Check, UserPlus, Store } from "lucide-react";
import { supabase } from "../supabase";
import { nativeFetch } from "../utils/nativeFetch";
import { apiUrl } from "../utils/apiBase";
import { isRewardedSupported, preloadRewarded, showRewarded } from "../utils/rewardedAds";
import type { PartListing, SupportedLanguage } from "../types";
import InvitePage from "./InvitePage";
import { canShare, shareLink } from "../utils/shareLink";

const COST_2 = 15;
const COST_7 = 50;
// হোম পেজের আসল স্ক্রিনশটের উপরের অর্ধেক (public/boost-sample.jpg)
const SAMPLE_SRC = "/boost-sample.jpg";

type View = "list" | "boost" | "invite";
type MyPost = { id: string; title: string; price: number | null; img: string };

async function callDraw(body: Record<string, unknown>): Promise<{ ok: boolean; data: any }> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) return { ok: false, data: { error: "সেশনের মেয়াদ শেষ। আবার লগইন করুন।" } };
  const res = await nativeFetch(apiUrl("/api/draw"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  let data: any = {};
  try {
    const raw = await res.text();
    data = raw ? JSON.parse(raw) : {};
  } catch (_) {}
  return { ok: res.ok, data };
}

export default function ServicesPage({
  language,
  user,
  listings,
  onLogin,
  onClose,
}: {
  language: SupportedLanguage;
  user: any;
  listings: PartListing[];
  onLogin: () => void;
  onClose: () => void;
}) {
  const bn = language === "bn";
  const supported = isRewardedSupported();
  const [view, setView] = useState<View>("list");
  const viewRef = useRef<View>("list");
  const [count, setCount] = useState<number | null>(null);
  const [adReady, setAdReady] = useState(false);
  const [busy, setBusy] = useState<"watch" | "claim" | null>(null);
  const [msg, setMsg] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [boosted, setBoosted] = useState<Set<string>>(new Set());
  const [mine, setMine] = useState<MyPost[] | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => { viewRef.current = view; }, [view]);

  // ব্যাক বাটন: ফ্রি বুস্ট পেজ থেকে তালিকায়, তালিকা থেকে বন্ধ (অ্যাপ থেকে বের হবে না)।
  useEffect(() => {
    try { window.history.pushState({ gbServices: 1 }, ""); } catch (_) {}
    const onPop = () => {
      if (viewRef.current !== "list") {
        setView("list");
        try { window.history.pushState({ gbServices: 1 }, ""); } catch (_) {}
      } else {
        onClose();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const shareShop = async () => {
    if (!user?.uid) { onLogin(); return; }
    const url = "https://garibazar.shop/?seller=" + encodeURIComponent(user.uid);
    const text = bn ? "আমার সব গাড়ি ও পার্টস গাড়ি বাজারে দেখুন:" : "See all my cars and parts on Gari Bazar:";
    try {
      if (canShare()) {
        await shareLink({ title: "গাড়ি বাজার", text, url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text + " " + url);
      }
    } catch (_) {}
  };
  const closeNow = () => {
    viewRef.current = "list";
    try { window.history.back(); } catch (_) { onClose(); }
  };

  useEffect(() => {
    if (view !== "boost" || !user || !supported) return;
    let alive = true;
    callDraw({ action: "reward_status" }).then((r) => { if (alive && r.ok) setCount(Number(r.data.count) || 0); });
    preloadRewarded().then((ok) => { if (alive) setAdReady(ok); });
    return () => { alive = false; };
  }, [view, user?.uid]);

  // নিজের সব পোস্ট সরাসরি ডাটাবেস থেকে (হোম ফিডের সীমিত তালিকা থেকে না)
  useEffect(() => {
    if (view !== "boost" || !user?.uid) return;
    let alive = true;
    (async () => {
      const { data, error } = await supabase
        .from("listings")
        .select("id,title,price,images,is_ad,is_sold")
        .eq("seller_id", user.uid)
        .order("created_at", { ascending: false })
        .limit(300);
      if (!alive || error || !data) return;
      setMine(
        (data as any[])
          .filter((r) => !r.is_sold && !r.is_ad)
          .map((r) => ({
            id: String(r.id),
            title: String(r.title || ""),
            price: r.price === null || r.price === undefined ? null : Number(r.price),
            img: Array.isArray(r.images) && typeof r.images[0] === "string" ? r.images[0] : "",
          }))
      );
    })();
    return () => { alive = false; };
  }, [view, user?.uid]);

  const fallback: MyPost[] = useMemo(
    () =>
      listings
        .filter((l) => l.sellerId === user?.uid && !l.isAd)
        .map((l) => ({
          id: l.id,
          title: l.title || "",
          price: Number((l as any).price) || null,
          img: (l as any).images?.[0] || (l as any).image || "",
        })),
    [listings, user?.uid]
  );
  const eligible = useMemo(() => (mine ?? fallback).filter((p) => !boosted.has(p.id)), [mine, fallback, boosted]);
  const shownList = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? eligible.filter((p) => p.title.toLowerCase().includes(t)) : eligible;
  }, [eligible, q]);
  // ইউজার নিজে না বাছলে কোনো পোস্ট নির্বাচিত থাকবে না
  const activeId = selectedId && eligible.some((p) => p.id === selectedId) ? selectedId : "";

  const watch = async () => {
    setMsg("");
    setBusy("watch");
    const done = await showRewarded();
    if (done) {
      const r = await callDraw({ action: "reward_watch" });
      if (r.ok) {
        setCount(Number(r.data.count) || 0);
        if (!r.data.counted) setMsg(bn ? "একটু থেমে আবার দেখুন।" : "Wait a moment and try again.");
      } else {
        setMsg(r.data.error || (bn ? "কিছু ভুল হয়েছে।" : "Something went wrong."));
      }
    } else {
      setMsg(bn ? "ভিডিও শেষ পর্যন্ত দেখলে তবেই গোনা হবে।" : "Watch the full video to count.");
    }
    setBusy(null);
    setAdReady(await preloadRewarded());
  };

  const claim = async (days: 2 | 7) => {
    setMsg("");
    if (!activeId) { setMsg(bn ? "আগে তালিকা থেকে একটি পোস্ট বাছুন।" : "Pick a listing first."); return; }
    setBusy("claim");
    const r = await callDraw({ action: "reward_claim", days, listingId: activeId });
    if (r.ok) {
      setCount(Number(r.data.remaining) || 0);
      setBoosted((prev) => new Set(prev).add(activeId));
      setSelectedId("");
      setMsg(bn ? `✅ আপনার পোস্ট এখন ${days === 2 ? "২" : "৭"} দিনের জন্য ফিচার্ড বিজ্ঞাপন!` : `✅ Your listing is featured for ${days} days!`);
    } else {
      setMsg(r.data.error || (bn ? "কিছু ভুল হয়েছে।" : "Something went wrong."));
    }
    setBusy(null);
  };

  const c = count ?? 0;
  const btn = "w-full py-2.5 rounded-xl font-black text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2";
  const hideBroken = (e: any) => { (e.currentTarget as HTMLImageElement).style.display = "none"; };
  const fmtPrice = (p: number | null) => (p && p > 0 ? "৳" + p.toLocaleString("en-IN") : (bn ? "মূল্য জানতে যোগাযোগ করুন" : "Contact for price"));

  const optionCard = (days: 2 | 7, cost: number) => {
    const enough = c >= cost;
    const shown = Math.min(c, cost);
    const disabled = busy !== null || (enough ? !activeId : !adReady);
    return (
      <div key={days} className="rounded-2xl border border-emerald-500/50 bg-white dark:bg-slate-900 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-black text-slate-900 dark:text-white">{bn ? `${days === 2 ? "২" : "৭"} দিনের বুস্ট` : `${days}-day boost`}</span>
          <span className="text-[11px] font-black text-slate-500 dark:text-slate-400">{count === null ? "..." : shown} / {cost} {bn ? "ভিডিও" : "videos"}</span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div className="h-full bg-emerald-500" style={{ width: Math.min(100, (shown / cost) * 100) + "%" }} />
        </div>
        {days === 2 && enough && c < COST_7 && (
          <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 leading-snug">
            {bn
              ? `এখন নিলে ২ দিনের বুস্ট পাবেন এবং ${COST_2}টা ভিডিও খরচ হবে। ৭ দিনের বুস্ট চাইলে নিচের ৭ দিনের কার্ডে আরও দেখতে থাকুন (${c}/${COST_7})।`
              : `Taking it now gives a 2-day boost and uses ${COST_2} videos. For 7 days, keep watching in the 7-day card below (${c}/${COST_7}).`}
          </p>
        )}
        <button type="button" onClick={() => (enough ? claim(days) : watch())} disabled={disabled} className={btn + (enough ? " bg-emerald-600 text-white" : " bg-red-600 text-white")}>
          {busy !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : enough ? <Zap className="w-4 h-4" /> : <PlayCircle className="w-4 h-4" />}
          <span>
            {enough
              ? (activeId ? (bn ? (days === 2 ? "২ দিনের বুস্ট নিন" : "৭ দিনের বুস্ট নিন") : ("Take " + days + "-day boost")) : (bn ? "আগে একটি পোস্ট বাছুন" : "Pick a listing first"))
              : adReady
              ? (bn ? "ভিডিও দেখুন (+১)" : "Watch video (+1)")
              : (bn ? "বিজ্ঞাপন লোড হচ্ছে..." : "Loading ad...")}
          </span>
        </button>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[110] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <div className="sticky top-0 z-20 flex items-center gap-2 px-3 py-3 bg-emerald-600 text-white shadow-md" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}>
        {view !== "list" ? (
          <button type="button" onClick={() => { setMsg(""); setView("list"); }} className="p-1.5 -ml-1 rounded-full hover:bg-emerald-700 cursor-pointer" aria-label="back">
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : (
          <Gift className="w-5 h-5 shrink-0" />
        )}
        <h2 className="flex-1 text-base font-black">{view === "boost" ? (bn ? "ফ্রি বুস্ট" : "Free Boost") : view === "invite" ? (bn ? "বন্ধুকে ইনভাইট" : "Invite Friends") : (bn ? "সার্ভিস" : "Services")}</h2>
        <button type="button" onClick={closeNow} className="p-1.5 rounded-full hover:bg-emerald-700 cursor-pointer" aria-label="close">
          <X className="w-5 h-5" />
        </button>
      </div>

      {view === "list" ? (
        <div className="p-3 max-w-3xl mx-auto space-y-2.5">
          <button type="button" onClick={() => setView("boost")} className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-emerald-400 p-4 flex items-center gap-3 cursor-pointer active:scale-[0.99] transition">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0"><Zap className="w-6 h-6" /></div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-slate-900 dark:text-white">{bn ? "ফ্রি বুস্ট" : "Free Boost"}</p>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-snug">{bn ? "ভিডিও দেখে নিজের পোস্ট ২ বা ৭ দিন উপরে রাখুন" : "Watch videos to keep your listing on top for 2 or 7 days"}</p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
          <button type="button" onClick={() => setView("invite")} className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-emerald-400 p-4 flex items-center gap-3 cursor-pointer active:scale-[0.99] transition">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0"><UserPlus className="w-6 h-6" /></div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-slate-900 dark:text-white">{bn ? "বন্ধুকে ইনভাইট করুন" : "Invite Friends"}</p>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-snug">{bn ? "৫ জন বন্ধুকে ইনভাইট করে ৭ দিনের ফ্রি বুস্ট পান" : "Invite 5 friends and get a free 7-day ads boost"}</p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
          <button type="button" onClick={shareShop} className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-emerald-400 p-4 flex items-center gap-3 cursor-pointer active:scale-[0.99] transition">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0"><Store className="w-6 h-6" /></div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-slate-900 dark:text-white">{bn ? "আমার দোকানের লিংক শেয়ার করুন" : "Share my shop link"}</p>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-snug">{bn ? "আপনার সব পোস্ট একটা লিংকে, ফেসবুক ও WhatsApp-এ পাঠান" : "All your listings in one link for Facebook and WhatsApp"}</p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
        </div>
      ) : view === "invite" ? (
        <InvitePage language={language} user={user} listings={listings} onLogin={onLogin} />
      ) : (
        <div className="p-3 max-w-3xl mx-auto space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 p-4 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{bn ? "বুস্ট করলে লাভ কী?" : "Why boost?"}</h3>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 text-center">
              {bn ? "বুস্ট করলে আপনার পোস্ট হোম পেজে এই দুই জায়গায় সবার আগে দেখা যাবে 👇" : "A boosted listing shows first in these two places on the home page 👇"}
            </p>

            {/* হোম পেজের আসল ছবি (উপরের অর্ধেক) + সবুজ দাগে বুস্ট করা জায়গা */}
            <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 min-h-[12rem]">
              <img src={SAMPLE_SRC} alt="" className="w-full h-auto block" onError={hideBroken} />
              <div className="pointer-events-none absolute left-[2%] right-[2%] top-[28.2%] h-[29.8%] rounded-2xl border-[3px] border-emerald-400" />
              <span className="pointer-events-none absolute left-[5%] top-[28.2%] -translate-y-1/2 text-[10px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded-full shadow">
                {bn ? "১. ব্যানারে ঘুরে ঘুরে দেখা যায়" : "1. Rotates in the banner"}
              </span>
              <div className="pointer-events-none absolute left-[1%] right-[1%] top-[62%] bottom-[0.5%] rounded-2xl border-[3px] border-emerald-400" />
              <span className="pointer-events-none absolute left-[5%] top-[62%] -translate-y-1/2 text-[10px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded-full shadow">
                {bn ? "২. \"AD\" কার্ডে সবার আগে" : "2. First in the \"AD\" cards"}
              </span>
            </div>
            <p className="text-[10px] font-bold text-slate-400 text-center">{bn ? "(এটা নমুনা, এখানকার পোস্ট অন্য সেলারদের)" : "(sample, these listings belong to other sellers)"}</p>

            <ul className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1.5 leading-relaxed">
              <li>{bn ? "📌 হোম পেজের একদম উপরে, \"AD\" ব্যাজসহ সবার আগে দেখা যায়।" : "📌 Shown first at the top of the home page with an \"AD\" badge."}</li>
              <li>{bn ? "👀 সাধারণ পোস্টের চেয়ে কয়েক গুণ বেশি মানুষ দেখে।" : "👀 Seen by several times more people than a normal listing."}</li>
              <li>{bn ? "📞 বেশি মানুষ দেখলে বেশি কল ও মেসেজ আসে, তাই জলদি বিক্রির সম্ভাবনা বাড়ে।" : "📞 More views mean more calls and messages, so a faster sale is more likely."}</li>
              <li>{bn ? "🆓 একদম ফ্রি, শুধু ভিডিও বিজ্ঞাপন দেখতে হবে।" : "🆓 Completely free, you just watch video ads."}</li>
            </ul>
          </div>

          {!supported ? (
            <p className="text-xs font-bold text-amber-600 text-center">{bn ? "ভিডিও দেখার সুবিধা শুধু অ্যাপে পাওয়া যায়।" : "Watching videos is available in the app only."}</p>
          ) : !user ? (
            <button type="button" onClick={onLogin} className={btn + " bg-amber-500 text-slate-950"}>
              {bn ? "শুরু করতে লগইন করুন" : "Log in to start"}
            </button>
          ) : (
            <div className="space-y-3">
              {eligible.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-black text-slate-500 dark:text-slate-400">
                    {bn ? `কোন পোস্ট বুস্ট করবেন? (${eligible.length}টির মধ্যে একটি বেছে নিন)` : `Which listing? (pick one of ${eligible.length})`}
                  </p>
                  {eligible.length > 5 && (
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder={bn ? "নাম লিখে খুঁজুন..." : "Search by name..."}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                    />
                  )}
                  <div className="max-h-72 overflow-y-auto space-y-1.5 pr-0.5">
                    {shownList.length === 0 ? (
                      <p className="text-xs font-bold text-slate-500 py-2 text-center">{bn ? "কোনো পোস্ট পাওয়া যায়নি।" : "No match."}</p>
                    ) : (
                      shownList.map((p) => {
                        const sel = p.id === activeId;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedId(p.id)}
                            className={"w-full text-left flex items-center gap-2.5 p-2 rounded-xl border-2 cursor-pointer " + (sel ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900")}
                          >
                            <div className="w-12 h-12 rounded-lg bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
                              {p.img ? <img src={p.img} alt="" className="w-full h-full object-cover block" referrerPolicy="no-referrer" onError={hideBroken} /> : null}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-black text-slate-900 dark:text-white line-clamp-2 leading-snug">{p.title}</p>
                              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{fmtPrice(p.price)}</p>
                            </div>
                            {sel && <Check className="w-5 h-5 text-emerald-600 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs font-bold text-slate-500">{bn ? "বুস্ট করার মতো কোনো পোস্ট নেই। আগে একটি পোস্ট করুন।" : "No listing to boost. Post one first."}</p>
              )}
              {optionCard(2, COST_2)}
              {optionCard(7, COST_7)}
              {msg && <p className="text-xs font-bold text-slate-700 dark:text-slate-200 text-center">{msg}</p>}
            </div>
          )}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{bn ? "কীভাবে পাবেন?" : "How to get it"}</h3>
            <ol className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
              <li>{bn ? "১. ছোট ভিডিও বিজ্ঞাপন দেখুন। প্রতিটা শেষ পর্যন্ত দেখলে ১টা করে জমা হবে।" : "1. Watch short video ads. Each full view adds 1."}</li>
              <li>{bn ? `২. ${COST_2}টা জমলে ২ দিনের, ${COST_7}টা জমলে ৭ দিনের বুস্ট নিতে পারবেন।` : `2. ${COST_2} videos = 2 days, ${COST_7} videos = 7 days.`}</li>
              <li>{bn ? "৩. নিজের পোস্ট বেছে \"বুস্ট নিন\" চাপুন। সাথে সাথে লাইভ।" : "3. Pick your listing and tap \"Take boost\". It goes live immediately."}</li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
