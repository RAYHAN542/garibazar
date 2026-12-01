import React, { useEffect, useState } from "react";
import { MessageCircle, Send, Loader2, Trash2 } from "lucide-react";
import { supabase } from "../supabase";
import type { SupportedLanguage } from "../types";

interface Props {
  listingId: string;
  sellerId?: string;
  currentUser: any;
  isAdmin?: boolean;
  language: SupportedLanguage;
  onLoginPrompt?: () => void;
}

interface Row { id: string; uid: string; author_name: string; body: string; created_at: string; }

const ago = (iso: string, bn: boolean) => {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return bn ? "এইমাত্র" : "just now";
  if (m < 60) return bn ? m + " মিনিট আগে" : m + "m ago";
  const h = Math.floor(m / 60);
  if (h < 24) return bn ? h + " ঘণ্টা আগে" : h + "h ago";
  const d = Math.floor(h / 24);
  return bn ? d + " দিন আগে" : d + "d ago";
};

export default function ListingComments({ listingId, sellerId, currentUser, isAdmin, language, onLoginPrompt }: Props) {
  const bn = language === "bn";
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(listingId || "");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(20);
  const [more, setMore] = useState(false);

  const load = async () => {
    const { data, error: e } = await supabase
      .from("listing_comments")
      .select("id, uid, author_name, body, created_at")
      .eq("listing_id", listingId)
      .order("created_at", { ascending: false })
      .limit(limit + 1);
    if (!e && data) {
      setMore(data.length > limit);
      setRows(data.slice(0, limit) as Row[]);
    }
    setLoading(false);
  };

  useEffect(() => { if (!isUuid) return; setLoading(true); load(); }, [listingId, limit]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    if (!currentUser?.uid) { if (onLoginPrompt) onLoginPrompt(); return; }
    setSending(true);
    setError("");
    try {
      const { error: insErr } = await supabase.from("listing_comments").insert({ listing_id: listingId, uid: currentUser.uid, body: t });
      if (insErr) throw insErr;
      setText("");
      await load();
    } catch (err: any) {
      const m = String(err?.message || "");
      if (m.includes("comment_link_or_phone")) setError(bn ? "কমেন্টে ফোন নম্বর বা লিংক দেওয়া যাবে না" : "No phone numbers or links in comments");
      else if (m.includes("comment_rate_limit")) setError(bn ? "একটু পরে আবার কমেন্ট করুন" : "Please wait a bit before commenting again");
      else if (m.includes("comment_duplicate")) setError(bn ? "এই কমেন্ট আগেই করেছেন" : "You already posted this comment");
      else if (m.includes("comment_length")) setError(bn ? "কমেন্ট ২ থেকে ৩০০ অক্ষরের হতে হবে" : "Comment must be 2 to 300 characters");
      else setError(bn ? "কমেন্ট পাঠানো যায়নি, আবার চেষ্টা করুন" : "Could not post, try again");
    } finally {
      setSending(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(bn ? "কমেন্টটি মুছে ফেলবেন?" : "Delete this comment?")) return;
    setRows((p) => p.filter((x) => x.id !== id));
    const { error: e } = await supabase.from("listing_comments").delete().eq("id", id);
    if (e) { setError(bn ? "মোছা যায়নি" : "Could not delete"); load(); }
  };

  const canDelete = (c: Row) => !!currentUser?.uid && (c.uid === currentUser.uid || !!isAdmin || (!!sellerId && sellerId === currentUser.uid));

  if (!isUuid) return null;

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-2">
        <MessageCircle className="w-4 h-4 text-amber-500" />
        {bn ? "কমেন্ট" : "Comments"}{rows.length > 0 ? " (" + rows.length + (more ? "+" : "") + ")" : ""}
      </h4>

      {currentUser?.uid ? (
        <form onSubmit={send} className="flex items-center gap-2">
          <input
            type="text"
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            placeholder={bn ? "কমেন্ট লিখুন... (ফোন নম্বর দেবেন না)" : "Write a comment... (no phone numbers)"}
            className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-amber-500 outline-none rounded-xl px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            className={"p-2.5 rounded-xl shrink-0 flex items-center justify-center cursor-pointer " + (text.trim() && !sending ? "bg-amber-500 text-slate-950" : "bg-slate-200 dark:bg-slate-800 text-slate-400")}
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => { if (onLoginPrompt) onLoginPrompt(); }}
          className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm cursor-pointer"
        >
          {bn ? "কমেন্ট করতে লগইন করুন" : "Log in to comment"}
        </button>
      )}

      {error && <div className="text-xs text-red-500 break-words">{error}</div>}

      {loading ? (
        <div className="flex justify-center py-3"><Loader2 className="w-5 h-5 animate-spin text-amber-500" /></div>
      ) : rows.length === 0 ? (
        <div className="text-sm text-slate-500 text-center py-2">{bn ? "এখনও কোনো কমেন্ট নেই" : "No comments yet"}</div>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto overscroll-contain pr-0.5">
          {rows.map((c) => (
            <div key={c.id} className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400 truncate">{c.author_name || (bn ? "ব্যবহারকারী" : "User")}</span>
                {sellerId && c.uid === sellerId && (
                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">{bn ? "বিক্রেতা" : "Seller"}</span>
                )}
                <span className="text-[10px] text-slate-400 ml-auto shrink-0">{ago(c.created_at, bn)}</span>
                {canDelete(c) && (
                  <button type="button" onClick={() => remove(c.id)} className="text-slate-400 hover:text-red-500 cursor-pointer" aria-label="Delete">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words mt-0.5">{c.body}</p>
            </div>
          ))}
          {more && (
            <button type="button" onClick={() => setLimit((p) => p + 20)} className="w-full py-2 text-xs font-bold text-slate-500 hover:text-amber-500 cursor-pointer">
              {bn ? "আরও কমেন্ট দেখুন" : "Load more comments"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
