import { supabase } from "../supabase";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Search, SlidersHorizontal, Bell, Plus, X, ShoppingBag, Loader2, LayoutGrid, Car, Wrench, Bike, Truck, MapPin, Check, Play, Gift } from "lucide-react";
import { ListingCard } from "./ListingCard";
import { PromotedSlider } from "./PromotedSlider";
import { PlayStoreStrip, PlayStorePopup } from "./PlayStoreInstall";
import SearchPage from "./SearchPage";
import VideoFeed from "./VideoFeed";
import { CITIES } from "../translations";
import { PartListing, SupportedLanguage, TranslationSet } from "../types";
import type { ActiveTab } from "./HeaderNav";
import { logAnalyticsEvent } from "../utils/analytics";
import { pickRotatedAds, MAX_SPOTLIGHT_ADS } from "../utils/adRotation";
import { fetchVideoListings } from "../utils/listingsApi";
import { mixFeed, trackInterest } from "../utils/feedRanker";
import { isNativeDevice, checkPushPerm, syncDeviceToken, requestDevicePush, shouldAutoAsk, recordAsked } from "../utils/devicePush";
import type { PushPerm } from "../utils/devicePush";
import ShopPage from "./ShopPage";
import ShopMarket from "./ShopMarket";
import ServicesPage from "./ServicesPage";
import SoldListingsPage from "./SoldListingsPage";
import NotificationsInbox from "./NotificationsInbox";
import { countUnread } from "../utils/notifSeen";

// 🛒 অনলাইন শপ (অ্যাফিলিয়েট) -- নতুন অ্যাপ যোগ করতে শুধু এখানে এক লাইন বাড়াও।
const AFFILIATE_SHOPS = [
  { id: "daraz", bn: "অনলাইন শপ", en: "Online Shop", url: "https://s.daraz.com.bd/s.YSO6H?cc" },
];

interface MarketplaceTabProps {
  language: SupportedLanguage;
  activeTranslations: TranslationSet;
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  appendSearchHistory: (q: string) => void;
  searchHistory: string[];
  setSearchHistory: (h: string[]) => void;
  selectedCategory: string;
  setSelectedCategory: (v: string) => void;
  selectedSubCategory: string;
  setSelectedSubCategory: (v: string) => void;
  selectedBrand: string;
  setSelectedBrand: (v: string) => void;
  selectedCity: string;
  setSelectedCity: (v: string) => void;
  sortBy: string;
  setSortBy: (v: string) => void;
  showFilters: boolean;
  setShowFilters: (v: boolean) => void;
  listings: PartListing[];
  adListings: PartListing[];
  filteredListings: PartListing[];
  hasMoreListings: boolean;
  loadingMoreListings: boolean;
  handleLoadMoreListings: () => Promise<void>;
  handleViewListingDetails: (listing: PartListing) => Promise<void>;
  isUserAdmin: boolean;
  user: any;
  setIsAuthOpen: (v: boolean) => void;
  setPromotingListing: (listing: PartListing | null) => void;
  setActiveTab: (tab: ActiveTab) => void;
  setDashboardSubTab: (tab: 'inventory' | 'saved' | 'ads' | 'admin' | 'playstore-audit' | 'my-shop') => void;
  showInstallPrompt: boolean;
  handleInstallApp: () => Promise<void>;
  dismissInstallPrompt: (forever: boolean) => void;
  showNotificationPrompt: boolean;
  setShowNotificationPrompt: (v: boolean) => void;
  notificationPermission: NotificationPermission;
  handleRequestNotificationPermission: () => Promise<void>;
  setIsLotteryOpen: (v: boolean) => void;
  onStartChat: (listing: PartListing) => void;
}

// Heavy Equipment button icon: excavator (not in lucide, so a custom SVG)
const ExcavatorIcon = ({ className }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2" y="18" width="13" height="3.5" rx="1.75" />
    <path d="M4 18v-4.5h9V18" />
    <path d="M4 13.5v-4h4l2.5 4" />
    <path d="M11.5 13.5l3-8 5 2" />
    <path d="M19.5 7.5L21 12.5" />
    <path d="M18 12.5h4.5l-1 3.5h-3.5z" />
  </svg>
);

const POPULAR_CITIES = ["Dhaka (ঢাকা)", "Chittagong (চট্টগ্রাম)", "Sylhet (সিলেট)", "Rajshahi (রাজশাহী)", "Khulna (খুলনা)", "Barisal (বরিশাল)"];

// শহরের নাম "Dhaka (ঢাকা)" ফরম্যাটে থাকে -- search bar-এর ভেতরের ছোট্ট
// pill-এ পুরোটা আঁটবে না, তাই শুধু প্রথম অংশ (bracket-এর আগে পর্যন্ত) দেখানো হয়।
const getShortCityLabel = (selectedCity: string, language: SupportedLanguage): string => {
  if (selectedCity === "all") return language === "bn" ? "সব শহর" : "All City";
  return selectedCity.split(" (")[0];
};

/**
 * "Market" tab: search bar, category/city/sort filters, promoted-ads slider,
 * listing grid with load-more, PWA install prompt, notification-permission prompt.
 * Extracted from App.tsx to keep the root component smaller.
 * Pure presentational component - all state lives in App.tsx and is passed down as props.
 */
