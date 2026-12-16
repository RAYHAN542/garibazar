import { useEffect, useState } from "react";
import { X, Loader2 } from "lucide-react";
import { ListingCard } from "./ListingCard";
import { fetchSoldListings } from "../utils/listingsApi";
import { PartListing, SupportedLanguage } from "../types";

export default function SoldListingsPage({ language, onClose, onSelect }: { language: SupportedLanguage; onClose: () => void; onSelect: (l: PartListing) => any }) {
  const bn = language === "bn";
  const [items, setItems] = useState<PartListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(true);
  const load = async (before?: string) => {
    setLoading(true);
    try {
      const rows = await fetchSoldListings(before, 40);
      setItems((p) => [...p, ...rows]);
      setMore(rows.length === 40);
    } catch (_) { setMore(false); }
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);
  return (
    <div className="fixed inset-0 z-[70] bg-white dark:bg-slate-950 overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-white/95 dark:bg-slate-950/95 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-black text-slate-900 dark:text-white">{bn ? "বিক্রিত গাড়ি" : "Sold"}</h2>
        <button onClick={onClose} className="p-1 text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
      </div>
      <p className="px-4 pt-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        {bn ? "এগুলো বিক্রি হয়ে গেছে বা অনেক পুরনো। কল করার আগে নিশ্চিত হয়ে নিন।" : "These are sold or old. Confirm before calling."}
      </p>
      <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-4">
        {items.map((l) => (
          <ListingCard key={l.id} listing={l} language={language} onViewDetails={onSelect} onPromoteClick={() => {}} />
        ))}
      </div>
      <div className="flex justify-center py-4">
        {loading ? <Loader2 className="w-5 h-5 animate-spin text-amber-500" /> : more && items.length > 0 ? (
          <button onClick={() => load(String(items[items.length - 1].createdAt))} className="px-6 py-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">{bn ? "আরো দেখুন" : "Load More"}</button>
        ) : items.length === 0 ? <span className="text-xs text-slate-400">{bn ? "কিছু নেই" : "Nothing yet"}</span> : null}
      </div>
    </div>
  );
}
