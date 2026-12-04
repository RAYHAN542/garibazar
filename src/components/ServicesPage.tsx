import { useEffect, useMemo, useRef, useState } from "react";
import { X, Gift, Loader2, PlayCircle, Zap, ArrowLeft, ChevronRight } from "lucide-react";
import { supabase } from "../supabase";
import { nativeFetch } from "../utils/nativeFetch";
import { apiUrl } from "../utils/apiBase";
import { isRewardedSupported, preloadRewarded, showRewarded } from "../utils/rewardedAds";
import type { PartListing, SupportedLanguage } from "../types";

const COST_2 = 15;
const COST_7 = 50;
const SAMPLE_IMG = "https://img.garibazar.shop/images/595491e1-bca7-4629-a5d0-ebee34cd1194/75b6c534-4c62-4142-9219-f4b68a5d88d3.webp";
const SAMPLE_TITLE = "Yamaha R15 V3";

type View = "list" | "boost";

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

  useEffect(() => { viewRef.current = view; }, [view]);

  // ব্যাক বাটন: ফ্রি বুস্ট পেজ থেকে তালিকায়, তালিকা থেকে বন্ধ (অ্যাপ থেকে বের হবে না)।
  useEffect(() => {
    try { window.history.pushState({ gbServices: 1 }, ""); } catch (_) {}
    const onPop = () => {
      if (viewRef.current === "boost") {
        setView("list");
        try { window.history.pushState({ gbServices: 1 }, ""); } catch (_) {}
      } else {
        onClose();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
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

  const eligible = useMemo(
    () => listings.filter((l) => l.sellerId === user?.uid && !l.isAd && !boosted.has(l.id)),
    [listings, user?.uid, boosted]
  );
  const activeId = selectedId && eligible.some((l) => l.id === selectedId) ? selectedId : eligible[0]?.id || "";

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
    if (!activeId) { setMsg(bn ? "আগে একটি পোস্ট করুন।" : "Post a listing first."); return; }
    setBusy("claim");
    const r = await callDraw({ action: "reward_claim", days, listingId: activeId });
    if (r.ok) {
      setCount(Number(r.data.remaining) || 0);
      setBoosted((prev) => new Set(prev).add(activeId));
      setMsg(bn ? `✅ আপনার পোস্ট এখন ${days === 2 ? "২" : "৭"} দিনের জন্য ফিচার্ড বিজ্ঞাপন!` : `✅ Your listing is featured for ${days} days!`);
    } else {
      setMsg(r.data.error || (bn ? "কিছু ভুল হয়েছে।" : "Something went wrong."));
    }
    setBusy(null);
  };

  const c = count ?? 0;
  const btn = "w-full py-2.5 rounded-xl font-black text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2";
  const hideBroken = (e: any) => { (e.currentTarget as HTMLImageElement).style.display = "none"; };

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
        <button type="button" onClick={() => (enough ? claim(days) : watch())} disabled={disabled} className={btn + (enough ? " bg-emerald-600 text-white" : " bg-red-600 text-white")}>
          {busy !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : enough ? <Zap className="w-4 h-4" /> : <PlayCircle className="w-4 h-4" />}
          <span>
            {enough
              ? (bn ? "বুস্ট নিন" : "Take boost")
              : adReady
              ? (bn ? "ভিডিও দেখুন (+১)" : "Watch video (+1)")
              : (bn ? "বিজ্ঞাপন লোড হচ্ছে..." : "Loading ad...")}
          </span>
        </button>
      </div>
    );
  };

  const adBadge = <span className="absolute top-1.5 right-1.5 z-10 text-[9px] font-black bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded">AD</span>;

  return (
    <div className="fixed inset-0 z-[110] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <div className="sticky top-0 z-20 flex items-center gap-2 px-3 py-3 bg-emerald-600 text-white shadow-md">
        {view === "boost" ? (
          <button type="button" onClick={() => { setMsg(""); setView("list"); }} className="p-1.5 -ml-1 rounded-full hover:bg-emerald-700 cursor-pointer" aria-label="back">
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : (
          <Gift className="w-5 h-5 shrink-0" />
        )}
        <h2 className="flex-1 text-base font-black">{view === "boost" ? (bn ? "ফ্রি বুস্ট" : "Free Boost") : (bn ? "সার্ভিস" : "Services")}</h2>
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
        </div>
      ) : (
        <div className="p-3 max-w-3xl mx-auto space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 p-4 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{bn ? "বুস্ট করলে লাভ কী?" : "Why boost?"}</h3>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 text-center">
              {bn ? "হোম পেজে আপনার পোস্ট এভাবে সবার আগে দেখা যাবে 👇" : "Your listing shows first on the home page like this 👇"}
            </p>

            {/* হোম পেজের অর্ধেকের নমুনা */}
            <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 overflow-hidden">
              <div className="h-7 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center px-3 text-[10px] font-bold text-slate-400 mb-2">
                🔍 {bn ? "গাড়ি ও পার্টস খুঁজুন..." : "Search cars and parts..."}
              </div>
              <div className="relative rounded-xl overflow-hidden mb-2.5 bg-slate-200 dark:bg-slate-800">
                {adBadge}
                <img src={SAMPLE_IMG} alt="" className="w-full h-32 object-cover block" referrerPolicy="no-referrer" onError={hideBroken} />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2">
                  <p className="text-xs font-black text-white">{SAMPLE_TITLE}</p>
                </div>
              </div>
              <p className="text-[10px] font-black tracking-widest text-amber-600 mb-1.5">PREMIUM SPONSORED SPOTLIGHTS</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative rounded-xl border-2 border-amber-500 overflow-hidden bg-white dark:bg-slate-900 ring-4 ring-emerald-400/60">
                  {adBadge}
                  <div className="h-24 bg-slate-200 dark:bg-slate-800">
                    <img src={SAMPLE_IMG} alt="" className="w-full h-24 object-cover block" referrerPolicy="no-referrer" onError={hideBroken} />
                  </div>
                  <div className="p-1.5">
                    <p className="text-[11px] font-black text-slate-900 dark:text-white truncate">{SAMPLE_TITLE}</p>
                    <p className="text-[9px] font-bold text-emerald-600">{bn ? "আপনার পোস্ট এখানে" : "Your listing here"}</p>
                  </div>
                </div>
                <div className="relative rounded-xl border-2 border-amber-500/40 overflow-hidden bg-white dark:bg-slate-900 opacity-60">
                  {adBadge}
                  <div className="h-24 bg-slate-200 dark:bg-slate-800" />
                  <div className="p-1.5 space-y-1">
                    <div className="h-2 rounded bg-slate-200 dark:bg-slate-700 w-3/4" />
                    <div className="h-2 rounded bg-slate-200 dark:bg-slate-700 w-1/2" />
                  </div>
                </div>
              </div>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-slate-50 dark:from-slate-950 to-transparent" />
            </div>
            <p className="text-[10px] font-bold text-slate-400 text-center">{bn ? "(এটা নমুনা)" : "(sample)"}</p>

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
                <div className="space-y-1">
                  <p className="text-[11px] font-black text-slate-500 dark:text-slate-400">{bn ? "কোন পোস্ট বুস্ট করবেন?" : "Which listing?"}</p>
                  <select
                    value={activeId}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    {eligible.map((l) => (
                      <option key={l.id} value={l.id}>{l.title}</option>
                    ))}
                  </select>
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
