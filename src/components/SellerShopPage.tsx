import React, { useState, useEffect } from "react";
import { PartListing, SupportedLanguage } from "../types";
import { X, MapPin, Phone, MessageSquare, ShoppingBag, Search, Sparkles, Loader2, Star } from "lucide-react";
import { supabase } from "../supabase";
import { fetchMyListings } from "../utils/listingsApi";
import { ListingCard } from "./ListingCard";

interface SellerShopPageProps {
  sellerId: string;
  fallbackSellerName?: string;
  fallbackSellerPhoto?: string;
  fallbackLocation?: string;
  fallbackContact?: string;
  language: SupportedLanguage;
  currentUser: any;
  onClose: () => void;
  onViewListingDetails: (listing: PartListing) => void;
  onInitiateSellerChat?: (listing: PartListing) => void;
  onLoginPrompt?: () => void;
}

export function SellerShopPage({
  sellerId,
  fallbackSellerName = "Gari Bazar Seller",
  fallbackSellerPhoto = "",
  fallbackLocation = "",
  fallbackContact = "",
  language,
  currentUser,
  onClose,
  onViewListingDetails,
  onInitiateSellerChat,
  onLoginPrompt
}: SellerShopPageProps) {
  const [sellerProfile, setSellerProfile] = useState<any>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [sellerListings, setSellerListings] = useState<PartListing[]>([]);
  const [listingsLoading, setListingsLoading] = useState(true);
  
  // Reviews and ratings -- removed

  // Search inside shop
  const [searchQuery, setSearchQuery] = useState("");
  const [trust, setTrust] = useState<{ points: number; stars: number; verified: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    setTrust(null);
    if (!sellerId || sellerId === "unregistered" || sellerId === "demo-seller") return;
    supabase.rpc("seller_trust", { p_seller: sellerId }).then(({ data }: any) => {
      const r = Array.isArray(data) ? data[0] : data;
      if (alive && r) setTrust({ points: r.points || 0, stars: r.stars || 0, verified: !!r.verified });
    }, () => {});
    return () => { alive = false; };
  }, [sellerId]);

  // Fetch Seller Profile from Supabase's public_profiles view
  useEffect(() => {
    let active = true;
    const fetchSellerData = async () => {
      setProfileLoading(true);
      if (sellerId === "demo-seller") {
        setSellerProfile({
          displayName: language === "bn" ? "আল-আমিন অটো পার্টস (Al-Amin Auto Parts)" : "Al-Amin Auto Parts",
          profilePicture: "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?w=150&auto=format&fit=crop&q=80",
          city: language === "bn" ? "ঢাকা" : "Dhaka",
          phoneNumber: "01711223344"
        });
        setProfileLoading(false);
        return;
      }
      if (!sellerId || sellerId === "unregistered") {
        setProfileLoading(false);
        return;
      }
      try {
        // 🔧 (2026-09-26) Removed the Firestore fallback that used to sit
        // here -- public_profiles is a live VIEW on top of the `users`
        // table (verified: same row count, always in sync, never lags
        // behind), so every current and future user already has a
        // matching row here. Deliberately no phone/email in this view --
        // contact numbers stay behind the separate gated reveal flow
        // (sellerContact below already falls back to fallbackContact,
        // which the caller supplies from that flow).
        const { data: row, error } = await supabase
          .from("public_profiles")
          .select("name, profile_picture, city")
          .eq("uid", sellerId)
          .maybeSingle();

        if (active && row) {
          setSellerProfile({ displayName: row.name, profilePicture: row.profile_picture, city: row.city });
        } else if (error) {
          console.warn("Failed to fetch seller profile:", error.message);
        }
      } catch (err) {
        console.warn("Failed to fetch seller profile:", err);
      } finally {
        if (active) setProfileLoading(false);
      }
    };

    fetchSellerData();
    return () => {
      active = false;
    };
  }, [sellerId, language]);

  // Fetch Seller Listings
  useEffect(() => {
    let active = true;
    const fetchSellerListings = async () => {
      setListingsLoading(true);
      if (sellerId === "demo-seller") {
        const mockList: PartListing[] = [
          {
            id: "local-demo-1",
            title: language === "bn" ? "টয়োটা করোল্লা ইঞ্জিন এয়ার ফিল্টার (জেনুইন)" : "Toyota Corolla Engine Air Filter (Genuine)",
            category: "Filters",
            subCategory: "Air Filter",
            price: 1250,
            image: "https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=400&auto=format&fit=crop&q=80",
            location: language === "bn" ? "ঢাকা" : "Dhaka",
            description: language === "bn" ? "টয়োটা করোল্লা মডেলের জন্য শতভাগ আসল জাপানি এয়ার ফিল্টার।" : "100% genuine Japanese air filter for Toyota Corolla models.",
            model: "Toyota Corolla",
            contactNumber: "01711223344",
            sellerId: "demo-seller",
            sellerName: language === "bn" ? "আল-আমিন অটো পার্টস" : "Al-Amin Auto Parts",
            isSold: false,
            isAd: false,
            adTier: "none",
            views: 45,
            clicks: 12,
            createdAt: new Date().toISOString()
          },
          {
            id: "local-demo-2",
            title: language === "bn" ? "ব্রেম্বো হাই পারফরম্যান্স ব্রেক প্যাড (জোড়া)" : "Brembo High Performance Brake Pads (Pair)",
            category: "Brakes & Suspension",
            subCategory: "Brake Pads",
            price: 4800,
            image: "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?w=400&auto=format&fit=crop&q=80",
            location: language === "bn" ? "চট্টগ্রাম" : "Chittagong",
            description: language === "bn" ? "সেরা ব্রেকিং গ্রিপ এবং দীর্ঘস্থায়ী সুরক্ষার জন্য আসল ব্রেম্বো ব্রেক প্যাড।" : "Original Brembo brake pads for ultimate braking grip and long-lasting safety.",
            model: "All Sedans",
            contactNumber: "01711223344",
            sellerId: "demo-seller",
            sellerName: language === "bn" ? "আল-আমিন অটো পার্টস" : "Al-Amin Auto Parts",
            isSold: false,
            isAd: false,
            adTier: "none",
            views: 120,
            clicks: 22,
            createdAt: new Date(Date.now() - 86400000).toISOString()
          },
          {
            id: "local-demo-3",
            title: language === "bn" ? "হোন্ডা সিভিক এলইডি হেডলাইট অ্যাসেম্বলি" : "Honda Civic LED Headlight Assembly (Pair)",
            category: "Body & Lighting",
            subCategory: "Headlight",
            price: 15000,
            image: "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?w=400&auto=format&fit=crop&q=80",
            location: language === "bn" ? "ঢাকা" : "Dhaka",
            description: language === "bn" ? "হোন্ডা সিভিক রিকন্ডিশন্ড হেডলাইট, একদম চমৎকার কন্ডিশন।" : "Honda Civic reconditioned LED headlamps, superb pristine condition.",
            model: "Honda Civic 2018-2020",
            contactNumber: "01711223344",
            sellerId: "demo-seller",
            sellerName: language === "bn" ? "আল-আমিন অটো পার্টস" : "Al-Amin Auto Parts",
            isSold: false,
            isAd: false,
            adTier: "none",
            views: 89,
            clicks: 19,
            createdAt: new Date(Date.now() - 172800000).toISOString()
          }
        ];
        setSellerListings(mockList);
        setListingsLoading(false);
        return;
      }
      try {
        // 🔧 (2026-09-26) Was a Firestore query (collection(db, "listings"),
        // where("sellerId", "==", sellerId)) -- listings have lived in
        // Supabase since the migration, so this always came back empty for
        // any seller who posted since then (their shop page showed zero
        // listings even though their posts were live on the homepage,
        // which already reads Supabase). Reuses fetchMyListings(), the same
        // function App.tsx's Dashboard/My Shop already use for this exact
        // purpose.
        const list = await fetchMyListings(sellerId, 30);
        if (active) {
          setSellerListings(list);
        }
      } catch (err) {
        console.warn("Failed to fetch seller listings:", err);
      } finally {
        if (active) setListingsLoading(false);
      }
    };

    fetchSellerListings();
    return () => {
      active = false;
    };
  }, [sellerId, language]);

  // Compute stats
  const activeListings = sellerListings.filter(item => !item.isSold);
  const totalListingsCount = sellerListings.length;

  // Search filter
  const filteredListings = activeListings.filter(item => {
    if (!searchQuery.trim()) return true;
    const queryLower = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(queryLower) ||
      (item.model && item.model.toLowerCase().includes(queryLower)) ||
      (item.category && item.category.toLowerCase().includes(queryLower)) ||
      (item.description && item.description.toLowerCase().includes(queryLower))
    );
  });

  const sellerName = sellerProfile?.displayName || fallbackSellerName;
  const sellerPhoto = sellerProfile?.profilePicture || sellerProfile?.photoURL || fallbackSellerPhoto || `https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80`;
  const sellerLocation = sellerProfile?.city || fallbackLocation;
  const sellerContact = sellerProfile?.phoneNumber || fallbackContact;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex justify-center items-center z-50 p-2 sm:p-4 overflow-y-auto">
      <div 
        id="seller-shop-modal-container"
        className="bg-white dark:bg-slate-900 w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-150 dark:border-slate-800 flex flex-col max-h-[92vh] overflow-hidden animate-fade-in"
      >
        {/* Header bar */}
        <div className="px-6 py-4 border-b border-slate-150 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2 text-slate-800 dark:text-white">
            <ShoppingBag className="w-5 h-5 text-amber-500" />
            <h3 className="font-extrabold text-sm sm:text-base tracking-tight font-sans">
              {language === "bn" ? `${sellerName}-এর দোকান` : `${sellerName}'s Shop`}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-650 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-6 flex-1">
          {/* Seller Profile Card */}
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-850 p-5 rounded-2xl flex flex-col sm:flex-row items-center sm:items-start justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
              <img 
                src={sellerPhoto} 
                alt={sellerName}
                className="w-16 h-16 rounded-full object-cover border-2 border-amber-500 shadow-md shadow-amber-500/10"
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = `https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80`;
                }}
              />
              <div className="space-y-1">
                <h4 className="text-xl font-black text-slate-850 dark:text-white tracking-tight flex items-center gap-2 justify-center sm:justify-start">
                  {sellerName}
                  {trust && trust.verified && (
              <span className="text-xs font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-2.5 py-1 rounded-full flex items-center gap-1 shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
                {trust.stars >= 6 ? (language === "bn" ? "ট্রাস্টেড ভেরিফাইড" : "Trusted Verified") : (language === "bn" ? "ভেরিফাইড" : "Verified")}
              </span>
            )}
          </h4>
          {trust && (
            <div className="flex items-center gap-1 justify-center sm:justify-start" title={String(trust.points) + " points"}>
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Star key={i} className={"w-5 h-5 " + (i <= trust.stars ? "text-amber-400 fill-amber-400" : "text-slate-400/40")} />
              ))}
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 ml-1">{trust.points} {language === "bn" ? "পয়েন্ট" : "pts"}</span>
            </div>
          )}
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                  {sellerLocation && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {sellerLocation}
                  </span>
                )}
              {!sellerLocation && sellerId !== "unregistered" && (
                <span className="flex items-center gap-1 text-slate-400">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  {language === "bn" ? "ঠিকানা দেওয়া নেই" : "No address provided"}
                </span>
              )}
                </div>
              </div>
            </div>

            {/* Shop Metrics Dashboard */}
            <div className="flex gap-4 sm:border-l border-slate-200 dark:border-slate-800 sm:pl-6 w-full sm:w-auto justify-around sm:justify-end">
              <div className="text-center sm:text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                  {language === "bn" ? "মোট বিজ্ঞাপন" : "Total Listings"}
                </span>
                <span className="text-2xl font-black text-slate-800 dark:text-white">
                  {totalListingsCount}
                </span>
              </div>
              <div className="text-center sm:text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                  {language === "bn" ? "সক্রিয় স্টক" : "Active Stock"}
                </span>
                <span className="text-2xl font-black text-amber-500">
                  {activeListings.length}
                </span>
              </div>
            </div>
          </div>

          {/* Contact / Action Toolbar if it is another seller */}
          {currentUser?.uid !== sellerId && sellerId !== "unregistered" && sellerId !== "demo-seller" && (
            <div className="flex flex-wrap gap-3 items-center justify-center sm:justify-start">
              {sellerContact && (
<a
                href={`tel:${sellerContact}`}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs sm:text-sm rounded-xl transition flex items-center gap-2 cursor-pointer shadow-md shadow-amber-500/10"
              >
                <Phone className="w-4 h-4" />
                <span>{language === "bn" ? `কল করুন: ${sellerContact}` : `Call Seller: ${sellerContact}`}</span>
              </a>
)}
              {onInitiateSellerChat && (
                <button
                  onClick={() => onInitiateSellerChat(activeListings[0] || ({ id: "direct-" + sellerId, sellerId, sellerName, title: language === "bn" ? "সরাসরি চ্যাট" : "Direct chat", price: 0, image: "", images: [] } as any))}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-extrabold text-xs sm:text-sm rounded-xl transition flex items-center gap-2 border border-slate-700 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-amber-500" />
                  <span>{language === "bn" ? "মেসেজ পাঠান" : "Chat with Seller"}</span>
                </button>
              )}
            </div>
          )}

          {/* Active Listings Grid & Search */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-850 pb-3">
              <h4 className="text-base font-black text-slate-850 dark:text-white tracking-tight flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-amber-500" />
                {language === "bn" ? "চলতি স্টক এবং পার্টস" : "Active Car Spares & Parts"}
              </h4>

              {/* Inside Shop Search */}
              <div className="relative w-full sm:w-64">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                </span>
                <input
                  type="text"
                  placeholder={language === "bn" ? "এই দোকানে খুঁজুন..." : "Search inside shop..."}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-1.5 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-white rounded-xl border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-amber-500 font-medium"
                />
              </div>
            </div>

            {listingsLoading ? (
              <div className="flex justify-center items-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="text-center py-12 bg-slate-50 dark:bg-slate-955 rounded-2xl border border-slate-150 dark:border-slate-850 text-slate-500">
                <p className="text-sm font-semibold">
                  {language === "bn" 
                    ? "কোন সক্রিয় পার্টস বা বিজ্ঞাপন পাওয়া যায়নি!" 
                    : "No active listing found in this shop matching your search."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {filteredListings.map((listing) => (
                  <ListingCard
                    key={listing.id}
                    listing={listing}
                    language={language}
                    onViewDetails={() => onViewListingDetails(listing)}
                    onPromoteClick={() => {}}
                  />
                ))}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
