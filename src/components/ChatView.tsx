import { apiUrl } from "../utils/apiBase";
import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../supabase";
import { SupportedLanguage, PartListing } from "../types";
import { Send, User, MessageSquare, ArrowLeft, Loader2, HeartHandshake, ShieldCheck } from "lucide-react";
import { ImageWithFallback } from "./ImageWithFallback";
import GroupChat from "./GroupChat";
import { ensureGuestSession } from "../utils/guestSession";
import { validateBanglaPhone } from "../utils/sanitizer";

// নাম ফাঁকা বা সাধারণ ফলব্যাক হলে "বেনামী" দেখাবে।
const ANON_NAMES = ["", "user", "seller", "buyer", "anonymous seller", "বিক্রেতা", "ব্যবহারকারী", "বেনামী", "anonymous"];
const partnerLabel = (name: string | null | undefined, language: string): string =>
  ANON_NAMES.includes((name || "").trim().toLowerCase()) ? (language === "bn" ? "বেনামী" : "Anonymous") : (name as string);

// দাম ০ বা ফাঁকা হলে "৳0" না দেখিয়ে "আলোচনা সাপেক্ষ" দেখানো হয় (ListingDetailModal এর মতোই)।
// 🗑️ (2026-12-01) মেসেজে টিপে ধরে রাখা (লং-প্রেস) ও অন্য পক্ষের অপঠিত সংখ্যা
let holdTimer: any = null;
const holdProps = (onHold: () => void) => {
  const clear = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
  return {
    onTouchStart: () => { clear(); holdTimer = setTimeout(() => { holdTimer = null; onHold(); }, 550); },
    onTouchEnd: clear,
    onTouchMove: clear,
    onTouchCancel: clear,
    onContextMenu: (e: any) => { e.preventDefault(); clear(); onHold(); },
  };
};
const partnerUnreadOf = (t: any, me: string): number =>
  Object.entries((t && t.unreadCount) || {})
    .filter(([k]) => k !== me)
    .reduce((a, [, v]) => a + (Number(v) || 0), 0);

const priceLabel = (price: number, language: string): string =>
  price > 0 ? `৳${price.toLocaleString("en-IN")}` : language === "bn" ? "আলোচনা সাপেক্ষ" : "Negotiable";

interface ChatViewProps {
  currentUser: any;
  language: SupportedLanguage;
  onLoginPrompt: () => void;
  initialListingToChat?: PartListing | null;
  onClearInitialListing?: () => void;
  onOpenProfile?: (uid: string, name: string) => void;
}

interface ChatThread {
  id: string;
  buyerId: string;
  sellerId: string;
  buyerName: string;
  sellerName: string;
  listingId: string | null;
  listingTitle: string;
  listingImage: string;
  listingPrice: number;
  lastMessage: string;
  lastMessageAt?: { seconds: number };
  participants: string[];
  unreadCount?: Record<string, number>;
}

interface ChatMessage {
  id: string;
  senderId: string;
  text: string;
  createdAt: { seconds: number };
}

// 🔧 (2026-09-24) FULL MIGRATION: this component used to read/write Firestore
// directly (chats, chats/{id}/messages, users.blockedUids). That relied on
// request.auth.uid in firestore.rules, which is only ever set for users who
// signed in through Firebase Auth -- but login has fully moved to Supabase
// Auth, so every user who logged in since then had no Firebase session at
// all, and every chat read/write here failed with permission-denied. Chat
// was completely broken for them (thread list, messages, sending, blocking).
// Rewritten against the `chats` / `chat_messages` Postgres tables (already
// created in Supabase with matching RLS -- see current_uid()-based policies)
// using Supabase Realtime instead of Firestore's onSnapshot. The 2-second
// per-message cooldown that used to live in firestore.rules is now enforced
// server-side by a Postgres trigger on chat_messages (enforce_chat_message_
// cooldown), so it can't be bypassed by calling this table directly either.
const isUuidLike = (v: string) =>
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(v);

const toEpochSeconds = (iso: string | null | undefined): number =>
  iso ? Math.floor(new Date(iso).getTime() / 1000) : Math.floor(Date.now() / 1000);

function mapThreadRow(row: any): ChatThread {
  return {
    id: row.id,
    buyerId: row.buyer_id,
    sellerId: row.seller_id,
    buyerName: row.buyer_name,
    sellerName: row.seller_name,
    listingId: row.listing_id,
    listingTitle: row.listing_title,
    listingImage: row.listing_image,
    listingPrice: Number(row.listing_price || 0),
    lastMessage: row.last_message || "",
    lastMessageAt: { seconds: toEpochSeconds(row.last_message_at) },
    participants: [row.participant_a, row.participant_b],
    unreadCount: row.unread_count || {},
  };
}

function mapMessageRow(row: any): ChatMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    text: row.text,
    createdAt: { seconds: toEpochSeconds(row.created_at) },
  };
}

const toEnDigits = (str: string): string =>
  str.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

