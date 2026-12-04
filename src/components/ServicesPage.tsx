import { useEffect, useMemo, useState } from "react";
import { X, Gift, Loader2, PlayCircle, Zap } from "lucide-react";
import { supabase } from "../supabase";
import { nativeFetch } from "../utils/nativeFetch";
import { apiUrl } from "../utils/apiBase";
import { isRewardedSupported, preloadRewarded, showRewarded } from "../utils/rewardedAds";
import type { PartListing, SupportedLanguage } from "../types";

const COST_2 = 15;
const COST_7 = 50;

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
  const [count, setCount] = useState<number | null>(null);
  const [adReady, setAdReady] = useState(false);
  const [busy, setBusy] = useState<"watch" | "claim" | null>(null);
  const [msg, setMsg] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [boosted, setBoosted] = useState<Set<string>>(new Set());

  // ব্যাক বাটন চাপলে শুধু এই পেজ বন্ধ হবে (অ্যাপ থেকে বের হবে না)।
  useEffect(() => {
    try { window.history.pushState({ gbServices: 1 }, ""); } catch (_) {}
    const onPop = () => onClose();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const closeNow = () => { try { window.history.back(); } catch (_) { onClose(); } };

  useEffect(() => {
    if (!user || !supported) return;
    let alive = true;
    callDraw({ action: "reward_status" }).then((r) => { if (alive && r.ok) setCount(Number(r.data.count) || 0); });
    preloadRewarded().then((ok) => { if (alive) setAdReady(ok); });
    return () => { alive = false; };
  }, [user?.uid]);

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
      setMsg(bn ? `✅ আপনার পোস্ট এখন ${days} দিনের জন্য ফিচার্ড বিজ্ঞাপন!` : `✅ Your listing is featured for ${days} days!`);
    } else {
      setMsg(r.data.error || (bn ? "কিছু ভুল হয়েছে।" : "Something went wrong."));
    }
    setBusy(null);
  };

  const c = count ?? 0;
  const btn = "w-full py-2.5 rounded-xl font-black text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2";

  return (
    <div className="fixed inset-0 z-[110] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <div className="sticky top-0 z-10 flex items-center gap-2 px-3 py-3 bg-emerald-600 text-white shadow-md">
        <Gift className="w-5 h-5 shrink-0" />
        <h2 className="flex-1 text-base font-black">{bn ? "সার্ভিস" : "Services"}</h2>
        <button type="button" onClick={closeNow} className="p-1.5 rounded-full hover:bg-emerald-700 cursor-pointer" aria-label="close">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-3 max-w-3xl mx-auto space-y-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-amber-500" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{bn ? "ফ্রি বুস্ট" : "Free Boost"}</h3>
          </div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
            {bn
              ? `ভিডিও বিজ্ঞাপন দেখে জমান: ${COST_2}টায় ২ দিন, ${COST_7}টায় ৭ দিনের ফ্রি ফিচার্ড বিজ্ঞাপন।`
              : `Watch video ads: ${COST_2} for 2 days, ${COST_7} for 7 days of free featured ad.`}
          </p>

          {!supported ? (
            <p className="text-xs font-bold text-amber-600">{bn ? "এই সুবিধা শুধু অ্যাপে পাওয়া যায়।" : "Available in the app only."}</p>
          ) : !user ? (
            <button type="button" onClick={onLogin} className={btn + " bg-amber-500 text-slate-950"}>
              {bn ? "লগইন করুন" : "Log in"}
            </button>
          ) : (
            <>
              <div>
                <div className="flex justify-between text-[11px] font-black text-slate-600 dark:text-slate-300 mb-1">
                  <span>{bn ? "জমা ভিডিও" : "Videos watched"}</span>
                  <span>{count === null ? "..." : c} / {COST_7}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: Math.min(100, (c / COST_7) * 100) + "%" }} />
                </div>
              </div>

              <button type="button" onClick={watch} disabled={busy !== null || !adReady || c >= COST_7} className={btn + " bg-red-600 text-white"}>
                {busy === "watch" ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                <span>
                  {c >= COST_7
                    ? (bn ? "সর্বোচ্চ জমা হয়েছে" : "Maximum reached")
                    : adReady
                    ? (bn ? "ভিডিও দেখুন (+১)" : "Watch video (+1)")
                    : (bn ? "বিজ্ঞাপন লোড হচ্ছে..." : "Loading ad...")}
                </span>
              </button>

              {eligible.length > 0 ? (
                <select
                  value={activeId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                >
                  {eligible.map((l) => (
                    <option key={l.id} value={l.id}>{l.title}</option>
                  ))}
                </select>
              ) : (
                <p className="text-xs font-bold text-slate-500">{bn ? "বুস্ট করার মতো কোনো পোস্ট নেই। আগে একটি পোস্ট করুন।" : "No listing to boost. Post one first."}</p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => claim(2)} disabled={busy !== null || c < COST_2 || !activeId} className={btn + " bg-emerald-600 text-white"}>
                  {bn ? "২ দিনের বুস্ট" : "2-day boost"}
                </button>
                <button type="button" onClick={() => claim(7)} disabled={busy !== null || c < COST_7 || !activeId} className={btn + " bg-emerald-700 text-white"}>
                  {bn ? "৭ দিনের বুস্ট" : "7-day boost"}
                </button>
              </div>
            </>
          )}

          {msg && <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