export default function MarketplaceTab({
  language,
  activeTranslations,
  searchQuery,
  setSearchQuery,
  appendSearchHistory,
  searchHistory,
  setSearchHistory,
  selectedCategory,
  setSelectedCategory,
  selectedSubCategory,
  setSelectedSubCategory,
  selectedBrand,
  setSelectedBrand,
  selectedCity,
  setSelectedCity,
  sortBy,
  setSortBy,
  showFilters,
  setShowFilters,
  listings,
  adListings,
  filteredListings,
  hasMoreListings,
  loadingMoreListings,
  handleLoadMoreListings,
  handleViewListingDetails,
  isUserAdmin,
  user,
  setIsAuthOpen,
  setPromotingListing,
  setActiveTab,
  setDashboardSubTab,
  showInstallPrompt,
  handleInstallApp,
  dismissInstallPrompt,
  showNotificationPrompt,
  setShowNotificationPrompt,
  notificationPermission,
  handleRequestNotificationPermission,
  setIsLotteryOpen,
  onStartChat,
}: MarketplaceTabProps) {
  const spotlightAds = useMemo(() => pickRotatedAds(adListings, MAX_SPOTLIGHT_ADS), [adListings]);
  // 🔧 (2026-10-02) যেগুলো উপরের "Premium Sponsored Spotlights" গ্রিডে
  // (spotlightAds) ইতিমধ্যে দেখানো হচ্ছে, সেগুলো নিচের মূল ফিডে আবার বাদ
  // দেওয়া হচ্ছে -- আগে একই বুস্ট পোস্ট দুই জায়গায় (উপরে স্পটলাইটে, আবার
  // নিচে স্বাভাবিক ক্রমে) দেখা যেত, ডুপ্লিকেট লাগছিল।
  const spotlightIds = useMemo(() => new Set(spotlightAds.map((item) => item.id)), [spotlightAds]);
  const displayListings = useMemo(
    () => filteredListings.filter((item) => !spotlightIds.has(item.id)),
    [filteredListings, spotlightIds]
  );

  // 🔔 নেটিভ অ্যাপে ঘণ্টার আসল অবস্থা (ফোনের অনুমতি থেকে সরাসরি, লগইন লাগে না)।
  // নোটিফিকেশন চালু না থাকলে (নতুন ইনস্টল বা "না" বলা) ঘণ্টায় লাল দাগ থাকে; চাপলে চালু করার পপআপ আসে।
  // চালু থাকলে ঘণ্টা সাধারণ। অনুমতি পেলে ডিভাইসের টোকেন + পছন্দ সার্ভারে জমা হয় (utils/devicePush.ts)।
  const [nativePerm, setNativePerm] = useState<PushPerm | "checking">(isNativeDevice() ? "checking" : "unsupported");
  const [isNotifModalOpen, setIsNotifModalOpen] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);
  const notifAskTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!isNativeDevice()) return;
    let alive = true;
    checkPushPerm().then((p) => { if (alive) setNativePerm(p); });
    void syncDeviceToken();
    return () => {
      alive = false;
      if (notifAskTimer.current) window.clearTimeout(notifAskTimer.current);
    };
  }, []);
  const notifOff = isNativeDevice()
    ? nativePerm === "default" || nativePerm === "denied"
    : notificationPermission === "default";

  // প্রথম গাড়ি খোলার ৬ সেকেন্ড পর নরম পপআপ; "পরে" বললে ২/৫/১০ দিন পর আবার (সর্বোচ্চ ৩ বার)।
  // অ্যাপে ঢোকার ৪ সেকেন্ড পর নরম পপআপ (ফোনের অনুমতি "জিজ্ঞেস করা হয়নি" থাকলে)। "পরে" বললে ২/৫/১০ দিন পর আবার।
  useEffect(() => {
    if (!isNativeDevice() || (nativePerm !== "default" && nativePerm !== "denied")) return;
    if (!shouldAutoAsk()) return;
    const askTimer = window.setTimeout(() => {
      setIsNotifModalOpen(true);
      recordAsked();
    }, 4000);
    return () => window.clearTimeout(askTimer);
  }, [nativePerm]);

  const handleEnableNotif = async () => {
    setNotifBusy(true);
    const res = await requestDevicePush();
    setNotifBusy(false);
    if (res === "granted" || res === "denied") setNativePerm(res);
  };

  // 🎯 কেউ লিস্টিং/ভিডিও খুললে তার ব্র্যান্ড-মডেল পছন্দের ইতিহাসে জমা হয় (ফোনে, লগইন ছাড়াই)।
  // এই ইতিহাস দিয়েই নিচের মূল ফিড নতুন + পছন্দের + পুরনো মিলিয়ে সাজানো হয় (utils/feedRanker.ts)।
  const viewListing = (l: PartListing) => {
    trackInterest(l, 1);
    return handleViewListingDetails(l);
  };

  const [isCityPickerOpen, setIsCityPickerOpen] = useState(false);
const [isSearchOpen, setIsSearchOpen] = useState(false);
const [isVideoFeedOpen, setIsVideoFeedOpen] = useState(false);
const [isShopOpen, setIsShopOpen] = useState(false);
const [isServicesOpen, setIsServicesOpen] = useState(false);
const [isSoldOpen, setIsSoldOpen] = useState(false);
const [isInboxOpen, setIsInboxOpen] = useState(false);
const [notifTick, setNotifTick] = useState(0);
useEffect(() => {
  const h = () => setNotifTick((n) => n + 1);
  window.addEventListener("gb:notif-seen", h);
  return () => window.removeEventListener("gb:notif-seen", h);
}, []);
const unreadNotifCount = useMemo(() => countUnread([...adListings, ...listings]), [adListings, listings, notifTick]);
useEffect(() => {
  const openInbox = () => { (window as any).__gbOpenInbox = false; setIsInboxOpen(true); };
  if ((window as any).__gbOpenInbox) openInbox();
  window.addEventListener("gari:open-inbox", openInbox);
  return () => window.removeEventListener("gari:open-inbox", openInbox);
}, []);
const openNotifSettings = () => {
  if (isNativeDevice()) { setIsNotifModalOpen(true); return; }
  if (notificationPermission === "granted") {
    alert(language === "bn" ? "নোটিফিকেশন ইতিমধ্যে চালু আছে ✅" : "Notifications are already enabled ✅");
  } else if (notificationPermission === "denied") {
    alert(language === "bn" ? "নোটিফিকেশন বন্ধ করা আছে। ব্রাউজার/সাইট সেটিংস থেকে চালু করুন।" : "Notifications are blocked. Please allow them from your browser/site settings.");
  } else {
    setShowNotificationPrompt(true);
  }
};
// 🎬 যেসব লিস্টিংয়ে সেলার ভিডিও দিয়েছে (videoUrl আছে) শুধু সেগুলো -- "ভিডিও দেখুন" ফিডের জন্য।
const videoListings = useMemo(
  () => [...adListings, ...listings.filter((l) => !adListings.some((a) => a.id === l.id))].filter((l) => !!l.videoUrl && !l.isSold),
  [adListings, listings]
);
// 🎬 ফিড খুললে ডাটাবেস থেকে সব ভিডিও পোস্ট আনি; লোড না হওয়া পর্যন্ত/ব্যর্থ হলে হোমপেজের লোড হওয়া ভিডিও দেখায়।
const [dbVideos, setDbVideos] = useState<PartListing[]>([]);
const [videoRefresh, setVideoRefresh] = useState(0);
useEffect(() => {
  if (!isVideoFeedOpen) return;
  let cancelled = false;
  fetchVideoListings().then((v) => { if (!cancelled) setDbVideos(v); }).catch(() => {});
  return () => { cancelled = true; };
}, [isVideoFeedOpen, videoRefresh]);
// 🔧 "মেকানিক টিপস"-এর "পার্টস দেখুন" বাটন (TipsFeed.tsx একটা "gari:show-parts" ইভেন্ট পাঠায়):
// ভিডিও ফিড বন্ধ করে পার্টস ক্যাটাগরিতে (আর সমস্যার শব্দ দিয়ে, যেমন "ব্রেক") লিস্টিং দেখায়।
useEffect(() => {
  const onShowParts = (e: Event) => {
    const q = String((e as CustomEvent).detail?.query || "").trim().slice(0, 40);
    setIsVideoFeedOpen(false);
    setSelectedCategory("spare_parts");
    setSelectedSubCategory("all");
    setSelectedBrand("all");
    setSearchQuery(q);
    try { window.scrollTo({ top: 0 }); } catch (_) {}
  };
  window.addEventListener("gari:show-parts", onShowParts);
  return () => window.removeEventListener("gari:show-parts", onShowParts);
}, [setSelectedCategory, setSelectedSubCategory, setSelectedBrand, setSearchQuery]);
const feedVideos = useMemo(() => {
  const seen = new Set<string>();
  return [...dbVideos, ...videoListings]
    .filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}, [dbVideos, videoListings]);
