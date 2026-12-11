import { useEffect, useState } from "react";
import { PlayCircle, UserPlus, X } from "lucide-react";
import { isRewardedSupported } from "../utils/rewardedAds";
import ServicesPage from "./ServicesPage";
import { supabase } from "../supabase";
import type { SupportedLanguage } from "../types";

// হোম পেজের আসল স্ক্রিনশটের উপরের অর্ধেক (public/boost-sample.jpg)
const SAMPLE_SRC = "/boost-sample.jpg";

type Info = { language: SupportedLanguage; uid: string; listingId: string };

// পোস্ট করার পর সেলারকে ফ্রি বুস্টের দুটো উপায় দেখায়: ভিডিও দেখে, অথবা বন্ধুকে ইনভাইট করে।
export default function PostBoostPrompt() {
  const [info, setInfo] = useState<Info | null>(null);
  const [step, setStep] = useState<"prompt" | "boost" | "invite">("prompt");

  useEffect(() => {
    let timer = 0;
    const onPosted = (e: any) => {
      const d = e?.detail || {};
      if (!d.uid || !d.listingId) return;
      window.clearTimeout(timer);
      const started = Date.now();
      const tick = async () => {
        // দৈনিক ফ্রী লটারি খোলা থাকলে সেটা বন্ধ হওয়া পর্যন্ত অপেক্ষা (সর্বোচ্চ ২ মিনিট)
        if (document.getElementById("close-lottery-modal-btn") && Date.now() - started < 120000) {
          timer = window.setTimeout(tick, 600);
          return;
        }
        // লটারিতে জিতে পোস্ট আগেই বুস্ট হয়ে গেলে এই পপআপ আর দেখানো হবে না
        try {
          const { data } = await supabase.from("listings").select("is_ad").eq("id", String(d.listingId)).maybeSingle();
          if (data && (data as any).is_ad) return;
        } catch (_) {}
        setInfo({ language: d.language as SupportedLanguage, uid: String(d.uid), listingId: String(d.listingId) });
        setStep("prompt");
      };
      timer = window.setTimeout(tick, 1300);
    };
    window.addEventListener("gari:post-success", onPosted);
    return () => {
      window.removeEventListener("gari:post-success", onPosted);
      window.clearTimeout(timer);
    };
  }, []);

  if (!info) return null;
  const bn = info.language === "bn";
  const close = () => setInfo(null);
  const hideBroken = (e: any) => { (e.currentTarget as HTMLImageElement).style.display = "none"; };
  const canWatch = isRewardedSupported();

  if (step !== "prompt") {
    return (
      <div className="fixed inset-0 z-[140]">
        <ServicesPage
          language={info.language}
          user={{ uid: info.uid }}
          listings={[]}
          onLogin={close}
          onClose={close}
          initialView={step}
          preselectId={info.listingId}
        />
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center" onClick={close}>
      <div className="absolute inset-0 bg-black/55"></div>
      <div
        className="relative w-full max-w-md max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl p-4 space-y-3"
        style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" onClick={close} className="absolute top-3 right-3 p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="close">
          <X className="w-5 h-5" />
        </button>

        <div className="pr-8">
          <h3 className="text-base font-black text-slate-900 dark:text-white">{bn ? "🎉 আপনার পোস্ট হয়ে গেছে!" : "🎉 Your listing is posted!"}</h3>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
            {bn ? "ফ্রিতে বুস্ট করে আরও বেশি ক্রেতার কাছে পৌঁছান" : "Boost it for free and reach more buyers"}
          </p>
        </div>

        <p className="text-xs font-bold text-slate-600 dark:text-slate-300 text-center">
          {bn ? "বুস্ট করলে আপনার পোস্ট হোম পেজে এই দুই জায়গায় সবার আগে দেখা যাবে 👇" : "A boosted listing shows first in these two places on the home page 👇"}
        </p>

        <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 min-h-[10rem]">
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

        {canWatch && (
          <button
            type="button"
            onClick={() => setStep("boost")}
            className="w-full text-left rounded-2xl border-2 border-red-500 bg-red-50 dark:bg-red-900/20 p-3 flex items-start gap-3 cursor-pointer active:scale-[0.99] transition"
          >
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0"><PlayCircle className="w-5 h-5" /></div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-slate-900 dark:text-white">{bn ? "ভিডিও দেখে ফ্রি বুস্ট" : "Watch videos, boost free"}</p>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                {bn ? "১৫টা ছোট ভিডিও দেখলে ২ দিন, ৫০টা দেখলে ৭ দিন আপনার পোস্ট সবার আগে থাকবে।" : "Watch 15 short videos for 2 days, or 50 videos for 7 days, with your listing on top."}
              </p>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => setStep("invite")}
          className="w-full text-left rounded-2xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 p-3 flex items-start gap-3 cursor-pointer active:scale-[0.99] transition"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><UserPlus className="w-5 h-5" /></div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black text-slate-900 dark:text-white">{bn ? "বন্ধুকে ইনভাইট করে ফ্রি বুস্ট" : "Invite friends, boost free"}</p>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
              {bn ? "৫ জন বন্ধু আপনার লিংক থেকে অ্যাপ ইনস্টল করলে ৭ দিন আপনার পোস্ট সবার আগে থাকবে।" : "When 5 friends install the app from your link, your listing stays on top for 7 days."}
            </p>
          </div>
        </button>

        <button type="button" onClick={close} className="w-full py-2 text-xs font-bold text-slate-400 cursor-pointer">
          {bn ? "পরে করবো" : "Maybe later"}
        </button>
      </div>
    </div>
  );
}
