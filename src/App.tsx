import { PushNotifications } from "@capacitor/push-notifications";
import { setBadgeCount } from "./utils/gariBadge";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { nativeFetch, isNetworkError } from "./utils/nativeFetch";
import { logAnalyticsEvent } from "./utils/analytics";
import { supabase } from "./supabase";
import { logger } from "./utils/logger";
import { trackEvent } from "./utils/trackEvent";
import { withTimeout, TimeoutError } from "./utils/withTimeout";
import { apiUrl } from "./utils/apiBase";
import { incrementListingView } from "./utils/counters";
import {
  fetchInitialListings as fetchInitialListingsFromSupabase,
  fetchMoreListingsFair as fetchMoreListingsFromSupabase,
  fetchAdListings as fetchAdListingsFromSupabase,
  fetchMyListings as fetchMyListingsFromSupabase,
  fetchListingById,
} from "./utils/listingsApi";
import { shuffleArray, interleaveAds, MAX_SPOTLIGHT_ADS, MAX_INLINE_ADS, ADS_INTERLEAVE_GAP } from "./utils/adRotation.js";
import { useAdPromotion } from "./hooks/useAdPromotion";
import { usePushNotifications } from "./hooks/usePushNotifications";
import { Car, Search, User, LogOut, Globe, Loader2, ShoppingBag, Phone, ChevronRight, ShieldCheck, Send, Check, Download, Smartphone, Bell, Star } from "lucide-react";

import { PartListing, SupportedLanguage } from "./types";
import { translations, CATEGORIES, SAMPLE_LISTINGS, AD_PACKAGES } from "./translations";

import { ListingCard } from "./components/ListingCard";
import { HeaderNav } from "./components/HeaderNav";
import MarketplaceTab from "./components/MarketplaceTab";
import { countUnread } from "./utils/notifSeen";
import MarketReportPage from "./components/MarketReportPage";
// 📦 নিচের কম্পোনেন্টগুলো lazy-loaded — এগুলোর কোড শুধু তখনই ডাউনলোড হবে যখন
// ইউজার সত্যিই সেই অংশে যাবে (modal খুলবে/ট্যাব বদলাবে), শুরুতেই না।
const ListingDetailModal = lazy(() => import("./components/ListingDetailModal").then(m => ({ default: m.ListingDetailModal })));
const EditListingModal = lazy(() => import("./components/EditListingModal").then(m => ({ default: m.EditListingModal })));
const AuthModal = lazy(() => import("./components/AuthModal").then(m => ({ default: m.AuthModal })));
const PromoteAdModal = lazy(() => import("./components/PromoteAdModal").then(m => ({ default: m.PromoteAdModal })));
const LotteryModal = lazy(() => import("./components/LotteryModal").then(m => ({ default: m.LotteryModal })));
const AddPartForm = lazy(() => import("./components/AddPartForm").then(m => ({ default: m.AddPartForm })));
const AdminPanel = lazy(() => import("./components/AdminPanel").then(m => ({ default: m.AdminPanel })));
const ChatView = lazy(() => import("./components/ChatView").then(m => ({ default: m.ChatView })));
const LegalHubModal = lazy(() => import("./components/LegalHubModal"));
const PrivacyPolicyPage = lazy(() => import("./components/PrivacyPolicyPage"));
const DataDeletionPage = lazy(() => import("./components/DataDeletionPage"));
const AboutContactPage = lazy(() => import("./components/AboutContactPage"));
const SellerAnalyticsGraph = lazy(() => import("./components/SellerAnalyticsGraph"));
const SellerShopPage = lazy(() => import("./components/SellerShopPage").then(m => ({ default: m.SellerShopPage })));
const DashboardTab = lazy(() => import("./components/DashboardTab"));
import Fuse from "fuse.js";
import { buildSearchBlob, convertBengaliDigitsToEnglish, convertEnglishDigitsToBengali, toPhoneticKey } from "./searchAliases";
import { Moon, Sun, Users, HelpCircle, Mail, FileText, Menu } from "lucide-react";
import vehicleCardImg from "./assets/images/vehicle-card-new.webp";
import partsCardImg from "./assets/images/parts-card-new.webp";
import PullToRefresh from "./components/PullToRefresh";
import UpdateBanner from "./components/UpdateBanner";

const HOME_CATEGORIES = [
  { id: "all", bnName: "সব ক্যাটাগরি", enName: "All Categories" },
  { id: "vehicles", bnName: "গাড়ি ও ভারী যন্ত্রপাতি", enName: "Vehicles & Equipment" },
  { id: "engine", bnName: "ইঞ্জিন ও ট্রান্সমিশন", enName: "Engine & Transmission" },
  { id: "wheels", bnName: "টায়ার ও হুইল", enName: "Tyres & Wheels" },
  { id: "interior", bnName: "ইন্টেরিয়র পার্টস", enName: "Interior Accessories" },
  { id: "exterior", bnName: "এক্সটেরিয়র বডি", enName: "Exterior Body" },
];

import { checkIsProduction, isItemVehicle, matchesSubCategoryFilter } from "./utils/listingFilters";
import { trackAppInstall } from "./utils/trackAppInstall";
import { searchListings } from "./utils/searchApi";
import { isAndroidWeb, playStoreUrl } from "./utils/playStore";
import { requestReviewNow } from "./utils/gariReview";

const isNativeApp = (): boolean => {
  try {
    return !!(window as any).Capacitor && typeof (window as any).Capacitor.isNativePlatform === "function" && (window as any).Capacitor.isNativePlatform();
  } catch (e) {
    return false;
  }
};

// 🔔 (2026-10-01) Native app-এ browser-এর Notification.permission নেই, তাই
// সেখানে bell icon-এর লাল ডট/অবস্থা দেখাতে localStorage-এ নিজস্ব flag
// রাখা হয় -- push-notifications plugin দিয়ে register সফল/ব্যর্থ হলে
// handleRequestNotificationPermission এখানে লিখে রাখে।
const NATIVE_PUSH_STATUS_KEY = "gari_bazar_native_push_status";
const getNativePushStatus = (): NotificationPermission => {
  try {
    const v = localStorage.getItem(NATIVE_PUSH_STATUS_KEY);
    if (v === "granted" || v === "denied") return v;
  } catch (e) {}
  return "default";
};

