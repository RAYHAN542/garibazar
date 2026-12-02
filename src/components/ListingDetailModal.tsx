import LinkVideo from "./LinkVideo";
import { parseVideoLink } from "../utils/videoLink";
import React, { useState, useEffect } from "react";
import { nativeFetch } from "../utils/nativeFetch";
import { canShare, shareLink } from "../utils/shareLink";
import { PartListing, SupportedLanguage } from "../types";
import { X, MapPin, Sparkles, Play, Flag, ShieldAlert, CheckCircle2, ChevronLeft, ChevronRight, Loader2, ShoppingBag, MessageSquare, Share2, Trash2 } from "lucide-react";
import { logAnalyticsEvent } from "../utils/analytics";
import { supabase } from "../supabase";
import { trackListingClick } from "../utils/counters";
import { trackInterest } from "../utils/feedRanker";
import { addModelSearchFromListing } from "../utils/savedSearches";
import { getOptimizedImageUrl } from "../utils/cloudinary";
import { apiUrl } from "../utils/apiBase";
import { NativeAdSlot } from "./NativeAdSlot";
import { WebAdSlot } from "./WebAdSlot";
import { AD_PACKAGES } from "../translations";

// Boost-your-ad card on the listing page (owner only) is hidden. Set to true to show it again.
const SHOW_BOOST_CARD = false;

// নাম ফাঁকা বা সাধারণ ফলব্যাক ("User", "Seller", "বিক্রেতা") হলে ফেসবুকের মতো "বেনামী" দেখাবে।
const ANON_SELLER_NAMES = ["", "user", "seller", "বিক্রেতা", "ব্যবহারকারী", "বেনামী", "anonymous"];
const isAnonSeller = (name?: string | null) => ANON_SELLER_NAMES.includes((name || "").trim().toLowerCase());
const sellerLabel = (name: string | null | undefined, language: string) =>
  isAnonSeller(name) ? (language === "bn" ? "বেনামী" : "Anonymous") : (name as string);

// Masks all but the last 4 digits so the full number isn't visible in plain
// text to anonymous visitors or scrapers. The underlying tel: link still
// uses the real number, so calling still works without the digits being
// shown on screen until the viewer explicitly taps to reveal them.
const maskPhoneNumber = (num?: string): string => {
  if (!num) return "";
  const digits = num.trim();
  if (digits.length <= 4) return digits;
  return "•".repeat(digits.length - 4) + digits.slice(-4);
};

// 🚀 বুস্ট করতে যোগাযোগের WhatsApp নম্বর
const BOOST_WHATSAPP = "8801321450671";

import ListingComments from "./ListingComments";

interface ListingDetailModalProps {
  listing: PartListing;
  language: SupportedLanguage;
  currentUser: any;
  onClose: () => void;
  onPurchaseAdded?: () => void;
  onLoginPrompt?: () => void;
  onInitiateSellerChat?: (listing: PartListing) => void;
  onViewSellerShop?: (sellerId: string, fallbackName: string, fallbackPhoto?: string, fallbackLocation?: string, fallbackContact?: string) => void;
  isAdmin?: boolean;
  onDeleteListing?: (listingId: string) => Promise<void>;
}

