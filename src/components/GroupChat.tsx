import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Send, Loader2, Trash2, Image as ImageIcon, X } from "lucide-react";
import { uploadToCloudinary, getOptimizedImageUrl } from "../utils/cloudinary";
import { supabase } from "../supabase";
import type { SupportedLanguage } from "../types";

interface Props {
  currentUser: any;
  language: SupportedLanguage;
  onBack: () => void;
  onOpenProfile?: (uid: string, name: string) => void;
  onLoginPrompt?: () => void;
}

interface Msg {
  id: string;
  senderId: string;
  name: string;
  text: string;
  at: number;
  image?: string;
}

const mapRow = (r: any): Msg => ({
  id: r.id,
  senderId: r.sender_id,
  name: r.sender_name || "",
  text: r.text || "",
  image: r.image_url || undefined,
  at: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
});

// 🌐 গাড়ি বাজার গ্রুপ চ্যাট: লগইন করা সবাই সবার মেসেজ দেখে (দাম/সমস্যা জানার জন্য)
export default function GroupChat({ currentUser, language, onBack, onOpenProfile, onLoginPrompt }: Props) {
  const bn = language === "bn";
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(false);
  const [limit, setLimit] = useState(50);
  const [more, setMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [viewImg, setViewImg] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let alive = true;
    if (!currentUser?.uid) { setIsAdmin(false); return; }
    supabase.rpc("is_admin").then(({ data }: any) => { if (alive) setIsAdmin(data === true); }, () => {});
    return () => { alive = false; };
  }, [currentUser?.uid]);
  const boxRef = useRef<HTMLDivElement>(null);
  const sendLock = useRef(false);
  const loadingOlder = useRef(false);
  const fetchRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    const onNativeBack = (e: Event) => {
      e.preventDefault();
      onBack();
    };
    window.addEventListener("gari_native_back", onNativeBack);
    return () => window.removeEventListener("gari_native_back", onNativeBack);
  }, []);

  useEffect(() => {
    let active = true;
    let poll: ReturnType<typeof setInterval> | null = null;
    let pollDebounce: ReturnType<typeof setTimeout> | null = null;
    const scheduleFetch = () => {
      if (!active || pollDebounce) return;
      pollDebounce = setTimeout(() => { pollDebounce = null; if (active) fetchMessages(); }, 400);
    };
    let first = true;
    const fetchMessages = async () => {
      const { data, error: err } = await supabase
        .from("group_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit + 1);
      if (!active) return;
      if (err) {
        console.error("Group chat fetch failed:", err);
        setError("[" + ((err as any).code || "unknown") + "] " + (err.message || String(err)));
        setLoading(false);
        return;
      }
      setError("");
      let rows = data || [];
      const hasMore = rows.length > limit;
      if (hasMore) rows = rows.slice(0, limit);
      setMore(hasMore);
      setMsgs(rows.map(mapRow).reverse());
      if (first) { setLoading(false); first = false; }
    };
    fetchRef.current = fetchMessages;
    fetchMessages();
    const channel = supabase
      .channel("group-chat-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "group_messages" }, scheduleFetch)
      .subscribe((status: string) => {
        if (!active) return; if (status !== "SUBSCRIBED" && !poll) poll = setInterval(() => { if (active && !document.hidden) fetchMessages(); }, 10000);
        if (status === "SUBSCRIBED" && poll) { clearInterval(poll); poll = null; }
      });
    return () => {
      active = false;
      if (poll) { clearInterval(poll); poll = null; } if (pollDebounce) { clearTimeout(pollDebounce); pollDebounce = null; }
      supabase.removeChannel(channel);
    };
  }, [limit]);

  useEffect(() => {
    if (loadingOlder.current) { loadingOlder.current = false; return; }
    const el = boxRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || !currentUser?.uid) return;
    if (t.length > 500) {
      setError(bn ? "মেসেজ সর্বোচ্চ ৫০০ অক্ষরের হতে পারবে" : "Message can be at most 500 characters");
      return;
    }
    if (sendLock.current) return;
    sendLock.current = true;
    setTimeout(() => { sendLock.current = false; }, 700);
    setError("");
    try {
      const { error: insErr } = await supabase.from("group_messages").insert({ sender_id: currentUser.uid, text: t });
      if (insErr) throw insErr;
      setText("");
      if (fetchRef.current) await fetchRef.current();
    } catch (err: any) {
      console.error("Group chat send failed:", err);
      if (err?.code === "P0001" || /cooldown/i.test(err?.message || "")) {
        setNotice(true);
        setTimeout(() => setNotice(false), 2500);
      } else {
        setError(bn ? "মেসেজ পাঠানো যায়নি, আবার চেষ্টা করুন" : "Could not send, please try again");
      }
    }
  };

  const sendImage = async (file?: File) => {
    if (!file || !currentUser?.uid || uploading) return;
    if (!file.type.startsWith("image/")) return;
    setUploading(true);
    setError("");
    try {
      const url = await uploadToCloudinary(file);
      const { error: insErr } = await supabase.from("group_messages").insert({ sender_id: currentUser.uid, text: text.trim(), image_url: url });
      if (insErr) throw insErr;
      setText("");
      if (fetchRef.current) await fetchRef.current();
    } catch (err: any) {
      console.error("Group chat image failed:", err);
      if (err?.code === "P0001" || /cooldown/i.test(err?.message || "")) {
        setNotice(true);
        setTimeout(() => setNotice(false), 2500);
      } else {
        setError(bn ? "ছবি পাঠানো যায়নি, আবার চেষ্টা করুন" : "Could not send the photo, try again");
      }
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(bn ? "মেসেজটি মুছে ফেলবেন?" : "Delete this message?")) return;
    loadingOlder.current = true;
    setMsgs((p) => p.filter((x) => x.id !== id));
    try {
      let delQ = supabase.from("group_messages").delete().eq("id", id);
      if (!isAdmin) delQ = delQ.eq("sender_id", currentUser?.uid);
      const { error: delErr } = await delQ;
      if (delErr) throw delErr;
    } catch (err) {
      console.error("Group chat delete failed:", err);
      setError(bn ? "মেসেজ মোছা যায়নি" : "Could not delete message");
    }
    if (fetchRef.current) await fetchRef.current();
  };

  const fmt = (ms: number) => {
    try { return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch (_) { return ""; }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex flex-col bg-slate-950 text-slate-100"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      {viewImg && (
        <div className="fixed inset-0 z-[130] bg-black/95 flex items-center justify-center" onClick={() => setViewImg(null)}>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setViewImg(null)}
            className="absolute right-3 p-2 rounded-full bg-white/15 text-white cursor-pointer"
            style={{ top: "calc(env(safe-area-inset-top) + 0.75rem)" }}
          >
            <X className="w-6 h-6" />
          </button>
          <img src={getOptimizedImageUrl(viewImg, 1600)} alt="" referrerPolicy="no-referrer" className="max-w-full max-h-full object-contain" />
        </div>
      )}
      <div className="flex items-center gap-3 px-3 py-3 border-b border-slate-800 bg-slate-900 shrink-0">
        <button type="button" onClick={onBack} className="p-1 text-slate-300 cursor-pointer" aria-label="Back">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <div className="w-10 h-10 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center text-xl shrink-0">🌐</div>
        <div className="min-w-0">
          <h2 className="font-black text-sm truncate">{bn ? "গাড়ি বাজার গ্রুপ চ্যাট" : "Gari Bazar Group Chat"}</h2>
          <p className="text-[10px] text-slate-400 truncate">{bn ? "সবাই সবার মেসেজ দেখতে পাবে" : "Everyone can see everyone's messages"}</p>
        </div>
      </div>

      <div ref={boxRef} className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0" style={{ overscrollBehavior: "contain" }}>
        <div className="text-center py-2 px-3 rounded-xl bg-slate-800/30 border border-slate-800/50 text-[10px] text-slate-500 max-w-sm mx-auto">
          {bn ? "🔒 এখানে সবাই আপনার মেসেজ দেখবে। ফোন নম্বর বা ব্যক্তিগত তথ্য দেবেন না।" : "🔒 Everyone can see your messages here. Do not share phone numbers or private details."}
        </div>
        {more && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => { loadingOlder.current = true; setLimit((p) => p + 50); }}
              className="px-3 py-1.5 bg-slate-800 text-slate-300 border border-slate-700 rounded-xl text-xs font-black cursor-pointer"
            >
              {bn ? "পুরনো মেসেজ দেখুন" : "Load older messages"}
            </button>
          </div>
        )}
        {loading ? (
          <div className="flex justify-center p-4"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>
        ) : msgs.length === 0 ? (
          <div className="text-center text-slate-500 text-xs py-8">{bn ? "প্রথম মেসেজটা আপনিই লিখুন..." : "Be the first to say something..."}</div>
        ) : (
          msgs.map((m) => {
            const own = m.senderId === currentUser?.uid;
            return (
              <div key={m.id} className={own ? "flex justify-end" : "flex justify-start"}>
                <div className={"max-w-[80%] rounded-2xl p-3 text-xs flex flex-col " + (own ? "bg-amber-500 text-slate-950 rounded-tr-none font-medium" : "bg-slate-800 text-slate-100 rounded-tl-none border border-slate-700/60")}>
                  {!own && (
                    <button type="button" onClick={() => m.name !== "App Admin" && onOpenProfile && onOpenProfile(m.senderId, m.name)} className="text-[10px] font-black text-amber-400 mb-1 truncate text-left cursor-pointer underline-offset-2 hover:underline">{m.name || (bn ? "ব্যবহারকারী" : "User")}</button>
                  )}
                  {m.image && (
                <img src={getOptimizedImageUrl(m.image, 600)} alt="" loading="lazy" referrerPolicy="no-referrer" onClick={() => setViewImg(m.image || null)} className="rounded-xl w-full max-h-72 object-cover mb-1 cursor-pointer" />
              )}
              {m.text && <span className="whitespace-pre-wrap break-words">{m.text}</span>}
                  <div className="flex items-center justify-end gap-2 mt-1">
                    {(own || isAdmin) && (
                      <button type="button" onClick={() => remove(m.id)} className="text-slate-950/60 hover:text-red-700 cursor-pointer" aria-label="Delete">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    <span className={"text-[8.5px] font-mono leading-none " + (own ? "text-slate-950/60" : "text-slate-500")}>{fmt(m.at)}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && <div className="px-4 py-1.5 text-[11px] text-red-400 text-center break-words">{error}</div>}
      {notice && (
        <div className="px-4 py-1.5 bg-amber-500/10 border-t border-amber-500/20 text-center">
          <span className="text-[10px] font-semibold text-amber-500">{bn ? "একটু ধীরে, কয়েক সেকেন্ড পর আবার পাঠান" : "Slow down, try sending again"}</span>
        </div>
      )}

      <div className="p-3 border-t border-slate-800 bg-slate-900 shrink-0" style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
        {currentUser?.uid ? (
          <form onSubmit={send} className="flex items-center gap-2">
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; sendImage(f); }} />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label="Photo" className="p-2.5 rounded-xl shrink-0 flex items-center justify-center cursor-pointer bg-slate-800 text-slate-300 hover:text-amber-500 disabled:opacity-50">
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
        </button>
          <input
            type="text"
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            placeholder={bn ? "মেসেজ লিখুন..." : "Type your message..."}
            className="flex-1 bg-slate-950 border border-slate-800 focus:border-amber-500 text-slate-100 text-xs sm:text-sm rounded-xl px-4 py-2.5 outline-none transition"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className={"p-2.5 rounded-xl shrink-0 flex items-center justify-center cursor-pointer " + (text.trim() ? "bg-amber-500 hover:bg-amber-600 text-slate-950" : "bg-slate-800 text-slate-600 pointer-events-none")}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
        ) : (
          <button
            type="button"
            onClick={() => { onBack(); if (onLoginPrompt) onLoginPrompt(); }}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm cursor-pointer"
          >
            {bn ? "মেসেজ লিখতে লগইন / সাইন আপ করুন" : "Log in / Sign up to write a message"}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