export function ChatView({ currentUser, language, onLoginPrompt, initialListingToChat, onClearInitialListing, onOpenProfile }: ChatViewProps) {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThread, setActiveThread] = useState<ChatThread | null>(null);
  const [groupOpen, setGroupOpen] = useState(false);
  const [guestPhone, setGuestPhone] = useState("");
  const [guestBusy, setGuestBusy] = useState(false);
  const [guestErr, setGuestErr] = useState<string | null>(null);
  const handleGuestStart = async () => {
    const digits = toEnDigits(guestPhone).replace(/\D/g, "");
    if (!validateBanglaPhone(digits)) {
      setGuestErr(language === "bn" ? "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন" : "Enter a valid 11-digit phone number");
      return;
    }
    setGuestBusy(true);
    setGuestErr(null);
    try {
      const ok = await ensureGuestSession(digits);
      if (!ok) {
        setGuestErr(language === "bn" ? "এই নম্বরে আগে থেকেই অ্যাকাউন্ট আছে। অনুগ্রহ করে লগইন করুন।" : "This number already has an account. Please log in.");
        onLoginPrompt();
      }
    } catch (e: any) {
      setGuestErr(e?.message || (language === "bn" ? "চ্যাট চালু করা যায়নি, আবার চেষ্টা করুন" : "Could not start chat, please try again"));
    } finally {
      setGuestBusy(false);
    }
  };
  useEffect(() => { if (initialListingToChat) setGroupOpen(false); }, [initialListingToChat]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const chatChannelRef = useRef<any>(null);
  const deleteMyMessage = async (msg: ChatMessage) => {
    if (!/^[0-9a-f]{8}-/i.test(String(msg.id))) return;
    if (!window.confirm(language === "bn" ? "মেসেজটি সবার জন্য মুছে ফেলবেন?" : "Delete this message for everyone?")) return;
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    const { error } = await supabase.rpc("delete_chat_message", { p_message_id: msg.id });
    if (error) {
      console.warn("delete message failed:", error.message);
    } else {
      try { chatChannelRef.current?.send({ type: "broadcast", event: "msg_deleted", payload: { id: msg.id } }); } catch (_) {}
    }
  };
  const [newMessage, setNewMessage] = useState("");
  const [sendCooldownNotice, setSendCooldownNotice] = useState(false);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const pendingMessagesRef = useRef<ChatMessage[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  // 🔧 Prevents rapid double-taps (esp. on quick-reply preset buttons) from
  // firing handleSendMessage multiple times before the first send finishes,
  // which was causing the same message to appear 2-3 times in a row.
  const sendLockRef = useRef(false);
  const handledChatRef = useRef<string | null>(null);

  const [msgLimit, setMsgLimit] = useState(20);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const prevLimitRef = useRef(20);
  // Set to true right before "Load Older Messages" bumps msgLimit, so the
  // auto-scroll-to-bottom effect knows to skip once (see effect below).
  const loadingOlderRef = useRef(false);

  // 📱 Mobile chat card height -- measured with real JS layout numbers
  // instead of guessed CSS (calc(100dvh-...px) turned out unreliable on
  // some Android WebViews, and guessing the exact pixel offset by eye from
  // screenshots kept over/under-shooting). getBoundingClientRect().top
  // already accounts for everything rendered above the card, whatever it
  // is, so nothing needs to be guessed except the fixed bottom-nav height.
  const chatCardRef = useRef<HTMLDivElement>(null);
  const [mobileCardHeight, setMobileCardHeight] = useState<number | null>(null);
  useEffect(() => {
    const BOTTOM_NAV_RESERVE = 78; // fixed bottom tab bar + safe-area, roughly
    const MIN_HEIGHT = 380;

    const recompute = () => {
      if (!chatCardRef.current) return;
      if (window.innerWidth >= 1024) {
        // Desktop keeps the original fixed 600px card (see lg:h-[600px] class below)
        setMobileCardHeight(null);
        return;
      }
      const top = chatCardRef.current.getBoundingClientRect().top;
      const available = window.innerHeight - top - BOTTOM_NAV_RESERVE;
      setMobileCardHeight(Math.max(available, MIN_HEIGHT));
    };

    recompute();
    // Re-measure a beat later too -- on first paint, mobile browser chrome
    // (address bar collapsing etc.) can still be settling.
    const settleTimer = setTimeout(recompute, 250);
    const settleTimer2 = setTimeout(recompute, 800);

    window.addEventListener("resize", recompute);
    window.addEventListener("orientationchange", recompute);
    window.visualViewport?.addEventListener("resize", recompute);

    // 🔧 ResizeObserver: catches layout shifts that window "resize" misses
    // entirely -- e.g. content above the chat card growing/shrinking,
    // virtual keyboard opening, images finishing load, etc. This is what
    // makes the height genuinely reliable instead of a one-time guess.
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => recompute());
      ro.observe(document.body);
      if (chatCardRef.current) ro.observe(chatCardRef.current);
    }

    return () => {
      clearTimeout(settleTimer);
      clearTimeout(settleTimer2);
      window.removeEventListener("resize", recompute);
      window.removeEventListener("orientationchange", recompute);
      window.visualViewport?.removeEventListener("resize", recompute);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    setMsgLimit(20);
    setHasMoreMessages(false);
    prevLimitRef.current = 20;
  }, [activeThread?.id]);

  const [blocking, setBlocking] = useState(false);
  const [localBlockedUids, setLocalBlockedUids] = useState<string[]>([]);

  // Sync local blocked list to fallback instantly
  useEffect(() => {
    try {
      const stored = localStorage.getItem("gari_bazar_blocked_uids") || "[]";
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        setLocalBlockedUids(parsed);
      }
    } catch (e) {}

    const handleStorage = () => {
      try {
        const stored = localStorage.getItem("gari_bazar_blocked_uids") || "[]";
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setLocalBlockedUids(parsed);
        }
      } catch (e) {}
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const handleBlockSeller = async () => {
    if (!currentUser || !activeThread) return;
    const partnerId = activeThread.buyerId === currentUser.uid ? activeThread.sellerId : activeThread.buyerId;
    const partnerName = partnerLabel(activeThread.buyerId === currentUser.uid ? activeThread.sellerName : activeThread.buyerName, language);

    const confirmBlock = window.confirm(
      language === "bn"
        ? `আপনি কি নিশ্চিতভাবে ${partnerName}-কে ব্লক করতে চান? ব্লক করলে তার কোনো বিজ্ঞাপন বা মেসেজ আপনি আর দেখতে পাবেন না।`
        : `Are you sure you want to block ${partnerName}? You will no longer see their listings or messages.`
    );
    if (!confirmBlock) return;

    setBlocking(true);
    try {
      // Add partnerId to blocked_uids in current user's row (fetch-then-set;
      // a single user blocking one person at a time makes the race window
      // here negligible, same trade-off the old arrayUnion call implicitly
      // made).
      const { data: userRow, error: fetchErr } = await supabase
        .from("users")
        .select("blocked_uids")
        .eq("uid", currentUser.uid)
        .maybeSingle();
      if (fetchErr) throw fetchErr;
      const current: string[] = userRow?.blocked_uids || [];
      if (!current.includes(partnerId)) {
        const { error: updateErr } = await supabase
          .from("users")
          .update({ blocked_uids: [...current, partnerId] })
          .eq("uid", currentUser.uid);
        if (updateErr) throw updateErr;
      }

      // Also let's save to local storage for instant offline sync fallback
      try {
        const stored = localStorage.getItem("gari_bazar_blocked_uids") || "[]";
        const parsed = JSON.parse(stored);
        const nextBlocked = Array.isArray(parsed) ? [...parsed] : [];
        if (!nextBlocked.includes(partnerId)) {
          nextBlocked.push(partnerId);
          localStorage.setItem("gari_bazar_blocked_uids", JSON.stringify(nextBlocked));
        }
      } catch (e) {}

      alert(
        language === "bn"
          ? "ইউজার সফলভাবে ব্লক হয়েছে!"
          : "User blocked successfully!"
      );

      // Deselect active thread
      setActiveThread(null);
      
      // Dispatch storage event to trigger listings refresh
      window.dispatchEvent(new Event("storage"));
    } catch (err) {
      console.error("Error blocking user:", err);
      alert(
        language === "bn"
          ? "ব্লক করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।"
          : "Failed to block user. Please try again."
      );
    } finally {
      setBlocking(false);
    }
  };

  const blockedUids = [
    ...(currentUser?.blockedUids || []),
    ...localBlockedUids
  ];

  const [partnerPhotos, setPartnerPhotos] = useState<Record<string, string>>({});
  const partnerIdOf = (t: ChatThread) => (t.buyerId === currentUser?.uid ? t.sellerId : t.buyerId);
  const photoOf = (t: ChatThread) => partnerPhotos[partnerIdOf(t)] || "";
  useEffect(() => {
    const ids = Array.from(new Set(threads.map((t) => partnerIdOf(t)).filter((id) => isUuidLike(id) && !partnerPhotos[id])));
    if (ids.length === 0) return;
    let alive = true;
    supabase
      .from("public_profiles")
      .select("uid, profile_picture")
      .in("uid", ids)
      .then(({ data }) => {
        if (!alive || !data) return;
        setPartnerPhotos((prev) => {
          const n = { ...prev };
          data.forEach((r: any) => { if (r.profile_picture) n[r.uid] = r.profile_picture; });
          return n;
        });
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads]);

  const visibleThreads = threads.filter((t) => {
    const partnerId = t.buyerId === currentUser?.uid ? t.sellerId : t.buyerId;
    return !blockedUids.includes(partnerId);
  });

  // Quick Preset Messages for Bangladeshi Buy-Sell context
  const BANGLA_PRESETS = [
    "এটি কি এখনো বিক্রির জন্য আছে?",
    "ভাইয়া, দাম কিছুটা কম রাখা যাবে?",
    "আমি এটি সরাসরি দেখতে চাই, কোথায় আসতে হবে?",
    "আপনার সাথে যোগাযোগের সঠিক সময় কোনটি?"
  ];

  const ENGLISH_PRESETS = [
    "Is this item still available?",
    "Can we negotiate the price a bit?",
    "I would like to inspect the item, where should we meet?",
    "What is the best time to call you?"
  ];

  const presets = language === "bn" ? BANGLA_PRESETS : ENGLISH_PRESETS;

  useEffect(() => { if (!initialListingToChat) handledChatRef.current = null; }, [initialListingToChat]);

  // 1. Fetch chat threads for current user, then keep them live via Realtime.
  // The `current_uid() = participant_a OR participant_b` RLS check can't be
  // expressed as a single Realtime filter, so two channels are used (one per
  // column) and any event on either just triggers a full refetch -- simplest
  // way to guarantee the list always matches what the old onSnapshot() gave,
  // without hand-rolling insert/update/delete merge logic here.
  useEffect(() => {
    if (!currentUser?.uid) {
      setLoadingThreads(false);
      return;
    }

    let active = true;
    let retries = 0;

    const fetchThreads = async () => {
      const { data, error } = await supabase
        .from("chats")
        .select("*")
        .or(`participant_a.eq.${currentUser.uid},participant_b.eq.${currentUser.uid}`)
        .order("last_message_at", { ascending: false })
        .limit(50);
      if (!active) return;
      if (error) {
        console.error("Error fetching chats:", error);
        setLoadingThreads(false);
        if (initialListingToChat && retries < 3) { retries += 1; setTimeout(() => { if (active) fetchThreads(); }, 1500); }
        return;
      }
      const list = (data || []).map(mapThreadRow);
      setThreads(list);
      // 🔔 পুশ কার্ড থেকে এলে সরাসরি ওই কথোপকথন খোলা
      try {
        const wantId = (window as any).__gbOpenChatId;
        if (wantId) {
          const hit = list.find((t) => t.id === String(wantId));
          if (hit) handleSelectThread(hit);
          (window as any).__gbOpenChatId = "";
        }
      } catch (_) {}
      setLoadingThreads(false);

      if (initialListingToChat) {
        initiateOrOpenChatThread(list);
      }
    };

    setLoadingThreads(true);
    fetchThreads();

    let threadsPoll: ReturnType<typeof setInterval> | null = null;
    let threadsDebounce: ReturnType<typeof setTimeout> | null = null;
    // একটা মেসেজে chats সারি বদলায়, দুই চ্যানেলেই ইভেন্ট আসে: ৭০০ms-এর মধ্যে যত ইভেন্ট, রিফেচ একবারই
    const scheduleFetchThreads = () => {
      if (!active || threadsDebounce) return;
      threadsDebounce = setTimeout(() => { threadsDebounce = null; if (active) fetchThreads(); }, 700);
    };
    const channel = supabase
      .channel(`chats-list-${currentUser.uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chats", filter: `participant_a=eq.${currentUser.uid}` }, scheduleFetchThreads)
      .on("postgres_changes", { event: "*", schema: "public", table: "chats", filter: `participant_b=eq.${currentUser.uid}` }, scheduleFetchThreads)
      .subscribe((status) => {
        // Live connection failed (e.g. mobile-network DNS) -- poll instead.
        if (!active) return; if (status !== "SUBSCRIBED" && !threadsPoll) threadsPoll = setInterval(() => { if (active && !document.hidden) fetchThreads(); }, 30000);
        if (status === "SUBSCRIBED" && threadsPoll) { clearInterval(threadsPoll); threadsPoll = null; }
      });


    return () => {
      active = false;
      if (threadsPoll) { clearInterval(threadsPoll); threadsPoll = null; } if (threadsDebounce) { clearTimeout(threadsDebounce); threadsDebounce = null; }
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid, initialListingToChat]);

  // 2. Fetch messages of the active thread, then keep them live via Realtime
  // -- any change on this chat_id refetches the current window, same
  // "always reflects current server truth" behavior the old onSnapshot gave.
  useEffect(() => {
    if (!activeThread?.id) {
      setMessages([]);
      setMessagesError(null);
      return;
    }

    let active = true;

    let didInitialLoad = false;
    const fetchMessages = async () => {
      if (!didInitialLoad) setLoadingMessages(true);
      setMessagesError(null);
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("chat_id", activeThread.id)
        .order("created_at", { ascending: false })
        .limit(msgLimit + 1); // fetch one extra to know if truly more remain
      if (!active) return;
      if (error) {
        console.error("Error fetching messages:", error);
        setLoadingMessages(false);
        setMessagesError(`[${(error as any)?.code || "unknown"}] ${error.message || String(error)}`);
        return;
      }

      let rows = data || [];
      const hasMore = rows.length > msgLimit;
      if (hasMore) rows = rows.slice(0, msgLimit);
      setHasMoreMessages(hasMore);

      const list = rows.map(mapMessageRow).reverse(); // chronological order

      // Remove pending (optimistic) messages that are now confirmed by the server
      pendingMessagesRef.current = pendingMessagesRef.current.filter(
        (temp) => !list.some((real) => real.senderId === temp.senderId && real.text === temp.text)
      );

      setMessages([...list, ...pendingMessagesRef.current]);
      setLoadingMessages(false);
      didInitialLoad = true;
      prevLimitRef.current = msgLimit;
    };

    fetchMessages();

    let msgPoll: ReturnType<typeof setInterval> | null = null;
    let msgDebounce: ReturnType<typeof setTimeout> | null = null;
    const scheduleFetchMessages = () => {
      if (!active || msgDebounce) return;
      msgDebounce = setTimeout(() => { msgDebounce = null; if (active) fetchMessages(); }, 250);
    };
    const channel = supabase
      .channel(`chat-messages-${activeThread.id}`)
      .on("broadcast", { event: "msg_deleted" }, (p: any) => {
        const did = p?.payload?.id;
        if (did) setMessages((prev) => prev.filter((m) => m.id !== did));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: `chat_id=eq.${activeThread.id}` }, scheduleFetchMessages)
      .subscribe((status) => {
        // Live connection failed (e.g. mobile-network DNS) -- poll instead.
        if (!active) return; if (status !== "SUBSCRIBED" && !msgPoll) msgPoll = setInterval(() => { if (active && !document.hidden) fetchMessages(); }, 12000);
        if (status === "SUBSCRIBED" && msgPoll) { clearInterval(msgPoll); msgPoll = null; }
      });


    chatChannelRef.current = channel;
    return () => {
      active = false;
      if (msgPoll) { clearInterval(msgPoll); msgPoll = null; } if (msgDebounce) { clearTimeout(msgDebounce); msgDebounce = null; }
      chatChannelRef.current = null;
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThread?.id, msgLimit]);

  // Auto scroll to bottom only when a genuinely new message arrives at the
  // end -- NOT when older history gets prepended via "Load Older Messages"
  // (that used to fire on every Firestore sync, even cache/metadata-only
  // events, which kept yanking the chat back down while someone was trying
  // to scroll up and read older messages).
  useEffect(() => {
    if (loadingOlderRef.current) {
      loadingOlderRef.current = false;
      return;
    }
    // 🔧 Scroll the message *container* itself (not the whole page) --
    // scrollIntoView() on the end marker used to bubble up and jump the
    // entire Android WebView page instead of just this inner list, because
    // the container wasn't a reliably-bounded scroll box (see the grid/
    // height fix above). Setting scrollTop directly keeps the jump local.
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length]);

  const handleSelectThread = async (thread: ChatThread) => {
    setActiveThread(thread);
    if (thread.unreadCount?.[currentUser?.uid] && thread.unreadCount[currentUser.uid] > 0) {
      try {
        const { error } = await supabase
          .from("chats")
          .update({ unread_count: { ...(thread.unreadCount || {}), [currentUser.uid]: 0 } })
          .eq("id", thread.id);
        if (error) throw error;
      } catch (err) {
        console.error("Failed to clear unread count:", err);
      }
    }
  };

  // Helper to trigger thread creation on first interaction
  const initiateOrOpenChatThread = async (currentThreads: ChatThread[]) => {
    if (!initialListingToChat || !currentUser) return;
    if (handledChatRef.current === initialListingToChat.id) return;
    handledChatRef.current = initialListingToChat.id;

    // Check if we are chatting with ourselves
    if (initialListingToChat.sellerId === currentUser.uid) {
      alert(language === "bn" ? "আপনি নিজের বিজ্ঞাপনে চ্যাট করতে পারবেন না!" : "You cannot chat on your own listings!");
      if (onClearInitialListing) onClearInitialListing();
      return;
    }

    // See if thread already exists for this buying user & seller/listing combination
    const existing = currentThreads.find(
      (t) => (String(initialListingToChat.id).startsWith("direct-") ? (!t.listingId && t.sellerId === initialListingToChat.sellerId && t.listingTitle === (initialListingToChat.title || "Untitled Listing")) : t.listingId === initialListingToChat.id) && t.buyerId === currentUser.uid
    );

    if (existing) {
      setActiveThread(existing);
      if (onClearInitialListing) onClearInitialListing();
      return;
    }

    let sellerId = initialListingToChat.sellerId || "";
    let sellerNameResolved = initialListingToChat.sellerName || "";
    if (!sellerId) {
      try {
        const { data: row } = await supabase.from("listings").select("seller_id, seller_name").eq("id", initialListingToChat.id).maybeSingle();
        if ((row as any)?.seller_id) {
          sellerId = (row as any).seller_id as string;
          if (!sellerNameResolved) sellerNameResolved = ((row as any).seller_name as string) || "";
        }
      } catch (_) {}
    }
    if (!sellerId) {
      handledChatRef.current = null;
      alert(language === "bn" ? "চ্যাট শুরু করা যায়নি, আবার চেষ্টা করুন।" : "Could not start the chat, please try again.");
      if (onClearInitialListing) onClearInitialListing();
      return;
    }
    if (sellerId === currentUser.uid) {
      alert(language === "bn" ? "আপনি নিজের বিজ্ঞাপনে চ্যাট করতে পারবেন না!" : "You cannot chat on your own listings!");
      if (onClearInitialListing) onClearInitialListing();
      return;
    }
    // `chats.listing_id` is a uuid column -- listings created before the
    // Supabase migration may still carry a legacy Firestore string id here,
    // which can't be stored in that column. The chat still works fine
    // without it (listing_title/image/price are snapshotted separately for
    // display); it just won't be matched by listing_id in the "existing
    // thread" lookup above for those older listings.
    const listingIdForRow = isUuidLike(initialListingToChat.id) ? initialListingToChat.id : null;

    const newThreadData = {
      participant_a: currentUser.uid,
      participant_b: sellerId,
      buyer_id: currentUser.uid,
      seller_id: sellerId,
      buyer_name: currentUser.displayName || "Buyer",
      seller_name: sellerNameResolved || "Anonymous Seller",
      listing_id: listingIdForRow,
      listing_title: initialListingToChat.title || "Untitled Listing",
      listing_image: initialListingToChat.image || (initialListingToChat as any).images?.[0] || "",
      listing_price: initialListingToChat.price || 0,
      last_message: language === "bn" ? "চ্যাট শুরু হয়েছে" : "Chat conversation started",
      last_message_at: new Date().toISOString(),
    };

    try {
      const { data: inserted, error } = await supabase
        .from("chats")
        .insert(newThreadData)
        .select()
        .single();
      if (error) throw error;
      setActiveThread(mapThreadRow(inserted));
    } catch (e) {
      console.error("Error creating chat thread:", e);
      handledChatRef.current = null;
      alert(language === "bn" ? "চ্যাট শুরু করা যায়নি, আবার চেষ্টা করুন।" : "Could not start the chat, please try again.");
    }

    if (onClearInitialListing) onClearInitialListing();
  };

  useEffect(() => {
    if (!activeThread) return;
    const onNativeBack = (e: Event) => {
      e.preventDefault();
      setActiveThread(null);
    };
    window.addEventListener("gari_native_back", onNativeBack);
    return () => window.removeEventListener("gari_native_back", onNativeBack);
  }, [activeThread]);

  const handleSendMessage = async (textToSend?: string) => {
    const finalMsg = (textToSend || newMessage).trim();
    if (!finalMsg || !activeThread || !currentUser) return;
    if (sendLockRef.current) return; // ignore rapid duplicate taps
    sendLockRef.current = true;
    setTimeout(() => { sendLockRef.current = false; }, 700);

    if (!textToSend) {
      setNewMessage("");
    }

    // Show the message instantly, before waiting for the server
    const tempMsg: ChatMessage = {
      id: "temp_" + Date.now(),
      senderId: currentUser.uid,
      text: finalMsg,
      createdAt: { seconds: Math.floor(Date.now() / 1000) }
    };
    pendingMessagesRef.current = [...pendingMessagesRef.current, tempMsg];
    setMessages((prev) => [...prev, tempMsg]);

    try {
      const partnerId = activeThread.buyerId === currentUser.uid ? activeThread.sellerId : activeThread.buyerId;

      // The server-side cooldown trigger (enforce_chat_message_cooldown) is
      // what actually enforces the 2-second-per-message limit -- this insert
      // is rejected outright (P0001) if it fires too soon, same protection
      // firestore.rules used to give.
      const { error: insertErr } = await supabase.from("chat_messages").insert({
        chat_id: activeThread.id,
        sender_id: currentUser.uid,
        text: finalMsg,
      });
      if (insertErr) throw insertErr;

      // Update the thread's preview/unread badge. Not atomic with the
      // message insert above (Postgres via supabase-js has no simple
      // multi-table client transaction) -- worst case on a dropped
      // connection between the two calls is a stale preview/badge, not a
      // lost or duplicated message, same trade-off as before.
      const { error: updateErr } = await supabase
        .from("chats")
        .update({
          last_message: finalMsg,
          last_message_at: new Date().toISOString(),
          unread_count: {
            ...(activeThread.unreadCount || {}),
            [partnerId]: ((activeThread.unreadCount || {})[partnerId] || 0) + 1,
          },
        })
        .eq("id", activeThread.id);
      if (updateErr) console.error("Failed to update chat preview:", updateErr);

      // push to the other person (fire-and-forget)
      (async () => {
        try {
          const { data: sess } = await supabase.auth.getSession();
          const idToken = sess.session?.access_token;
          if (!idToken) return;
          await fetch(apiUrl("/api/send-push"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              chatId: activeThread.id,
              title: currentUser.displayName || "GariBazar",
              body: finalMsg,
            }),
          });
        } catch (e) {
          console.warn("push send failed:", e);
        }
      })();

    } catch (e: any) {
      console.error("Error sending message:", e);
      // Roll back the optimistic bubble we added above -- it never actually
      // saved, so leaving it on screen would look like a sent message that
      // silently vanishes for the other person.
      pendingMessagesRef.current = pendingMessagesRef.current.filter((m) => m.id !== tempMsg.id);
      setMessages((prev) => prev.filter((m) => m.id !== tempMsg.id));
      if (e?.code === "P0001" || /cooldown/i.test(e?.message || "")) {
        setSendCooldownNotice(true);
        setTimeout(() => setSendCooldownNotice(false), 2500);
      }
    }
  };

  if (!currentUser) {
    return (
      <div className="flex flex-col items-center justify-center py-20 p-6 text-center">
        <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center text-amber-500 mb-4 animate-pulse">
          <MessageSquare className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-100 mb-2">
          {language === "bn" ? "মোবাইল নম্বর দিয়ে চ্যাট করুন" : "Login Required to Chat"}
        </h2>
        <p className="text-sm text-slate-400 max-w-sm mb-6">
          {language === "bn" 
            ? "শুধু আপনার মোবাইল নম্বর দিন, লগইন লাগবে না। বিক্রেতার সাথে চ্যাট ও দরদাম করুন।" 
            : "Connect directly with buyers and sellers in real-time, negotiate prices, and organize inspections."}
        </p>
        {groupOpen && <GroupChat currentUser={currentUser} language={language} onBack={() => setGroupOpen(false)} onOpenProfile={onOpenProfile} onLoginPrompt={onLoginPrompt} />}
        <button
          type="button"
          onClick={() => setGroupOpen(true)}
          className="w-full max-w-xs mb-5 p-3 rounded-xl cursor-pointer flex items-center gap-3 border bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/15 transition text-left"
        >
          <div className="w-11 h-11 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 text-xl">🌐</div>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-slate-700 text-xs">{language === "bn" ? "গাড়ি বাজার গ্রুপ চ্যাট" : "Gari Bazar Group Chat"}</p>
            <p className="text-[10px] text-slate-500 truncate">{language === "bn" ? "সবার দাম ও সমস্যার আলোচনা দেখুন" : "See what everyone is asking"}</p>
          </div>
        </button>
        <div className="w-full max-w-xs space-y-3">
          <input
            type="tel"
            value={guestPhone}
            onChange={(e) => setGuestPhone(toEnDigits(e.target.value))}
            placeholder="01XXXXXXXXX"
            className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 text-slate-100 text-sm rounded-xl px-4 py-2.5 outline-none text-center"
          />
          {guestErr && <p className="text-xs text-red-400">{guestErr}</p>}
          <button
            onClick={handleGuestStart}
            disabled={guestBusy}
            className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-6 py-2.5 rounded-xl text-sm transition shadow-lg shadow-amber-500/10 cursor-pointer disabled:opacity-60"
          >
            {guestBusy ? "..." : language === "bn" ? "চ্যাট শুরু করুন" : "Start Chat"}
          </button>
          <button onClick={onLoginPrompt} className="text-xs text-slate-400 underline cursor-pointer">
            {language === "bn" ? "আগে থেকে অ্যাকাউন্ট আছে? লগইন করুন" : "Already have an account? Log in"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={chatCardRef}
      className="grid grid-cols-1 lg:grid-cols-12 grid-rows-[minmax(0,1fr)] bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden lg:h-[600px] shadow-2xl min-h-[380px] h-[70dvh]"
      style={mobileCardHeight !== null ? { height: mobileCardHeight } : undefined}
    >
      {groupOpen && <GroupChat currentUser={currentUser} language={language} onBack={() => setGroupOpen(false)} onOpenProfile={onOpenProfile} onLoginPrompt={onLoginPrompt} />}

      
      {/* LEFT COLUMN: THREAD LIST (Hidden on mobile when conversation is active) */}
      <div className={`col-span-1 lg:col-span-4 border-r border-slate-800 flex flex-col h-full min-h-0 bg-slate-950/40 ${activeThread ? "hidden lg:flex" : "flex"}`}>
        <div className="p-4 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between">
          <h2 className="font-bold text-slate-100 text-sm flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-amber-400" />
            <span>{language === "bn" ? "আমার চ্যাটসমূহ" : "My Conversations"}</span>
          </h2>
          <span className="bg-slate-800 text-[10px] text-slate-400 font-bold px-2 py-0.5 rounded-full">
            {visibleThreads.length} {language === "bn" ? "টি বার্তা" : "active"}
          </span>
        </div>

        <div className="p-2 pb-0">
          <button
            type="button"
            onClick={() => setGroupOpen(true)}
            className="w-full p-3 rounded-xl cursor-pointer flex items-center gap-3 border bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/15 transition text-left"
          >
            <div className="w-11 h-11 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 text-xl">🌐</div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-slate-100 text-xs">{language === "bn" ? "গাড়ি বাজার গ্রুপ চ্যাট" : "Gari Bazar Group Chat"}</p>
              <p className="text-[10px] text-slate-400 truncate">{language === "bn" ? "সবাই মিলে দাম ও সমস্যা নিয়ে কথা বলুন" : "Ask prices and problems, everyone can see"}</p>
            </div>
          </button>
        </div>

        {loadingThreads ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-slate-500">
            <Loader2 className="w-8 h-8 animate-spin text-amber-500 mb-2" />
            <span className="text-xs">{language === "bn" ? "চ্যাট লোড হচ্ছে..." : "Loading chats..."}</span>
          </div>
        ) : visibleThreads.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-slate-400/60 text-center space-y-2">
            <HeartHandshake className="w-10 h-10 text-slate-500/50" />
            <p className="text-xs font-semibold">{language === "bn" ? "কোন চ্যাট রেকর্ড পাওয়া যায়নি" : "No Chats Found"}</p>
            <p className="text-[10px] text-slate-500 max-w-[180px]">{language === "bn" ? "একটি উইজেটে ক্লিক করুন এবং মেসেজ পাঠান ল্যাভ পেতে!" : "Click on any item details to launch real-time seller chat negotiations."}</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-slate-900/60 p-2 space-y-1">
            {visibleThreads.map((thread) => {
              const isBuyer = thread.buyerId === currentUser.uid;
              const chatPartner = isBuyer ? thread.sellerName : thread.buyerName;
              const active = activeThread?.id === thread.id;

              return (
                <div
                  key={thread.id}
                  onClick={() => handleSelectThread(thread)}
                  className={`p-3 rounded-xl cursor-pointer transition flex items-center gap-3 border ${
                    active 
                      ? "bg-slate-800/80 border-amber-500/30 shadow-md" 
                      : "bg-transparent border-transparent hover:bg-slate-800/30"
                  }`}
                >
                  {/* Item Image Mini */}
                  <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-slate-800 border border-slate-700 relative">
                    <ImageWithFallback src={photoOf(thread) || thread.listingImage} alt={thread.listingTitle} className="w-full h-full object-cover" />
                    {thread.unreadCount?.[currentUser.uid] > 0 && (
                      <span className="absolute -top-1 -right-1 w-3 h-3 bg-rose-600 rounded-full border-2 border-slate-950"></span>
                    )}
                  </div>

                  {/* Thread details brief */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-slate-200 text-xs truncate max-w-[110px]">
                        {partnerLabel(chatPartner, language)}
                      </span>
                      <span className="text-[10px] text-amber-500 font-extrabold font-mono">
                        {priceLabel(thread.listingPrice, language)}
                      </span>
                    </div>
                    <p className="text-xs text-amber-500 font-bold truncate mb-0.5">📌 {thread.listingTitle}</p>
                    <p className="text-[10px] text-slate-500 truncate leading-tight">
                      {thread.lastMessage}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT COLUMN: CHAT WINDOW */}
      <div className={`col-span-1 lg:col-span-8 flex flex-col h-full min-h-0 bg-slate-900/30 relative ${!activeThread ? "hidden lg:flex" : "flex"}`}>
        {activeThread ? (
          <>
            {/* Conversations Header details */}
            <div className="p-3.5 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between gap-2 backdrop-blur-md shrink-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {/* Back button on mobile */}
                <button
                  onClick={() => setActiveThread(null)}
                  className="p-1 text-slate-400 hover:text-slate-100 lg:hidden shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-800 shrink-0 border border-slate-700">
                  <ImageWithFallback src={photoOf(activeThread) || activeThread.listingImage} alt={activeThread.listingTitle} className="w-full h-full object-cover" />
                </div>

                <div className="min-w-0">
                  <h3 className="font-bold text-slate-100 text-xs sm:text-sm line-clamp-1">
                    {activeThread.listingTitle}
                  </h3>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                    <span className="font-bold text-slate-300 truncate max-w-[110px]">
                      {partnerLabel(activeThread.buyerId === currentUser.uid ? activeThread.sellerName : activeThread.buyerName, language)}
                    </span>
                    <span className="shrink-0">•</span>
                    <span className="font-black text-amber-500 font-mono shrink-0">
                      {priceLabel(activeThread.listingPrice, language)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Secure Chat indicator status */}
                <div className="hidden sm:flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full text-[10px] font-bold text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{language === "bn" ? "নিরাপদ চ্যাট" : "Secure Chat"}</span>
                </div>

                {/* Block User/Seller Button */}
                <button
                  type="button"
                  onClick={handleBlockSeller}
                  disabled={blocking}
                  className="px-2.5 py-1.5 bg-red-500/10 hover:bg-red-500 border border-red-500/20 hover:border-transparent text-red-400 hover:text-white rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider transition duration-150 flex items-center gap-1 cursor-pointer disabled:opacity-55 shrink-0"
                >
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse inline-block" />
                  <span>
                    {language === "bn" ? "ব্লক করুন" : "Block Seller"}
                  </span>
                </button>
              </div>
            </div>

            {/* MESSAGE CONTAINER */}
            <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3.5 min-h-0 bg-slate-950/20" style={{ overscrollBehavior: "contain" }}>
              
              {/* Educational info tips */}
              <div className="text-center py-2 px-4 rounded-xl bg-slate-800/30 border border-slate-800/50 max-w-sm mx-auto text-[10px] text-slate-500 leading-normal">
                🔐 {language === "bn" 
                  ? "সরাসরি ইন-অ্যাপ চ্যাট করুন নিরাপদে। অগ্রিম কোনো বড় পেমেন্ট বা লেনদেন করবেন না।" 
                  : "Keep correspondence inside. Never issue advanced payments before physical item inspection."}
              </div>

              {/* 📌 (2026-12-01) কোন পোস্টের জন্য চ্যাট: পোস্টের কার্ড, ট্যাপে পোস্ট খোলে */}
        {activeThread.listingId && !String(activeThread.listingId).startsWith("direct-") && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("gari_open_listing_by_id", { detail: { listingId: activeThread.listingId } }))}
            className="w-full rounded-2xl bg-slate-800/60 border border-amber-500/30 text-left cursor-pointer active:scale-[0.99] overflow-hidden"
          >
            <img src={activeThread.listingImage || ""} alt="" referrerPolicy="no-referrer" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} className="w-full h-24 object-cover bg-slate-700" />
            <div className="p-2.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-500">{language === "bn" ? "এই পোস্টের জন্য" : "About this post"}</p>
              <p className="text-sm font-bold text-slate-100 truncate">{activeThread.listingTitle}</p>
              <div className="flex items-center justify-between mt-0.5">
                <span className="text-xs font-extrabold text-amber-500 font-mono">{priceLabel(activeThread.listingPrice, language)}</span>
                <span className="text-xs font-bold text-amber-500">{language === "bn" ? "পোস্ট দেখুন" : "View post"} &rsaquo;</span>
              </div>
            </div>
          </button>
        )}

        {/* Load Older Messages Button */}
              {hasMoreMessages && (
                <div className="text-center py-1">
                  <button
                    type="button"
                    onClick={() => {
                      loadingOlderRef.current = true;
                      setMsgLimit((prev) => prev + 20);
                    }}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700/60 text-slate-300 hover:text-white rounded-xl text-[10px] sm:text-xs font-black transition cursor-pointer"
                  >
                    {language === "bn" ? "⬆️ পূর্ববর্তী মেসেজ লোড করুন" : "⬆️ Load Older Messages"}
                  </button>
                </div>
              )}

              {loadingMessages ? (
                <div className="flex justify-center p-4">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
                </div>
              ) : messagesError ? (
                <div className="text-center text-red-400 text-xs py-8 px-4 break-words">
                  {language === "bn" ? "মেসেজ লোড করা যায়নি: " : "Could not load messages: "}
                  {messagesError}
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center text-slate-500 text-xs py-8 animate-pulse">
                  {language === "bn" ? "চ্যাট কথোপকথন শুরু করুন..." : "Say hello to begin negotiating..."}
                </div>
              ) : (
                messages.map((msg) => {
                  const isOwn = msg.senderId === currentUser.uid;
          const ownList = isOwn ? messages.filter((m) => m.senderId === currentUser.uid) : [];
          const posFromEnd = isOwn ? ownList.length - 1 - ownList.findIndex((m) => m.id === msg.id) : -1;
          const isSeen = isOwn && posFromEnd >= partnerUnreadOf(activeThread, currentUser.uid);
          const isLastOwn = isOwn && posFromEnd === 0;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isOwn ? "justify-end" : "justify-start"}`}
                    >
                      <div {...(isOwn ? holdProps(() => deleteMyMessage(msg)) : {})} className={`max-w-[75%] rounded-2xl p-3 text-xs flex flex-col ${
                        isOwn 
                          ? "bg-amber-500 text-slate-950 rounded-tr-none font-medium" 
                          : "bg-slate-800 text-slate-100 rounded-tl-none border border-slate-700/60"
                      }`}>
                        <span>{msg.text}</span>
                        {isLastOwn && (
                <span className={"text-[10px] self-end mt-1 text-slate-950/80 " + (isSeen ? "font-extrabold" : "font-semibold")}>
                  {isSeen ? (language === "bn" ? "দেখেছে ✓✓" : "Seen ✓✓") : (language === "bn" ? "পাঠানো হয়েছে ✓" : "Sent ✓")}
                </span>
              )}
              <span className={`text-[8.5px] mt-1 self-end font-mono leading-none ${
                          isOwn ? "text-slate-950/60" : "text-slate-500"
                        }`}>
                          {msg.createdAt ? new Date(msg.createdAt.seconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "Sending..."}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {sendCooldownNotice && (
              <div className="px-4 py-1.5 bg-amber-500/10 border-t border-amber-500/20 text-center">
                <span className="text-[10px] font-semibold text-amber-500">
                  {language === "bn" ? "একটু ধীরে — কয়েক সেকেন্ড পর আবার পাঠান" : "Slow down — try sending again in a moment"}
                </span>
              </div>
            )}

            {/* PRESETS PANEL FOR SPEED negotiations */}
            <div className="px-4 py-2 border-t border-slate-800 bg-slate-950/30 flex gap-2 overflow-x-auto whitespace-nowrap scrollbar-none select-none shrink-0">
              {presets.map((msgPreset, index) => (
                <button
                  key={index}
                  onClick={() => handleSendMessage(msgPreset)}
                  className="bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/50 rounded-xl px-3 py-1.5 text-[10px] sm:text-xs font-medium cursor-pointer transition shrink-0"
                >
                  {msgPreset}
                </button>
              ))}
            </div>

            {/* MESSAGE INPUT SECTION */}
            <div className="p-3.5 border-t border-slate-800 bg-slate-900 shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder={language === "bn" ? "বার্তা লিখুন..." : "Type your message..."}
                  className="flex-1 bg-slate-950 border border-slate-800 focus:border-amber-500 text-slate-100 text-xs sm:text-sm rounded-xl px-4 py-2.5 outline-none transition"
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim()}
                  className={`p-2.5 rounded-xl shrink-0 transition flex items-center justify-center cursor-pointer ${
                    newMessage.trim() 
                      ? "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md shadow-amber-500/10" 
                      : "bg-slate-800 text-slate-600 pointer-events-none"
                  }`}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-slate-500 text-center space-y-3">
            <div className="w-14 h-14 bg-slate-800/40 border border-slate-800/60 rounded-2xl flex items-center justify-center text-slate-500 mb-1">
              <MessageSquare className="w-6 h-6 animate-pulse" />
            </div>
            <p className="text-xs font-bold text-slate-400">
              {language === "bn" ? "কোন চ্যাট নির্বাচন করা হয়নি" : "No Active Conversation"}
            </p>
            <p className="text-[10px] text-slate-500 max-w-xs">
              {language === "bn"
                ? "বামে তালিকা থেকে চ্যাট নির্বাচন করুন অথবা লিস্টিং ডিটেইলস এর ‘ইন-অ্যাপ চ্যাট’ এ ক্লিক করুন।"
                : "Select an existing thread from the left list or initiate a direct chat session with any listing organizer."}
            </p>
          </div>
        )}

      </div>

    </div>
  );
}
