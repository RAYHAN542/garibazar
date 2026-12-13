import React, { useEffect, useState } from "react";
import { X, Plus, ChevronRight, Truck, MapPin, Loader2 } from "lucide-react";
import type { PartListing, SupportedLanguage } from "../types";
import { fetchShopProducts } from "../utils/listingsApi";
import ShopProductForm, { SHOP_CATS, DELIVERY } from "./ShopProductForm";
import ShopPage from "./ShopPage";

interface Props {
  language: SupportedLanguage; isAdmin: boolean; fallbackUrl: string; currentUser: any;
  onClose: () => void; onViewListing: (l: PartListing) => void; onLoginPrompt?: () => void;
}

export default function ShopMarket({ language, isAdmin, fallbackUrl, currentUser, onClose, onViewListing, onLoginPrompt }: Props) {
  const bn = language === "bn";
  const L = (b: string, e: string) => (bn ? b : e);
  const [cat, setCat] = useState("all");
  const [items, setItems] = useState<PartListing[] | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [darazOpen, setDarazOpen] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!isAdmin) { setItems([]); return; }
    setItems(null);
    fetchShopProducts(cat).then((r) => { if (alive) setItems(r); }, () => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [cat, reload]);

  const sell = () => {
    if (!currentUser?.uid) { if (onLoginPrompt) onLoginPrompt(); return; }
    setFormOpen(true);
  };

  // 🔒 (2026-12-13) নতুন শপ আপাতত শুধু অ্যাডমিনের জন্য; ভিজিটরকে "শীঘ্রই আসছে" (Daraz বাটন থাকে)
  if (!isAdmin) {
    return (
      <div className="fixed inset-0 z-[90] bg-slate-50 dark:bg-slate-950 flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="flex items-center justify-between px-4 py-3 bg-orange-500 text-white">
          <h2 className="text-lg font-black">{L("অনলাইন শপ", "Online Shop")}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 cursor-pointer"><X className="w-6 h-6" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-5 text-center">
            <p className="text-3xl mb-2">🛍️</p>
            <h3 className="text-lg font-black text-slate-900 dark:text-white">{L("নতুন আপডেট শীঘ্রই আসছে", "New update coming soon")}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
              {L("গাড়ি ও বাইকের পার্টস, এক্সেসরিজ এখানে সবাই বিক্রি করতে পারবে, আর ক্রেতা সরাসরি কল বা চ্যাটে কিনবে। আর কিছুদিন অপেক্ষা করুন।", "Soon everyone will be able to sell car and bike parts and accessories here. Buyers will call or chat the seller directly.")}
            </p>
          </div>
          <button type="button" onClick={() => setDarazOpen(true)} className="mt-4 w-full flex items-center justify-between px-4 py-3 rounded-2xl border border-orange-300 dark:border-orange-500/40 bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 font-bold text-sm cursor-pointer">
            <span>{L("Daraz-এর সেরা পণ্য দেখুন", "See top picks on Daraz")}</span><ChevronRight className="w-5 h-5" />
          </button>
        </div>
        {darazOpen && <ShopPage language={language} isAdmin={isAdmin} fallbackUrl={fallbackUrl} onClose={() => setDarazOpen(false)} />}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[90] bg-slate-50 dark:bg-slate-950 flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="flex items-center justify-between px-4 py-3 bg-orange-500 text-white">
        <h2 className="text-lg font-black">{L("অনলাইন শপ", "Online Shop")}</h2>
        <div className="flex items-center gap-2">
          <button type="button" onClick={sell} className="bg-white text-orange-600 font-black text-sm rounded-full px-4 py-1.5 flex items-center gap-1 cursor-pointer"><Plus className="w-4 h-4" />{L("বিক্রি করুন", "Sell")}</button>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 cursor-pointer"><X className="w-6 h-6" /></button>
        </div>
      </div>
      <div className="px-3 py-2 flex gap-2 overflow-x-auto bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        {[{ id: "all", bn: "সব", en: "All" }, ...SHOP_CATS].map((c) => (
          <button key={c.id} type="button" onClick={() => setCat(c.id)} className={"shrink-0 px-3.5 py-1.5 rounded-full border text-xs cursor-pointer " + (cat === c.id ? "bg-amber-500 text-slate-950 border-amber-500 font-bold" : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300")}>{bn ? c.bn : c.en}</button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {items === null ? (
          <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>
        ) : items.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">{L("এখনও কোনো পণ্য নেই। প্রথম পণ্যটা আপনিই দিন!", "No products yet. Be the first to sell!")}</p>
            <button type="button" onClick={sell} className="bg-amber-500 text-slate-950 font-black rounded-full px-6 py-2.5 cursor-pointer">{L("পণ্য পোস্ট করুন (ফ্রি)", "Post a product (free)")}</button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {items.map((l) => {
              const img = l.image || (l.images && l.images[0]) || "";
              const info = l.shopInfo;
              const old = info?.oldPrice && info.oldPrice > Number(l.price) ? info.oldPrice : 0;
              const off = old ? Math.round(((old - Number(l.price)) / old) * 100) : 0;
              const del = DELIVERY.find((d) => d.id === info?.delivery);
              return (
                <button key={l.id} type="button" onClick={() => onViewListing(l)} className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden cursor-pointer active:scale-[0.99]">
                  <div className="relative aspect-square bg-slate-100 dark:bg-slate-800">
                    {img && <img src={img} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                    {off > 0 && <span className="absolute top-1.5 left-1.5 bg-red-500 text-white text-[10px] font-black rounded-md px-1.5 py-0.5">-{off}%</span>}
                    {info?.condition === "used" && <span className="absolute top-1.5 right-1.5 bg-slate-900/70 text-white text-[10px] font-bold rounded-md px-1.5 py-0.5">{L("ব্যবহৃত", "Used")}</span>}
                  </div>
                  <div className="p-2.5">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{l.title}</p>
                    <p className="mt-0.5">
                      <span className="text-sm font-black text-amber-600 dark:text-amber-400">{Number(l.price) > 0 ? "৳" + Number(l.price).toLocaleString("en-IN") : L("আলোচনা সাপেক্ষ", "Negotiable")}</span>
                      {old > 0 && <span className="ml-1.5 text-[11px] text-slate-400 line-through">৳{old.toLocaleString("en-IN")}</span>}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {del ? <><Truck className="w-3 h-3 inline -mt-0.5" /> {bn ? del.bn : del.en}</> : <><MapPin className="w-3 h-3 inline -mt-0.5" /> {l.location}</>}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        <button type="button" onClick={() => setDarazOpen(true)} className="mt-4 w-full flex items-center justify-between px-4 py-3 rounded-2xl border border-orange-300 dark:border-orange-500/40 bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 font-bold text-sm cursor-pointer">
          <span>{L("Daraz-এর সেরা পণ্য দেখুন", "See top picks on Daraz")}</span><ChevronRight className="w-5 h-5" />
        </button>
      </div>
      {darazOpen && <ShopPage language={language} isAdmin={isAdmin} fallbackUrl={fallbackUrl} onClose={() => setDarazOpen(false)} />}
      {formOpen && <ShopProductForm language={language} currentUser={currentUser} onLoginPrompt={onLoginPrompt} onClose={() => setFormOpen(false)} onPosted={() => { setFormOpen(false); setCat("all"); setReload((n) => n + 1); }} />}
    </div>
  );
}