export default function App() {
  const [language, setLanguage] = useState<SupportedLanguage>(() => {
    try {
      const saved = localStorage.getItem("gari_bazar_language");
      if (saved === "bn" || saved === "en") return saved as SupportedLanguage;
    } catch (e) {}
    return "bn"; // DEFAULT to Bengali as requested
  });
  const [activeTab, setActiveTab] = useState<'market' | 'saved' | 'sell' | 'my-dashboard' | 'chats' | 'profile'>(() => {
    try {
      const saved = localStorage.getItem("gari_bazar_active_tab");
      const validTabs = ['market', 'saved', 'sell', 'my-dashboard', 'chats', 'profile'];
      if (saved && validTabs.includes(saved)) {
        return saved as 'market' | 'saved' | 'sell' | 'my-dashboard' | 'chats' | 'profile';
      }
    } catch (e) {}
    return 'market';
  });
  const [savedListingIds, setSavedListingIds] = useState<string[]>([]);
  const [initialListingToChat, setInitialListingToChat] = useState<PartListing | null>(null);
  
  // Persist language & active tab so a reload keeps the user where they were
  useEffect(() => {
    try {
      localStorage.setItem("gari_bazar_language", language);
    } catch (e) {}
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem("gari_bazar_active_tab", activeTab);
    } catch (e) {}
  }, [activeTab]);
  
  // Dashboard Sub-tab & Ad promotions center states
  const [dashboardSubTab, setDashboardSubTab] = useState<'inventory' | 'saved' | 'ads' | 'admin' | 'playstore-audit' | 'my-shop'>('inventory');
  
  // Seller Shop states
  const [activeSellerShopId, setActiveSellerShopId] = useState<string | null>(null);
  const [activeSellerShopFallback, setActiveSellerShopFallback] = useState<{
    name: string;
    photo?: string;
    location?: string;
    contact?: string;
  } | null>(null);

  // Current logged in user reviews for My Shop tab
  const [currentUserReviews, setCurrentUserReviews] = useState<any[]>([]);
  const [currentUserReviewsLoading, setCurrentUserReviewsLoading] = useState(false);
  const [selectedPromoPkg, setSelectedPromoPkg] = useState<any>(AD_PACKAGES[1]); // Default to Premium Promo package
  const [expandedAdPkgId, setExpandedAdPkgId] = useState<string | null>(null); // accordion: which ad package card is expanded
  
  // Firebase Auth states
  const [user, setUser] = useState<any>(null);
  const [userMetadata, setUserMetadata] = useState<any>(null);
  // 🔧 Fixes local-session/Firebase-Auth race condition: `user` above is set
  // instantly from localStorage on startup so the UI feels fast (avatar,
  // name, etc. show immediately). But Firestore security rules check
  // `request.auth.uid`, which comes from the Firebase SDK's own async auth
  // restoration -- NOT from this localStorage copy. If a uid-scoped listener
  // (reviews, own listings, chats, profile sync) fires before Firebase
  // Auth has actually finished restoring, it can run with `request.auth ==
  // null` and get silently denied, or run against a stale/mismatched uid.
  // `authReady` becomes true only once onAuthStateChanged has fired for the
  // first time (whether the result is a user or null), and every uid-scoped
  // listener below now waits for it.
  const [authReady, setAuthReady] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [isPersonalInfoOpen, setIsPersonalInfoOpen] = useState(false);
  const [isLanguageOpen, setIsLanguageOpen] = useState(false);
  const [isTeamOpen, setIsTeamOpen] = useState(false);
  const [isTermsSectionOpen, setIsTermsSectionOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  
  // Support Form state
  const [supportName, setSupportName] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportCategory, setSupportCategory] = useState("other");
  const [supportPhone, setSupportPhone] = useState("");
  const [myTickets, setMyTickets] = useState<any[]>([]);
  const [isSupportSubmitting, setIsSupportSubmitting] = useState(false);
  const [supportSuccess, setSupportSuccess] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);
  
  // Offline State Detector
  const [isOffline, setIsOffline] = useState(() => {
    if (typeof window !== "undefined") {
      return !navigator.onLine;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== "undefined") {
      return document.documentElement.classList.contains("dark") || 
             localStorage.getItem("gari_bazar_theme") === "dark";
    }
    return false;
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      if (isDark) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("gari_bazar_theme", "dark");
      } else {
        document.documentElement.classList.remove("dark");
        localStorage.setItem("gari_bazar_theme", "light");
      }
    }
  }, [isDark]);

  // Admin checking logic
  const [isAdminVerified, setIsAdminVerified] = useState(false);

  useEffect(() => {
    setIsAdminVerified(user?.isAdmin === true);
  }, [user]);

  const isUserAdmin = isAdminVerified;

  // 🔔 (2026-09-30) Registers this device for real native push notifications
  // (Firebase Cloud Messaging via Capacitor) once the user is signed in.
  // No-ops entirely on web -- see src/hooks/usePushNotifications.ts.
  usePushNotifications(user?.uid);
  
  // Helper to retrieve all currently blocked user IDs
  const getBlockedUids = (): string[] => {
    let localBlocked: string[] = [];
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("gari_bazar_blocked_uids") || "[]";
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          localBlocked = parsed;
        }
      } catch (e) {}
    }
    return [
      ...(userMetadata?.blockedUids || []),
      ...localBlocked
    ];
  };

  // Load initial listings from local localStorage + SAMPLE_LISTINGS immediately for instant rendering on startup
  const getInitialListings = (): PartListing[] => {
    const isProduction = checkIsProduction();
    
    let localListings: any[] = [];
    if (typeof window !== "undefined") {
      const localListingsStr = localStorage.getItem("gari_bazar_local_listings") || "[]";
      try {
        localListings = JSON.parse(localListingsStr);
      } catch (e) {}

      if (isProduction) {
        try {
          const cachedProd = localStorage.getItem("gari_bazar_prod_cached_listings");
          if (cachedProd) {
            const parsed = JSON.parse(cachedProd);
            if (Array.isArray(parsed) && parsed.length > 0) {
              return parsed;
            }
          }
        } catch (e) {}
        return [];
      }
    }

    const combined = [...localListings];
    SAMPLE_LISTINGS.forEach((item) => {
      if (!combined.some((dyn) => dyn.id === item.id)) {
        combined.push(item);
      }
    });

    // Sort by createdAt descending
    combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    
    // Filter out blocked users
    let blockedUids: string[] = [];
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("gari_bazar_blocked_uids") || "[]";
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          blockedUids = parsed;
        }
      } catch (e) {}
    }
    
    return combined.filter(item => !blockedUids.includes(item.sellerId)) as PartListing[];
  };

  // Core Database Listings State
  const [listings, setListings] = useState<PartListing[]>(getInitialListings);
  // সব পোস্ট: ইউজারের নিজের সব লিস্টিং, হোমপেজের "Load More" পেজিনেশনের ওপর নির্ভর না করে —
  // যাতে Dashboard আর Lottery সবসময় ইউজারের ১০০% পোস্ট দেখাতে পারে, হোমপেজে কত লোড হয়েছে তার তোয়াক্কা না করেই।
  const [myListings, setMyListings] = useState<PartListing[]>([]);
  // সব বুস্ট করা অ্যাড: হোমপেজের পেজিনেশনের ওপর নির্ভর না করে সরাসরি fetch করা,
  // যাতে "Load More" চাপার আগেই সবসময় বুস্ট ব্যানার দেখা যায়।
  const [adListings, setAdListings] = useState<PartListing[]>([]);
  const [notifTick, setNotifTick] = useState(0);
  const [isReportOpen, setIsReportOpen] = useState(false);
  useEffect(() => {
    const h = () => setNotifTick((n) => n + 1);
    window.addEventListener("gb:notif-seen", h);
    return () => window.removeEventListener("gb:notif-seen", h);
  }, []);
  const unreadNotifCount = useMemo(() => countUnread([...listings, ...adListings]), [listings, adListings, notifTick]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Listings Pagination States
  const [firebaseListings, setFirebaseListings] = useState<PartListing[]>([]);
  const [moreListings, setMoreListings] = useState<PartListing[]>([]);
  const [lastListingDoc, setLastListingDoc] = useState<string | null>(null);
  // ক্যাটাগরি বদলালে পুরনো ক্যাটাগরির cursor দিয়ে "আরো" আনা আটকাতে: cursor কোন ক্যাটাগরির, আর এখন কোনটা বাছা।
  const listingsKeyRef = useRef<string>("");
  const currentKeyRef = useRef<string>("");
  const [hasMoreListings, setHasMoreListings] = useState(false);
  const [loadingMoreListings, setLoadingMoreListings] = useState(false);
  // 🔧 Surfaced instead of silently showing "no listings" -- set when the
  // initial Firestore fetch times out or genuinely fails, cleared on retry.
  const [listingsError, setListingsError] = useState<string | null>(null);

  // Purchases Pagination States
  const [firebasePurchases, setFirebasePurchases] = useState<any[]>([]);
  const [morePurchases, setMorePurchases] = useState<any[]>([]);
  const [hasMorePurchases, setHasMorePurchases] = useState(false);
  const [loadingMorePurchases, setLoadingMorePurchases] = useState(false);
  
  // UI Triggers & Modals
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isLegalOpen, setIsLegalOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState<PartListing | null>(null);
  const [promotingListing, setPromotingListing] = useState<PartListing | null>(null);
  const [isLotteryOpen, setIsLotteryOpen] = useState(false);
  const [lotteryFromPost, setLotteryFromPost] = useState(false);
  const [editingListing, setEditingListing] = useState<PartListing | null>(null);
  const [isStandalonePrivacy, setIsStandalonePrivacy] = useState(false);
  const [isStandaloneDeletion, setIsStandaloneDeletion] = useState(false);
  const [isStandaloneTerms, setIsStandaloneTerms] = useState(false);
  const [isStandaloneAbout, setIsStandaloneAbout] = useState(false);

  // Synchronize saved Listing IDs from localStorage when activeTab shifts or selectedListing toggles
  useEffect(() => {
    try {
      const favsStr = localStorage.getItem("gari_bazar_favorites") || "[]";
      const parsed = JSON.parse(favsStr);
      if (Array.isArray(parsed)) {
        setSavedListingIds(parsed);
      }
    } catch (e) {
      console.error("Error reading favorites:", e);
    }
  }, [activeTab, selectedListing]);

  // Dynamic bookmarks matching
  const savedListings = useMemo(() => {
    const seen = new Set<string>();
    return [...listings, ...adListings].filter((item) => {
      if (!savedListingIds.includes(item.id) || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [listings, adListings, savedListingIds]);

  // Track a site visit once per browser session (not once per page load --
  // opening/closing a listing now does a real reload, and we don't want that
  // to inflate visit counts). Anonymous, IP-based, feeds the admin panel's
  // "Visitors & Logins" tab.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (!sessionStorage.getItem("gari_bazar_visit_tracked")) {
        sessionStorage.setItem("gari_bazar_visit_tracked", "1");
        trackEvent("visit");
      }
    } catch {
      trackEvent("visit");
    }
  }, []);

  // 🔁 অ্যাপ ব্যাকগ্রাউন্ডে রেখে ৩০ মিনিটের বেশি পর আবার খুললে নতুন ভিজিট গোনা হয়
  // (আগে শুধু অ্যাপ নতুন করে চালু হলে গোনা হতো, তাই ফিরে আসা ব্যবহারকারী বাদ পড়ত)।
  useEffect(() => {
    if (typeof document === "undefined") return;
    const KEY = "gari_bazar_last_active";
    const GAP = 30 * 60 * 1000;
    const stamp = () => {
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {}
    };
    stamp();
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        stamp();
        return;
      }
      try {
        const last = Number(localStorage.getItem(KEY) || 0);
        if (last > 0 && Date.now() - last > GAP) trackEvent("visit");
      } catch {}
      stamp();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Android app: count a new install once per device (see utils/trackAppInstall)
  useEffect(() => {
    trackAppInstall();
  }, []);

  // Open a specific listing when arriving via a shared link (?listing=<id>)
  // or via our own real-navigation listing open. Runs once per page load.
  //
  // Speed: instead of waiting for the ENTIRE listings collection to sync down
  // before we can find this one item (slow, especially on weak connections),
  // we try two much faster paths first:
  //   1. A locally cached copy stashed right before we navigated here (instant,
  //      zero network wait).
  //   2. A direct single-listing fetch by ID (one small request, instead of
  //      syncing the whole marketplace).
  // The full `listings` collection still loads in the background as normal.
  useEffect(() => {
    const onPushOpen = async (_ev: any) => {
      // push ক্লিক করলে আগে 🔔 নোটিফিকেশন ইনবক্স খুলবে
      try {
        (window as any).__gbOpenInbox = true;
        setSelectedListing(null);
        setActiveTab("market");
        try { window.dispatchEvent(new Event("gari:open-inbox")); } catch (_) {}
      } catch (e) {
        console.warn("push open failed:", e);
      }
    };
    window.addEventListener("gari_push_open", onPushOpen);
    return () => window.removeEventListener("gari_push_open", onPushOpen);
  }, []);

  useEffect(() => {
    const onTarget = async (ev: any) => {
      const d = ev?.detail || {};
      try {
        if (d.listingId) {
          const found = await fetchListingById(String(d.listingId));
          if (found) {
            setActiveTab("market");
            setSelectedListing(found);
          }
        } else if (d.chatId) {
          (window as any).__gbOpenChatId = String(d.chatId);
          setSelectedListing(null);
          setActiveTab("chats");
        }
      } catch (e) {
        console.warn("push target failed:", e);
      }
    };
    window.addEventListener("gari_push_target", onTarget);
    return () => window.removeEventListener("gari_push_target", onTarget);
  }, []);

  useEffect(() => {
    const onAdminOpen = (ev: any) => { if (ev?.detail) setSelectedListing(ev.detail); };
    window.addEventListener("gari_admin_open_listing", onAdminOpen);
    return () => window.removeEventListener("gari_admin_open_listing", onAdminOpen);
  }, []);

  const [hasOpenedSharedListing, setHasOpenedSharedListing] = useState(false);
  useEffect(() => {
    if (hasOpenedSharedListing) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sharedListingId = params.get("listing");
    if (!sharedListingId) return;

    setHasOpenedSharedListing(true);
    const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;

    // Fastest path: a cached copy of this exact listing from just before we navigated.
    try {
      const cachedRaw = sessionStorage.getItem("gari_bazar_cached_listing");
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.id === sharedListingId) {
          setSelectedListing(cached);
          sessionStorage.removeItem("gari_bazar_cached_listing");
          window.history.replaceState({}, "", cleanUrl);
          return;
        }
      }
    } catch {}

    // Next fastest: an already-loaded local match, if the collection happened
    // to sync down before this effect ran.
    const target = listings.find((item) => item.id === sharedListingId);
    if (target) {
      setSelectedListing(target);
      window.history.replaceState({}, "", cleanUrl);
      return;
    }

    // Last resort: fetch just this one listing directly from Supabase.
    // 🔧 (2026-09-27) Was a Firestore getDoc() -- listings have lived in
    // Supabase since the migration, so this silently found nothing for any
    // listing created since then, meaning a shared link for a newer post
    // never opened the listing directly (it would only appear once the
    // full paginated collection happened to sync down, if ever).
    (async () => {
      try {
        const found = await fetchListingById(sharedListingId);
        if (found) {
          setSelectedListing(found);
        }
      } catch (err) {
        console.warn("Could not fetch shared listing directly:", err);
      } finally {
        window.history.replaceState({}, "", cleanUrl);
      }
    })();
  }, [listings, hasOpenedSharedListing]);

  // Push Notifications states. 🔔 (2026-10-01) On the packaged native app
  // there is no browser Notification API, so this state is seeded from a
  // localStorage flag we write ourselves after a successful/failed native
  // permission request (see handleRequestNotificationPermission) -- without
  // this, the bell icon's red "unprompted" dot stayed on forever even after
  // the user granted permission, since nothing ever updated this state on
  // native. On web it still reads from the real browser API as before.
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() => {
    if (isNativeApp()) return getNativePushStatus();
    return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "default";
  });
  const [showNotificationPrompt, setShowNotificationPrompt] = useState(
    typeof window !== "undefined" && "Notification" in window && Notification.permission === "default" && !isNativeApp()
  );

  const prevListingsIdRef = useRef<Set<string>>(new Set());
  const sessionStartTimeRef = useRef<number>(Date.now());

  // 📲 PWA Install Prompt — একবার লগইন/রেজিস্টার করলে আর দেখানো হবে না
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);

  // Facebook/Instagram-এর in-app browser এ beforeinstallprompt কখনোই আসে না —
  // তাই এই ব্রাউজারগুলো আলাদাভাবে ধরে, Chrome-এ পাঠিয়ে দেওয়া হয়
  const isInAppBrowser = /FBAN|FBAV|Instagram|Messenger/i.test(navigator.userAgent);

  useEffect(() => {
    const dismissedForever = localStorage.getItem("gari_bazar_install_dismissed") === "true";

    // Chrome-এ ফিরে আসার পর (in-app browser থেকে রিডাইরেক্ট হওয়ার পর) স্বয়ংক্রিয়ভাবে
    // ইনস্টল popup তোলার জন্য এই ফ্ল্যাগ চেক করা হয়
    const autoInstall = new URLSearchParams(window.location.search).get("install") === "1";

    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
      if (autoInstall) {
        // Chrome-এ ফিরে এলে browser install prompt-এ user activation দরকার।
        // তাই এখানে prompt() জোর করে না তুলে Install button-টি দেখানো হবে।
        if (!dismissedForever) setShowInstallPrompt(true);
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, "", cleanUrl);
      } else if (!dismissedForever) {
        setShowInstallPrompt(true);
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);

    // Facebook/Instagram browser-এ beforeinstallprompt কখনোই আসবে না,
    // তাই এখানে সরাসরি ব্যানার দেখিয়ে দেওয়া হচ্ছে (ট্যাপ করলে Chrome-এ পাঠাবে)
    if (isInAppBrowser && !dismissedForever && !autoInstall) {
      setShowInstallPrompt(true);
    }

    const handleAppInstalled = () => {
      localStorage.setItem("gari_bazar_install_dismissed", "true");
      setShowInstallPrompt(false);
      setDeferredInstallPrompt(null);
      // শুধু এখানেই সত্যিকারের ইনস্টল কনফার্ম হয় (ব্রাউজার নিজে ফায়ার করে,
      // তাই বাটনে ক্লিক করা আর আসলে ইনস্টল করা — এই দুটো আলাদা থাকে)
      trackEvent("install");
    };
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  // পেমেন্ট গেটওয়ে (Paymently/UddoktaPay) থেকে "X" চেপে ফিরে এলে ব্রাউজার
  // bfcache থেকে পুরনো/ভাঙা অবস্থায় পেজ রিস্টোর করে - এখানে জোর করে রিলোড
  // করে দিলে ব্যবহারকারীর ম্যানুয়াল রিলোড করার দরকার পড়ে না।
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  const handleInstallApp = async () => {
    if (isInAppBrowser) {
      // Facebook/Instagram browser-এ থাকলে সরাসরি ইনস্টল সম্ভব না —
      // Chrome-এ একই পেজ খুলে দেওয়া হচ্ছে, ?install=1 ফ্ল্যাগ সহ যাতে ওখানে
      // পৌঁছেই স্বয়ংক্রিয়ভাবে ইনস্টল popup উঠে যায়
      const targetUrl = `${window.location.origin}${window.location.pathname}?install=1`;
      const fallbackUrl = encodeURIComponent(targetUrl);
      const intentUrl =
        `intent://${targetUrl.replace(/^https?:\/\//, "")}` +
        `#Intent;scheme=https;package=com.android.chrome;` +
        `S.browser_fallback_url=${fallbackUrl};end`;
      window.location.href = intentUrl;
      return;
    }
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    setDeferredInstallPrompt(null);
    setShowInstallPrompt(false);
  };

  const dismissInstallPrompt = (forever: boolean) => {
    setShowInstallPrompt(false);
    if (forever) {
      localStorage.setItem("gari_bazar_install_dismissed", "true");
    }
  };

  // Check for incoming referral code from shared links
  useEffect(() => {
    if (typeof window !== "undefined") {
      const searchParams = new URLSearchParams(window.location.search);
      const refCode = searchParams.get("ref");
      if (refCode) {
        localStorage.setItem("gari_bazar_prefilled_referral", refCode.toUpperCase());
        logger.debug("Captured prefilled referral code:", refCode);
      }
    }
  }, []);

  const showNotification = async (title: string, options: NotificationOptions) => {
    if (!("Notification" in window)) return;
    if (Notification.permission === "granted") {
      try {
        if ("serviceWorker" in navigator) {
          const registration = await navigator.serviceWorker.ready;
          if (registration) {
            await registration.showNotification(title, options);
            return;
          }
        }
        new Notification(title, options);
      } catch (e) {
        console.warn("FCM push notification display failed:", e);
      }
    }
  };

  // Request Notification permission
  // 🔔 (2026-10-01) Native app now has the @capacitor/push-notifications
  // plugin installed (usePushNotifications.ts handles auto-registration on
  // login). Tapping the bell here on native triggers a real permission
  // request + registration through that same plugin, and now also writes
  // the result to localStorage (NATIVE_PUSH_STATUS_KEY) so `notificationPermission`
  // actually updates -- fixes the bell's red dot staying on forever even
  // after a successful native registration.
  const handleRequestNotificationPermission = async () => {
    if (isNativeApp()) {
      try {
        let permStatus = await PushNotifications.checkPermissions();
        if (permStatus.receive === "prompt") {
          permStatus = await PushNotifications.requestPermissions();
        }
        setShowNotificationPrompt(false);
        if (permStatus.receive === "granted") {
          await PushNotifications.register();
          setNotificationPermission("granted");
          try { localStorage.setItem(NATIVE_PUSH_STATUS_KEY, "granted"); } catch (e) {}
          alert(
            language === "bn"
              ? "পুশ নোটিফিকেশন সফলভাবে চালু হয়েছে! আপনাকে স্বাগতম!"
              : "Push notifications successfully enabled! Welcome aboard!"
          );
        } else {
          setNotificationPermission("denied");
          try { localStorage.setItem(NATIVE_PUSH_STATUS_KEY, "denied"); } catch (e) {}
          alert(
            language === "bn"
              ? "নোটিফিকেশন অনুমতি দেওয়া হয়নি। ফোনের সেটিংস থেকে পরে চালু করতে পারেন।"
              : "Notification permission wasn't granted. You can enable it later from your phone's app settings."
          );
        }
      } catch (e) {
        console.warn("Native push registration failed:", e);
        setShowNotificationPrompt(false);
        alert(
          language === "bn"
            ? "পুশ নোটিফিকেশন চালু করা যায়নি। একটু পর আবার চেষ্টা করুন।"
            : "Couldn't enable push notifications. Please try again shortly."
        );
      }
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      alert(
        language === "bn"
          ? "এই ব্রাউজারে পুশ নোটিফিকেশন সমর্থিত নয়।"
          : "Push notifications are not supported in this browser environment."
      );
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      setShowNotificationPrompt(false);
      
      if (permission === "granted") {
        await showNotification("গাড়ি বাজার (Gari Bazar)", {
          body: language === "bn" 
            ? "পুশ নোটিফিকেশন সফলভাবে চালু হয়েছে! আপনাকে স্বাগতম!" 
            : "Push notifications successfully enabled! Welcome aboard!",
          icon: "/icon-192.png"
        });
      }
    } catch (err) {
      console.warn("Could not request notification permission:", err);
    }
  };

  // Real-time listener for listings can check and trigger notifications
  useEffect(() => {
    if (listings.length === 0) return;
    
    // Extract listing IDs
    const currentIds = new Set(listings.map(l => l.id));
    
    // If we already had past listings, check if any brand new listing was added
    if (prevListingsIdRef.current.size > 0 && notificationPermission === "granted") {
      const addedListings = listings.filter(l => !prevListingsIdRef.current.has(l.id));
      
      // Notify for each newly added listing if it's from another seller
      // AND it was actually created after this session started (prevents Load More
      // pagination from re-triggering notifications for old, already-existing listings)
      addedListings.forEach(newListing => {
        const createdAtMs = newListing.createdAt ? new Date(newListing.createdAt).getTime() : 0;
        if (createdAtMs <= sessionStartTimeRef.current) return;
        if (newListing.sellerId !== user?.uid) {
          showNotification(language === "bn" ? "নতুন পার্টস বিক্রির বিজ্ঞাপন!" : "New Part Advert Listed!", {
            body: `🚗 ${newListing.title} - ৳${newListing.price.toLocaleString("en-IN")} (${newListing.location})`,
            icon: newListing.image || "/icon-192.png"
          });
        }
      });
    }
    
    // Update reference
    prevListingsIdRef.current = currentIds;
  }, [listings, notificationPermission, user?.uid, language]);

  // Searches & Filtering
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [serverSearchHits, setServerSearchHits] = useState<PartListing[]>([]);
  useEffect(() => {
    const q = debouncedSearchQuery.trim();
    if (!q) {
      setServerSearchHits([]);
      return;
    }
    let cancelled = false;
    searchListings({ tokens: q.split(/\s+/).filter(Boolean), type: "all", limit: 100 })
      .then((rows) => { if (!cancelled) setServerSearchHits(rows); })
      .catch(() => { if (!cancelled) setServerSearchHits([]); });
    return () => { cancelled = true; };
  }, [debouncedSearchQuery]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedSubCategory, setSelectedSubCategory] = useState("all");
  const [selectedBrand, setSelectedBrand] = useState("all");
  useEffect(() => {
    setSelectedBrand("all");
  }, [selectedCategory, selectedSubCategory]);
  const [selectedCity, setSelectedCity] = useState("all");
  const [sortBy, setSortBy] = useState("latest");
  const [searchHistory, setSearchHistory] = useState<string[]>(() => {
    try {
      const h = localStorage.getItem("gari_bazar_search_history");
      return h ? JSON.parse(h) : [];
    } catch {
      return [];
    }
  });

  const appendSearchHistory = (q: string) => {
    const clean = q.trim();
    if (!clean || clean.length < 2) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 6);
      localStorage.setItem("gari_bazar_search_history", JSON.stringify(next));
      return next;
    });
  };

  // Track search query analytics (Debounced)
  useEffect(() => {
    if (!searchQuery.trim()) return;
    const timer = setTimeout(() => {
      logAnalyticsEvent("search", { query: searchQuery.trim() });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Track listing view analytics
  useEffect(() => {
    if (selectedListing) {
      logAnalyticsEvent("listing_view", {
        id: selectedListing.id,
        title: selectedListing.title,
        category: selectedListing.category,
        isAd: selectedListing.isAd ?? false
      });
    }
  }, [selectedListing]);

  // Parse path or query params for direct standalone Privacy Policy link
  useEffect(() => {
    if (typeof window !== "undefined") {
      const searchParams = new URLSearchParams(window.location.search);
      const isPrivacyQuery = searchParams.get("view") === "privacy" || searchParams.get("page") === "privacy";
      const isPrivacyHash = window.location.hash === "#privacy";
      const isPrivacyPath = window.location.pathname.endsWith("/privacy") || window.location.pathname.endsWith("/privacy-policy");
      
      if (isPrivacyQuery || isPrivacyHash || isPrivacyPath) {
        setIsStandalonePrivacy(true);
      }

      const isDeleteQuery = searchParams.get("view") === "data-deletion" || searchParams.get("page") === "data-deletion" || searchParams.get("page") === "delete";
      const isDeleteHash = window.location.hash === "#data-deletion" || window.location.hash === "#delete";
      const isDeletePath = window.location.pathname.endsWith("/data-deletion") || window.location.pathname.endsWith("/delete");

      if (isDeleteQuery || isDeleteHash || isDeletePath) {
        setIsStandaloneDeletion(true);
      }

      const isTermsQuery = searchParams.get("view") === "terms" || searchParams.get("page") === "terms";
      const isTermsHash = window.location.hash === "#terms";
      const isTermsPath = window.location.pathname.endsWith("/terms") || window.location.pathname.endsWith("/terms-of-service");

      if (isTermsQuery || isTermsHash || isTermsPath) {
        setIsStandaloneTerms(true);
      }

      const isAboutQuery = searchParams.get("view") === "about" || searchParams.get("page") === "about" || searchParams.get("page") === "contact";
      const isAboutHash = window.location.hash === "#about" || window.location.hash === "#contact";
      const isAboutPath = window.location.pathname.endsWith("/about") || window.location.pathname.endsWith("/contact");

      if (isAboutQuery || isAboutHash || isAboutPath) {
        setIsStandaloneAbout(true);
      }
    }
  }, []);

  const activeTranslations = translations[language];

  // Push one harmless "anchor" history entry as soon as the app boots, before
  // any modal ever opens. This guarantees there is always at least one extra
  // step of same-site history underneath any modal's pushState, so a single
  // back press never has a chance of falling straight through to whatever
  // was open before the site (e.g. the Facebook feed).
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.history.replaceState({ garibazarAnchor: true, ...window.history.state }, "");
    // Also push one extra buffer entry right away. Without this, a fresh page
    // load (e.g. arriving via a shared Facebook link) starts with only ONE
    // history entry -- so the very first back-button/gesture press after
    // opening a listing can land right on the edge of the stack and some
    // Android back-gesture implementations close the whole tab/app instead
    // of stepping back within the page. This buffer entry gives every
    // modal's pushState a safe extra step of room underneath it.
    window.history.pushState({ garibazarHome: true, garibazarTab: activeTab }, "");
  }, []);

  // Track tab switches (মার্কেট / বিক্রি / ড্যাশবোর্ড / চ্যাট / প্রোফাইল) in the
  // browser's back-button history too, not just modals. Without this, the
  // back button had no idea which tab you were on -- so it always fell
  // straight through to the very first/home state instead of stepping back
  // through the tabs you'd actually visited.
  const tabHistoryRef = useRef<string>(activeTab);
  const isRestoringTabRef = useRef(false);

  useEffect(() => {
    if (tabHistoryRef.current === activeTab) return;
    tabHistoryRef.current = activeTab;
    if (isRestoringTabRef.current) {
      // This tab change came from a back-button press (see popstate handler
      // below), not a fresh tap -- don't push another entry for it.
      isRestoringTabRef.current = false;
      return;
    }
    if (typeof window === "undefined") return;
    window.history.pushState({ garibazarTab: activeTab }, "");
  }, [activeTab]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleTabPopState = (event: PopStateEvent) => {
      const state = event.state as { garibazarTab?: string } | null;
      if (state && typeof state.garibazarTab === "string") {
        isRestoringTabRef.current = true;
        setActiveTab(state.garibazarTab as typeof activeTab);
      }
    };
    window.addEventListener("popstate", handleTabPopState);
    return () => window.removeEventListener("popstate", handleTabPopState);
  }, []);

  // Ref to track if we pushed a modal state
  const modalHistoryRef = useRef<boolean>(false);

  // Remembers which tab was active the moment a modal opened, so that
  // closing the modal via the back button always returns to THAT tab --
  // instead of trusting whichever tab happens to sit in the popped
  // history entry. This is a defensive fix: on longer, Load-More-extended
  // pages a stray/duplicate popstate (e.g. an Android edge back-gesture
  // firing while scrolling) could occasionally hand handleTabPopState a
  // stale tab from earlier in the session (e.g. Dashboard), landing the
  // user on the wrong tab after closing a listing. Explicitly restoring
  // the captured tab here overrides that regardless of the cause.
  const tabWhenModalOpenedRef = useRef<string | null>(null);

  // Intercept browser back button to close active modal instead of exiting the page/iframe
  useEffect(() => {
    const isAnyModalOpen = !!(isAuthOpen || selectedListing || promotingListing || editingListing || isLegalOpen || isLotteryOpen);

    const handlePopState = () => {
      modalHistoryRef.current = false;
      setIsAuthOpen(false);
      setSelectedListing(null);
      setPromotingListing(null);
      setEditingListing(null);
      setIsLegalOpen(false);
      if (tabWhenModalOpenedRef.current !== null) {
        isRestoringTabRef.current = true;
        setActiveTab(tabWhenModalOpenedRef.current as typeof activeTab);
        tabWhenModalOpenedRef.current = null;
      }
    };

    if (isAnyModalOpen) {
      if (!modalHistoryRef.current) {
        tabWhenModalOpenedRef.current = activeTab;
        // যখন আগের মডাল X বাটনে বন্ধ হয়েছিল, তখন নিচের else ব্লক নতুন কোনো
        // entry push না করে বর্তমান entry-টাকেই "modalOpen: false" দিয়ে
        // replaceState করেছিল (race এড়াতে)। ফলে ওই entry-টা history স্ট্যাকে
        // অব্যবহৃত অবস্থায় থেকে যেত। পরের বার মডাল খুললে যদি আমরা আবার নতুন
        // entry push করি, তাহলে প্রতিটা X-বন্ধ + পুনরায়-খোলা চক্রে স্ট্যাকে
        // একটা করে "ভুতুড়ে" entry জমতে থাকে — এতে ব্যাক বাটনে একবার চাপলে
        // কিছুই হয় না (সেই ভুতুড়ে entry-টা silently consume হয়), দ্বিতীয়বার
        // চাপলে আসল নেভিগেশন হয়, এবং যথেষ্ট entry জমে গেলে স্ট্যাক ফুরিয়ে
        // অ্যাপ পুরো reload হয়ে হোমপেজে চলে যায়। এড়াতে: বর্তমান entry যদি
        // ইতিমধ্যে সেই "বন্ধ হওয়া মডাল"-এর ভুতুড়ে entry হয়, তাহলে নতুন push না
        // করে সেটাকেই replaceState দিয়ে "modalOpen: true" বানিয়ে পুনরায় ব্যবহার
        // করা হচ্ছে — স্ট্যাক আর বাড়ছে না।
        const currentState = window.history.state as { modalOpen?: boolean } | null;
        if (currentState && currentState.modalOpen === false) {
          window.history.replaceState({ ...currentState, modalOpen: true }, "");
        } else {
          window.history.pushState({ modalOpen: true }, "");
        }
        modalHistoryRef.current = true;
      }
      window.addEventListener("popstate", handlePopState);
    } else {
      if (modalHistoryRef.current) {
        modalHistoryRef.current = false;
        window.history.back();
      }
    }

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [isAuthOpen, selectedListing, promotingListing, editingListing, isLegalOpen, isLotteryOpen]);

  // 1. Custom Passwordless Profile Authentication Listener & Real-time Firestore Sync
  useEffect(() => {
    // Read locally logged in profile on startup
    const stored = localStorage.getItem("gari_bazar_session_user");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        setUser({
          uid: parsed.uid,
          displayName: parsed.displayName,
          email: parsed.email,
          photoURL: parsed.photoURL || parsed.profilePicture,
          isAdmin: parsed.isAdmin === true
        });
        setUserMetadata(parsed);
      } catch (err) {
        console.error("Local session parsing failed:", err);
      }
    }
  }, []);

  // Supabase auth restoration. AuthModal already stores the app profile locally,
  // but Supabase is now the source of truth for the authenticated session.
  useEffect(() => {
    let mounted = true;

    const syncSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      if (data.session?.user) {
        const authUser = data.session.user;
        setUser((prev: any) => ({
          ...(prev || {}),
          uid: authUser.id,
          email: authUser.email || prev?.email,
          phone: authUser.phone || prev?.phone,
        }));
      }
      setAuthReady(true);
    };

    syncSession();
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        const authUser = session.user;
        setUser((prev: any) => ({
          ...(prev || {}),
          uid: authUser.id,
          email: authUser.email || prev?.email,
          phone: authUser.phone || prev?.phone,
        }));
      } else {
        setUser(null);
        setUserMetadata(null);
      }
      setAuthReady(true);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  // Fetch reviews for the currently logged-in user to display in "My Shop".
  // 🔧 (2026-09-24) Migrated to Supabase (`seller_reviews` table) -- this was
  // still reading Firestore, which stayed empty once the reviews feature
  // moved to Supabase, so "My Shop" always showed zero reviews even for
  // sellers who had genuinely been reviewed.
  useEffect(() => {
    if (!authReady || !user?.uid) {
      setCurrentUserReviews([]);
      return;
    }
    setCurrentUserReviewsLoading(true);
    let active = true;

    const fetchReviews = async () => {
      const { data, error } = await supabase
        .from("seller_reviews")
        .select("id,reviewer_id,seller_id,rating,comment,created_at")
        .eq("seller_id", user.uid)
        .order("created_at", { ascending: false })
        .limit(30);
      if (!active) return;
      if (error) {
        console.warn("Failed to fetch current user reviews:", error);
        setCurrentUserReviewsLoading(false);
        return;
      }
      const list = (data || []).map((row: any) => ({
        id: row.id,
        reviewerId: row.reviewer_id,
        sellerId: row.seller_id,
        rating: row.rating,
        comment: row.comment,
        createdAt: row.created_at,
      }));
      setCurrentUserReviews(list);
      setCurrentUserReviewsLoading(false);
    };

    fetchReviews();
    const channel = supabase
      .channel(`seller-reviews-${user.uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "seller_reviews", filter: `seller_id=eq.${user.uid}` }, fetchReviews)
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [authReady, user?.uid]);

  // Sync profile metadata real-time (e.g. simulated credits recharge instantly)
  // 🔧 (2026-09-27) Migrated off Firestore's users/{uid} onSnapshot listener
  // -- profile data (name/phone/city/profile_picture/simulated_credits/
  // referral_code/blocked_uids) has lived in Supabase's `users` table since
  // the phone-auth migration (see AuthModal.tsx / api/auth/phone.ts), so
  // this listener was watching a Firestore doc that nothing writes to
  // anymore -- credits recharges, referral codes, and blocked-user updates
  // never reached userMetadata live. isAdmin is untouched by this change:
  // it was never a field synced by this listener either way -- AuthModal.tsx
  // resolves it fresh at login time from Supabase's separate `admins` table.
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    let active = true;

    const applyUserRow = (row: any) => {
      if (!row) return;
      const mapped = {
        uid: row.uid,
        displayName: row.name,
        email: row.email,
        phoneNumber: row.phone,
        city: row.city,
        profilePicture: row.profile_picture,
        simulatedCredits: row.simulated_credits,
        referralCode: row.referral_code,
        blockedUids: row.blocked_uids,
        lastLotteryDate: row.last_lottery_date,
      };
      setUserMetadata((prev: any) => ({ ...prev, ...mapped }));

      // Sync back to local storage
      const stored = localStorage.getItem("gari_bazar_session_user");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          localStorage.setItem("gari_bazar_session_user", JSON.stringify({ ...parsed, ...mapped }));
        } catch (e) {}
      }
    };

    const fetchUserRow = async () => {
      const { data, error } = await supabase.from("users").select("*").eq("uid", user.uid).maybeSingle();
      if (!active) return;
      if (error) {
        console.warn("Failed to fetch user profile row:", error);
        return;
      }
      applyUserRow(data);
    };

    fetchUserRow();
    const channel = supabase
      .channel(`user-profile-${user.uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "users", filter: `uid=eq.${user.uid}` }, (payload) => {
        applyUserRow(payload.new);
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [authReady, user?.uid]);

  // Unread Chats Listener — migrated to Supabase (chats table), matching
  // ChatView.tsx's migration (2026-09-24). Was querying the old Firestore
  // `chats` collection (participants/lastMessageAt/unreadCount fields) --
  // new chats are written only to Supabase now, so this always showed 0.
  const [unreadChatsCount, setUnreadChatsCount] = useState(0);
  useEffect(() => {
    if (!authReady || !user?.uid) {
      setUnreadChatsCount(0);
      if (authReady) setBadgeCount(0);
      return;
    }
    let active = true;
    const fetchUnread = async () => {
      const { data, error } = await supabase
        .from("chats")
        .select("unread_count")
        .or(`participant_a.eq.${user.uid},participant_b.eq.${user.uid}`)
        .order("last_message_at", { ascending: false })
        .limit(300);
      if (!active) return;
      if (error) {
        console.warn("Failed to fetch unread chats:", error);
        return;
      }
      let count = 0;
      (data || []).forEach((row: any) => {
        const unreadForMe = row.unread_count?.[user.uid] || 0;
        if (unreadForMe > 0) count++;
      });
      setUnreadChatsCount(count);
      setBadgeCount(count);
    };
    fetchUnread();
    const channel = supabase
      .channel(`unread-chats-${user.uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chats", filter: `participant_a=eq.${user.uid}` }, fetchUnread)
      .on("postgres_changes", { event: "*", schema: "public", table: "chats", filter: `participant_b=eq.${user.uid}` }, fetchUnread)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [authReady, user?.uid]);

  // 1b. My Own Listings — সরাসরি seller_id দিয়ে Supabase থেকে fetch করা, হোমপেজের
  // ২০-টা পেজিনেটেড লিস্ট থেকে না। এভাবে Dashboard আর Lottery সবসময় ইউজারের
  // আসল ১০০% পোস্ট দেখাবে।
  // 🔧 (2026-09-24) আগে এটা Firestore থেকে পড়ত (`collection(db, "listings")`),
  // কিন্তু migration-এর পর নতুন পোস্ট শুধু Supabase-এ থাকে -- তাই এই কোয়েরি
  // সবসময় খালি রেজাল্ট দিত এবং Dashboard/My Shop "০ পোস্ট" দেখাত, যদিও
  // হোমপেজে (যেটা Supabase থেকেই পড়ে) পোস্টটা ঠিকই দেখা যেত। এখন একই টেবিল
  // থেকে fetch করা হয়, আর একটা পোস্ট সাবমিট হওয়ার পর dispatch হওয়া
  // "gari_bazar_refreshed_data" event শুনে রিফ্রেশও করে।
  const refetchMyListings = async () => {
    if (!authReady || !user?.uid) {
      setMyListings([]);
      return;
    }
    try {
      const list = await fetchMyListingsFromSupabase(user.uid);
      setMyListings(list);
    } catch (err) {
      logger.error("Failed to fetch my listings:", err);
    }
  };

  useEffect(() => {
    refetchMyListings();
    window.addEventListener("gari_bazar_refreshed_data", refetchMyListings);
    return () => window.removeEventListener("gari_bazar_refreshed_data", refetchMyListings);
  }, [authReady, user?.uid]);

  // 1c. সব লাইভ বুস্ট করা অ্যাড — হোমপেজের "Load More" পেজিনেশনের ওপর নির্ভর না করে সরাসরি fetch করা,
  // যাতে পেজ লোড হওয়ার সাথে সাথেই বুস্ট ব্যানার দেখা যায়, Load More চাপার আগেই।
  //
  // Phase 1 Supabase migration + read-cost fix: was a Firestore onSnapshot
  // real-time listener running for EVERY visitor unconditionally -- any
  // matching write fanned out to every currently-connected client (1 write
  // -> N reads at N concurrent visitors), which is what was driving the
  // Firestore read-cost blowup at only ~40 visitors/day. Now a one-time
  // Supabase fetch on page load, same UX (ads don't need to update live
  // mid-browse), no fan-out cost, and Postgres has no per-read billing.
  useEffect(() => {
    (async () => {
      try {
        const list = await fetchAdListingsFromSupabase(20);
        setAdListings(list);
      } catch (err) {
        logger.error("Failed to fetch ad listings:", err);
      }
    })();
  }, []);

  // 2. Paginated Listings Sync -- Phase 1 of Firebase -> Supabase migration:
  // this now reads from Postgres (listingsApi.ts) instead of Firestore.
  // Postgres has none of Firestore's per-read billing or the ~1
  // write/sec/document ceiling that was driving the read-cost blowup at
  // only ~40 visitors/day (see the ad-listener fan-out fix from earlier in
  // this migration) -- a real fix for that problem, not just a workaround.
  const INITIAL_FETCH_LIMIT = 20; // restored: 8 caused annoying repeated "Load More" clicks
  // 🔧 (2026-09-26) Now passes the active category/sub-category as a
  // server-side filter (see listingsApi.ts's CategoryFilters). Previously
  // this always pulled the newest 20 of ANY type and everything downstream
  // (Load More's matching loop, the "no matches yet, keep fetching" effect)
  // tried to compensate client-side -- which failed badly for a
  // minority/older sub-category (e.g. "excavator": 72 listings that
  // happened to be older than the last ~150 posts) since the app had to
  // scan hundreds of newer, irrelevant listings before finding even one
  // match. Filtering at the query itself means the very first page is
  // already full of real matches, however old or rare that category is.
  const fetchInitialListings = async () => {
    setLoading(true);
    setListingsError(null);
    const isProduction = checkIsProduction();
    try {
      const page = await withTimeout(
        fetchInitialListingsFromSupabase(INITIAL_FETCH_LIMIT, { category: selectedCategory, subCategory: selectedSubCategory, brand: selectedBrand }),
        12000,
        "fetchInitialListings"
      );

      if (page.listings.length === 0) {
        if (isProduction) {
          logger.debug("Supabase empty in production. No listings to show.");
          setFirebaseListings([]);
        } else {
          logger.debug("Supabase empty. Fallback to offline mock car parts listings.");
          setFirebaseListings(SAMPLE_LISTINGS as PartListing[]);
        }
        setHasMoreListings(false);
        setLastListingDoc(null);
      } else {
        const list = page.listings.filter((item) => {
          const isDemo = item.id.startsWith("local-") || item.id.startsWith("temp-") || item.id.startsWith("part-") || (item as any).isDemo === true;
          return !isProduction || !isDemo;
        });

        setFirebaseListings(list);
        listingsKeyRef.current = selectedCategory + "|" + selectedSubCategory + "|" + selectedBrand;
        setLastListingDoc(page.nextCursor);
        setHasMoreListings(page.hasMore);
      }
    } catch (error: any) {
      console.error("Firestore loading error:", error);
      // 🔧 Previously this silently fell back to an empty list in
      // production, so a real network/auth/index error looked identical to
      // "no listings exist yet" -- and a hung promise looked identical to a
      // permanent loading skeleton. Now we tell the user directly and let
      // them retry, whichever it was.
      const isTimeout = error instanceof TimeoutError;
      setListingsError(
        isNetworkError(error)
          ? (language === "bn"
              ? "নেটওয়ার্ক থেকে সার্ভারে পৌঁছানো যাচ্ছে না। আবার চেষ্টা করুন। সমস্যা থাকলে: Settings → Network → Private DNS → dns.google দিন।"
              : "Can't reach the server on this network. Try again. If it persists: Settings → Network → Private DNS → dns.google.")
          : isTimeout
          ? (language === "bn"
              ? "লোড হতে বেশি সময় লাগছে। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।"
              : "Taking too long to load. Check your connection and try again.")
          : (language === "bn"
              ? "পণ্য লোড করা যায়নি। আবার চেষ্টা করুন।"
              : "Couldn't load listings. Please try again.")
      );
      if (isProduction) {
        setFirebaseListings([]);
      } else {
        setFirebaseListings(SAMPLE_LISTINGS as PartListing[]);
      }
      setHasMoreListings(false);
      setLastListingDoc(null);
    } finally {
      setLoading(false);
    }
  };

  // 🔧 (2026-09-26) Re-fetch from scratch whenever the category/sub-category
  // filter changes, resetting pagination -- the query itself is filtered
  // server-side now, so switching filters needs a fresh first page rather
  // than continuing to scroll through whatever was already loaded under the
  // previous filter.
  useEffect(() => {
    setMoreListings([]);
    currentKeyRef.current = selectedCategory + "|" + selectedSubCategory + "|" + selectedBrand;
    fetchInitialListings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, selectedSubCategory, selectedBrand]);

  useEffect(() => {
    const handleRefresh = () => {
      fetchInitialListings();
    };
    window.addEventListener("gari_bazar_refreshed_data", handleRefresh);
    return () => {
      window.removeEventListener("gari_bazar_refreshed_data", handleRefresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2b. Merge real-time, loaded-more, and local listings
  useEffect(() => {
    const processAndSetListings = (firebaseList: any[]) => {
      const isProduction = checkIsProduction();
      let localListings: any[] = [];
      if (!isProduction) {
        const localListingsStr = localStorage.getItem("gari_bazar_local_listings") || "[]";
        try {
          localListings = JSON.parse(localListingsStr);
        } catch (e) {}
      }

      // Combine local listings first
      const combined = [...localListings];
      firebaseList.forEach((item) => {
        if (!combined.some((dyn) => dyn.id === item.id)) {
          combined.push(item);
        }
      });
      
      // Sort by createdAt descending
      combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      
      // Filter out blocked users
      const blocked = getBlockedUids();
      let filtered = combined.filter(item => !blocked.includes(item.sellerId));

      // Filter out soft-deleted listings (isDeleted:true) -- these are kept
      // in Firestore for a 30-day recovery window (see the delete handler
      // and /api/cron/data-retention-cleanup) but should never be visible
      // anywhere in the app, same as if they were already gone.
      filtered = filtered.filter(item => item.isDeleted !== true);

      // Filter out demo/sample/mock listings in production
      if (isProduction) {
        filtered = filtered.filter(item => {
          const isDemo = item.id.startsWith("local-") || item.id.startsWith("temp-") || item.id.startsWith("part-") || item.isDemo === true;
          return !isDemo;
        });

        // Cache production listings in local storage for instant loading on
        // subsequent mounts. Bounded to the most recent 30 -- previously this
        // wrote the *entire* accumulated array (including everything pulled
        // in via repeated "Load More" clicks), so a long browsing session
        // could grow this into hundreds of listings and re-stringify all of
        // them on every single listings update.
        if (typeof window !== "undefined" && filtered.length > 0) {
          try {
            localStorage.setItem("gari_bazar_prod_cached_listings", JSON.stringify(filtered.slice(0, 30)));
          } catch (e) {}
        }
      }

      setListings(filtered);
    };

    const combinedList = [...firebaseListings, ...moreListings];
    processAndSetListings(combinedList);

    const handleLocalSync = () => {
      processAndSetListings([...firebaseListings, ...moreListings]);
    };
    window.addEventListener("storage", handleLocalSync);

    return () => {
      window.removeEventListener("storage", handleLocalSync);
    };
  }, [firebaseListings, moreListings, userMetadata?.blockedUids]);

  // 2c. Listings Pagination Loader helper.
  // 🔧 (2026-09-26) Simplified: since fetchMoreListingsFromSupabase now
  // filters by category/sub-category server-side, one page already contains
  // real matches (or genuinely doesn't exist) -- no more need to loop
  // through up to 6 unfiltered batches hunting for a handful of matches.
  const handleLoadMoreListings = async () => {
    if (!lastListingDoc || loadingMoreListings) return;
    const reqKey = selectedCategory + "|" + selectedSubCategory + "|" + selectedBrand;
    if (listingsKeyRef.current !== reqKey) return;
    setLoadingMoreListings(true);
    try {
      const page = await withTimeout(
        fetchMoreListingsFromSupabase(lastListingDoc, 20, { category: selectedCategory, subCategory: selectedSubCategory, brand: selectedBrand }),
        12000,
        "loadMoreListings"
      );

      if (currentKeyRef.current !== reqKey) return;
      setMoreListings(prev => {
        const combined = [...prev];
        page.listings.forEach(item => {
          if (!combined.some(existing => existing.id === item.id)) {
            combined.push(item);
          }
        });
        return combined;
      });
      setLastListingDoc(page.nextCursor);
      setHasMoreListings(page.hasMore);
    } catch (err) {
      console.warn("Failed to load more listings:", err);
    } finally {
      setLoadingMoreListings(false);
    }
  };

  // 3. Purchases Sync — Supabase (`purchases` table: buyer_id + jsonb `data`
  // column), matching ListingDetailModal.tsx's write-side migration
  // (2026-09-25). Was a Firestore onSnapshot listener; now a one-time fetch
  // plus a realtime subscription so new purchases still show up live.
  useEffect(() => {
    if (!user?.uid) {
      setFirebasePurchases([]);
      setMorePurchases([]);
      setHasMorePurchases(false);
      return;
    }
    let active = true;
    const fetchPurchases = async () => {
      const { data, error } = await supabase
        .from("purchases")
        .select("id,data,created_at")
        .eq("buyer_id", user.uid)
        .order("created_at", { ascending: false })
        .limit(20);
      if (!active) return;
      if (error) {
        console.warn("Failed to fetch purchases:", error);
        return;
      }
      const list = (data || []).map((row: any) => ({ id: row.id, ...row.data }));
      setFirebasePurchases(list);
      setHasMorePurchases((data || []).length === 20);
    };
    fetchPurchases();
    const channel = supabase
      .channel(`purchases-${user.uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "purchases", filter: `buyer_id=eq.${user.uid}` }, fetchPurchases)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.uid]);

  // 3b. Merge real-time, loaded-more, and local purchases
  useEffect(() => {
    const loadLocal = () => {
      const stored = localStorage.getItem("gari_bazar_local_purchases") || "[]";
      try {
        return JSON.parse(stored);
      } catch (e) {
        return [];
      }
    };

    const processAndSetPurchases = (firebaseList: any[]) => {
      // Merge Firestore items with local items (to prevent duplicates by title+createdAt or id)
      const merged = [...firebaseList];
      const currentLocal = loadLocal();
      currentLocal.forEach((localItem: any) => {
        const alreadyExists = merged.some(
          (item) => 
            item.id === localItem.id || 
            (item.title === localItem.title && 
             Math.abs(new Date(item.createdAt).getTime() - new Date(localItem.createdAt).getTime()) < 30000)
        );
        if (!alreadyExists) {
          merged.push(localItem);
        }
      });

      merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setPurchases(merged);
    };

    const combinedPurchases = [...firebasePurchases, ...morePurchases];
    processAndSetPurchases(combinedPurchases);

    const handleLocalSync = (e: StorageEvent) => {
      if (e.key === "gari_bazar_local_purchases" || !e.key) {
        processAndSetPurchases([...firebasePurchases, ...morePurchases]);
      }
    };

    window.addEventListener("storage", handleLocalSync);

    return () => {
      window.removeEventListener("storage", handleLocalSync);
    };
  }, [firebasePurchases, morePurchases]);

  // 3c. Purchases Pagination Loader helper — Supabase offset-based (no
  // Firestore document cursor anymore, so this just fetches the next window
  // past what's already loaded).
  const handleLoadMorePurchases = async () => {
    if (!user?.uid || loadingMorePurchases) return;
    setLoadingMorePurchases(true);
    try {
      const currentCount = firebasePurchases.length + morePurchases.length;
      const { data, error } = await supabase
        .from("purchases")
        .select("id,data,created_at")
        .eq("buyer_id", user.uid)
        .order("created_at", { ascending: false })
        .range(currentCount, currentCount + 19);
      if (error) throw error;
      const nextList = (data || []).map((row: any) => ({ id: row.id, ...row.data }));

      setMorePurchases(prev => {
        const combined = [...prev];
        nextList.forEach(item => {
          if (!combined.some(existing => existing.id === item.id)) {
            combined.push(item);
          }
        });
        return combined;
      });
      setHasMorePurchases(nextList.length === 20);
    } catch (err) {
      console.warn("Failed to load more purchases:", err);
    } finally {
      setLoadingMorePurchases(false);
    }
  };

  // 3b. Expired Ad Promotion Resetter & Delete / Edit Helpers
  // 🔧 (2026-09-24) The else-branch used to update a Firestore listing doc --
  // but adListings now comes from Supabase, so item.id is a Supabase UUID
  // with no matching Firestore doc, and updateDoc() silently created/touched
  // nothing. Expired boosted ads never actually got un-boosted. Now updates
  // the Supabase `listings` row directly (same table adListings is read from).
  useEffect(() => {
    if (adListings.length === 0) return;
    
    // Check if any listings contains an expired advertisement
    const expiredAds = adListings.filter(
      (item) => item.isAd && item.adExpiresAt && new Date(item.adExpiresAt).getTime() < Date.now()
    );

    if (expiredAds.length > 0) {
      logger.debug(`Resetting ${expiredAds.length} expired ad promotions...`);
      expiredAds.forEach(async (item) => {
        try {
          const isLocal = item.id.startsWith("local-") || item.id.startsWith("temp-");
          if (isLocal) {
            const localListingsStr = localStorage.getItem("gari_bazar_local_listings") || "[]";
            let localListings: any[] = [];
            try {
              localListings = JSON.parse(localListingsStr);
            } catch (e) {}

            const updated = localListings.map((l) =>
              l.id === item.id ? { ...l, isAd: false, adExpiresAt: null } : l
            );
            localStorage.setItem("gari_bazar_local_listings", JSON.stringify(updated));
            window.dispatchEvent(new Event("storage"));
          } else {
            const { error } = await supabase
              .from("listings")
              .update({ is_ad: false, ad_expires_at: null })
              .eq("id", item.id);
            if (error) throw error;
          }
        } catch (err) {
          console.error("Error resetting expired advertisement promotion:", err);
        }
      });
    }
  }, [adListings]);

  const handleDeleteListingBySeller = async (itemId: string, skipConfirm = false) => {
    // skipConfirm: পোস্ট ডিটেইল মোডাল নিজে নিশ্চিত করে নিয়েছে
    if (!skipConfirm) {
      const confirmDelete = window.confirm(
        language === "bn" 
          ? "আপনি কি নিশ্চিত যে আপনি স্থায়ীভাবে এই বিজ্ঞাপনটি মুছে ফেলতে চান?" 
          : "Are you sure you want to permanently delete this listing?"
      );
      if (!confirmDelete) return;
    }

    try {
      const isLocal = itemId.startsWith("local-") || itemId.startsWith("temp-");
      if (isLocal) {
        const localListingsStr = localStorage.getItem("gari_bazar_local_listings") || "[]";
        let localListings: any[] = [];
        try {
          localListings = JSON.parse(localListingsStr);
        } catch (e) {}

        const updated = localListings.filter(item => item.id !== itemId);
        localStorage.setItem("gari_bazar_local_listings", JSON.stringify(updated));
        
        // Dispatch local event to refresh state
        window.dispatchEvent(new Event("storage"));
      } else {
        // Migrated to Supabase. Soft-delete (is_deleted/deleted_at) is
        // deliberately NOT in protect_listing_admin_fields' blocked list --
        // a seller deleting their own listing is a normal action, unlike
        // self-promoting to an ad or faking stats.
        const { error: deleteError } = await supabase
          .from("listings")
          .update({ is_deleted: true, deleted_at: new Date().toISOString() })
          .eq("id", itemId);
        if (deleteError) throw deleteError;
        window.dispatchEvent(new Event("gari_bazar_refreshed_data"));
      }
    } catch (err) {
      console.error("Error deleting listing:", err);
      alert(language === "bn" ? "মুছে ফেলতে ব্যর্থ হয়েছে" : "Failed to delete listing.");
      if (skipConfirm) throw err;
    }
  };

  // 4a. Launch Ad Campaign directly from user dashboard
  const {
    adSelectedListingId,
    setAdSelectedListingId,
    adPromoLoading,
    adPromoSuccess,
    setAdPromoSuccess,
    adPromoError,
    setAdPromoError,
    handleDashboardPromoSubmit,
  } = useAdPromotion({ user, language, setIsAuthOpen, myListings, listings, selectedPromoPkg });

  // 5. Open the listing detail page instantly, client-side (no page reload).
  // Shows whatever listing was tapped -- including ones from "Load More" --
  // since it's already in memory. Back button is handled by the modal
  // history effect above (isAnyModalOpen / handlePopState).
  const handleViewListingDetails = async (listing: PartListing) => {
    setSelectedListing(listing);

    try {
      const newViews = (listing.views || 0) + 1;
      incrementListingView(listing.id);
      setListings((prev) =>
        prev.map((item) =>
          item.id === listing.id ? { ...item, views: newViews } : item
        )
      );
      setSelectedListing((prev) =>
        prev && prev.id === listing.id ? { ...prev, views: newViews } : prev
      );
    } catch (err) {
      console.warn("Could not increment view counter:", err);
    }
  };

  // Close the listing detail page -- just clear the selection. The modal
  // history effect pops the history entry it pushed when the listing opened.
  const closeListingDetail = () => {
    setSelectedListing(null);
  };

  // 6. Sign out trigger
  const handleLogout = () => {
    supabase.auth.signOut({ scope: "local" }).catch((err) => console.warn("Supabase signOut failed:", err));
    localStorage.removeItem("gari_bazar_session_user");
    setUser(null);
    setUserMetadata(null);
    setActiveTab("market");
  };

  const fetchMyTickets = async () => {
    if (!user?.uid) {
      setMyTickets([]);
      return;
    }
    const { data, error } = await supabase
      .from("support_tickets")
      .select("id,category,message,status,admin_reply,replied_at,created_at")
      .eq("user_id", user.uid)
      .order("created_at", { ascending: false })
      .limit(10);
    if (!error) setMyTickets(data || []);
  };

  useEffect(() => {
    if (isSupportOpen) fetchMyTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSupportOpen, user?.uid]);

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMessage.trim()) return;
    if (!user?.uid && !supportPhone.trim()) {
      setSupportError(language === "bn" ? "যোগাযোগের জন্য ফোন নম্বর দিন।" : "Please add a phone number so we can contact you.");
      return;
    }

    setSupportError(null);
    setIsSupportSubmitting(true);
    try {
      // 🔧 সরাসরি Firestore write-এর বদলে rate-limited API ব্যবহার করা হচ্ছে
      // (guest হলে IP-ভিত্তিক, লগইন থাকলে uid-ভিত্তিক সীমা) -- দেখুন
      // api/account-actions.ts (action: submit_support_ticket), যেটা
      // Supabase-এর support_tickets টেবিলে লেখে।
      const { data: { session } } = await supabase.auth.getSession();
      const idToken = user?.uid ? (session?.access_token || null) : null;
      const resp = await nativeFetch(apiUrl("/api/account-actions"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          action: "submit_support_ticket",
          name: supportName || (user?.displayName || "Anonymous"),
          email: supportEmail || (user?.email || "anonymous@garibazar.com"),
          message: supportMessage,
          category: supportCategory,
          contactPhone: supportPhone,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || "Failed to submit ticket");
      }

      setSupportSuccess(true);
      fetchMyTickets();
      setSupportMessage("");
      setSupportCategory("other");
      setSupportPhone("");
      setTimeout(() => {
        setSupportSuccess(false);
      }, 5000);
    } catch (err: any) {
      console.error("Error submitting support ticket:", err);
      // 🔧 আগে এখানে ব্যর্থ হলেও "সফল হয়েছে" দেখানো হতো (false success) --
      // ইউজার ভাবতো টিকেট জমা হয়েছে, আসলে হয়নি। এখন প্রকৃত ব্যর্থতা দেখানো হয়।
      setSupportError(
        err?.message === "Failed to fetch"
          ? (language === "bn" ? "নেটওয়ার্ক সমস্যা। আবার চেষ্টা করুন।" : "Network error. Please try again.")
          : (err?.message || (language === "bn" ? "টিকেট জমা দেওয়া যায়নি।" : "Couldn't submit ticket."))
      );
    } finally {
      setIsSupportSubmitting(false);
    }
  };

  // 7. Filtering listings based on user queries using Fuse.js fuzzy & bilingual aliases
  // TODO: Server-Side Search Note (Algolia/Typesense)
  // Because public listings are now fetched with pagination via paginated getDocs, client-side Fuse.js
  // only filters pages currently loaded in memory. For global searching across thousands of remote
  // listings in production, replace client fuzzy search with Algolia, Typesense, or Firebase Firestore Search extensions (e.g. Algolia Integration)
  // that queries a server-side indexed corpus on the backend.
  // পেজিনেটেড হোমপেজ ফিড + সব লাইভ বুস্ট করা অ্যাড — একসাথে merge করা (duplicate বাদ দিয়ে),
  // যাতে category/search filter সবসময় ঠিকভাবে কাজ করে আর বুস্ট ব্যানারও সবসময় দেখা যায়।
  const listingsWithAds = useMemo(() => {
    const merged = [...listings];
    const existingIds = new Set(listings.map((item) => item.id));
    for (const adItem of adListings) {
      if (!existingIds.has(adItem.id)) {
        merged.push(adItem);
      }
    }
    return merged;
  }, [listings, adListings]);

  // 🎲 Fair rotation: বুস্ট করা অ্যাডগুলোর অর্ডার প্রতিবার পেজ লোডে র‍্যান্ডম হয় (adListings
  // বদলালেই শুধু নতুন করে shuffle হয়, ফিল্টার/সার্চ বদলালে না -- তাই স্ক্রল করতে করতে অর্ডার লাফায় না)।
  // যে অ্যাড আগে আসে সে স্পটলাইট আর মেইন ফিড দুই জায়গাতেই আগে সুযোগ পায়।
  const shuffledAds = useMemo(() => shuffleArray(adListings), [adListings]);
  const adRank = useMemo(() => {
    const m = new Map<string, number>();
    shuffledAds.forEach((a, i) => m.set(a.id, i));
    return m;
  }, [shuffledAds]);

  const enrichedListings = useMemo(() => {
    return listingsWithAds.map((item) => {
      const cat = CATEGORIES.find(c => c.id === item.category);
      const categoryLabelEn = cat ? cat.labelEn : "";
      const categoryLabelBn = cat ? cat.labelBn : "";
      
      const searchBlob = buildSearchBlob([
        item.title,
        item.brand || "",
        item.model,
        item.description,
        item.category,
        categoryLabelEn,
        categoryLabelBn,
        item.location
      ]);

      // ফাজি সার্চের জন্য আলাদা, পরিষ্কার ব্লব — টাইটেল/মডেল যেহেতু description থেকেই
      // অটো-জেনারেট হয় (শুধু প্রথম লাইন), তাই পুরো description এখানে রাখা জরুরি, কিন্তু
      // ক্যাটাগরি লেবেলের মতো generic টেক্সট (যেমন "Vehicle") বাদ দেওয়া হয়েছে —
      // ওটাই ভুল ম্যাচ (যেমন "Truck" সার্চে সব গাড়ি চলে আসা) তৈরি করছিল।
      const fuzzyBlob = buildSearchBlob([
        item.title,
        item.brand || "",
        item.model,
        item.description
      ]);
      
      return {
        ...item,
        searchBlob,
        fuzzyBlob
      };
    });
  }, [listingsWithAds]);

  const fuseInstance = useMemo(() => {
    return new Fuse(enrichedListings, {
      keys: [
        { name: "title", weight: 0.5 },
        { name: "model", weight: 0.2 },
        { name: "fuzzyBlob", weight: 0.3 }
      ],
      threshold: 0.3,
      ignoreLocation: true,
      minMatchCharLength: 2
    });
  }, [enrichedListings]);

  const filteredListings = useMemo(() => {
    let baseListings = enrichedListings;
    
    if (debouncedSearchQuery.trim().length > 0) {
      const queryLower = debouncedSearchQuery.toLowerCase();
      const queryEnglishDigits = convertBengaliDigitsToEnglish(queryLower);
      const queryBengaliDigits = convertEnglishDigitsToBengali(queryLower);
      
      // Also generate individual word tokens to support multi-word fallback
      const words = queryLower.split(/\s+/).filter(w => w.trim().length > 1);
      const engWords = words.map(w => convertBengaliDigitsToEnglish(w));
      const bngWords = words.map(w => convertEnglishDigitsToBengali(w));

      // Bangla<->English phonetic key, so "gari" finds Bengali posts and vice versa
      const queryPhonetic = toPhoneticKey(queryLower);
      const phoneticWords = words.map(w => toPhoneticKey(w));
      
      const searchOptions = Array.from(new Set([
        queryLower,
        queryEnglishDigits,
        queryBengaliDigits,
        queryLower.replace(/\s+/g, ""),
        queryEnglishDigits.replace(/\s+/g, ""),
        queryBengaliDigits.replace(/\s+/g, ""),
        queryPhonetic,
        queryPhonetic.replace(/\s+/g, ""),
        ...words,
        ...engWords,
        ...bngWords,
        ...phoneticWords
      ])).filter(Boolean);
      
      let matchedItems: any[] = [];
      const seenIds = new Set<string>();
      
      // Word-boundary aware substring check. Plain alphabetic queries (real
      // words like "car", "bus", "cat") require a true word boundary so they
      // don't match inside unrelated words like "cargo" or "carefully" -
      // alphanumeric/model-style queries (like "320", "e70") keep the old
      // loose substring behavior since that's needed for "320" -> "320B".
      const isPureAlpha = (s: string) => /^[a-z]+$/i.test(s) || /^[\u0980-\u09FF]+$/.test(s);
      const smartIncludes = (haystack: string, needle: string): boolean => {
        if (!needle) return false;
        if (!isPureAlpha(needle)) return haystack.includes(needle);
        const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const boundary = "[^a-zA-Z\\u0980-\\u09FF]";
        const re = new RegExp(`(^|${boundary})${escaped}($|${boundary})`, "i");
        return re.test(haystack);
      };

      // 1. Direct Case-Insensitive Substring matches - highly precise & reliable for short numbers (like '320' -> '320 B')
      for (const item of enrichedListings) {
        const titleLoc = (item.title || "").toLowerCase();
        const brandLoc = (item.brand || "").toLowerCase();
        const modelLoc = (item.model || "").toLowerCase();
        const descLoc = (item.description || "").toLowerCase();
        const blobLoc = (item.searchBlob || "").toLowerCase();
        
        let isDirectMatch = false;
        for (const opt of searchOptions) {
          const optLower = opt.toLowerCase();
          if (
            smartIncludes(titleLoc, optLower) ||
            smartIncludes(brandLoc, optLower) ||
            smartIncludes(modelLoc, optLower) ||
            smartIncludes(descLoc, optLower) ||
            smartIncludes(blobLoc, optLower)
          ) {
            isDirectMatch = true;
            break;
          }
        }
        
        if (isDirectMatch) {
          seenIds.add(item.id);
          matchedItems.push(item);
        }
      }
      
      // 2. Fuzzy fallback matching via Fuse.js
      // Skip very short tokens (<= 3 chars) here - fuzzy edit-distance matching
      // on short strings is too imprecise (e.g. "car" ~ "cat") and causes
      // false positives like a "Car" search pulling in every CAT-branded
      // excavator listing. Exact substring matching above already covers
      // short exact terms reliably.
      for (const q of searchOptions) {
        if (!q.trim() || q.trim().length <= 3) continue;
        const results = fuseInstance.search(q);
        for (const res of results) {
          if (!seenIds.has(res.item.id)) {
            seenIds.add(res.item.id);
            matchedItems.push(res.item);
          }
        }
      }
      
      for (const hit of serverSearchHits) {
      if (!seenIds.has(hit.id)) { seenIds.add(hit.id); matchedItems.push(hit); }
    }
    baseListings = matchedItems;
    }
    
    // Filter matching categories and geographic cities. This is now a
    // safety net (the fetch itself is already filtered server-side, see
    // fetchInitialListings/handleLoadMoreListings) that mainly matters for
    // the boosted ads merged in via listingsWithAds -- those are fetched
    // separately/unfiltered, so a boosted ad from another category still
    // gets excluded from the main grid here.
    const finalFiltered = baseListings.filter((item) => {
      // 1. Parent category filter
      let matchesCategory = true;
      const isVehicle = isItemVehicle(item);
      if (selectedCategory === "vehicles") {
        matchesCategory = isVehicle;
      } else if (selectedCategory === "spare_parts") {
        matchesCategory = !isVehicle;
      }

      // 2. Sub-category filter
      const matchesSub = matchesSubCategoryFilter(item, selectedSubCategory);

      const matchesCity = selectedCity === "all" || item.location.includes(selectedCity.split(" ")[0]);
      return matchesCategory && matchesSub && matchesCity;
    });

    const sortOrganic = (a: PartListing, b: PartListing) => {
      if (sortBy === "priceAsc") {
        return a.price - b.price;
      } else if (sortBy === "priceDesc") {
        return b.price - a.price;
      } else if (sortBy === "popularity") {
        const popA = (a.views || 0) + (a.clicks || 0) * 3;
        const popB = (b.views || 0) + (b.clicks || 0) * 3;
        return popB - popA;
      }
      // "latest"
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    };

    // 🔧 ইউজারের স্পষ্ট নির্দেশ অনুযায়ী: বুস্ট করা পোস্ট শুধু উপরের "Sponsored
    // Spotlights" গ্রিডেই (একটা আলাদা গ্রুপ হিসেবে) দেখাবে -- নিচের মূল ফিডে
    // প্রতি ২টা/৫টা পোস্ট পরপর আলাদা করে আবার বসানো (interleave) হবে না।
    // তাই এখানে বুস্ট পোস্টও বাকি সব পোস্টের মতোই স্বাভাবিক সাজানো অনুযায়ী
    // (sortOrganic) নিজের জায়গায় থাকে -- জোর করে কোনো নির্দিষ্ট স্লটে বসানো
    // হয় না, এবং দুইবার দেখানোও হয় না।
    return [...finalFiltered].filter((i) => !i.isAd).sort(sortOrganic);
  }, [enrichedListings, fuseInstance, serverSearchHits, debouncedSearchQuery, selectedCategory, selectedSubCategory, selectedCity, sortBy, adRank]);

  // 7b. Auto-fetch more when a filter/sub-category matches nothing on the
  // current page but more listings might still exist further back. Mostly a
  // safety net now that the fetch itself is filtered server-side (see
  // fetchInitialListings) -- still useful for the boosted-ads-merge edge
  // case and for text search combined with a filter.
  useEffect(() => {
    if (
      !loading &&
      debouncedSearchQuery.trim().length === 0 &&
      listings.length > 0 &&
      filteredListings.length === 0 &&
      hasMoreListings &&
      !loadingMoreListings
    ) {
      handleLoadMoreListings();
    }
  }, [filteredListings.length, hasMoreListings, loadingMoreListings, loading, listings.length, selectedCategory, selectedSubCategory, selectedCity, debouncedSearchQuery]);

  // 7c. Filtered boosted/sponsored ads for the "Premium Sponsored Spotlights"
  // slider -- respects the same category/sub-category selection as the rest
  // of the page. 🎲 Now taken from the randomly-rotated list and capped at
  // MAX_SPOTLIGHT_ADS so every boosted ad gets a fair turn at the top.
  const filteredAdListings = useMemo(() => {
    return shuffledAds
      .filter((item) => {
        let matchesCategory = true;
        const isVehicle = isItemVehicle(item);
        if (selectedCategory === "vehicles") matchesCategory = isVehicle;
        else if (selectedCategory === "spare_parts") matchesCategory = !isVehicle;
        const matchesSub = matchesSubCategoryFilter(item, selectedSubCategory);
        const matchesBrand = selectedBrand === "all" || (selectedBrand === "__other" ? !item.brand : item.brand === selectedBrand);
        return matchesCategory && matchesSub && matchesBrand;
      })
      .slice(0, MAX_SPOTLIGHT_ADS);
  }, [shuffledAds, selectedCategory, selectedSubCategory, selectedBrand]);

  // 8. Stats counting
  const statsSummary = useMemo(() => {
    const activeCount = listings.length;
    const totalViews = listings.reduce((sum, item) => sum + (item.views || 0), 0);
    const activeAdsCount = listings.filter((item) => item.isAd).length;
    const totalOrderValue = purchases.reduce((sum, item) => sum + item.price, 0);

    return { activeCount, totalViews, activeAdsCount, totalOrderValue };
  }, [listings, purchases]);

  if (isStandalonePrivacy) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
        <PrivacyPolicyPage 
          language={language}
          standalone={true}
          onBack={() => {
            setIsStandalonePrivacy(false);
            if (typeof window !== "undefined" && window.history.pushState) {
              const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
              window.history.pushState({ path: cleanUrl }, "", cleanUrl);
            }
          }}
        />
      </Suspense>
    );
  }

  if (isStandaloneDeletion) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
        <DataDeletionPage
          language={language}
          standalone={true}
          onBack={() => {
            setIsStandaloneDeletion(false);
            if (typeof window !== "undefined" && window.history.pushState) {
              const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
              window.history.pushState({ path: cleanUrl }, "", cleanUrl);
            }
          }}
        />
      </Suspense>
    );
  }

  if (isStandaloneTerms) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
        <LegalHubModal
          language={language}
          standalone={true}
          initialTab="terms"
          onBack={() => {
            setIsStandaloneTerms(false);
            if (typeof window !== "undefined" && window.history.pushState) {
              const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
              window.history.pushState({ path: cleanUrl }, "", cleanUrl);
            }
          }}
        />
      </Suspense>
    );
  }

  if (isStandaloneAbout) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
        <AboutContactPage
          language={language}
          standalone={true}
          onBack={() => {
            setIsStandaloneAbout(false);
            if (typeof window !== "undefined" && window.history.pushState) {
              const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
              window.history.pushState({ path: cleanUrl }, "", cleanUrl);
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col font-sans transition-colors duration-300" style={{ paddingTop: "env(safe-area-inset-top)" }}>

      {activeTab !== 'sell' && <PullToRefresh />}
      <UpdateBanner language={language} />

      {/* Offline Alert Banner in Bengali */}
      {isOffline && (
        <div className="bg-red-600 text-white font-bold text-[13px] py-2.5 px-4 flex items-center justify-center gap-2 sticky top-0 z-50 shadow-md animate-pulse">
          <div className="w-2 h-2 bg-white rounded-full animate-ping"></div>
          <span>⚠️ আপনি এখন অফলাইনে আছেন। কিছু ফিচার ঠিকমতো কাজ নাও করতে পারে। (Offline Mode)</span>
        </div>
      )}
      
      <HeaderNav
        language={language}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        user={user}
        unreadChatsCount={unreadChatsCount}
        setIsAuthOpen={setIsAuthOpen}
        navDashboardLabel={activeTranslations.navDashboard}
        navSellLabel={activeTranslations.navSell}
      />

      {/* 4. MAIN LAYOUT AND CORE VIEWS */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-2.5 sm:px-4 md:px-6 lg:px-8 pt-0.5 pb-24 md:pt-4 md:pb-8">

        {/* 🔧 Visible error + retry instead of a silent empty/forever-loading
            state -- see fetchInitialListings' catch block. */}
        {listingsError && (
          <div className="mb-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-red-700 dark:text-red-400">{listingsError}</p>
            <button
              onClick={fetchInitialListings}
              className="shrink-0 px-3 py-1.5 text-xs font-bold rounded-lg bg-red-600 text-white hover:bg-red-700 transition"
            >
              {language === "bn" ? "আবার চেষ্টা করুন" : "Retry"}
            </button>
          </div>
        )}

        {loading && listings.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col animate-pulse"
              >
                <div className="w-full aspect-[16/9] bg-slate-200 dark:bg-slate-800" />
                <div className="p-2.5 space-y-2">
                  <div className="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div>
            {/* Silent background refresh: cached posts already visible above,
                so we intentionally show no banner/spinner here (like FB/YouTube resume) */}
            
            {/* TAB 1: MARKETPLACE */}
            {/* TAB 1: MARKETPLACE */}
            {activeTab === 'market' && (
              <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
                <MarketplaceTab onStartChat={(l) => { setInitialListingToChat(l); setSelectedListing(null); setActiveTab("chats"); }}
                  language={language}
                  activeTranslations={activeTranslations}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  appendSearchHistory={appendSearchHistory}
                  searchHistory={searchHistory}
                  setSearchHistory={setSearchHistory}
                  selectedCategory={selectedCategory}
              selectedBrand={selectedBrand}
              setSelectedBrand={setSelectedBrand}
                  setSelectedCategory={setSelectedCategory}
                  selectedSubCategory={selectedSubCategory}
                  setSelectedSubCategory={setSelectedSubCategory}
                  selectedCity={selectedCity}
                  setSelectedCity={setSelectedCity}
                  sortBy={sortBy}
                  setSortBy={setSortBy}
                  showFilters={showFilters}
                  setShowFilters={setShowFilters}
                  listings={listings}
                  adListings={filteredAdListings}
                  filteredListings={filteredListings}
                  hasMoreListings={hasMoreListings}
                  loadingMoreListings={loadingMoreListings}
                  handleLoadMoreListings={handleLoadMoreListings}
                  handleViewListingDetails={handleViewListingDetails}
                  isUserAdmin={isUserAdmin}
                  user={user}
                  setIsAuthOpen={setIsAuthOpen}
                  setPromotingListing={setPromotingListing}
                  setActiveTab={setActiveTab}
                  setDashboardSubTab={setDashboardSubTab}
                  showInstallPrompt={showInstallPrompt}
                  handleInstallApp={handleInstallApp}
                  dismissInstallPrompt={dismissInstallPrompt}
                  showNotificationPrompt={showNotificationPrompt}
                  setShowNotificationPrompt={setShowNotificationPrompt}
                  notificationPermission={notificationPermission}
                  handleRequestNotificationPermission={handleRequestNotificationPermission}
                  setIsLotteryOpen={setIsLotteryOpen}
                />
              </Suspense>
            )}

            {/* TAB 2: POST / SELL */}
            {activeTab === 'sell' && (
              <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
                <AddPartForm 
                  language={language}
                  currentUser={userMetadata}
                  onPostSuccess={() => {
                    setActiveTab("market");
              // Daily free-boost lottery opens after a successful post (only if not used today).
              try {
                const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
                if (userMetadata?.lastLotteryDate !== today) {
                  window.setTimeout(() => { setLotteryFromPost(true); setIsLotteryOpen(true); }, 0);
                }
              } catch (_) {}
                  }}
                  onLoginPrompt={() => {
                    setIsAuthOpen(true);
                  }}
                  onViewListing={handleViewListingDetails}
                />
              </Suspense>
            )}

            {/* TAB 3: USER DASHBOARD & TRACKING DESK */}
            {activeTab === 'my-dashboard' && user && (
              <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
                <DashboardTab savedListings={savedListings}
                  language={language}
                  activeTranslations={activeTranslations}
                  setActiveTab={setActiveTab}
                  user={user}
                  userMetadata={userMetadata}
                  isUserAdmin={isUserAdmin}
                  listings={listings}
                  myListings={myListings}
                  purchases={purchases}
                  hasMorePurchases={hasMorePurchases}
                  loadingMorePurchases={loadingMorePurchases}
                  handleLoadMorePurchases={handleLoadMorePurchases}
                  handleDeleteListingBySeller={handleDeleteListingBySeller}
                  handleViewListingDetails={handleViewListingDetails}
                  setEditingListing={setEditingListing}
                  dashboardSubTab={dashboardSubTab}
                  setDashboardSubTab={setDashboardSubTab}
                  selectedPromoPkg={selectedPromoPkg}
                  setSelectedPromoPkg={setSelectedPromoPkg}
                  expandedAdPkgId={expandedAdPkgId}
                  setExpandedAdPkgId={setExpandedAdPkgId}
                  adSelectedListingId={adSelectedListingId}
                  setAdSelectedListingId={setAdSelectedListingId}
                  adPromoLoading={adPromoLoading}
                  adPromoSuccess={adPromoSuccess}
                  setAdPromoSuccess={setAdPromoSuccess}
                  adPromoError={adPromoError}
                  setAdPromoError={setAdPromoError}
                  handleDashboardPromoSubmit={handleDashboardPromoSubmit}
                />
              </Suspense>
            )}

            {/* TAB: CHAT / MESSAGES */}
            {activeTab === 'chats' && (
              <div className="animate-fade-in">
                <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}>
                  <ChatView
                    currentUser={user}
                    language={language}
                    onLoginPrompt={() => setIsAuthOpen(true)}
                    initialListingToChat={initialListingToChat}
                    onClearInitialListing={() => setInitialListingToChat(null)}
                onOpenProfile={(uid, name) => { setActiveSellerShopFallback({ name }); setActiveSellerShopId(uid); }}
                  />
                </Suspense>
              </div>
            )}

            {/* TAB: SAVED BOOKMARKS */}
            {activeTab === 'saved' && (
              <div className="animate-fade-in space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-slate-850 dark:text-white flex items-center gap-2">
                      <ShoppingBag className="w-5 h-5 text-amber-500" />
                      {language === "bn" ? "আমার পছন্দের তালিকা ও বুকমার্ক" : "My Bookmarked Ads"}
                    </h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500 font-bold mt-1">
                      {language === "bn" 
                        ? "আপনার সেভ করে রাখা খুচরা যন্ত্রাংশ এবং গাড়ির বিজ্ঞাপনসমূহ এখানে দেখতে পাবেন।" 
                        : "Browse vehicle accessories and heavy equipments you have saved for later."}
                    </p>
                  </div>
                </div>

                {savedListings.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-850 rounded-3xl p-12 text-center text-slate-400 dark:text-slate-500 max-w-md mx-auto space-y-4 shadow-sm">
                    <div className="w-16 h-16 rounded-full bg-slate-50 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                      <ShoppingBag className="w-8 h-8" />
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-slate-700 dark:text-slate-300">
                        {language === "bn" ? "কোনো বুকমার্ক পাওয়া যায়নি" : "No saved items yet"}
                      </p>
                      <p className="text-xs text-slate-450 mt-1">
                        {language === "bn" 
                          ? "মার্কেটপ্লেস থেকে যেকোনো লিস্টিংয়ের বুকমার্ক আইকনে ক্লিক করে এখানে সেভ করে রাখতে পারেন।" 
                          : "Explore auto parts or vehicle advertisements and tap the bookmark icon to save them here."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("market")}
                      className="inline-flex bg-gradient-to-r from-amber-500 to-orange-550 text-slate-950 font-black text-xs py-2.5 px-6 rounded-xl cursor-pointer"
                    >
                      {language === "bn" ? "মার্কেটপ্লেসে যান" : "Browse Marketplace"}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-4 animate-fade-in">
                    {savedListings.map((listing) => (
                      <ListingCard 
                        key={listing.id}
                        listing={listing}
                        language={language}
                        isAdmin={isUserAdmin}
                        onViewDetails={handleViewListingDetails}
                        onPromoteClick={(item) => {
                          if (!user) {
                            setIsAuthOpen(true);
                          } else {
                            setPromotingListing(item);
                          }
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'profile' && (
              <div className="animate-fade-in max-w-xl mx-auto space-y-5">
                
                {/* A. Top left corner Logo & Branding with "Profile" */}
                <div className="bg-white dark:bg-slate-900 border border-slate-150/80 dark:border-slate-800 rounded-3xl p-5 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden shadow-md shrink-0 bg-slate-900">
                      <img src="/icon-512.png" alt="Gari Bazar" className="w-full h-full object-cover" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-lg sm:text-xl font-black text-slate-850 dark:text-white leading-none">
                          {language === "bn" ? "গাড়ি বাজার" : "Gari Bazar"}
                        </h2>
                        <span className="text-[10px] sm:text-xs font-black bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-lg select-none">
                          {language === "bn" ? "প্রোফাইল" : "Profile"}
                        </span>
                      </div>
                      <p className="text-[10px] sm:text-xs text-slate-400 dark:text-slate-500 font-semibold mt-1">
                        {language === "bn" ? "পার্টস ও গাড়ি বেচাকেনা" : "Auto Parts & Vehicles Trading"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* A2. Install Gari Bazar PWA — do not download the APK */}
                {!isNativeApp() && (
                <button
                  type="button"
                  onClick={() => { if (isAndroidWeb()) { window.location.href = playStoreUrl("profile_button"); } else { handleInstallApp(); } }}
                  className="w-full flex items-center gap-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-sm text-left active:scale-[0.99] transition-transform"
                  aria-label={language === "bn" ? "গাড়ি বাজার অ্যাপ ইনস্টল করুন" : "Install Gari Bazar App"}
                >
                  <div className="w-14 h-14 rounded-2xl overflow-hidden shrink-0 shadow-sm">
                    <img src="/icon-192.png" alt="" className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-extrabold leading-tight text-slate-900 dark:text-white">
                      {language === "bn" ? "গাড়ি বাজার অ্যাপ" : "Gari Bazar App"}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="#01875f" d="M4 2.5v19l17-9.5z" /></svg>
                      {language === "bn" ? "Google Play থেকে ফ্রি" : "Free on Google Play"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#01875f] px-4 py-2 text-sm font-extrabold text-white">
                    {language === "bn" ? "ইনস্টল" : "Install"}
                  </span>
                </button>
                )}

                {/* B. Settings Menu List styling modeled on user's Settings screenshot */}
                <div className="bg-white dark:bg-slate-900 border border-slate-150/80 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/60">
                  
                  {/* Row 1: Personal Info (ক্লিক করলে ডিটেইল দেখাবে) */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      id="profile-row-personal"
                      onClick={() => (user ? setIsPersonalInfoOpen(!isPersonalInfoOpen) : setIsAuthOpen(true))}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <User className="w-5 h-5 fill-white text-emerald-500" />
                        </div>
                        <div>
                          <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                            {user ? (language === "bn" ? "ব্যক্তিগত তথ্য" : "Personal info") : (language === "bn" ? "লগইন করুন / রেজিস্ট্রেশন" : "Login / Register")}
                          </p>
                          
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                        {!user ? null : isPersonalInfoOpen ? (
                          <span className="text-xs font-bold text-amber-500">{language === "bn" ? "বন্ধ করুন" : "Close"}</span>
                        ) : (
                          <span className="text-xs font-bold text-slate-400 dark:text-slate-550">{language === "bn" ? "দেখুন" : "View"}</span>
                        )}
                        <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isPersonalInfoOpen ? "rotate-90 text-amber-500" : ""}`} />
                      </div>
                    </button>

                    {/* Expandable Info Detail card */}
                    {isPersonalInfoOpen && (
                      <div className="p-5 bg-slate-50/55 dark:bg-slate-950/35 border-t border-slate-100 dark:border-slate-800/60 animate-slide-down space-y-4">
                        {user ? (
                          <div className="space-y-4">
                            <div className="flex items-center gap-3.5">
                              <div className="w-12 h-12 rounded-full bg-gradient-to-r from-amber-500 to-orange-550 text-slate-950 font-black text-base overflow-hidden flex items-center justify-center border-2 border-amber-500/20 shadow-inner shrink-0">
                                {user.photoURL ? (
                                  <img src={user.photoURL} alt="User" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                ) : (
                                  user.displayName?.charAt(0).toUpperCase() || "S"
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <h4 className="font-extrabold text-sm sm:text-base text-slate-800 dark:text-white truncate">
                                    {user.displayName || "Seller"}
                                  </h4>
                                  <span className="text-[8px] bg-emerald-500/10 text-emerald-550 font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wide flex items-center gap-0.5 select-none">
                                    <span className="w-1.5 h-1.5 bg-emerald-550 rounded-full animate-pulse"></span>
                                    {language === "bn" ? "অ্যাক্টিভ প্রোফাইল" : "Active Profile"}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-400 dark:text-slate-500 font-bold mt-0.5 truncate">
                                  {user.email || (language === "bn" ? "ইমেইল প্রদান করা হয়নি" : "No email linked")}
                                </p>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-2 text-xs pt-1">
                              <div className="bg-white dark:bg-slate-900 border border-slate-150/80 dark:border-slate-800 p-2.5 rounded-xl shadow-xs">
                                <span className="text-[9px] text-slate-400 font-bold uppercase block">
                                  {language === "bn" ? "ফোন নম্বর" : "Phone Number"}
                                </span>
                                <span className="font-extrabold text-slate-750 dark:text-slate-205 block mt-0.5 font-mono">
                                  {userMetadata?.phoneNumber || user?.phoneNumber || "—"}
                                </span>
                              </div>
                            </div>

                          </div>
                        ) : (
                          <div className="text-center py-2 space-y-3">
                            <p className="text-xs text-slate-500 dark:text-slate-450 leading-relaxed font-bold">
                              {language === "bn" 
                                ? "গাড়ি বাজার অ্যাপে লগইন করতে দয়া করে নিচের বাটনে চাপুন।" 
                                : "Please sign in to access your registered seller account details."}
                            </p>
                            <button
                              type="button"
                              onClick={() => setIsAuthOpen(true)}
                              className="w-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-slate-950 font-black py-2.5 px-4 rounded-xl text-xs transition duration-200 flex items-center justify-center gap-1.5 shadow-sm shadow-amber-500/15 cursor-pointer"
                            >
                              <User className="w-4 h-4 fill-slate-950 text-slate-950 shrink-0" />
                              <span>{language === "bn" ? "লগইন করুন / রেজিস্ট্রেশন" : "Sign In / Register"}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Row 1.5: My Shop (আমার দোকান) — এখন শুধু Dashboard-এ navigate করে, ডুপ্লিকেট কার্ড নেই */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      id="profile-row-myshop"
                      onClick={() => {
                        if (!user) {
                          setIsAuthOpen(true);
                          return;
                        }
                        setActiveTab("my-dashboard");
                        setDashboardSubTab("my-shop");
                      }}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <ShoppingBag className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                            {language === "bn" ? "আমার দোকান" : "My Shop"}
                          </p>
                          
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                    </button>
                  </div>

                  {/* Row 1.7: Notifications (ইনবক্স + লাল সংখ্যা) */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      id="profile-row-notifications"
                      onClick={() => { (window as any).__gbOpenInbox = true; setActiveTab("market"); try { window.dispatchEvent(new Event("gari:open-inbox")); } catch (_) {} }}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <Bell className="w-5 h-5 text-white" />
                        </div>
                        <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                          {language === "bn" ? "নোটিফিকেশন" : "Notifications"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadNotifCount > 0 && (
                          <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-500 text-white text-[11px] font-black flex items-center justify-center">
                            {unreadNotifCount > 99 ? "99+" : unreadNotifCount}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                      </div>
                    </button>
                  </div>

                  {/* Row 1.8: গাড়ির বাজার দামের রিপোর্ট */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      id="profile-row-market-report"
                      onClick={() => setIsReportOpen(true)}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-sky-500 text-white flex items-center justify-center shrink-0 shadow-xs text-base">
                          📊
                        </div>
                        <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                          {language === "bn" ? "গাড়ির বাজার দাম" : "Car market prices"}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                    </button>
                  </div>

                  {/* Row 2: Change language (ক্লিক করলে ডিয়েটাইল দেখাবে) */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      id="profile-row-lang"
                      onClick={() => setIsLanguageOpen(!isLanguageOpen)}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-teal-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <Globe className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                            {language === "bn" ? "ভাষা পরিবর্তন করুন" : "Change language"}
                          </p>
                          
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                        <span className="text-xs font-black text-amber-600 dark:text-amber-400">
                          {language === "bn" ? "বাংলা" : "English"}
                        </span>
                        <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isLanguageOpen ? "rotate-90 text-amber-500" : ""}`} />
                      </div>
                    </button>

                    {/* Expandable Language Selector Details */}
                    {isLanguageOpen && (
                      <div className="p-4 bg-slate-50/55 dark:bg-slate-950/35 border-t border-slate-100 dark:border-slate-800/60 animate-slide-down">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setLanguage("bn");
                              setIsLanguageOpen(false);
                            }}
                            className={`p-3 rounded-xl border font-black text-sm flex flex-col items-center gap-1 transition-all cursor-pointer ${
                              language === "bn"
                                ? "bg-amber-500/10 border-amber-500/40 text-amber-600 dark:text-amber-400 shadow-xs"
                                : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-750 dark:text-slate-300 hover:bg-slate-50"
                            }`}
                          >
                            <span className="text-sm sm:text-base">বাংলা</span>
                            <span className="text-[10px] font-semibold text-slate-400">Bengali Language</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLanguage("en");
                              setIsLanguageOpen(false);
                            }}
                            className={`p-3 rounded-xl border font-black text-sm flex flex-col items-center gap-1 transition-all cursor-pointer ${
                              language === "en"
                                ? "bg-amber-500/10 border-amber-500/40 text-amber-600 dark:text-amber-400 shadow-xs"
                                : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-750 dark:text-slate-300 hover:bg-slate-50"
                            }`}
                          >
                            <span className="text-sm sm:text-base">English</span>
                            <span className="text-[10px] font-semibold text-slate-400">ইংরেজি ভাষা</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Row 3: Dark Mode */}
                  <div className="p-4.5 flex items-center justify-between transition">
                    <div className="flex items-center gap-3.5">
                      <div className="w-9 h-9 rounded-full bg-indigo-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                        {isDark ? (
                          <Sun className="w-5 h-5 text-amber-250 fill-amber-200" />
                        ) : (
                          <Moon className="w-5 h-5 text-white fill-white" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                          {language === "bn" ? "ডার্ক মোড" : "Dark mode"}
                        </p>
                        
                      </div>
                    </div>
                    <button
                      type="button"
                      id="profile-theme-toggle"
                      onClick={() => setIsDark(!isDark)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        isDark ? 'bg-amber-500' : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    >
                      <span className="sr-only">Toggle Dark Mode</span>
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                          isDark ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Row 4: About Team & Gari Bazar */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      onClick={() => setIsTeamOpen(!isTeamOpen)}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-blue-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <Users className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                            {language === "bn" ? "আমাদের টিম ও গাড়ি বাজার" : "Our Team & About"}
                          </p>
                          
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                        <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isTeamOpen ? "rotate-90 text-amber-500" : ""}`} />
                      </div>
                    </button>

                    {isTeamOpen && (
                      <div className="p-5 bg-slate-50/55 dark:bg-slate-950/35 border-t border-slate-100 dark:border-slate-800/60 animate-slide-down space-y-4">
                        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-150 dark:border-slate-800/80 shadow-xs space-y-3">
                          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed font-semibold">
                            {language === "bn"
                              ? "গাড়ি বাজার অ্যাপটি বাংলাদেশে অটো পার্টস ও খুচরা যন্ত্রাংশের বেচাকেনাকে সহজ এবং ডিজিটাল করতে তৈরি করা হয়েছে। আমাদের মূল লক্ষ্য গ্রাহকদের নিরাপদ ও বিশ্বস্ত সেবা প্রদান করা।"
                              : "Gari Bazar is built to simplify auto parts and vehicle accessories trading across Bangladesh. Our mission is to make P2P parts sourcing seamless, verified, and transparent."}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-555 pt-1 font-mono">
                            <Mail className="w-3.5 h-3.5" />
                            <span>sadakalo7373@gmail.com</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Row 5: Terms & Privacy Policy */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      onClick={() => setIsTermsSectionOpen(!isTermsSectionOpen)}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <FileText className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                            {language === "bn" ? "শর্তাবলী ও পলিসি কেন্দ্র" : "Terms & Privacy Policies"}
                          </p>
                          
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                        <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isTermsSectionOpen ? "rotate-90 text-amber-500" : ""}`} />
                      </div>
                    </button>

                    {isTermsSectionOpen && (
                      <div className="p-5 bg-slate-50/55 dark:bg-slate-950/35 border-t border-slate-100 dark:border-slate-800/60 animate-slide-down space-y-3">
                        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-150 dark:border-slate-800/80 shadow-xs text-xs text-slate-500 dark:text-slate-400 space-y-3">
                          <div className="flex items-center gap-1.5 text-slate-800 dark:text-white font-bold">
                            <ShieldCheck className="w-4 h-4 text-emerald-500" />
                            <span>{language === "bn" ? "প্লে স্টোর নীতিমালায় সংগতি" : "Fully Play Store Compliant"}</span>
                          </div>
                          <p className="leading-relaxed font-semibold">
                            {language === "bn"
                              ? "আপনার অ্যাকাউন্ট এবং পার্সোনাল ডাটা সম্পূর্ণ নিরাপদ। আমরা আপনার তথ্যের গোপনীয়তা রক্ষায় জেনুইন সিকিউরিটি ও Supabase ব্যাকএন্ড ব্যবহার করি।"
                              : "Our data storage protocols match modern standards. We respect user rights and protect trade listings from scraping with database-level security policies."}
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsLegalOpen(true)}
                            className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold underline hover:text-amber-700 cursor-pointer"
                          >
                            {language === "bn" ? "সম্পূর্ণ আইনি ও পলিসি হাব খুলুন" : "Open full Regulatory Compliance Hub"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Row 5.5: Rate the app on Play Store */}
              <div className="transition duration-150">
                <button
                  type="button"
                  onClick={async () => { const shown = await requestReviewNow(); if (!shown) { try { window.open(playStoreUrl("rate_button"), "_system"); } catch (_) {} } }}
                  className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-9 h-9 rounded-full bg-yellow-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Star className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                        {language === "bn" ? "অ্যাপ রেট করুন ⭐" : "Rate the App ⭐"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </button>
              </div>

              {/* Row 6: Contact Support & Help Desk */}
                  <div className="transition duration-150">
                    <button
                      type="button"
                      onClick={() => setIsSupportOpen(!isSupportOpen)}
                      className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left transition select-none"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-orange-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <HelpCircle className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                            {language === "bn" ? "সাহায্য ও সাপোর্ট" : "Help & Support"}
                          </p>
                          
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                        <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isSupportOpen ? "rotate-90 text-amber-500" : ""}`} />
                      </div>
                    </button>

                    {isSupportOpen && (
                      <div className="p-5 bg-slate-50/55 dark:bg-slate-950/35 border-t border-slate-100 dark:border-slate-800/60 animate-slide-down space-y-4">
                        <form onSubmit={handleSupportSubmit} className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-150 dark:border-slate-800/80 shadow-xs space-y-3.5">
                          <h5 className="font-extrabold text-xs text-slate-800 dark:text-slate-100 uppercase tracking-wide">
                            {language === "bn" ? "সাপোর্ট রিকোয়েস্ট পাঠান" : "Open a Support Ticket"}
                          </h5>
                          
                          {supportSuccess ? (
                            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>
                                {language === "bn" 
                                  ? "আপনার মেসেজটি সফলভাবে টিমের কাছে পাঠানো হয়েছে! ২৪ ঘণ্টার মধ্যে যোগাযোগ করা হবে।" 
                                  : "Support ticket opened successfully! We will get back to you within 24 hours."}
                              </span>
                            </div>
                          ) : (
                            <>
                              {supportError && (
                                <div className="p-2.5 bg-red-500/10 border border-red-500/20 rounded-xl text-red-600 dark:text-red-400 text-xs font-medium">
                                  {supportError}
                                </div>
                              )}
                              <div>
                                <label className="text-[10px] text-slate-400 font-bold block mb-1">
                                  {language === "bn" ? "সমস্যার ধরন" : "Issue Type"}
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                  {([
                                    ["login", "লগইন", "Login"],
                                    ["payment", "পেমেন্ট", "Payment"],
                                    ["listing", "লিস্টিং", "Listing"],
                                    ["other", "অন্যান্য", "Other"],
                                  ] as const).map(([id, bn, en]) => (
                                    <button
                                      key={id}
                                      type="button"
                                      onClick={() => setSupportCategory(id)}
                                      className={`px-3 py-1.5 rounded-full text-xs font-black border transition cursor-pointer ${supportCategory === id ? "bg-amber-500 text-slate-950 border-amber-500" : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"}`}
                                    >
                                      {language === "bn" ? bn : en}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {supportCategory === "login" && (
                                <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-700 dark:text-amber-400 text-xs font-semibold leading-relaxed">
                                  {language === "bn"
                                    ? "লগইন করতে রেজিস্ট্রেশন করা ফোন নম্বর আর পাসওয়ার্ড লাগবে। তবু সমস্যা হলে নিচে সমস্যাটা আর আপনার ফোন নম্বর লিখুন, আমরা যোগাযোগ করব।"
                                    : "Login needs your registered phone number and password. If it still fails, describe the problem and add your phone number below."}
                                </div>
                              )}

                              <div>
                                <label className="text-[10px] text-slate-400 font-bold block mb-1">
                                  {language === "bn"
                                    ? (user?.uid ? "ফোন নম্বর (ঐচ্ছিক)" : "ফোন নম্বর (এই নম্বরে যোগাযোগ করা হবে)")
                                    : (user?.uid ? "Phone number (optional)" : "Phone number (we will contact you here)")}
                                </label>
                                <input
                                  type="tel"
                                  inputMode="tel"
                                  value={supportPhone}
                                  onChange={(e) => setSupportPhone(e.target.value)}
                                  placeholder="01XXXXXXXXX"
                                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 py-1.5 px-3 rounded-xl text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none dark:text-white font-semibold"
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="text-[10px] text-slate-400 font-bold block mb-1">
                                    {language === "bn" ? "আপনার নাম" : "Your Name"}
                                  </label>
                                  <input
                                    type="text"
                                    value={supportName}
                                    onChange={(e) => setSupportName(e.target.value)}
                                    placeholder={user?.displayName || (language === "bn" ? "আপনার নাম" : "Your name")}
                                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 py-1.5 px-3 rounded-xl text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none dark:text-white font-semibold"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] text-slate-400 font-bold block mb-1">
                                    {language === "bn" ? "ইমেইল ঠিকানা" : "Email Address"}
                                  </label>
                                  <input
                                    type="email"
                                    value={supportEmail}
                                    onChange={(e) => setSupportEmail(e.target.value)}
                                    placeholder={user?.email || "e.g. support@domain.com"}
                                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 py-1.5 px-3 rounded-xl text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none dark:text-white font-semibold"
                                  />
                                </div>
                              </div>
                              
                              <div>
                                <label className="text-[10px] text-slate-400 font-bold block mb-1">
                                  {language === "bn" ? "আপনার বার্তা / অভিযোগ" : "Message or Feedback"}
                                </label>
                                <textarea
                                  rows={3}
                                  required
                                  value={supportMessage}
                                  onChange={(e) => setSupportMessage(e.target.value)}
                                  placeholder={language === "bn" ? "আপনার সাহায্যপ্রার্থী মেসেজটি এখানে লিখুন..." : "Describe how we can help you today..."}
                                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 py-2 px-3 rounded-xl text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none dark:text-white font-semibold"
                                />
                              </div>

                              <button
                                type="submit"
                                disabled={isSupportSubmitting}
                                className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-black py-2 px-4 rounded-xl text-xs transition duration-200 flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                              >
                                {isSupportSubmitting ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>{language === "bn" ? "পাঠানো হচ্ছে..." : "Sending..."}</span>
                                  </>
                                ) : (
                                  <>
                                    <Send className="w-4 h-4 shrink-0" />
                                    <span>{language === "bn" ? "মেসেজ পাঠান" : "Submit Ticket"}</span>
                                  </>
                                )}
                              </button>
                            </>
                          )}
                        </form>

                        {user?.uid && myTickets.length > 0 && (
                          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-150 dark:border-slate-800/80 shadow-xs space-y-3">
                            <h5 className="font-extrabold text-xs text-slate-800 dark:text-slate-100 uppercase tracking-wide">
                              {language === "bn" ? "আমার টিকেট" : "My Tickets"}
                            </h5>
                            {myTickets.map((t) => (
                              <div key={t.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] text-slate-400 font-semibold">
                                    {new Date(t.created_at).toLocaleDateString(language === "bn" ? "bn-BD" : "en-US")}
                                  </span>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${t.admin_reply ? "bg-emerald-500/15 text-emerald-600" : t.status === "resolved" ? "bg-slate-500/15 text-slate-500" : "bg-amber-500/15 text-amber-600"}`}>
                                    {t.admin_reply
                                      ? (language === "bn" ? "উত্তর এসেছে" : "Replied")
                                      : t.status === "resolved"
                                      ? (language === "bn" ? "সমাধান হয়েছে" : "Resolved")
                                      : (language === "bn" ? "অপেক্ষমান" : "Pending")}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-700 dark:text-slate-300 font-medium whitespace-pre-wrap">{t.message}</p>
                                {t.admin_reply && (
                                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-400 font-medium whitespace-pre-wrap">
                                    {t.admin_reply}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={`border-t border-slate-100 dark:border-slate-800 p-4 ${user ? "" : "hidden"}`}>
                    {user ? (
                      <button type="button" onClick={handleLogout} className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 dark:text-rose-400 font-extrabold text-sm py-3 px-4 rounded-xl transition duration-200 flex items-center justify-center gap-2 cursor-pointer">
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>{language === "bn" ? "লগআউট করুন" : "Log Out"}</span>
                      </button>
                    ) : (
                      <button type="button" onClick={() => setIsAuthOpen(true)} className="w-full bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 font-black py-3 px-4 rounded-xl text-sm transition duration-200 flex items-center justify-center gap-2 shadow-sm cursor-pointer">
                        <User className="w-4 h-4 fill-slate-950 text-slate-950 shrink-0" />
                        <span>{language === "bn" ? "লগইন করুন / রেজিস্ট্রেশন" : "Sign In / Register"}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

      </main>

      {/* 5. Footer with credit/disclaimers - Profile tab only */}
      {activeTab === 'profile' && (
      <footer className="bg-slate-950 border-t border-slate-900 text-slate-500 text-xs py-8 pb-28 md:pb-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-3">
          <div className="flex items-center gap-1.5 justify-center text-slate-300 font-bold">
            <Car className="w-4 h-4 text-amber-500" />
            <span>{language === "bn" ? "গাড়ি বাজার লিমিটেড" : "Gari Bazar Auto Parts Marketplace"}</span>
          </div>
          <p className="max-w-md mx-auto leading-relaxed text-[11px] text-slate-400">
            {language === "bn" 
              ? "গাড়ি ও বাইকের অরিজিনাল জেনুইন খুচরা যন্ত্রাংশের বিশ্বস্ত বাজার। স্পন্সরড বিজ্ঞাপনদাতাদের জন্য উন্নত অ্যাড ক্যাম্পেইন ও AI ডেসক্রিপশন জেনারেটর ইঞ্জিন।" 
              : "Bangladesh's premium online car parts marketplace. Boost your listings with secure, real-time sponsored ad placements."}
          </p>
          <div className="text-[10px] text-slate-400 flex flex-wrap gap-x-4 gap-y-1 justify-center pt-2">
            <span>© 2026 Gari Bazar Tech</span>
            <span>•</span>
            <button 
              onClick={() => setIsLegalOpen(true)}
              className="hover:text-amber-500 font-bold underline transition-colors cursor-pointer"
            >
              {language === "bn" ? "🔒 আইনি পলিসি ও প্রাইভেসি কেন্দ্র" : "🔒 Legal Policies & Privacy Hub"}
            </button>
          </div>
        </div>
      </footer>
      )}

      {/* All interactive floating dialogs & Modals */}
      <Suspense fallback={null}>
      
      {/* 1. Auth Modals */}
      <AuthModal 
        isOpen={isAuthOpen} 
        onClose={() => setIsAuthOpen(false)}
        language={language}
        onAuthSuccess={(sessionUser) => {
          setUser({
            uid: sessionUser.uid,
            displayName: sessionUser.displayName,
            email: sessionUser.email,
            photoURL: sessionUser.photoURL || sessionUser.profilePicture,
            isAdmin: sessionUser.isAdmin === true
          });
          setUserMetadata(sessionUser);
          setIsAuthOpen(false);
        }}
      />

      {/* 2. Listing Details walk thoughts */}
      {selectedListing && (
        <ListingDetailModal 
          listing={selectedListing}
          language={language}
          currentUser={userMetadata || user}
          isAdmin={isUserAdmin}
          onClose={closeListingDetail}
          onPurchaseAdded={() => {
            // updates purchases data automatically via firestore listener
          }}
          onLoginPrompt={() => {
            setSelectedListing(null);
            setIsAuthOpen(true);
          }}
          onInitiateSellerChat={(listingToChat) => {
            setInitialListingToChat(listingToChat);
            setSelectedListing(null);
            setActiveTab("chats");
          }}
          onDeleteListing={async (id) => {
            await handleDeleteListingBySeller(id, true);
            closeListingDetail();
          }}
          onViewSellerShop={(sellerId, fallbackName, fallbackPhoto, fallbackLocation, fallbackContact) => {
            setActiveSellerShopId(sellerId);
            setActiveSellerShopFallback({
              name: fallbackName,
              photo: fallbackPhoto,
              location: fallbackLocation,
              contact: fallbackContact
            });
          }}
        />
      )}

      {/* 3. Promote listings active ad selector */}
      {promotingListing && (
        <PromoteAdModal 
          listing={promotingListing}
          language={language}
          currentUser={user}
          onClose={() => setPromotingListing(null)}
          onPromotionSuccess={() => {
            // listing gets updated automatically via listener hook
          }}
        />
      )}

      {/* 3b. Free daily "Boost Ads" lottery — 1-in-100 win chance, one spin per user per day */}
      {isReportOpen && <MarketReportPage language={language} onClose={() => setIsReportOpen(false)} uid={user?.uid || null} isAdmin={!!user?.isAdmin} onLoginPrompt={() => setIsAuthOpen(true)} />}

      {isLotteryOpen && (
        <LotteryModal
          isOpen={isLotteryOpen}
          onClose={() => { setIsLotteryOpen(false); setLotteryFromPost(false); }}
        fromPost={lotteryFromPost}
        onUsed={() => setUserMetadata((prev: any) => ({ ...(prev || {}), lastLotteryDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }) }))}
          language={language}
          currentUser={user}
          userMetadata={userMetadata}
          listings={myListings}
          setIsAuthOpen={setIsAuthOpen}
        />
      )}

      {/* 6. Edit Listing Modal for Sellers */}
      <EditListingModal
        isOpen={!!editingListing}
        onClose={() => setEditingListing(null)}
        listing={editingListing}
        language={language}
        onSaveSuccess={() => {
          // listings get updated automatically via firestore or local triggers
        }}
      />

      {/* 7. Legal Hub Compliance Modal */}
      <LegalHubModal
        isOpen={isLegalOpen}
        onClose={() => setIsLegalOpen(false)}
        language={language}
      />

      {/* Seller Shop Page Modal Overlay */}
      {activeSellerShopId && (
        <div className="relative z-[120]">
<SellerShopPage
          sellerId={activeSellerShopId}
          fallbackSellerName={activeSellerShopFallback?.name}
          fallbackSellerPhoto={activeSellerShopFallback?.photo}
          fallbackLocation={activeSellerShopFallback?.location}
          fallbackContact={activeSellerShopFallback?.contact}
          language={language}
          currentUser={user}
          onClose={() => setActiveSellerShopId(null)}
          onViewListingDetails={(listing) => {
            handleViewListingDetails(listing);
          }}
          onInitiateSellerChat={(listing) => {
            setInitialListingToChat(listing);
            setActiveSellerShopId(null);
            setSelectedListing(null);
            setActiveTab("chats");
          }}
          onLoginPrompt={() => {
            setActiveSellerShopId(null);
            setIsAuthOpen(true);
          }}
        />
</div>
      )}
      </Suspense>

    </div>
  );
}
