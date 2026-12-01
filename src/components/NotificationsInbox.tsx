import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import { ArrowLeft, Bell, Plus } from "lucide-react";
import { PartListing, SupportedLanguage } from "../types";
import { loadInterest } from "../utils/feedRanker";
import { markNotifSeen } from "../utils/notifSeen";
import SavedSearchesPanel from "./SavedSearchesPanel";

// 🔔 নোটিফিকেশন ইনবক্স পেজ: ঘণ্টা চাপলে খোলে।
// কার্ডগুলো অ্যাপেই বানানো হয় (সার্ভার/খরচ লাগে না): ফোনে জমা পছন্দ (feedRanker) + লোড হওয়া পোস্ট থেকে।
//  - "Still looking for X?"  : বেশি দেখা মডেলের নতুন মিল
//  - "সেরা অফার"            : পছন্দের ব্র্যান্ডের পোস্ট
//  - "মিস করবেন না"         : গত ২ দিনের নতুন পোস্ট (পছন্দের ধরনে)
//  - "১ মিনিটে বিজ্ঞাপন দিন" : বিক্রেতা হওয়ার কার্ড

interface Props {
  language: SupportedLanguage;
  listings: PartListing[];
  notifOff: boolean;
  onEnable: () => void;
  onClose: () => void;
  onSelect: (l: PartListing) => void;
  onSell: () => void;
}

interface Card {
  id: string;
  kind: "list" | "sell" | "push" | "comment";
  chatId?: string;
  listingId?: string;
  title: string;
  sub: string;
  date: string;
  items: PartListing[];
}

const isCommentTitle = (t: string): boolean => t.startsWith("আপনার পোস্টে নতুন কমেন্ট") || t.startsWith("আপনার কমেন্টে উত্তর");
const bnNum = (n: number, bn: boolean): string => bn ? String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(n);
const norm = (v: unknown): string => (v == null ? "" : String(v)).trim().toLowerCase();
const cap = (s: string): string => s.replace(/\b\w/g, (c) => c.toUpperCase());
const pic = (l: PartListing): string => l.image || (l.images && l.images[0]) || "";
const ts = (l: PartListing): number => {
  const t = new Date(l.createdAt as any).getTime();
  return Number.isFinite(t) ? t : 0;
};
const top = (map: Record<string, number>, min: number, n: number): string[] =>
  Object.entries(map || {})
    .filter(([, v]) => v >= min)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k]) => k);

const SUB_LABEL: Record<string, [string, string]> = {
  car: ["গাড়ি", "cars"],
  bike: ["বাইক", "bikes"],
  truck: ["ট্রাক", "trucks"],
  other_heavy_equipment: ["হেভি ইকুইপমেন্ট", "heavy equipment posts"],
};