// 🎯 "সর্বশেষ" সাজানো আর সার্চ ফাঁকা থাকলে ফিড মিশ্র হয় (নতুন + পছন্দের + পুরনো); ইতিহাস না থাকলে আগের মতোই নতুন থেকে পুরনো।
// 🔧 "আরো দেখুন" চাপলে আগে পুরো তালিকা নতুন করে মেশানো হতো, তাই নতুন পাতার পোস্ট উপরের দিকে ঢুকে যেত আর নিচে কিছু বাড়ত না।
// এখন দেখানো পোস্টের জায়গা বদলায় না; নতুন পাতার পোস্ট নিচে যোগ হয়। সদ্য পোস্ট করা (সবচেয়ে নতুনের চেয়েও নতুন) উপরে বসে।
const feedOrderRef = useRef<{ key: string; ids: string[] }>({ key: "", ids: [] });
const feedItems = useMemo(() => {
  const base = filteredListings.filter((item) => !spotlightIds.has(item.id) && !item.videoUrl);
  const ordered = sortBy === "latest" && searchQuery.trim().length === 0 ? mixFeed(base) : base;
  const key = [selectedCategory, selectedSubCategory, selectedBrand, selectedCity, sortBy, searchQuery.trim()].join("|");
  const ref = feedOrderRef.current;
  const byId = new Map(ordered.map((i) => [i.id, i] as [string, PartListing]));
  const kept = ref.key === key ? ref.ids.filter((id) => byId.has(id)) : [];
  const keptSet = new Set(kept);
  const time = (id: string) => {
    const t = new Date((byId.get(id) as PartListing).createdAt as any).getTime();
    return Number.isFinite(t) ? t : 0;
  };
  const newestKept = kept.reduce((m, id) => Math.max(m, time(id)), -1);
  const fresh: string[] = [];
  const older: string[] = [];
  for (const i of ordered) {
    if (keptSet.has(i.id)) continue;
    (time(i.id) > newestKept ? fresh : older).push(i.id);
  }
  ref.key = key;
  // 🔀 নতুন পাতার পোস্ট তারিখ-ক্রমে থাকে, তাই একবার ঘুটিয়ে (নতুন-পুরনো মিশিয়ে) বসাই, তারপর পছন্দ অনুযায়ী মিশ্রণ।
  const shuffled = [...older];
  for (let k = shuffled.length - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1));
    const t = shuffled[k];
    shuffled[k] = shuffled[j];
    shuffled[j] = t;
  }
  const woven: PartListing[] = shuffled.map((id) => byId.get(id) as PartListing);
  const mixedOlder = sortBy === "latest" && searchQuery.trim().length === 0 ? mixFeed(woven) : woven;
  ref.ids = [...fresh, ...kept, ...mixedOlder.map((i) => i.id)];
  return ref.ids.map((id) => byId.get(id) as PartListing);
}, [filteredListings, spotlightIds, sortBy, searchQuery, selectedCategory, selectedSubCategory, selectedBrand, selectedCity]);
// প্রতি পাতায় ২০টা আসে, কিন্তু ভিডিও/স্পনসরড পোস্ট গ্রিডে লুকানো থাকে; দৃশ্যমান পোস্ট কম হলে নিজে থেকে আরো আনি (সর্বোচ্চ ৩ বার)।
const autoFillTries = useRef(0);
useEffect(() => { autoFillTries.current = 0; }, [selectedCategory, selectedSubCategory]);
useEffect(() => {
  if (searchQuery.trim().length > 0) return;
  if (loadingMoreListings || !hasMoreListings) return;
  if (feedItems.length >= 16) return;
  if (autoFillTries.current >= 3) return;
  autoFillTries.current += 1;
  void handleLoadMoreListings();
}, [feedItems.length, hasMoreListings, loadingMoreListings, searchQuery]);
const spotlightFiller = spotlightAds.length % 2 === 1 && feedItems.length > 0 ? feedItems[0] : null;
const spotlightGridItems = spotlightFiller ? [...spotlightAds, spotlightFiller] : spotlightAds;
const feedListings = spotlightFiller ? feedItems.slice(1) : feedItems;
  const [citySearchQuery, setCitySearchQuery] = useState("");
  const otherCities = useMemo(() => CITIES.filter((c) => !POPULAR_CITIES.includes(c)), []);
  const filteredPopularCities = useMemo(
    () => POPULAR_CITIES.filter((c) => c.toLowerCase().includes(citySearchQuery.trim().toLowerCase())),
    [citySearchQuery]
  );
  const filteredOtherCities = useMemo(
    () => otherCities.filter((c) => c.toLowerCase().includes(citySearchQuery.trim().toLowerCase())),
    [otherCities, citySearchQuery]
  );
  const openCityPicker = () => { setCitySearchQuery(""); setIsCityPickerOpen(true); };
  const chooseCity = (city: string) => {
    setSelectedCity(city);
    try { logAnalyticsEvent("select_location", { location: city }); } catch (_) {}
    setIsCityPickerOpen(false);
  };

  // 🔧 কুইক ক্যাটাগরি বাটন -- আগে সবগুলো এক লাইনে স্ক্রোল করা ছিল, ফলে শেষের "হেভি ইকুইপমেন্ট"
  // বাটনটা স্ক্রিনের বাইরে কেটে যেতো, দেখা যেত না। এখন প্রথম ৫টা উপরের সারিতে সমান
  // চওড়ায়, আর "হেভি ইকুইপমেন্ট" + "গাড়ির ভিডিও দেখুন" নিচের সারিতে।
  const quickCategories = ([
    { id: "quick_all", icon: LayoutGrid, bn: "সব", en: "All", active: selectedCategory === "all" && selectedSubCategory === "all", onClick: () => { setSelectedCategory("all"); setSelectedSubCategory("all"); } },
    { id: "quick_car", icon: Car, bn: "কার", en: "Car", active: selectedCategory === "vehicles" && selectedSubCategory === "car", onClick: () => { setSelectedCategory("vehicles"); setSelectedSubCategory("car"); } },
    { id: "quick_parts", icon: Wrench, bn: "পার্টস", en: "Part", active: selectedCategory === "spare_parts", onClick: () => { setSelectedCategory("spare_parts"); setSelectedSubCategory("all"); } },
    { id: "quick_bike", icon: Bike, bn: "বাইক", en: "Bike", active: selectedCategory === "vehicles" && selectedSubCategory === "bike", onClick: () => { setSelectedCategory("vehicles"); setSelectedSubCategory("bike"); } },
    { id: "quick_truck", icon: Truck, bn: "ট্রাক", en: "Truck", active: selectedCategory === "vehicles" && selectedSubCategory === "truck", onClick: () => { setSelectedCategory("vehicles"); setSelectedSubCategory("truck"); } },
    { id: "quick_heavy", icon: ExcavatorIcon, bn: "হেভি ইকুই.", en: "Heavy Equip.", active: selectedCategory === "vehicles" && selectedSubCategory === "other_heavy_equipment", onClick: () => { setSelectedCategory("vehicles"); setSelectedSubCategory("other_heavy_equipment"); } },
  ] as const);
  const mainQuickCategories = quickCategories.slice(0, 5);
  const heavyQuickCategory = quickCategories[5];
  const BRAND_OPTIONS: Record<string, string[]> = {
    quick_car: ["Toyota", "Honda", "Nissan", "Suzuki", "Mitsubishi", "Mazda", "Hyundai", "Subaru"],
    quick_bike: ["Yamaha", "Suzuki", "Honda", "Bajaj", "TVS", "Hero", "Runner", "Lifan"],
    quick_truck: ["Tata", "Isuzu", "Hino", "Eicher", "Toyota", "Foton", "JAC", "Ashok Leyland", "Mahindra"],
    quick_heavy: ["Caterpillar", "Sumitomo", "Hitachi", "Komatsu", "Kobelco", "Kato", "JCB"],
  };
  const activeBrandCat = quickCategories.find((q) => q.id !== "quick_all" && q.id !== "quick_parts" && q.active);
  const ActiveBrandIcon = activeBrandCat ? activeBrandCat.icon : null;
  const [brandData, setBrandData] = useState<{ sub: string; m: Record<string, number> } | null>(null);
  const brandSub = activeBrandCat
    ? ({ quick_car: "car", quick_bike: "bike", quick_truck: "truck", quick_heavy: "other_heavy_equipment" } as Record<string, string>)[activeBrandCat.id]
    : null;
  const brandCounts = brandData && brandData.sub === brandSub ? brandData.m : null;
  useEffect(() => {
    if (!brandSub) return;
    let off = false;
    (async () => {
      try {
        const { data, error } = await supabase.rpc("brand_counts", { p_sub: brandSub });
        if (error || !data || off) return;
        const m: Record<string, number> = {};
        for (const r of data as any[]) m[r.brand] = Number(r.n);
        setBrandData({ sub: brandSub, m });
      } catch (_) {}
    })();
    return () => { off = true; };
  }, [brandSub]);
  const brandButtons: string[] = !activeBrandCat
    ? []
    : !brandCounts
      ? (BRAND_OPTIONS[activeBrandCat.id] || [])
      : Object.keys(brandCounts).filter((k) => k !== "__other" && brandCounts[k] > 0).sort((x, y) => brandCounts[y] - brandCounts[x]).slice(0, 14);

  return (
              <div>

                <div className="md:hidden flex items-center gap-1.5 mb-2 animate-[slide-down_0.2s_ease-out]">
                  <button
                    type="button"
                    onClick={() => setIsInboxOpen(true)}
                    className="relative p-2 w-10 h-10 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 flex items-center justify-center"
                    title={language === "bn" ? "নোটিফিকেশন" : "Notifications"}
                  >
                    <Bell className="w-5 h-5" />
                    {unreadNotifCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-black flex items-center justify-center border border-white dark:border-slate-900">{unreadNotifCount > 99 ? "99+" : unreadNotifCount}</span>
                    )}
                    {unreadNotifCount === 0 && notifOff && (
                      <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-white dark:border-slate-900 animate-pulse"></span>
                    )}
                  </button>
