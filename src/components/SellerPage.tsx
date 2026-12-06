import { useEffect, useState } from "react";
import { X, MapPin, Star, Share2 } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { supabase } from "../supabase";
import { canShare, shareLink } from "../utils/shareLink";
import { PlayStoreStrip } from "./PlayStoreInstall";

type Row = { id: string; title: string; price: number | null; img: string; location: string };

const getSellerId = (): string => {
  try {
    const q = new URLSearchParams(window.location.search).get("seller");
    if (q) return q;
    const m = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]{1,64})\/?$/);
    return m ? m[1] : "";
  } catch (_) {
    return "";
  }
};

// বিক্রেতার নিজের পেজ: garibazar.shop/?seller=আইডি লিংকে ওই বিক্রেতার সব সক্রিয় পোস্ট দেখায়।
export default function SellerPage() {
  const [sellerId, setSellerId] = useState<string>(() => getSellerId());
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [own, setOwn] = useState(false);
  const [total, setTotal] = useState<number | null>(null);

  const clearParam = () => {
    try { const p = window.location.pathname; window.history.replaceState(null, "", p.startsWith("/s/") ? "/" : p); } catch (_) {}
  };
  const close = () => {
    try { window.history.back(); } catch (_) { setSellerId(""); clearParam(); }
  };

  useEffect(() => {
    if (!sellerId) return;
    try { window.history.pushState({ gbSeller: 1 }, ""); } catch (_) {}
    (window as any).__gbSellerOpen = true;
    const onPop = () => {
      setSellerId("");
      clearParam();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      (window as any).__gbSellerOpen = false;
    };
  }, [sellerId]);

  useEffect(() => {
    if (!sellerId) return;
    let alive = true;
    setRows(null);
    setFailed(false);
    (async () => {
      const { data, error } = await supabase
        .from("listings")
        .select("id,title,price,images,location,seller_name,seller_rating,is_sold,is_deleted,expires_at,created_at")
        .eq("seller_id", sellerId)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(300);
      if (!alive) return;
      if (error || !data) {
        setFailed(true);
        setRows([]);
        return;
      }
      const all = data as any[];
      const now = Date.now();
      const live = all.filter((r) => !r.is_sold && (!r.expires_at || new Date(r.expires_at).getTime() > now));
      setName(String(live[0]?.seller_name || all[0]?.seller_name || ""));
      const rt = Number(all[0]?.seller_rating);
      setRating(Number.isFinite(rt) && rt > 0 ? rt : null);
      setRows(
        live.map((r) => ({
          id: String(r.id),
          title: String(r.title || ""),
          price: r.price === null || r.price === undefined ? null : Number(r.price),
          img: Array.isArray(r.images) && typeof r.images[0] === "string" ? r.images[0] : "",
          location: String(r.location || ""),
        }))
      );
    })();
    return () => { alive = false; };
  }, [sellerId]);

  useEffect(() => {
    const h = (e: any) => {
      const id = String(e?.detail || "");
      if (id) { setOwn(true); setSellerId(id); }
    };
    window.addEventListener("gari:open-seller", h);
    return () => window.removeEventListener("gari:open-seller", h);
  }, []);

  const shareThis = async () => {
    const url = "https://garibazar.shop/s/" + encodeURIComponent(sellerId);
    const cnt = total ?? rows?.length ?? 0;
    const text = "🚗 " + (name ? name + "-এর " : "") + (cnt ? cnt.toLocaleString("bn-BD") + "টি " : "") + "গাড়ি ও পার্টস একসাথে! অ্যাপে ফ্রি দেখুন 👇";
    try {
      if (canShare()) {
        await shareLink({ title: "গাড়ি বাজার", text, url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text + " " + url);
      }
    } catch (_) {}
  };

  useEffect(() => {
    if (!sellerId) return;
    let alive = true;
    setTotal(null);
    (async () => {
      const { data } = await supabase
        .from("listings")
        .select("is_sold,expires_at")
        .eq("seller_id", sellerId)
        .eq("is_deleted", false)
        .limit(2000);
      if (!alive || !data) return;
      const now = Date.now();
      setTotal((data as any[]).filter((r) => !r.is_sold && (!r.expires_at || new Date(r.expires_at).getTime() > now)).length);
    })();
    return () => { alive = false; };
  }, [sellerId]);

  const openListing = (id: string) => {
    window.location.href = "/?listing=" + encodeURIComponent(id);
  };
  const hideBroken = (e: any) => { (e.currentTarget as HTMLImageElement).style.display = "none"; };
  const fmtPrice = (p: number | null) => (p && p > 0 ? "৳" + p.toLocaleString("en-IN") : "মূল্য জানতে যোগাযোগ করুন");

  if (!sellerId) return null;
  const inApp = (() => {
    try {
      return Capacitor.isNativePlatform() || window.matchMedia("(display-mode: standalone)").matches || document.referrer.startsWith("android-app://");
    } catch (_) {
      return false;
    }
  })();

  return (
    <div className="fixed inset-0 z-[120] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <div className="sticky top-0 z-10 flex items-center gap-2 px-3 py-3 bg-emerald-600 text-white shadow-md" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-black truncate">{name || "বিক্রেতার পেজ"}</h2>
          <p className="text-[11px] font-bold text-emerald-100 flex items-center gap-2">
            {rows ? <span>{total ?? rows.length}টি বিজ্ঞাপন</span> : <span>লোড হচ্ছে...</span>}
            {rating ? (
              <span className="inline-flex items-center gap-0.5">
                <Star className="w-3 h-3 fill-current" />
                {rating.toFixed(1)}
              </span>
            ) : null}
          </p>
        </div>
        <button type="button" onClick={shareThis} className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-xs font-black cursor-pointer" aria-label="share">
          <Share2 className="w-4 h-4" />
          <span>শেয়ার</span>
        </button>
        <button type="button" onClick={close} className="p-1.5 rounded-full hover:bg-emerald-700 cursor-pointer" aria-label="close">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-3 max-w-3xl mx-auto space-y-3">
        {own && (
          <div className="rounded-2xl border border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 p-3 space-y-2">
            <p className="text-sm font-black text-emerald-700 dark:text-emerald-300">📣 আপনার দোকান সবাইকে জানান!</p>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
              এই লিংকে আপনার সব গাড়ি ও পার্টস একসাথে দেখা যায়। ফেসবুক, ইনস্টাগ্রাম আর WhatsApp-এ লিংকটা ছড়িয়ে দিন। যত বেশি মানুষ দেখবে, তত বেশি কল আসবে, আর জলদি বিক্রি হবে।
            </p>
            <div className="flex flex-wrap gap-1.5 text-[11px] font-black">
              <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white">Facebook</span>
              <span className="px-2 py-0.5 rounded-full bg-pink-600 text-white">Instagram</span>
              <span className="px-2 py-0.5 rounded-full bg-green-600 text-white">WhatsApp</span>
            </div>
            <button type="button" onClick={shareThis} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer">
              <Share2 className="w-4 h-4" />
              <span>এখনই শেয়ার করুন</span>
            </button>
          </div>
        )}
        {!inApp && <PlayStoreStrip language="bn" medium="seller_page" />}
        {rows === null ? (
          <p className="text-xs font-bold text-slate-500 text-center py-10">লোড হচ্ছে...</p>
        ) : rows.length === 0 ? (
          <p className="text-xs font-bold text-slate-500 text-center py-10">
            {failed ? "তথ্য আনা যায়নি। পরে আবার চেষ্টা করুন।" : "এই বিক্রেতার এখন কোনো সক্রিয় বিজ্ঞাপন নেই।"}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {rows.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => openListing(r.id)}
                className="text-left rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer active:scale-[0.98] transition"
              >
                <div className="aspect-[4/3] bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  {r.img ? <img src={r.img} alt="" className="w-full h-full object-cover block" referrerPolicy="no-referrer" loading="lazy" onError={hideBroken} /> : null}
                </div>
                <div className="p-2 space-y-0.5">
                  <p className="text-xs font-black text-slate-900 dark:text-white line-clamp-2 leading-snug">{r.title}</p>
                  <p className="text-[12px] font-black text-emerald-600">{fmtPrice(r.price)}</p>
                  {r.location ? (
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-0.5 truncate">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{r.location}</span>
                    </p>
                  ) : null}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
