import { useEffect, useMemo, useState } from "react";
import { Loader2, Zap, Share2, Check } from "lucide-react";
import { supabase } from "../supabase";
import { nativeFetch } from "../utils/nativeFetch";
import { apiUrl } from "../utils/apiBase";
import { canShare, shareLink } from "../utils/shareLink";
import type { PartListing, SupportedLanguage } from "../types";

type MyPost = { id: string; title: string; price: number | null; img: string };
type Invite = { code: string | null; installs: number; perReward: number; claimed: number; available: number; toNext: number };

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

export default function InvitePage({
  language,
  user,
  listings,
  onLogin,
}: {
  language: SupportedLanguage;
  user: any;
  listings: PartListing[];
  onLogin: () => void;
}) {
  const bn = language === "bn";
  const [invite, setInvite] = useState<Invite | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [boosted, setBoosted] = useState<Set<string>>(new Set());
  const [mine, setMine] = useState<MyPost[] | null>(null);
  const [q, setQ] = useState("");

  const loadInvite = async () => {
    const r = await callDraw({ action: "referral_status" });
    if (r.ok && r.data && typeof r.data === "object") {
      setInvite(r.data as Invite);
      setLoadFailed(false);
    } else {
      setLoadFailed(true);
    }
  };
  useEffect(() => {
    if (!user?.uid) return;
    loadInvite();
  }, [user?.uid]);

  const canClaim = !!invite && invite.available > 0;
  // নিজের পোস্টের তালিকা সবসময় আনা হয়, যাতে ৫ জন পূর্ণ হওয়ার আগেই ইউজার তালিকাটা দেখতে পায়
  useEffect(() => {
    if (!user?.uid) return;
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
  }, [user?.uid]);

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
  const activeId = selectedId && eligible.some((p) => p.id === selectedId) ? selectedId : "";

  const inviteLink = invite?.code
    ? "https://play.google.com/store/apps/details?id=shop.garibazar.twa&referrer=ref%3D" + invite.code
    : "";

  const shareInvite = async () => {
    if (!inviteLink) return;
    const text = bn
      ? "গাড়ি বাজার অ্যাপে গাড়ি ও পার্টস কেনাবেচা করুন। এই লিংক থেকে ইনস্টল করুন:"
      : "Buy and sell cars and parts on Gari Bazar. Install from this link:";
    try {
      if (canShare()) {
        await shareLink({ title: "গাড়ি বাজার", text, url: inviteLink });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text + " " + inviteLink);
        setMsg(bn ? "লিংক কপি হয়েছে।" : "Link copied.");
      }
    } catch (_) {}
  };

  const claimInvite = async () => {
    setMsg("");
    if (!canClaim) return;
    if (!activeId) { setMsg(bn ? "আগে তালিকা থেকে একটি পোস্ট বাছুন।" : "Pick a listing first."); return; }
    setBusy(true);
    const r = await callDraw({ action: "referral_claim", listingId: activeId });
    if (r.ok) {
      setBoosted((prev) => new Set(prev).add(activeId));
      setSelectedId("");
      setMsg(bn ? "✅ আপনার পোস্ট এখন ৭ দিনের জন্য ফিচার্ড বিজ্ঞাপন!" : "✅ Your listing is featured for 7 days!");
      loadInvite();
    } else {
      setMsg(r.data.error || (bn ? "কিছু ভুল হয়েছে।" : "Something went wrong."));
    }
    setBusy(false);
  };

  const per = invite ? invite.perReward : 5;
  const progress = invite ? invite.perReward - invite.toNext : 0;
  const btn = "w-full py-2.5 rounded-xl font-black text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2";
  const hideBroken = (e: any) => { (e.currentTarget as HTMLImageElement).style.display = "none"; };
  const fmtPrice = (p: number | null) => (p && p > 0 ? "৳" + p.toLocaleString("en-IN") : (bn ? "মূল্য জানতে যোগাযোগ করুন" : "Contact for price"));

  return (
    <div className="p-3 max-w-3xl mx-auto space-y-4">
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 p-4 space-y-3">
        <h3 className="text-sm font-black text-slate-900 dark:text-white">{bn ? "বুস্ট করলে লাভ কী?" : "Why boost?"}</h3>
        <p className="text-xs font-bold text-slate-600 dark:text-slate-300 text-center">
          {bn ? "বুস্ট করলে আপনার পোস্ট হোম পেজে এই দুই জায়গায় সবার আগে দেখা যাবে 👇" : "A boosted listing shows first in these two places on the home page 👇"}
        </p>
        <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 min-h-[12rem]">
          <img src="/boost-sample.jpg" alt="" className="w-full h-auto block" onError={hideBroken} />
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
          <li>{bn ? "🆓 একদম ফ্রি, শুধু ৫ জন বন্ধুকে অ্যাপে আনুন।" : "🆓 Completely free, just bring 5 friends to the app."}</li>
        </ul>
      </div>
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 p-4 space-y-2">
        <h3 className="text-sm font-black text-slate-900 dark:text-white">{bn ? "বন্ধুকে ইনভাইট করে ফ্রি বুস্ট পান" : "Invite friends, get a free boost"}</h3>
        <ol className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
          <li>{bn ? "১. নিচের বাটনে চেপে আপনার ইনভাইট লিংক বন্ধুদের পাঠান।" : "1. Tap the button below and send your invite link to friends."}</li>
          <li>{bn ? "২. বন্ধু ওই লিংক থেকে অ্যাপ ইনস্টল করে খুললে ১ জন গোনা হবে।" : "2. Each friend who installs from your link and opens the app counts as 1."}</li>
          <li>{bn ? "৩. ৫ জন পূর্ণ হলে নিজের একটি পোস্ট বেছে ৭ দিনের বুস্ট নিন।" : "3. At 5 friends, pick one of your listings for a 7-day boost."}</li>
        </ol>
        <p className="text-[11px] font-bold text-slate-400 leading-snug">{bn ? "প্রত্যেক বন্ধুর আলাদা ফোন হতে হবে। যাদের ফোনে আগে থেকেই অ্যাপ ছিল, তারা গোনা হবে না।" : "Each friend needs a different phone. People who already had the app are not counted."}</p>
      </div>

      {!user ? (
        <button type="button" onClick={onLogin} className={btn + " bg-amber-500 text-slate-950"}>
          {bn ? "শুরু করতে লগইন করুন" : "Log in to start"}
        </button>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl border border-amber-400/60 bg-white dark:bg-slate-900 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-slate-900 dark:text-white">{bn ? "আপনার ইনভাইট" : "Your invites"}</span>
              <span className="text-[11px] font-black text-slate-500 dark:text-slate-400">{invite ? progress : "..."} / {per}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div className="h-full bg-amber-500" style={{ width: Math.min(100, (progress / per) * 100) + "%" }} />
            </div>
            {invite && (
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {bn ? `মোট ${invite.installs} জন ইনস্টল করেছে, ${invite.claimed}টি বুস্ট নিয়েছেন।` : `${invite.installs} installs in total, ${invite.claimed} boost(s) used.`}
              </p>
            )}
            {loadFailed && <p className="text-xs font-bold text-amber-600">{bn ? "তথ্য আনা যায়নি। পরে আবার চেষ্টা করুন।" : "Could not load. Try again later."}</p>}
            <button type="button" onClick={shareInvite} disabled={!inviteLink} className={btn + " bg-amber-500 text-slate-950"}>
              <Share2 className="w-4 h-4" />
              <span>{bn ? "ইনভাইট লিংক শেয়ার করুন" : "Share invite link"}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <p className={"text-xs font-black " + (canClaim ? "text-emerald-600" : "text-slate-600 dark:text-slate-300")}>
              {canClaim
                ? (bn ? `🎉 আপনার ${invite!.available}টি ৭ দিনের বুস্ট পাওনা আছে। কোন পোস্ট বুস্ট করবেন?` : `🎉 You have ${invite!.available} boost(s) to use. Pick a listing:`)
                : (bn
                    ? `কোন পোস্ট বুস্ট করবেন? ৫ জন পূর্ণ হলে এই তালিকা থেকে একটি বেছে নিতে পারবেন (আরও ${invite ? invite.toNext : per} জন বাকি)।`
                    : `Which listing? At ${per} friends you can pick one from this list (${invite ? invite.toNext : per} to go).`)}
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
              {eligible.length === 0 ? (
                <p className="text-xs font-bold text-slate-500 py-2 text-center">{bn ? "বুস্ট করার মতো কোনো পোস্ট নেই। আগে একটি পোস্ট করুন।" : "No listing to boost. Post one first."}</p>
              ) : shownList.length === 0 ? (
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
            <button type="button" onClick={claimInvite} disabled={busy || !activeId || !canClaim} className={btn + " bg-emerald-600 text-white"}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              <span>
                {!canClaim
                  ? (bn ? "৫ জন পূর্ণ হলে বুস্ট নিতে পারবেন" : "Available at 5 friends")
                  : activeId
                  ? (bn ? "৭ দিনের বুস্ট নিন" : "Take 7-day boost")
                  : (bn ? "আগে একটি পোস্ট বাছুন" : "Pick a listing first")}
              </span>
            </button>
          </div>
          {msg && <p className="text-xs font-bold text-slate-700 dark:text-slate-200 text-center">{msg}</p>}
        </div>
      )}
    </div>
  );
}