export function ListingDetailModal({ listing, language, currentUser, onClose, onPurchaseAdded, onLoginPrompt, onInitiateSellerChat, onViewSellerShop, isAdmin = false, onDeleteListing }: ListingDetailModalProps) {
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  // 🔧 (2026-11-04) আগে "ভিডিও দেখুন" চাপলে আসল ভিডিও না চালিয়ে একটা নকল প্লেয়ার
  // (ভুয়া "0:14 / 2:30", "HDR 1080p") দেখাত, তাই বুস্ট করা ভিডিও লিস্টিংয়ে ভিডিও চলত
  // না। এখন listing-এর আসল video_url দিয়ে <video> চলে। কোনো পথে videoUrl না এলে
  // (যেমন অন্য mapper) প্লে চাপার সময় Supabase থেকে সরাসরি এনে নেওয়া হয়।
  const [videoSrc, setVideoSrc] = useState<string | undefined>(listing.videoUrl);
  const [videoMissing, setVideoMissing] = useState(false);
  const handlePlayVideo = async () => {
    setIsPlayingVideo(true);
    if (videoSrc) return;
    try {
      const { data } = await supabase.from("listings").select("video_url").eq("id", listing.id).maybeSingle();
      if (data?.video_url) setVideoSrc(data.video_url as string);
      else setVideoMissing(true);
    } catch {
      setVideoMissing(true);
    }
  };
  const [showPhoneNumber, setShowPhoneNumber] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  // ফোন নম্বর আর listing ডকে থাকে না (প্রাইভেসি ফিক্স) — দরকার হলে
  // listings/{id}/private/contact থেকে আলাদাভাবে fetch করা হয়, শুধু
  // owner/admin হলে বা ইউজার "Show number" চাপলে (সবসময় না, যাতে
  // অকারণে extra read না হয়)।
  const [fetchedContactNumber, setFetchedContactNumber] = useState<string | undefined>(listing.contactNumber);
  const [contactLoading, setContactLoading] = useState(false);
  
  const modalImages = listing.images && listing.images.length > 0 ? listing.images : [listing.image];

  // Track which images have already finished loading so we can show a spinner only while waiting
  const [loadedImageIndexes, setLoadedImageIndexes] = useState<Set<number>>(new Set());

  // Preload every image in the carousel in the background so arrow navigation is instant instead of waiting for each image to download.
  // Preload order starts from the currently active image, then expands outward to its neighbours first,
  // since those are the images the user is most likely to navigate to next.
  useEffect(() => {
    setLoadedImageIndexes(new Set());
    const order: number[] = [];
    for (let offset = 0; offset < modalImages.length; offset++) {
      const forward = (activeImageIndex + offset) % modalImages.length;
      if (!order.includes(forward)) order.push(forward);
      const backward = (activeImageIndex - offset + modalImages.length) % modalImages.length;
      if (!order.includes(backward)) order.push(backward);
    }
    order.forEach((idx) => {
      const src = modalImages[idx];
      if (!src) return;
      const preloadImg = new Image();
      preloadImg.onload = () => {
        setLoadedImageIndexes((prev) => {
          if (prev.has(idx)) return prev;
          const next = new Set(prev);
          next.add(idx);
          return next;
        });
      };
      preloadImg.src = getOptimizedImageUrl(src, 1000);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing.id]);
  
  // Favorites bookmark tracking
  const [isFavorite, setIsFavorite] = useState<boolean>(() => {
    try {
      const favs = localStorage.getItem("gari_bazar_favorites") || "[]";
      const parsed = JSON.parse(favs);
      return Array.isArray(parsed) && parsed.includes(listing.id);
    } catch {
      return false;
    }
  });

  // Toggle states
  const [isSold, setIsSold] = useState(listing.isSold || false);
  const [soldLoading, setSoldLoading] = useState(false);
  // 🗑️ মালিক ভুল পোস্ট নিজে ডিলিট করতে পারবে (আগে অনেকে ডিলিট না বুঝে 'বিক্রি হয়েছে' চাপত)
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [soldError, setSoldError] = useState<string | null>(null);

  // Content Flag/Report states
  const [hasReported, setHasReported] = useState<boolean>(() => {
    if (!currentUser) return false;
    return listing.reportedBy?.includes(currentUser.uid) || false;
  });
  const [showReportForm, setShowReportForm] = useState(false);
  const [selectedReason, setSelectedReason] = useState("spam");
  const [reportLoading, setReportLoading] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const [isAddingToDashboard, setIsAddingToDashboard] = useState(false);
  const [addToDashboardSuccess, setAddToDashboardSuccess] = useState(false);
  const [addToDashboardError, setAddToDashboardError] = useState<string | null>(null);

  // Share state (shows "Link Copied" feedback when Web Share API isn't available)
  const [shareCopied, setShareCopied] = useState(false);

  // 🚀 বুস্ট বক্স (শুধু নিজের পোস্টে): প্যাকেজ তালিকা + WhatsApp-এ যোগাযোগ
  const [showBoost, setShowBoost] = useState(false);
  const [boostPkgId, setBoostPkgId] = useState<string>(String(AD_PACKAGES[0]?.id ?? ""));
  const boostPkg = AD_PACKAGES.find((p) => String(p.id) === boostPkgId) || AD_PACKAGES[0];
  const boostWaText =
    (language === "bn" ? "আমি আমার বিজ্ঞাপন বুস্ট করতে চাই।" : "I want to boost my ad.") +
    "\n" + listing.title + "\nhttps://garibazar.shop/l/" + listing.id +
    (boostPkg ? "\n" + (language === "bn" ? boostPkg.nameBn : boostPkg.nameEn) + " - " + boostPkg.durationDays + (language === "bn" ? " দিন" : " days") + " - ৳" + boostPkg.price : "");
  const boostWaLink = "https://wa.me/" + BOOST_WHATSAPP + "?text=" + encodeURIComponent(boostWaText);

  const handleShareListing = async () => {
    // এই লিংকটা মানুষ কপি করে বাইরে (WhatsApp, Facebook ইত্যাদি) শেয়ার করে,
    // তাই window.location.origin ব্যবহার করা যাবে না -- Capacitor APK-তে
    // (local bundle মোডে) origin হয় "https://localhost", ওয়েব প্রিভিউ/স্টেজিং
    // ডোমেইনে origin হয় ভিন্ন কিছু। পাবলিক শেয়ার লিংক সবসময় আসল ডোমেইনই
    // হতে হবে, যেখান থেকেই শেয়ার করা হোক না কেন।
    const shareUrl = `https://garibazar.shop/l/${listing.id}`;
    const shareTitle = listing.title;
    const shareText = language === "bn"
      ? `গাড়ি বাজারে দেখুন: ${listing.title}`
      : `Check this out on Gari Bazar: ${listing.title}`;

    try {
      if (canShare()) {
        await shareLink({ title: shareTitle, text: shareText, url: shareUrl });
        return;
      }
    } catch (e) {
      // user cancelled share sheet or it failed silently — fall through to clipboard copy
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch (e) {
      console.error("Could not copy share link:", e);
    }
  };

  // Seller Trust/Reviews Rating Integration -- removed

  const handleAddToDashboard = async () => {
    if (!currentUser) {
      if (onLoginPrompt) {
        onLoginPrompt();
      }
      return;
    }

    setAddToDashboardError(null);
    setIsAddingToDashboard(true);

    // 🔧 (2026-09-26) আগে "Show number" আলাদাভাবে না চাপলে এখানেই থেমে
    // "নম্বর লোড হয়নি" error দেখাত -- অনেক visitor শুধু listing-টা সেভ
    // করতে চায়, নম্বর না দেখেই। এখন নম্বর fetch করা না থাকলে এখানেই
    // চুপচাপ fetch করে নেওয়া হচ্ছে (ব্যর্থ হলেও সেভ আটকাবে না, শুধু
    // sellerContact ফাঁকা থাকবে)।
    let contactNumberForSave = fetchedContactNumber;
    if (!contactNumberForSave) {
      try {
        const fetched = await fetchContactNumberViaApi();
        if (fetched) {
          contactNumberForSave = fetched;
          setFetchedContactNumber(fetched);
        }
      } catch (err) {
        console.error("Could not fetch contact number before saving:", err);
      }
    }

    const newPurchaseDoc = {
      title: listing.title,
      image: (listing.images && listing.images[0]) || "https://images.unsplash.com/photo-1506015391300-4802dc74de2e?w=500&auto=format&fit=crop&q=80",
      price: Number(listing.price),
      sellerName: listing.sellerName || "Seller",
      sellerContact: contactNumberForSave || "",
      buyerId: currentUser.uid,
      status: language === "bn" ? "অর্ডার পেন্ডিং" : "Pending Delivery",
      createdAt: new Date().toISOString(),
      listingId: listing.id,
      sellerId: listing.sellerId || null
    };

    const tempId = "local_" + Date.now();

    // 1. Immediately save to local storage for instant reactive sync
    try {
      const stored = localStorage.getItem("gari_bazar_local_purchases") || "[]";
      let localPurchases = JSON.parse(stored);
      if (!Array.isArray(localPurchases)) localPurchases = [];

      const updatedLocal = [{ id: tempId, ...newPurchaseDoc }, ...localPurchases];
      localStorage.setItem("gari_bazar_local_purchases", JSON.stringify(updatedLocal));

      // Dispatch storage event so App.tsx synced listener gets triggered instantly
      window.dispatchEvent(new Event("storage"));
    } catch (e) {
      console.error("Local storage purchase save fail:", e);
    }

    // 2. Submit to Supabase - the real source of truth. If it fails, roll
    // back the optimistic local entry and tell the user honestly instead of
    // showing a fake success.
    // 🔧 (2026-09-25) Migrated from a Firestore addDoc() to Supabase's
    // `purchases` table (buyer_id + jsonb data column), matching the read
    // side in App.tsx -- both were previously reading/writing Firestore
    // consistently with each other, this just brings the whole feature onto
    // the same database as the rest of the migrated app.
    // 🔧 (2026-09-26) Removed the artificial 8-second Promise.race timeout
    // that used to sit here. On slower mobile connections (this app has
    // repeatedly seen 3-4s+ round trips), that race often fired BEFORE the
    // real Supabase request finished, showing a false "couldn't save"
    // error even though the row was actually about to be written
    // successfully a moment later. Now this just awaits the real request
    // and only reports failure if it genuinely rejects.
    try {
      const { error } = await supabase
        .from("purchases")
        .insert({ buyer_id: currentUser.uid, data: newPurchaseDoc });
      if (error) throw error;

      setAddToDashboardSuccess(true);
      try { addModelSearchFromListing(listing); } catch (_) {}
      trackInterest(listing, 3);
      if (onPurchaseAdded) {
        onPurchaseAdded();
      }
      setTimeout(() => {
        setAddToDashboardSuccess(false);
      }, 3500);
    } catch (err) {
      console.error("Failed to save purchase:", err);
      // Roll back the optimistic local entry - it never actually saved.
      try {
        const stored = localStorage.getItem("gari_bazar_local_purchases") || "[]";
        let localPurchases = JSON.parse(stored);
        if (Array.isArray(localPurchases)) {
          localPurchases = localPurchases.filter((p: any) => p.id !== tempId);
          localStorage.setItem("gari_bazar_local_purchases", JSON.stringify(localPurchases));
          window.dispatchEvent(new Event("storage"));
        }
      } catch (_) {}
      setAddToDashboardError(
        language === "bn"
          ? "সংরক্ষণ করা যায়নি, আবার চেষ্টা করুন।"
          : "Couldn't save - please try again."
      );
    } finally {
      setIsAddingToDashboard(false);
    }
  };

  // ownership শুধু sellerId দিয়ে চেক করা হয় — phone number দিয়ে চেক করলে
  // দুইজনের contact নম্বর মিলে গেলে বা placeholder নম্বর ব্যবহার হলে ভুলভাবে
  // "owner" ধরে ফেলার (false positive) ঝুঁকি থাকে।
  const isOwner = !!currentUser?.uid && listing.sellerId === currentUser.uid;

  // 🔧 (2026-09-23) নম্বর আনার জন্য এখন একটাই path: সবসময় /api/get-seller-contact
  // সার্ভার API কল হয় (আগে owner/admin-দের জন্য ব্রাউজার থেকে সরাসরি
  // supabase.rpc("get_listing_contact_number", ...) কল হতো)। কারণ:
  // direct client-side RPC PostgREST-কে ঠিকভাবে JWT পাঠানোর উপর নির্ভর করে,
  // আর এই hybrid Firebase→Supabase লগইন সিস্টেমে সেই client session
  // মাঝেমধ্যেই ফাঁকা/অসিঙ্ক থেকে যাচ্ছিল -- ফলে admin অ্যাকাউন্ট দিয়ে
  // দেখলেও নম্বর "—" দেখাত, যদিও ডাটাবেজে নম্বর ঠিকই ছিল। সার্ভার API নিজে
  // token verify করে (verifyJwt.ts দিয়ে, Supabase অথবা লিগ্যাসি Firebase
  // দুটোই), তাই client-side session state-এর উপর নির্ভর করে না।
  //
  // এই একই কারণে "Mark as Sold" আর report-listing-ও সরাসরি Supabase client
  // write না করে সার্ভার API (/api/account-actions) দিয়ে যায় -- Google/
  // Facebook দিয়ে লগইন করা ইউজারদের এখনো কোনো Supabase session নেই (Auth
  // migration এখনো বাকি), তাই client-side supabase.from(...).update() তাদের
  // জন্য RLS-এ আটকে যেত।
  const getAuthToken = async (): Promise<string | null> => {
    const { data: sessionData } = await supabase.auth.getSession();
    const supaToken = sessionData?.session?.access_token;
    if (supaToken) return supaToken;
    return null;
  };

  const fetchContactNumberViaApi = async (): Promise<string | null> => {
    // Login is optional now: without a session the server limits by IP.
    const idToken = (await getAuthToken()) || "";
    const resp = await nativeFetch(apiUrl("/api/get-seller-contact"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ listingId: listing.id }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "নম্বর আনা যায়নি");
    return (data.contactNumber as string) || null;
  };

  // owner/admin হলে নম্বর সাথে সাথেই fetch করা হয় (তাদের যেভাবেই হোক দেখার
  // অধিকার আছে); সাধারণ দর্শকের জন্য শুধু "Show number" চাপলে fetch হবে
  // (নিচের showPhoneNumber-এর useEffect-এ)।
  useEffect(() => {
    if (fetchedContactNumber) return; // ইতিমধ্যে আছে (props থেকে বা আগেই fetch হয়েছে)
    if (!currentUser?.uid) return;
    if (!isOwner && !isAdmin) return;
    let active = true;
    setContactLoading(true);
    (async () => {
      try {
        const number = await fetchContactNumberViaApi();
        if (active && number) setFetchedContactNumber(number);
      } catch (err) {
        console.error("Failed to fetch contact number:", err);
      } finally {
        if (active) setContactLoading(false);
      }
    })();
    return () => { active = false; };
  }, [listing.id, isOwner, isAdmin, currentUser?.uid, fetchedContactNumber]);

  // "Show number" চাপার পর fetch — লগইন করা থাকলেই কাজ করবে।
  useEffect(() => {
    if (!showPhoneNumber || fetchedContactNumber) return;
    let active = true;
    setContactLoading(true);
    (async () => {
      try {
        const number = await fetchContactNumberViaApi();
        if (active && number) setFetchedContactNumber(number);
      } catch (err) {
        console.error("Failed to fetch contact number:", err);
      } finally {
        if (active) setContactLoading(false);
      }
    })();
    return () => { active = false; };
  }, [showPhoneNumber, listing.id, currentUser?.uid, fetchedContactNumber, onLoginPrompt]);

  const toggleFavorite = () => {
    try {
      const favsStr = localStorage.getItem("gari_bazar_favorites") || "[]";
      let favs = JSON.parse(favsStr);
      if (!Array.isArray(favs)) favs = [];
      
      let nextFav;
      if (favs.includes(listing.id)) {
        nextFav = favs.filter((id: string) => id !== listing.id);
        setIsFavorite(false);
      } else {
        nextFav = [...favs, listing.id];
        setIsFavorite(true);
        trackInterest(listing, 3);
      }
      localStorage.setItem("gari_bazar_favorites", JSON.stringify(nextFav));
      window.dispatchEvent(new Event("storage"));
    } catch (e) {
      console.error("Error toggling favorite", e);
    }
  };

  // 🔧 (2026-09-26) Was a direct client-side Firestore updateDoc() --
  // listings have lived in Supabase since the migration, so this silently
  // did nothing for any listing created since then (the Firestore doc it
  // targeted never existed; caught below, never surfaced). Now goes
  // through /api/account-actions (action: toggle_sold), which also
  // verifies ownership server-side and works for Google/Facebook-logged-in
  // sellers who don't have a Supabase session (see the getAuthToken comment
  // above for why a direct client write can't be used here).
  const handleDeletePost = async () => {
    if (!isOwner || !onDeleteListing) return;
    const ok = window.confirm(
      language === "bn"
        ? "এই পোস্টটি স্থায়ীভাবে মুছে ফেলবেন? এটা আর ফেরত আনা যাবে না।"
        : "Delete this post permanently? This can't be undone."
    );
    if (!ok) return;
    setDeleteLoading(true);
    try {
      await onDeleteListing(listing.id);
    } catch {
      // ব্যর্থ হলে App.tsx আগেই alert দেখিয়েছে; মোডাল খোলা থাকবে
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleToggleSold = async () => {
    if (!isOwner) return;
    setSoldLoading(true);
    setSoldError(null);
    const newSoldStatus = !isSold;
    try {
      const idToken = await getAuthToken();
      if (!idToken) throw new Error("লগইন সেশন পাওয়া যায়নি");

      const resp = await nativeFetch(apiUrl("/api/account-actions"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: "toggle_sold", listingId: listing.id, isSold: newSoldStatus }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "স্ট্যাটাস পরিবর্তন করা যায়নি।");

      setIsSold(newSoldStatus);

      // Sync offline listings cache
      const localListingsStr = localStorage.getItem("gari_bazar_local_listings") || "[]";
      try {
        const localListings = JSON.parse(localListingsStr);
        if (Array.isArray(localListings)) {
          const updated = localListings.map((item: any) => 
            item.id === listing.id ? { ...item, isSold: newSoldStatus } : item
          );
          localStorage.setItem("gari_bazar_local_listings", JSON.stringify(updated));
        }
      } catch {}
      
      window.dispatchEvent(new Event("storage"));
    } catch (err: any) {
      console.error("Could not update sold status:", err);
      setSoldError(
        err?.message ||
          (language === "bn" ? "স্ট্যাটাস পরিবর্তন করা যায়নি। আবার চেষ্টা করুন।" : "Couldn't update status. Please try again.")
      );
    } finally {
      setSoldLoading(false);
    }
  };

  // 🔧 (2026-09-25) আগে এখানে সরাসরি Firestore-এ getDoc/updateDoc হতো
  // (listings/{id}.reportCount/reportedBy)। migration-এর পর নতুন listing
  // Firestore-এ থাকেই না, তাই docSnap.exists() সবসময় false হতো আর বাটনটা
  // চাপলে কিছুই হতো না (কোনো error ছাড়াই, চুপচাপ ব্যর্থ)। এখন
  // /api/account-actions (action: report_listing) দিয়ে যায় -- report_count/
  // reported_by কলাম RLS trigger-এ admin-only protected, তাই সরাসরি
  // ক্লায়েন্ট থেকে লেখাও যেত না; সার্ভার service role দিয়ে এটা করে।
  const handleReportListing = async () => {
    if (!currentUser) {
      onLoginPrompt?.();
      return;
    }
    if (hasReported) return;
    setReportLoading(true);
    setReportError(null);
    try {
      const idToken = await getAuthToken();
      if (!idToken) throw new Error("লগইন সেশন পাওয়া যায়নি");

      const resp = await nativeFetch(apiUrl("/api/account-actions"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: "report_listing", listingId: listing.id, reason: selectedReason }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "রিপোর্ট সাবমিট করা যায়নি।");

      setHasReported(true);
      setReportSuccess(true);

      // Instantly hide the flagged document locally
      const hiddenStr = localStorage.getItem("gari_bazar_hidden_listings") || "[]";
      try {
        const hidden = JSON.parse(hiddenStr);
        if (Array.isArray(hidden) && !hidden.includes(listing.id)) {
          localStorage.setItem("gari_bazar_hidden_listings", JSON.stringify([...hidden, listing.id]));
        }
      } catch {}

      window.dispatchEvent(new Event("storage"));
    } catch (err: any) {
      console.error("Report listing incident failure: ", err);
      setReportError(
        err?.message ||
          (language === "bn" ? "রিপোর্ট সাবমিট করা যায়নি। আবার চেষ্টা করুন।" : "Couldn't submit report. Please try again.")
      );
    } finally {
      setReportLoading(false);
    }
  };

  const handleContactClick = async () => {
    // Log contact seller click event in Analytics
    logAnalyticsEvent("contact_seller_click", {
      listingId: listing.id,
      title: listing.title,
      sellerName: listing.sellerName,
      contactNumber: fetchedContactNumber
    });

    // 🔧 Was: a direct client-side updateDoc() writing `clicks` and
    // `dailyStats.{today}.clicks` straight to the listing document. That's
    // now rejected by firestore.rules (those fields are admin/server-only,
    // see api/track-event.ts's comment) -- this was silently failing every
    // time (caught below, never surfaced), so click counts and the seller's
    // analytics graph have been stuck. trackListingClick() goes through
    // Supabase directly now, which is the only path that's actually allowed
    // to write these fields.
    try {
      await trackListingClick(listing.id);
    } catch (err) {
      console.warn("Could not increment click counter:", err);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex justify-center items-start sm:items-center p-0 sm:p-4 z-[65] overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 w-full min-h-screen sm:min-h-fit sm:max-w-2xl shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 relative overflow-hidden sm:rounded-2xl sm:my-8">
        
        {/* Colorful status highlight for ads */}
        {listing.isAd && (
          <div className="bg-gradient-to-r from-amber-500 to-orange-500 py-1.5 px-4 text-xs font-bold text-slate-950 flex items-center gap-1.5 justify-center">
            <Sparkles className="w-3.5 h-3.5 fill-slate-950" />
            {language === "bn" 
              ? "বিজ্ঞাপিত বা প্রিমিয়াম বুস্টেড প্রডাক্ট" 
              : "Promoted Special Spotlight Listing"}
          </div>
        )}

        {/* 🔧 (2026-09-30) Swapped the plain 320x50 AdsterraBanner for the
            Native Banner format -- a larger, in-feed-styled ad (matches the
            Bikroy-style ad the user pointed to), shown right above the
            image gallery same as before. */}

        <button
          id="detail-close-btn"
          onClick={onClose}
          className="absolute top-4 right-4 bg-slate-950/40 text-white hover:bg-slate-950/60 p-2 rounded-full cursor-pointer z-10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Native ad: ছবির আগে (Bikroy-র মতো)। শুধু Android অ্যাপে; ওয়েবে কিছুই না।
            pt-14 = উপরে ফাঁকা জায়গা, যাতে ক্লোজ (X) বাটন বিজ্ঞাপনের নিচে চাপা না পড়ে। */}
        <div className="px-9 pt-14 empty:hidden">
          <NativeAdSlot slotId={`detail-ad-${listing.id}`} />
          <WebAdSlot />
        </div>

        <div className="flex flex-col">
          {/* Top Image or Video player */}
          <div className="relative w-full h-72 sm:h-96 bg-slate-950 flex items-center justify-center overflow-hidden">
            {isPlayingVideo ? (
              <div className="relative w-full h-full bg-black flex flex-col justify-center items-center">
                {videoSrc && parseVideoLink(videoSrc) ? (
                  <LinkVideo link={parseVideoLink(videoSrc)!} poster={listing.image || undefined} />
                ) : videoSrc ? (
                  <video
                    key={videoSrc}
                    src={videoSrc}
                    controls
                    autoPlay
                    playsInline
                    preload="auto"
                    poster={modalImages[0] ? getOptimizedImageUrl(modalImages[0], 1000) : undefined}
                    className="w-full h-full object-contain bg-black"
                  />
                ) : videoMissing ? (
                  <p className="text-slate-300 text-sm font-semibold px-6 text-center">
                    {language === "bn" ? "ভিডিওটি লোড করা যায়নি।" : "Could not load the video."}
                  </p>
                ) : (
                  <Loader2 className="w-7 h-7 text-white animate-spin" />
                )}

                <button
                  onClick={() => setIsPlayingVideo(false)}
                  className="absolute top-3 left-3 bg-black/60 text-amber-400 font-bold text-xs px-3 py-1.5 rounded-lg hover:underline"
                >
                  {language === "bn" ? "ছবি দেখুন" : "Back to Photo"}
                </button>
              </div>
            ) : (
              <>
                <img
                  src={getOptimizedImageUrl(modalImages[activeImageIndex], 1000)}
                  alt={listing.title}
                  className="w-full h-full object-contain transition-all duration-300"
                  referrerPolicy="no-referrer"
                  loading="eager"
                  onLoad={() => {
                    setLoadedImageIndexes((prev) => {
                      if (prev.has(activeImageIndex)) return prev;
                      const next = new Set(prev);
                      next.add(activeImageIndex);
                      return next;
                    });
                  }}
                />
                {!loadedImageIndexes.has(activeImageIndex) && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/30">
                    <Loader2 className="w-7 h-7 text-white animate-spin" />
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/85 to-transparent pointer-events-none"></div>
                
                {/* Image Navigator Overlay */}
                {modalImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveImageIndex((prev) => (prev === 0 ? modalImages.length - 1 : prev - 1))}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2 bg-slate-900/60 text-white hover:bg-slate-900/80 rounded-full transition cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveImageIndex((prev) => (prev === modalImages.length - 1 ? 0 : prev + 1))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-slate-900/60 text-white hover:bg-slate-900/80 rounded-full transition cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>

                    {/* Miniature Dots Indicator */}
                    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
                      {modalImages.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveImageIndex(idx)}
                          className={`h-1.5 rounded-full transition-all duration-300 ${
                            idx === activeImageIndex ? "w-5 bg-amber-500" : "w-1.5 bg-slate-400 opacity-60"
                          }`}
                        />
                      ))}
                    </div>
                  </>
                )}

                {listing.hasVideo && (
                  /* Floating Action Button inside photo to play video walkthrough */
                  <button
                    onClick={handlePlayVideo}
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-amber-500 hover:bg-amber-600 text-slate-950 px-5 py-3 rounded-full font-bold text-xs flex items-center gap-2 transition-all shadow-xl shadow-amber-500/20 active:scale-95 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-slate-950" />
                    {language === "bn" ? "পার্টস ভিডিও দেখুন" : "Play Parts Video"}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Content Details */}
          <div className="p-6 space-y-6">
            
            {/* Sold alert banner */}
            {isSold && (
              <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3">
                <ShieldAlert className="w-5 h-5 text-red-500 shrink-0 animate-bounce" />
                <div>
                  <h4 className="text-xs font-black text-red-500 uppercase tracking-tight">
                    {language === "bn" ? "এই প্রোডাক্টটি বিক্রি হয়ে গেছে" : "This Spare Part is Sold"}
                  </h4>
                  <p className="text-[10px] text-slate-500 font-semibold leading-normal mt-0.5">
                    {language === "bn" ? "বিক্রেতা এই প্রোডাক্টটি বিক্রয় সম্পন্ন হিসেবে চিহ্নিত করেছেন। কোনো নতুন কল করার প্রয়োজন নেই।" : "The seller has marked this post as SOLD. Please do not call this number."}
                  </p>
                </div>
              </div>
            )}

            {/* 🚀 বুস্ট বক্স: শুধু নিজের, অবিক্রিত, এখনো বুস্ট-না-করা পোস্টে */}
            {SHOW_BOOST_CARD && isOwner && !isSold && !listing.isAd && AD_PACKAGES.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-gradient-to-r from-amber-500/15 to-orange-500/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowBoost((v) => !v)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-black text-slate-900 dark:text-white leading-snug">
                      {language === "bn" ? "🚀 আরও মানুষের কাছে পোস্ট পৌঁছাতে চাইলে বিজ্ঞাপন বুস্ট করুন" : "🚀 Want your post to reach more people? Boost your ad"}
                    </p>
                    <p className="mt-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                      {language === "bn" ? "কত টাকায় কয়দিন — দেখতে ট্যাপ করুন" : "Tap to see price and days"}
                    </p>
                  </div>
                  <ChevronRight className={`w-5 h-5 text-amber-600 shrink-0 transition-transform ${showBoost ? "rotate-90" : ""}`} />
                </button>
                {showBoost && (
                  <div className="px-4 pb-4 space-y-2">
                    {AD_PACKAGES.map((pkg) => {
                      const sel = String(pkg.id) === boostPkgId;
                      return (
                        <button
                          key={String(pkg.id)}
                          type="button"
                          onClick={() => setBoostPkgId(String(pkg.id))}
                          className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-left cursor-pointer ${
                            sel ? "border-amber-500 bg-amber-500/10" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          }`}
                        >
                          <div>
                            <p className="text-xs font-black text-slate-800 dark:text-slate-100">{language === "bn" ? pkg.nameBn : pkg.nameEn}</p>
                            <p className="text-[11px] font-bold text-slate-500">{language === "bn" ? pkg.durationDays + " দিন" : pkg.durationDays + " days"}</p>
                          </div>
                          <span className="text-sm font-black text-amber-600 dark:text-amber-400 font-mono">৳{Number(pkg.price).toLocaleString("en-IN")}</span>
                        </button>
                      );
                    })}
                    <a
                      href={boostWaLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3 px-5 rounded-xl font-black text-xs flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white cursor-pointer"
                    >
                      <span>{language === "bn" ? "WhatsApp-এ বুস্ট করতে যোগাযোগ করুন" : "Contact us on WhatsApp to boost"}</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* 1. Dam (Price) */}
            <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider block">
                  {language === "bn" ? "দাম (মূল্য)" : "Price (Dam)"}
                </span>
                {/* দাম ০ বা ফাঁকা হলে "৳0" না দেখিয়ে "আলোচনা সাপেক্ষ" দেখানো হয় */}
                {Number(listing.price) > 0 ? (
                  <span className={`text-2xl font-black font-mono tracking-tight ${isSold ? 'line-through text-slate-450' : 'text-amber-500'}`}>
                    ৳{Number(listing.price).toLocaleString("en-IN")}
                  </span>
                ) : (
                  <span className={`text-xl font-black tracking-tight ${isSold ? 'line-through text-slate-450' : 'text-amber-500'}`}>
                    {language === "bn" ? "আলোচনা সাপেক্ষ" : "Negotiable"}
                  </span>
                )}
              </div>
              {Number(listing.price) > 0 && (
                <div className="text-right">
                  <span className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-455 font-extrabold px-2.5 py-1 rounded">
                    {language === "bn" ? "ফিক্সড দাম" : "Fixed Price"}
                  </span>
                </div>
              )}
            </div>

            {/* 2. Part name / Model */}
            <div>
              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                
                {(listing.id.startsWith("local-") || listing.id.startsWith("temp-") || listing.id.startsWith("part-") || (listing as any).isDemo === true) && (
                  <span className="bg-amber-500/10 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400 text-[10px] px-2 py-0.5 rounded-md font-extrabold uppercase tracking-tight border border-amber-500/20 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                    {language === "bn" ? "ডেমো বিজ্ঞাপন" : "Demo Listing"}
                  </span>
                )}
                <span className="text-xs text-slate-500 flex items-center gap-1 font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-red-500" />
                  {listing.location}
                </span>
              </div>

              <h3 id="detail-part-title" className="text-2xl font-black text-slate-900 dark:text-white font-sans tracking-tight">
                {listing.title}
              </h3>

              </div>

            {/* 3. Seller number / Seller information */}
            <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-850 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {isAdmin ? (
                <div 
                  className={`flex items-center gap-3 ${onViewSellerShop ? "cursor-pointer hover:opacity-85 active:scale-98 transition-all group/seller" : ""}`}
                  onClick={() => {
                    if (onViewSellerShop) {
                      onViewSellerShop(
                        listing.sellerId || "unregistered",
                        listing.sellerName,
                        (listing as any).sellerPhoto || "",
                        listing.location || "Dhaka",
                        fetchedContactNumber || ""
                      );
                    }
                  }}
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 text-slate-955 font-black text-lg flex items-center justify-center uppercase shadow-md shadow-amber-500/10 group-hover/seller:rotate-6 transition-transform">
                    {isAnonSeller(listing.sellerName) ? "👤" : (listing.sellerName?.charAt(0)?.toUpperCase() || "S")}
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">
                      {language === "bn" ? "বিক্রেতার নাম (দোকান দেখুন 🛒)" : "Seller Name (View Shop 🛒)"}
                    </span>
                    <p className="font-extrabold text-slate-850 dark:text-white text-base group-hover/seller:text-amber-500 transition-colors">
                      {sellerLabel(listing.sellerName, language)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 text-slate-955 font-black text-lg flex items-center justify-center uppercase shadow-md shadow-amber-500/10">
                    {isAnonSeller(listing.sellerName) ? "👤" : (listing.sellerName?.charAt(0)?.toUpperCase() || "S")}
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">
                      {language === "bn" ? "বিক্রেতা" : "Seller"}
                    </span>
                    <p className="font-extrabold text-slate-850 dark:text-white text-base">
                      {sellerLabel(listing.sellerName, language)}
                    </p>
                  </div>
                </div>
              )}

              <div className="border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 pt-3 sm:pt-0 sm:pl-4 flex-1">
                <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">
                  {language === "bn" ? "বিক্রেতার মোবাইল নাম্বার" : "Seller Mobile Number"}
                </span>
                {isSold ? (
                  <span className="font-sans font-bold text-sm text-slate-450 block mt-1">
                    {language === "bn" ? "প্রোডাক্ট বিক্রিত (নাম্বার অবরুদ্ধ)" : "Sold out (Number hidden)"}
                  </span>
                ) : (
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    <a 
                      id="detail-contact-tele"
                      href={`tel:${fetchedContactNumber || ""}`} 
                      onClick={(e) => {
                        // number not shown yet: reveal it instead of dialing an empty number (not a call click)
                        if (!fetchedContactNumber) { e.preventDefault(); setShowPhoneNumber(true); return; }
                        handleContactClick();
                      }}
                      className="font-mono font-black text-lg text-amber-500 hover:text-amber-600 hover:underline block cursor-pointer"
                    >
                      📞 {contactLoading ? "..." : (isOwner || isAdmin || showPhoneNumber) ? (fetchedContactNumber || "—") : maskPhoneNumber(fetchedContactNumber)}
                    </a>
                    {!isOwner && !isAdmin && !showPhoneNumber && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setShowPhoneNumber(true);
                        }}
                        className="text-xs font-bold text-amber-600 dark:text-amber-450 underline underline-offset-2"
                      >
                        {language === "bn" ? "নাম্বার দেখুন" : "Show number"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            
        {!isOwner && !isSold && (
          <div className="flex gap-2 mt-3">
            <button
              type="button"
              onClick={() => { (document.getElementById("detail-contact-tele") as HTMLAnchorElement | null)?.click(); }}
              className="flex-[1.3] h-12 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-base flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>📞</span>{language === "bn" ? "কল করুন" : "Call"}
            </button>
            {onInitiateSellerChat && (
              <button
                type="button"
                onClick={() => onInitiateSellerChat(listing)}
                className="flex-1 h-12 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-black text-base flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>💬</span>{language === "bn" ? "চ্যাট" : "Chat"}
              </button>
            )}
          </div>
        )}

        {String(listing.model || "").trim() !== "" && String(listing.model).trim().toLowerCase() !== String(listing.title || "").trim().toLowerCase() && (
          <div className="mt-3 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-850 rounded-xl">
                <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block mb-0.5">
                  {language === "bn" ? "মডেল ও ফিটিং স্পেসিফিকেশন" : "Model & Fitability Spec"}
                </span>
                <p className="text-base font-bold text-slate-800 dark:text-slate-100 font-sans">
                  {listing.model}
                </p>
              </div>
        )}

              {/* Spares description details block */}
              <div className="mt-3">
                <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block mb-1">
                  {language === "bn" ? "প্রোডাক্টের বিবরণ" : "Parts Detail Description"}
                </span>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-sans bg-slate-50/55 dark:bg-slate-955/30 p-3.5 rounded-xl border border-slate-100 dark:border-slate-850">
                  {listing.description || (language === "bn" ? "কোনো টেকনিকাল বিবরণ দেওয়া হয়নি।" : "No technical description provided.")}
                </p>
              </div>

              {/* Seller Trust ratings segment removed */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-850">
          <ListingComments listingId={String(listing.id)} sellerId={listing.sellerId} currentUser={currentUser} isAdmin={isAdmin} language={language} onLoginPrompt={onLoginPrompt} />
        </div>
            {/* Owner-only: Mark as Sold toggle */}
            {isOwner && (
              <div className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-850 rounded-xl">
                <div>
                  <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    {language === "bn" ? "এই প্রোডাক্টটি কি বিক্রি হয়ে গেছে?" : "Mark this listing as sold?"}
                  </p>
                  {soldError && <p className="text-[11px] font-bold text-red-500 mt-0.5">{soldError}</p>}
                </div>
                <button
                  type="button"
                  onClick={handleToggleSold}
                  disabled={soldLoading}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shrink-0 ${
                    isSold
                      ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                      : "bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400"
                  }`}
                >
                  {soldLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isSold ? (
                    language === "bn" ? "অবিক্রিত করুন" : "Mark as Available"
                  ) : (
                    language === "bn" ? "বিক্রিত হিসেবে চিহ্নিত করুন" : "Mark as Sold"
                  )}
                </button>
              </div>
            )}

            {/* Owner-only: Delete post (ভুল পোস্ট হলে বিক্রিত না করে ডিলিট) */}
            {isOwner && onDeleteListing && (
              <div className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-850 rounded-xl">
                <div>
                  <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    {language === "bn" ? "ভুল পোস্ট হয়েছে বা আর রাখতে চান না?" : "Posted by mistake or no longer needed?"}
                  </p>
                  <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                    {language === "bn" ? "বিক্রি হলে উপরের বাটন, ভুল হলে ডিলিট করুন" : "Sold? Use the button above. Mistake? Delete it."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDeletePost}
                  disabled={deleteLoading}
                  className="px-4 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shrink-0 bg-red-500 text-white disabled:opacity-60"
                >
                  {deleteLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      {language === "bn" ? "পোস্ট ডিলিট করুন" : "Delete post"}
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Quick Actions (Add to Dashboard, Report) */}
            <div className="pt-2 border-t border-slate-150 dark:border-slate-800/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              {!isOwner && (
              <div className="flex-1">
                {addToDashboardSuccess ? (
                  <div className="w-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-450 py-3 px-5 rounded-xl font-bold text-xs text-center flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 animate-pulse" />
                    <span>
                      {language === "bn" ? "ড্যাশবোর্ডের 'সংরক্ষিত' ট্যাবে যুক্ত হয়েছে!" : "Saved to your Dashboard's 'Saved' tab!"}
                    </span>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleAddToDashboard}
                      disabled={isAddingToDashboard}
                      className="w-full py-3 px-5 rounded-xl font-bold text-xs transition-all duration-250 flex items-center justify-center gap-2 cursor-pointer shadow-md bg-amber-500 hover:bg-amber-600 text-slate-950 active:scale-95 disabled:opacity-50"
                    >
                      {isAddingToDashboard ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ShoppingBag className="w-4 h-4" />
                      )}
                      <span>
                        {language === "bn" ? "ড্যাশবোর্ডে সংরক্ষণ করুন" : "Save to Dashboard"}
                      </span>
                    </button>
                    {addToDashboardError && (
                      <p className="mt-1.5 text-[11px] font-bold text-red-500 text-center">
                        {addToDashboardError}
                      </p>
                    )}
                  </>
                )}
              </div>
              )}

              {!isOwner && (
                <div className="flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (onInitiateSellerChat) {
                        onInitiateSellerChat(listing);
                      }
                    }}
                    className="w-full py-3 px-5 rounded-xl font-bold text-xs transition-all duration-250 flex items-center justify-center gap-2 cursor-pointer border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/30 text-slate-800 dark:text-slate-100 bg-slate-100/5"
                  >
                    <MessageSquare className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {language === "bn" ? "ইন-অ্যাপ চ্যাট করুন" : "Start In-App Chat"}
                    </span>
                  </button>
                </div>
              )}

              {/* Share Option */}
              <button
                type="button"
                onClick={handleShareListing}
                className={`px-4 py-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                  shareCopied
                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-500"
                    : "bg-white border-slate-200 text-slate-505 hover:bg-slate-50 hover:text-amber-600 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-850 dark:hover:text-amber-400"
                }`}
              >
                {shareCopied ? <CheckCircle2 className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                <span>
                  {shareCopied
                    ? (language === "bn" ? "লিংক কপি হয়েছে!" : "Link Copied!")
                    : (language === "bn" ? "শেয়ার করুন" : "Share")
                  }
                </span>
              </button>

              {/* Report Option */}
              {!isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    const willOpen = !showReportForm;
                    setShowReportForm(willOpen);
                    if (willOpen) {
                      window.setTimeout(() => {
                        document.getElementById("report-form-box")?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }, 120);
                    }
                  }}
                  disabled={hasReported}
                  className={`px-4 py-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                    hasReported
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-500 cursor-not-allowed"
                      : "bg-white border-slate-200 text-slate-505 hover:bg-slate-50 hover:text-red-500 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-850 dark:hover:text-red-400"
                  }`}
                >
                  <Flag className="w-4 h-4" />
                  <span>
                    {hasReported 
                      ? (language === "bn" ? "অভিযোগ নথিভুক্ত" : "Report Registered") 
                      : (language === "bn" ? "বিজ্ঞাপনে আপত্তি জানান" : "Report Ad")
                    }
                  </span>
                </button>
              )}
            </div>

            {/* Report selection form */}
            {showReportForm && !hasReported && (
              <div id="report-form-box" className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 shadow-md">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                    {language === "bn" ? "রিপোর্ট বা অভিযোগের ধরণ নির্বাচন করুন:" : "Select report reason:"}
                  </span>
                  <button onClick={() => setShowReportForm(false)} className="text-slate-400 hover:text-slate-500">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-semibold">
                  <button 
                    type="button"
                    onClick={() => setSelectedReason("spam")}
                    className={`p-2 rounded-lg border text-left transition ${selectedReason === "spam" ? "border-amber-500 bg-amber-500/10 text-amber-500" : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-650"}`}
                  >
                    ⚠️ {language === "bn" ? "ভুয়া বা স্প্যাম পোস্ট" : "Fake Price / Spam"}
                  </button>
                  <button 
                    type="button"
                    onClick={() => setSelectedReason("abusive")}
                    className={`p-2 rounded-lg border text-left transition ${selectedReason === "abusive" ? "border-amber-500 bg-amber-500/10 text-amber-500" : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-650"}`}
                  >
                    🚫 {language === "bn" ? "অনুপযুক্ত বা গালিগালাজ" : "Abusive detail"}
                  </button>
                  <button 
                    type="button"
                    onClick={() => setSelectedReason("wrong_model")}
                    className={`p-2 rounded-lg border text-left transition ${selectedReason === "wrong_model" ? "border-amber-500 bg-amber-500/10 text-amber-500" : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-650"}`}
                  >
                    🚗 {language === "bn" ? "ভুল মডেল ফিটিং" : "Wrong car compatibility"}
                  </button>
                  <button 
                    type="button"
                    onClick={() => setSelectedReason("out_of_service")}
                    className={`p-2 rounded-lg border text-left transition ${selectedReason === "out_of_service" ? "border-amber-500 bg-amber-500/10 text-amber-500" : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-650"}`}
                  >
                    📞 {language === "bn" ? "মোবাইল বন্ধ / সংযোগহীন" : "Seller unreachable"}
                  </button>
                </div>
                {reportError && (
                  <p className="text-[11px] font-bold text-red-500">{reportError}</p>
                )}
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleReportListing}
                    disabled={reportLoading}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg transition"
                  >
                    {reportLoading ? (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin block mx-auto"></span>
                    ) : (
                      language === "bn" ? "অভিযোগ সাবমিট করুন" : "Submit Abuse Claim"
                    )}
                  </button>
                </div>
              </div>
            )}

            {reportSuccess && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 rounded-xl text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  {language === "bn" 
                    ? "অভিযোগটি সফলভাবে প্রশাসনের কাছে পাঠানো হয়েছে। ধন্যবাদ!" 
                    : "Abuse report registered successfully. Post will be moderated."}
                </span>
              </div>
            )}


          </div>
        </div>

      </div>
    </div>
  );
}