export default function NotificationsInbox({ language, listings, notifOff, onEnable, onClose, onSelect, onSell }: Props) {
  const bn = language === "bn";
  const ownEntry = useRef(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // ফোনের back বোতাম এই পেজ বন্ধ করে (VideoFeed-এর মতো একটা history entry নিজের)
  useEffect(() => {
    try {
      window.history.pushState({ gbNotif: true }, "");
      ownEntry.current = true;
    } catch (_) {}
    const onPop = () => {
      ownEntry.current = false;
      onClose();
    };
    markNotifSeen();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const [serverNotifs, setServerNotifs] = useState<any[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("gari_comment_seen") || "[]"); } catch (_) { return []; }
  });
  useEffect(() => {
    let alive = true;
    supabase
      .from("user_notifications")
      .select("id, title, body, listing_id, created_at")
      .eq("kind", "comment")
      .order("created_at", { ascending: false })
      .limit(30)
      .then(({ data }: any) => { if (alive && Array.isArray(data)) setServerNotifs(data); }, () => {});
    return () => { alive = false; };
  }, []);
  const openComment = (card: Card) => {
    try {
      const next = [card.id.replace("cmt-", ""), ...seenIds].slice(0, 200);
      localStorage.setItem("gari_comment_seen", JSON.stringify(next));
      setSeenIds(next);
    } catch (_) {}
    window.dispatchEvent(new CustomEvent("gari_push_target", { detail: { listingId: card.listingId, focus: "comments" } }));
  };

  const leave = (after?: () => void) => {
    if (ownEntry.current) {
      try { window.history.back(); } catch (_) {}
      window.setTimeout(() => {
        onClose();
        if (after) after();
      }, 80);
    } else {
      onClose();
      if (after) after();
    }
  };

  const fmtDate = (l?: PartListing): string => {
    if (!l) return "";
    const t = ts(l);
    if (!t) return "";
    try {
      return new Date(t).toLocaleDateString(bn ? "bn-BD" : "en-US", { month: "short", day: "numeric" });
    } catch (_) {
      return "";
    }
  };

  const baseCards = useMemo<Card[]>(() => {
    const out: Card[] = [];
    const pushCards: Card[] = [];
    try {
      const saved = JSON.parse(localStorage.getItem("gari_push_inbox") || "[]");
      for (const p of saved) {
        if (!p || (!p.chatId && !p.listingId)) continue;
        pushCards.push({
          id: "push-" + p.id,
          kind: "push",
          title: p.title || (p.chatId ? (bn ? "নতুন মেসেজ" : "New message") : (bn ? "পোস্ট দেখুন" : "View post")),
          sub: p.body || (p.chatId ? (bn ? "আপনাকে একটি মেসেজ পাঠানো হয়েছে" : "You received a message") : ""),
          date: (() => { try { return new Date(p.ts).toLocaleDateString(bn ? "bn-BD" : "en-US", { month: "short", day: "numeric" }); } catch (_) { return ""; } })(),
          items: [],
          chatId: p.chatId || "",
          listingId: p.listingId || "",
        });
      }
    } catch (_) {}
    try {
      const alive = listings.filter((l) => !l.isSold && !!pic(l)).sort((a, b) => ts(b) - ts(a));
      const it = loadInterest();
      const used = new Set<string>();

      // 1) বেশি দেখা মডেলের নতুন মিল
      for (const m of top(it.m, 2, 2)) {
        const items = alive
          .filter((l) => {
            const lm = norm(l.model);
            return lm.length >= 3 && (lm.includes(m) || m.includes(lm));
          })
          .slice(0, 6);
        if (items.length === 0) continue;
        items.forEach((i) => used.add(i.id));
        out.push({
          id: "m-" + m,
          kind: "list",
          title: bn ? `${cap(m)}: ${bnNum(items.length, bn)}টা নতুন মিলেছে` : `${cap(m)}: ${items.length} new match${items.length > 1 ? "es" : ""}`,
          sub: bn ? "আপনার খোঁজা গাড়ির মতো পোস্ট, দাম দেখুন" : "Similar to what you searched, tap to see prices",
          date: fmtDate(items[0]),
          items,
        });
      }

      // 2) পছন্দের ব্র্যান্ডের সেরা অফার
      for (const b of top(it.b, 1, 2)) {
        const items = alive.filter((l) => norm(l.brand) === b && !used.has(l.id)).slice(0, 6);
        if (items.length === 0) continue;
        items.forEach((i) => used.add(i.id));
        out.push({
          id: "b-" + b,
          kind: "list",
          title: bn ? `${cap(b)}-র ${bnNum(items.length, bn)}টা নতুন পোস্ট` : `${items.length} new ${cap(b)} post${items.length > 1 ? "s" : ""}`,
          sub: bn ? "আপনার পছন্দের ব্র্যান্ড, ট্যাপ করে দেখুন" : "A brand you like, tap to see",
          date: fmtDate(items[0]),
          items,
        });
      }

      // 3) গত ২ দিনের নতুন পোস্ট (পছন্দের ধরনে, না থাকলে সব)
      const cutoff = (() => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); return d0.getTime(); })();
      const fresh = alive.filter((l) => ts(l) > cutoff);
      const topSub = top(it.s, 1, 1)[0];
      const freshSub = topSub ? fresh.filter((l) => norm(l.subCategory) === topSub) : [];
      const pool = freshSub.length > 0 ? freshSub : fresh;
      if (pool.length > 0) {
        const lbl = SUB_LABEL[freshSub.length > 0 ? topSub : ""];
        const what = lbl ? (bn ? lbl[0] : lbl[1]) : bn ? "পোস্ট" : "posts";
        out.push({
          id: "fresh",
          kind: "list",
          title: bn ? `আজ ${bnNum(pool.length, bn)}টা নতুন ${what}` : `${pool.length} new ${what} today`,
          sub: bn ? "ট্যাপ করে সব দেখুন" : "Tap to see all",
          date: fmtDate(pool[0]),
          items: pool.slice(0, 50),
        });
      }

      // ইতিহাস/নতুন কিছুই না থাকলে সর্বশেষ পোস্ট
      if (out.length === 0 && alive.length > 0) {
        out.push({
          id: "latest",
          kind: "list",
          title: bn ? "নতুন পোস্ট দেখুন" : "See what's new",
          sub: bn ? "সর্বশেষ গাড়ি ও পার্টস" : "Latest cars and parts",
          date: fmtDate(alive[0]),
          items: alive.slice(0, 6),
        });
      }
    } catch (_) {}
    return [...pushCards, ...out];
  }, [listings, language]);

  const commentCards: Card[] = serverNotifs
    .filter((r) => r && r.listing_id && !seenIds.includes(String(r.id)) && Date.now() - new Date(r.created_at).getTime() < 14 * 86400000)
    .map((r) => ({
      id: "cmt-" + r.id,
      kind: "comment" as const,
      listingId: String(r.listing_id),
      title: String(r.title || ""),
      sub: String(r.body || ""),
      date: (() => { try { return new Date(r.created_at).toLocaleDateString(bn ? "bn-BD" : "en-US", { month: "short", day: "numeric" }); } catch (_) { return ""; } })(),
      items: [],
    }));
  const cards: Card[] = [...commentCards, ...baseCards.filter((c) => !(c.kind === "push" && !!c.listingId && isCommentTitle(c.title)))];

  const priceText = (l: PartListing): string => {
    const p = Number(l.price);
    return Number.isFinite(p) && p > 0 ? "৳ " + Math.round(p).toLocaleString("en-IN") : bn ? "আলোচনা সাপেক্ষ" : "Negotiable";
  };

  return (
    <div className="fixed inset-0 z-[110] flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-white">
      <div className="flex items-center gap-3 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] border-b border-slate-200 dark:border-slate-800">
        <button type="button" onClick={() => leave()} className="p-1 cursor-pointer" aria-label="Back">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-lg font-black">{bn ? "নোটিফিকেশন" : "Notifications"}</h2>
      </div>

      <div className="flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        {notifOff && (
          <button
            type="button"
            onClick={onEnable}
            className="w-full flex items-center gap-2 px-4 py-3 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-sm font-extrabold text-left cursor-pointer"
          >
            <Bell className="w-4 h-4 shrink-0" />
            <span className="flex-1">{bn ? "নোটিফিকেশন বন্ধ আছে। চালু করুন" : "Notifications are off. Turn them on"}</span>
            <span className="px-3 py-1 rounded-full bg-amber-500 text-slate-950 text-xs font-black">{bn ? "চালু" : "On"}</span>
          </button>
        )}

        <SavedSearchesPanel language={language} />

        {cards.length === 0 && (
          <p className="px-4 py-10 text-center text-sm font-semibold text-slate-400">{bn ? "এখনো কোনো নোটিফিকেশন নেই" : "No notifications yet"}</p>
        )}
        {cards.map((card) => {
          const isSell = card.kind === "sell";
          const open = openId === card.id;
          return (
            <div key={card.id} className="border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => (isSell ? leave(onSell) : card.kind === "comment" ? leave(() => openComment(card)) : card.kind === "push" ? leave(() => { try { const kept = JSON.parse(localStorage.getItem("gari_push_inbox") || "[]").filter((x: any) => "push-" + x.id !== card.id); localStorage.setItem("gari_push_inbox", JSON.stringify(kept)); } catch (_) {} window.dispatchEvent(new CustomEvent("gari_push_target", { detail: { listingId: card.listingId, chatId: card.chatId } })); }) : setOpenId(open ? null : card.id))}
                className="w-full flex items-start gap-3 px-4 py-3.5 text-left cursor-pointer active:bg-slate-100 dark:active:bg-slate-900"
              >
                {isSell || card.kind === "push" || card.kind === "comment" ? (
                  <div className="w-16 h-16 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                    {card.kind === "push" || card.kind === "comment" ? <Bell className="w-7 h-7" /> : <Plus className="w-8 h-8" />}
                  </div>
                ) : (
                  <div className="w-16 h-16 rounded-xl overflow-hidden grid grid-cols-2 grid-rows-2 gap-px bg-slate-300 dark:bg-slate-700 shrink-0">
                    {[0, 1, 2, 3].map((i) =>
                      card.items[i] ? (
                        <img key={i} src={pic(card.items[i])} alt="" loading="lazy" className="w-full h-full object-cover" />
                      ) : (
                        <div key={i} className="bg-slate-200 dark:bg-slate-800" />
                      )
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-extrabold leading-snug">{card.title}</h3>
                    <span className="text-[11px] text-slate-400 font-bold shrink-0">{card.date}</span>
                  </div>
                  <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400 font-semibold leading-snug">{card.sub}</p>
                </div>
              </button>

              {open && (
                <div className="px-4 pb-3 space-y-2">
                  {card.items.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => leave(() => onSelect(l))}
                      className="w-full flex items-center gap-3 p-2 rounded-xl bg-slate-50 dark:bg-slate-900 text-left cursor-pointer"
                    >
                      <img src={pic(l)} alt="" loading="lazy" className="w-14 h-14 rounded-lg object-cover shrink-0 bg-slate-200 dark:bg-slate-800" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold truncate">{l.title || ((l.brand || "") + " " + (l.model || "")).trim()}</p>
                        <p className="text-xs font-extrabold text-amber-600 dark:text-amber-400">{priceText(l)}</p>
                        {l.location && <p className="text-[11px] text-slate-400 font-semibold truncate">{l.location}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