<div className="relative flex-1 min-w-0">
                    <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 pointer-events-none">
                      <Search className="w-4 h-4 text-amber-500" />
                    </span>
                    <input
                      id="global-search-input"
                      type="text"
                      value={searchQuery}
                      readOnly onClick={() => setIsSearchOpen(true)} onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") appendSearchHistory(searchQuery); }}
                      placeholder={activeTranslations.searchPlaceholder}
                      className="w-full pl-8 pr-[118px] py-2 bg-white dark:bg-slate-900 border border-slate-150 dark:border-slate-800 rounded-xl text-[11px] focus:outline-none focus:ring-2 focus:ring-amber-500/15 text-slate-900 dark:text-white shadow-xs font-semibold transition hover:border-amber-550/30"
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-1.5">
                      {searchQuery.trim().length > 0 && (
                        <button onClick={() => setSearchQuery("")} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-250 cursor-pointer p-0.5 shrink-0">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openCityPicker}
                        className="flex items-center gap-0.5 pl-1.5 border-l border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-450 cursor-pointer max-w-[68px] shrink-0"
                        title={language === "bn" ? "শহর পরিবর্তন করুন" : "Change city"}
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="text-[9px] font-extrabold truncate">{getShortCityLabel(selectedCity, language)}</span>
                      </button>
<button
                    onClick={() => setShowFilters(!showFilters)}
                    className={`p-1 w-7 h-7 rounded-full border transition-all duration-200 flex items-center justify-center cursor-pointer shrink-0 relative ${
                      showFilters || selectedCategory !== "all" || selectedSubCategory !== "all"
                        ? "bg-amber-500 border-amber-500 text-slate-950 shadow-md scale-[0.98]"
                        : "bg-white dark:bg-slate-900 border-slate-150 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-amber-550/30 hover:text-amber-500"
                    }`}
                    title={language === "bn" ? "ফিল্টার পরিবর্তন" : "Toggle Filters"}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    {(selectedCategory !== "all" || selectedSubCategory !== "all" || selectedCity !== "all") && (
                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-rose-500 border-2 border-white dark:border-slate-950 rounded-full"></span>
                    )}
                  </button>
                    </div>
                  </div>

                  

                  
                </div>

                {(selectedCategory !== "all" || selectedSubCategory !== "all" || selectedCity !== "all") && (
                  <div className={`md:hidden mb-2 -mt-1 ${activeBrandCat && selectedCity === "all" ? "hidden" : ""}`}>
                    <button
                      onClick={() => { setSelectedCategory("all"); setSelectedSubCategory("all"); setSelectedCity("all"); }}
                      className="px-3 py-1 bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/20 dark:border-rose-500/35 text-rose-600 dark:text-rose-450 rounded-full inline-flex items-center gap-1 cursor-pointer font-bold duration-200 transition-all select-none animate-fade-in"
                      title={language === "bn" ? "সব ক্যাটাগরি একসাথে দেখুন (রিসেট)" : "All Categories (Reset)"}
                    >
                      <span className="text-[11px] font-black whitespace-nowrap">{language === "bn" ? "সব ক্যাটাগরি" : "All Categories"}</span>
                      <X className="w-3 h-3 stroke-[2.5]" />
                    </button>
                  </div>
                )}

                <div className="relative mb-2.5 animate-[slide-down_0.2s_ease-out] hidden md:block">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
                        <Search className="w-5 h-5 text-amber-500" />
                      </span>
                      <input
                        type="text"
                        value={searchQuery}
                        readOnly onClick={() => setIsSearchOpen(true)} onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") appendSearchHistory(searchQuery); }}
                        placeholder={activeTranslations.searchPlaceholder}
                        className="w-full pl-11 pr-24 py-3 bg-white dark:bg-slate-900 border border-slate-150 dark:border-slate-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/15 text-slate-900 dark:text-white shadow-xs font-semibold transition hover:border-amber-550/30"
                      />
                      <div className="absolute inset-y-0 right-0 flex items-center gap-1.5 pr-2.5">
                        {searchQuery.trim().length > 0 && (
                          <button onClick={() => setSearchQuery("")} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-250 cursor-pointer p-0.5 shrink-0">
                            <X className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={openCityPicker}
                          className="flex items-center gap-1 pl-2 border-l border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-450 cursor-pointer max-w-[84px] shrink-0"
                          title={language === "bn" ? "শহর পরিবর্তন করুন" : "Change city"}
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-xs font-extrabold truncate">{getShortCityLabel(selectedCity, language)}</span>
                        </button>
                      </div>
                    </div>

                    {(selectedCategory !== "all" || selectedSubCategory !== "all" || selectedCity !== "all") && (
                      <button
                        onClick={() => { setSelectedCategory("all"); setSelectedSubCategory("all"); setSelectedCity("all"); }}
                        className="px-3.5 py-1.5 h-11 bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/20 dark:border-rose-500/35 text-rose-600 dark:text-rose-450 rounded-2xl flex items-center gap-1 cursor-pointer font-bold duration-200 transition-all select-none animate-fade-in shrink-0"
                        title={language === "bn" ? "সব ক্যাটাগরি একসাথে দেখুন (রিসেট)" : "All Categories (Reset)"}
                      >
                        <span className="text-xs font-black whitespace-nowrap pl-0.5">{language === "bn" ? "সব ক্যাটাগরি" : "All Categories"}</span>
                        <X className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    )}

                    <button
                      onClick={() => setShowFilters(!showFilters)}
                      className={`p-3 w-11 h-11 rounded-2xl border transition-all duration-200 flex items-center justify-center cursor-pointer shrink-0 relative ${
                        showFilters || selectedCategory !== "all" || selectedSubCategory !== "all"
                          ? "bg-amber-500 border-amber-500 text-slate-950 shadow-md scale-[0.98]" 
                          : "bg-white dark:bg-slate-900 border-slate-150 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-amber-550/30 hover:text-amber-500"
                      }`}
                      title={language === "bn" ? "ফিল্টার পরিবর্তন" : "Toggle Filters"}
                    >
                      <SlidersHorizontal className="w-5 h-5" />
                      {(selectedCategory !== "all" || selectedSubCategory !== "all" || selectedCity !== "all") && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 border-2 border-white dark:border-slate-950 rounded-full"></span>
                      )}
                    </button>
                  </div>

                  {searchHistory.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 px-0.5">
                      <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">{language === "bn" ? "ইতিহাস:" : "Recent Searches:"}</span>
                      {searchHistory.map((hist, i) => (
                        <button
                          key={i}
                          onClick={() => setSearchQuery(hist)}
                          className="text-[10px] font-extrabold px-2 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-550 dark:text-slate-400 rounded-lg transition overflow-hidden truncate max-w-[120px] cursor-pointer"
                        >
                          🕒 {hist}
                        </button>
                      ))}
                      <button
                        onClick={() => { setSearchHistory([]); localStorage.removeItem("gari_bazar_search_history"); }}
                        className="text-[9px] font-bold text-red-500 hover:underline ml-auto cursor-pointer"
                      >
                        {language === "bn" ? "মুছুন" : "Clear"}
                      </button>
                    </div>
                  )}
                </div>

                {activeBrandCat && ActiveBrandIcon && (
        <div className="mb-2 rounded-2xl border border-amber-500/30 bg-amber-50/60 dark:bg-slate-900/60 p-2 animate-[slide-down_0.2s_ease-out]">
          <div className="flex items-center gap-2 mb-1.5">
            <button
              type="button"
              onClick={() => { setSelectedCategory("all"); setSelectedSubCategory("all"); }}
              className="flex items-center gap-1.5 pl-2.5 pr-2 py-1 rounded-full bg-amber-500 text-slate-950 shadow-sm cursor-pointer"
            >
              <ActiveBrandIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="text-xs font-extrabold">{language === "bn" ? activeBrandCat.bn : activeBrandCat.en}</span>
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-400">
              {language === "bn" ? "ব্র্যান্ড বাছুন" : "Choose brand"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["all", ...brandButtons, ...(!brandCounts || (brandCounts["__other"] || 0) > 0 ? ["__other"] : [])].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setSelectedBrand(selectedBrand === b ? "all" : b)}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-extrabold transition-all duration-150 cursor-pointer ${
                  selectedBrand === b
                    ? "bg-amber-500 border-amber-500 text-slate-950 shadow-sm"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400/50"
                }`}
              >
                {b === "all" ? (language === "bn" ? "সব" : "All") : (b === "__other" ? (language === "bn" ? "অন্যান্য" : "Others") : b) + (brandCounts && brandCounts[b] ? " (" + brandCounts[b] + ")" : "")}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={`grid grid-cols-5 gap-x-1 gap-y-2 mb-2 animate-[slide-down_0.2s_ease-out] ${activeBrandCat ? "hidden" : ""}`}>
                {[...mainQuickCategories, heavyQuickCategory].map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { item.onClick(); try { logAnalyticsEvent("select_category", { category: item.id }); } catch (_) {} }}
                      className="flex flex-col items-center gap-1.5 w-full cursor-pointer active:scale-95 transition"
                    >
                      <span className={`w-11 h-11 rounded-full flex items-center justify-center ${item.active ? "bg-amber-500 text-slate-950 shadow-md" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                        <ItemIcon className="w-5 h-5" />
                      </span>
                      <span className={`text-[11px] font-bold leading-tight text-center break-words ${item.active ? "text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400"}`}>{language === "bn" ? item.bn : item.en}</span>
                    </button>
                  );
                })}

                {AFFILIATE_SHOPS.map((shop) => (
                  <a
                    key={shop.id}
                    href={shop.url}
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    onClick={(e) => { e.preventDefault(); try { logAnalyticsEvent("affiliate_click", { shop: shop.id }); } catch (_) {} setIsShopOpen(true); }}
                    className="flex flex-col items-center gap-1.5 w-full cursor-pointer active:scale-95 transition"
                  >
                    <span className="w-11 h-11 rounded-full flex items-center justify-center bg-orange-100 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400">
                      <ShoppingBag className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-bold leading-tight text-center break-words text-slate-600 dark:text-slate-400">{language === "bn" ? shop.bn : shop.en}</span>
                  </a>
                ))}

                <button
                  type="button"
                  onClick={() => setIsVideoFeedOpen(true)}
                  className="flex flex-col items-center gap-1.5 w-full cursor-pointer active:scale-95 transition"
                >
                  <span className="w-11 h-11 rounded-full flex items-center justify-center bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400">
                    <Play className="w-5 h-5 fill-current" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight text-center break-words text-slate-600 dark:text-slate-400">{language === "bn" ? "গাড়ির ভিডিও দেখুন" : "Watch Videos"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsServicesOpen(true)}
                  className="flex flex-col items-center gap-1.5 w-full cursor-pointer active:scale-95 transition"
                >
                  <span className="w-11 h-11 rounded-full flex items-center justify-center bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <Gift className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight text-center break-words text-slate-600 dark:text-slate-400">{language === "bn" ? "সার্ভিস" : "Services"}</span>
                </button>
                <button type="button" onClick={() => setIsSoldOpen(true)} className="flex flex-col items-center gap-1.5 w-full cursor-pointer active:scale-95 transition">
                  <span className="w-11 h-11 rounded-full flex items-center justify-center bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400"><Check className="w-5 h-5" /></span>
                  <span className="text-[11px] font-bold leading-tight text-center break-words text-slate-600 dark:text-slate-400">{language === "bn" ? "বিক্রিত" : "Sold"}</span>
                </button>
              </div>

                {showFilters && (
                  <div className="bg-slate-50 dark:bg-slate-900 border border-slate-150 dark:border-slate-800 rounded-2xl p-3.5 mb-4 space-y-3.5 shadow-xs animate-fade-in text-slate-850 dark:text-slate-200">
                    <div className="flex items-center justify-between pb-1">
                      <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider block">{language === "bn" ? "সাজান:" : "Sort:"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-550 font-extrabold uppercase tracking-wider block mb-2">⚙️ {language === "bn" ? "সাজানোর নিয়ম:" : "Sort By:"}</span>
                      <div className="flex overflow-x-auto whitespace-nowrap no-scrollbar gap-1.5 -mx-1 px-1">
                        {[
                          { id: "latest", bnName: "সর্বশেষ (নতুন)", enName: "Newest" },
                          { id: "priceAsc", bnName: "দাম: কম-বেশি", enName: "Price: Low-High" },
                          { id: "priceDesc", bnName: "দাম: বেশি-কম", enName: "Price: High-Low" },
                          { id: "popularity", bnName: "জনপ্রিয়তা", enName: "Popularity" }
                        ].map((option) => (
                          <button
                            key={option.id}
                            onClick={() => setSortBy(option.id)}
                            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold transition-all duration-200 cursor-pointer ${
                              sortBy === option.id
                                ? "bg-amber-500 text-slate-950 shadow-xs scale-[0.98]"
                                : "bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-750 text-slate-650 dark:text-slate-300 hover:bg-slate-5/50 dark:hover:bg-slate-700"
                            }`}
                          >
                            {language === "bn" ? option.bnName : option.enName}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <PromotedSlider
                  listings={spotlightAds}
                  language={language}
                  onViewListing={viewListing}
                  onOpenLottery={() => setIsLotteryOpen(true)}
                  onGoToAdsPage={() => {
                    if (!user) { setIsAuthOpen(true); return; }
                    setActiveTab("my-dashboard");
                    setDashboardSubTab("ads");
                  }}
                />

        <PlayStoreStrip language={language} />
        <PlayStorePopup language={language} />

                {/* 🔧 (2026-10-01) আসল, আলাদা "শুধু বুস্ট পোস্ট" গ্রিড -- আগে এই
                    জায়গায় যেই "Premium Sponsored Spotlights" হেডার দেখানো হতো,
                    সেটা আসলে নিচের সাধারণ মূল গ্রিডেরই (ads + organic মিশানো)
                    একটা ভুল লেবেল ছিল, তাই বুস্ট-ছাড়া পোস্টও "স্পনসর্ড" হেডারের
                    নিচে দেখাত আর কোনো "বিজ্ঞাপন" ব্যাজ থাকত না। এখন এটা সত্যিকারের
                    একটা পৃথক গ্রিড -- শুধু spotlightAds (সর্বোচ্চ MAX_SPOTLIGHT_ADS,
                    impression-count অনুযায়ী ন্যায্যভাবে ঘোরানো) দেখায়, উপরের
                    স্লাইডারের মতোই, সবসময় উপরে, মূল ফিডের আগে। নিচের মূল গ্রিড
                    থেকে এই একই পোস্টগুলো বাদ দেওয়া হয় (displayListings), যাতে
                    ডুপ্লিকেট না দেখায়। */}
                {spotlightAds.length > 0 && (
                  <div className="mb-5">
                    <div className="mb-2.5 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 bg-amber-500 rounded-full animate-ping"></span>
                      <h3 className="text-sm font-extrabold font-sans text-amber-600 dark:text-amber-400 uppercase tracking-widest">{activeTranslations.adsTitle}</h3>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-4">
                      {spotlightGridItems.map((listing) => (
                        <ListingCard
                          key={`spotlight-${listing.id}`}
                          listing={listing}
                          language={language}
                          isAdmin={isUserAdmin}
                          onViewDetails={viewListing}
                          onPromoteClick={(item) => { if (!user) { setIsAuthOpen(true); } else { setPromotingListing(item); } }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {showNotificationPrompt && (
                  <div className="mb-6 bg-gradient-to-r from-blue-600/10 to-orange-505/10 border border-orange-500/20 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 animate-fade-in shadow-sm">
                    <div className="flex items-start gap-3">
                      <div className="p-2.5 bg-orange-505 text-white rounded-xl shadow-md shrink-0 flex items-center justify-center">
                        <Bell className="w-5 h-5 animate-bounce" />
                      </div>
                      <div>
                        <h3 className="font-bold text-xs sm:text-sm text-slate-800 dark:text-white flex items-center gap-1.5 leading-snug">
                          {language === "bn" ? "নতুন ডিল ও পার্টসের নোটিফিকেশন পান!" : "Never Miss Car Parts Deals!"}
                          <span className="text-[9px] bg-sky-500 text-white font-black uppercase tracking-wider px-1.5 py-0.5 rounded">FCM</span>
                        </h3>
                        <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl leading-relaxed">
                          {language === "bn" ? "নতুন কোনো গাড়ির পার্টস লিস্টিং হলে বা গ্রাহক হোয়াটসঅ্যাপ/কল করতে চাইলে সাথে সাথে পুশ নোটিফিকেশন এ অ্যালার্ট বা মেসেজ পান।" : "Enable push alerts to get immediate updates whenever auto parts match your compatibility or are listed."}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <button type="button" onClick={() => setShowNotificationPrompt(false)} className="text-[10px] sm:text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 px-3 py-2 rounded-lg transition cursor-pointer">
                        {language === "bn" ? "পরে করুন" : "Later"}
                      </button>
                      <button type="button" onClick={handleRequestNotificationPermission} className="text-[10px] sm:text-xs font-extrabold bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-slate-950 py-2.5 px-4 rounded-xl shadow-md shadow-orange-500/15 transition duration-200 cursor-pointer">
                        {language === "bn" ? "চালু করুন" : "Enable"}
                      </button>
                    </div>
                  </div>
                )}

                {listings.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl p-12 text-center border border-slate-200 dark:border-slate-800 my-8 shadow-sm flex flex-col items-center justify-center">
                    <div className="w-16 h-16 bg-amber-500/10 text-amber-500 rounded-full flex items-center justify-center mb-4 animate-bounce">
                      <ShoppingBag className="w-8 h-8" />
                    </div>
                    <h4 className="text-xl font-black text-slate-850 dark:text-white font-sans tracking-tight">{language === "bn" ? "এখনো কোনো পণ্য নেই" : "No products yet"}</h4>
                    <p className="text-slate-500 dark:text-slate-400 text-sm mt-2 max-w-md mx-auto leading-relaxed font-semibold">
                      {language === "bn" ? "দুঃখিত, এই মুহূর্তে কোনো সক্রিয় পার্টস বা গাড়ি পোস্ট করা হয়নি। নতুন পণ্য পোস্ট করা হলে তা সরাসরি এখানে দেখতে পাবেন।" : "Sorry, there are no active parts or vehicles listed at the moment. Once items are posted, they will appear here."}
                    </p>
                    <button type="button" onClick={() => setActiveTab("sell")} className="mt-6 px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl transition shadow-md shadow-amber-500/15 cursor-pointer flex items-center gap-2">
                      <Plus className="w-4 h-4" />
                      <span>{language === "bn" ? "পার্টস বিক্রি করুন" : "Sell Part"}</span>
                    </button>
                  </div>
                ) : filteredListings.length === 0 && searchQuery.trim().length === 0 && (loadingMoreListings || hasMoreListings) ? (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 my-8 flex flex-col items-center justify-center">
                    <Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-3" />
                    <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">{language === "bn" ? "খোঁজা হচ্ছে..." : "Searching..."}</h4>
                  </div>
                ) : filteredListings.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 my-8">
                    <div className="w-12 h-12 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3">
                      <Search className="w-6 h-6" />
                    </div>
                    <h4 className="text-lg font-bold text-slate-805 dark:text-slate-100">{language === "bn" ? "কোন লিস্টিং পাওয়া যায়নি!" : "No Spare Parts Matches"}</h4>
                    <p className="text-slate-500 dark:text-slate-400 text-xs mt-1 max-w-sm mx-auto leading-relaxed">
                      {language === "bn" ? "অনুগ্রহ করে বানান পরিবর্তন করে ট্রাই করুন অথবা জেলা ফিল্টার পরিবর্তন করুন।" : "Try tweaking your keyword queries or removing location district constraints."}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-4">
  {feedListings.map((listing, index) => (<Fragment key={listing.id}>
    <ListingCard
      key={listing.id}
      listing={listing}
      language={language}
      isAdmin={isUserAdmin}
      priority={index === 0}
      onViewDetails={viewListing}
      onPromoteClick={(item) => { if (!user) { setIsAuthOpen(true); } else { setPromotingListing(item); } }}
    /></Fragment>
  ))}
</div>
)}
               
                {hasMoreListings && (
                  <div className="flex justify-center mt-8 mb-4">
                    <button
                      onClick={handleLoadMoreListings}
                      disabled={loadingMoreListings}
                      className="px-6 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-750 active:scale-98 text-slate-800 dark:text-slate-200 font-bold rounded-xl text-xs transition flex items-center gap-2 cursor-pointer shadow-sm border border-slate-200/50 dark:border-slate-800"
                    >
                      {loadingMoreListings ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                          <span>{language === "bn" ? "লোড হচ্ছে..." : "Loading..."}</span>
                        </>
                      ) : (
                        <span>{language === "bn" ? "আরো দেখুন" : "Load More"}</span>
                      )}
                    </button>
                  </div>
                )}

{isInboxOpen && <NotificationsInbox language={language} listings={[...adListings, ...listings.filter((l) => !adListings.some((a) => a.id === l.id))]} notifOff={notifOff} onEnable={() => { if (!isNativeDevice()) setIsInboxOpen(false); openNotifSettings(); }} onClose={() => setIsInboxOpen(false)} onSelect={viewListing} onSell={() => setActiveTab("sell")} />}
{isShopOpen && <ShopMarket language={language} isAdmin={isUserAdmin} fallbackUrl={AFFILIATE_SHOPS[0].url} currentUser={user} onClose={() => setIsShopOpen(false)} onViewListing={(l) => viewListing(l)} onLoginPrompt={() => setIsAuthOpen(true)} />}
{isServicesOpen && <ServicesPage language={language} user={user} listings={[...adListings, ...listings.filter((l) => !adListings.some((a) => a.id === l.id))]} onLogin={() => { setIsServicesOpen(false); setIsAuthOpen(true); }} onClose={() => setIsServicesOpen(false)} />}
{isSoldOpen && <SoldListingsPage language={language} onClose={() => setIsSoldOpen(false)} onSelect={(l) => { setIsSoldOpen(false); viewListing(l); }} />}
{isSearchOpen && <SearchPage language={language} listings={[...adListings, ...listings.filter((l) => !adListings.some((a) => a.id === l.id))]} searchHistory={searchHistory} onSaveHistory={appendSearchHistory} onClose={() => setIsSearchOpen(false)} onSelect={(l) => { viewListing(l); }} />}
{isVideoFeedOpen && <VideoFeed onPosted={() => setVideoRefresh((n) => n + 1)} onStartChat={onStartChat} isAdmin={isUserAdmin} language={language} videos={feedVideos} currentUser={user} onLoginPrompt={() => setIsAuthOpen(true)} onClose={() => setIsVideoFeedOpen(false)} onSelect={(l) => { setIsVideoFeedOpen(false); viewListing(l); }} />}
                {isNotifModalOpen && isNativeDevice() && (
                  <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center" onClick={() => setIsNotifModalOpen(false)}>
                    <div className="absolute inset-0 bg-black/50 animate-fade-in"></div>
                    <div
                      className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] animate-slide-down"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                          <Bell className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-black text-slate-850 dark:text-white leading-snug">
                            {nativePerm === "granted"
                              ? (language === "bn" ? "নোটিফিকেশন চালু আছে ✅" : "Notifications are on ✅")
                              : nativePerm === "denied"
                              ? (language === "bn" ? "নোটিফিকেশন বন্ধ আছে" : "Notifications are off")
                              : (language === "bn" ? "পছন্দের গাড়ি এলেই সবার আগে জানুন 🔔" : "Be first to know when your car arrives 🔔")}
                          </h3>
                          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-semibold leading-relaxed">
                            {nativePerm === "granted"
                              ? (language === "bn" ? "আপনার পছন্দের গাড়ির নতুন পোস্ট এলে সাথে সাথে জানানো হবে।" : "You'll be alerted as soon as a car you like is posted.")
                              : nativePerm === "denied"
                              ? (language === "bn" ? "ফোনের সেটিংস > অ্যাপস > Gari Bazar > নোটিফিকেশন থেকে চালু করুন। চালু করলে পছন্দের গাড়ির নতুন পোস্টের খবর পাবেন।" : "Turn them on from Phone Settings > Apps > Gari Bazar > Notifications to get alerts for new cars you like.")
                              : (language === "bn" ? "আপনি যেমন গাড়ি খুঁজছেন, তেমন গাড়ি পোস্ট হলেই সাথে সাথে জানাব, অন্য কেউ নিয়ে নেওয়ার আগেই। বিক্রেতার মেসেজ বা উত্তরও মিস হবে না। চাইলে যখন খুশি ফোনের সেটিংস থেকে বন্ধ করতে পারবেন।" : "We'll tell you right away when a car like the ones you're looking at is posted, before anyone else grabs it. You won't miss a seller's reply either, and you can turn it off anytime in your phone settings.")}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 flex gap-2">
                        {nativePerm === "default" || nativePerm === "checking" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setIsNotifModalOpen(false)}
                              className="px-4 py-3 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {language === "bn" ? "পরে" : "Later"}
                            </button>
                            <button
                              type="button"
                              onClick={handleEnableNotif}
                              disabled={notifBusy}
                              className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                            >
                              {notifBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}
                              <span>{language === "bn" ? "চালু করুন" : "Turn on"}</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setIsNotifModalOpen(false)}
                            className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm cursor-pointer"
                          >
                            {language === "bn" ? "ঠিক আছে" : "OK"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {isCityPickerOpen && (
                  <div className="fixed inset-0 z-[60] flex items-end justify-center" onClick={() => setIsCityPickerOpen(false)}>
                    <div className="absolute inset-0 bg-black/40 animate-fade-in"></div>
                    <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl shadow-2xl max-h-[80vh] flex flex-col animate-slide-down" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-center pt-2.5">
                        <div className="w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700"></div>
                      </div>
                      <div className="flex items-center justify-between px-5 pt-3 pb-2">
                        <h3 className="text-lg font-black text-slate-850 dark:text-white">{language === "bn" ? "শহর নির্বাচন করুন" : "Select city"}</h3>
                        <button onClick={() => setIsCityPickerOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer">
                          <X className="w-5 h-5" />
                        </button>
                      </div>
                      <div className="px-5 pb-3">
                        <div className="relative">
                          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
                            <Search className="w-4 h-4" />
                          </span>
                          <input
                            type="text"
                            autoFocus
                            value={citySearchQuery}
                            onChange={(e) => setCitySearchQuery(e.target.value)}
                            placeholder={language === "bn" ? "খুঁজুন" : "Search"}
                            className="w-full pl-10 pr-3 py-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 text-slate-900 dark:text-white font-semibold"
                          />
                        </div>
                      </div>
                      <div className="overflow-y-auto px-5 pb-6 flex-1">
                        {citySearchQuery.trim().length === 0 && (
                          <button
                            onClick={() => chooseCity("all")}
                            className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-bold mb-3 transition ${
                              selectedCity === "all" ? "bg-amber-500 text-slate-950" : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-750"
                            }`}
                          >
                            <span>{language === "bn" ? "সব শহর" : "All Cities"}</span>
                            {selectedCity === "all" && <Check className="w-4 h-4" />}
                          </button>
                        )}

                        {filteredPopularCities.length > 0 && (
                          <>
                            <p className="text-xs font-extrabold text-slate-400 uppercase tracking-wider mb-2 mt-1">{language === "bn" ? "জনপ্রিয় শহর" : "Popular Cities"}</p>
                            <div className="divide-y divide-slate-100 dark:divide-slate-800 mb-4">
                              {filteredPopularCities.map((city) => (
                                <button key={city} onClick={() => chooseCity(city)} className="w-full flex items-center justify-between py-3 text-left text-sm font-semibold text-slate-800 dark:text-slate-100">
                                  <span>{city}</span>
                                  {selectedCity === city && <Check className="w-4 h-4 text-amber-500" />}
                                </button>
                              ))}
                            </div>
                          </>
                        )}

                        {filteredOtherCities.length > 0 && (
                          <>
                            <p className="text-xs font-extrabold text-slate-400 uppercase tracking-wider mb-2">{language === "bn" ? "অন্যান্য শহর" : "Other Cities"}</p>
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {filteredOtherCities.map((city) => (
                                <button key={city} onClick={() => chooseCity(city)} className="w-full flex items-center justify-between py-3 text-left text-sm font-semibold text-slate-800 dark:text-slate-100">
                                  <span>{city}</span>
                                  {selectedCity === city && <Check className="w-4 h-4 text-amber-500" />}
                                </button>
                              ))}
                            </div>
                          </>
                        )}

                        {filteredPopularCities.length === 0 && filteredOtherCities.length === 0 && (
                          <p className="text-center text-sm text-slate-400 py-8">{language === "bn" ? "কোনো শহর পাওয়া যায়নি" : "No cities found"}</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

              </div>
  );
}
