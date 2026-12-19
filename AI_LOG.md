# AI কাজের লগ (তারিখ | AI | কী বদলালো | ফাইল)
2026-11-14 | claude | Tips কালো-সাদা ডিজাইন, Videos+Tips-এ ১ মিনিটে ১ ad, রিফ্রেশ বন্ধ, ৫০ ভিডিও | TipsFeed.tsx, useVideoInterstitial.ts, PullToRefresh.tsx, youtubeSearch.ts
2026-11-14 | claude | Tips ভিডিও লাইব্রেরি: আগে লাইব্রেরি থেকে দেখায়, YouTube ইউনিট কম খরচ, সীমা শেষে কাছাকাছি ভিডিও | youtubeSearch.ts
2026-11-14 | claude-chat | (পরে লেখা, ৯–১৩ নভেম্বরের কাজ, লগ-নিয়মের আগে) স্লাইডার ও চ্যাটে ৳০ ঠিক, মিশ্র ফিড (নতুন+পছন্দের+পুরনো), ভিডিও ফিডে মিশ্র সাজানো, ঘণ্টায় লাল দাগ ও নোটিফিকেশন চালুর পপআপ, লগইনহীন ডিভাইসের পুশ টোকেন ও পছন্দের গাড়ির অ্যালার্ট, নোটিফিকেশনে ছবি, ব্রডকাস্ট ফাঁক ৩০ মিনিট, সাইটম্যাপ ১০০০+ লিস্টিং (sitemap এখন share-listing-এর মোড) | src/utils/feedRanker.ts, src/utils/devicePush.ts, MarketplaceTab.tsx, VideoFeed.tsx, PromotedSlider.tsx, ChatView.tsx, api/send-push.ts, api/share-listing.ts, api/_lib/sitemap.ts, vercel.json, Supabase: device_push_tokens + register_device_push + notify_matching_devices ট্রিগার
2026-11-14 | claude-chat | push থেকে tag সরানো (নতুন বিজ্ঞাপন ও পছন্দের গাড়ি), যাতে আইকনে জমা নোটিফিকেশনের সংখ্যা বাড়ে | api/send-push.ts
2026-11-14 | claude | Tips ভিডিওর বিবরণ (description) বক্স: চাপলে youtube_details (১ ইউনিট), লাইব্রেরিতে জমে | youtubeSearch.ts, account-actions.ts, TipsFeed.tsx
2026-11-14 | claude-chat | পছন্দের গাড়ির অ্যালার্টে সীমা তোলা: মডেল মিললে কোনো সীমা নেই, শুধু ব্র্যান্ড+দাম মিললে দিনে ৩টা ও ২ ঘণ্টার ফাঁক (রাত ১২–সকাল ৮টা চুপ) | Supabase: matching_devices (আগের matching_device_ids বাদ), notify_matching_devices ট্রিগার ফাংশন (কোড ফাইল বদলায়নি)
2026-11-14 | claude | Badge push step 1: server data-only for v2 devices (pushCompat), JS marker v:2 | api/_lib/pushCompat.ts, api/send-push.ts, src/utils/gariBadge.ts, devicePush.ts, main.tsx
2026-11-14 | claude | Badge push step 2: native GariFcmService + GariBadgePlugin (ShortcutBadger), manifest, gradle | android/app/..., AI_LOG.md
2026-11-14 | claude | Chat tab red dot fix (unordered limit 50 missed unread), icon badge follows unread chat count | App.tsx, gariBadge.ts, GariBadgePlugin.java, GariFcmService.java
2026-11-15 | claude | Tips ভিডিওর নিচে পার্টস দেখুন বাটন (পার্টস ক্যাটাগরিতে খোঁজে) | TipsFeed.tsx, MarketplaceTab.tsx
2026-11-15 | claude | আরো দেখুন: নতুন পাতার পোস্ট নিচে যোগ হয়, দেখানো পোস্টের জায়গা বদলায় না | MarketplaceTab.tsx
2026-11-15 | claude | আরো দেখুন মিশ্র: ২০টার অর্ধেক ক্রম ধরে, অর্ধেক পুরনো অংশের এলোমেলো, ঘুরিয়ে মিশিয়ে নিচে যোগ (খরচ একই) | listingsApi.ts, App.tsx, MarketplaceTab.tsx
2026-11-15 | claude | আরো দেখুন ন্যায্য (shuffle bag): প্রথম পাতার পর সব পোস্ট একবার ঘুটিয়ে, দ্বিতীয়বার নয়, কোনোটা বাদ নয় | listingsApi.ts, App.tsx, MarketplaceTab.tsx
2026-11-15 | claude | ভিজিট: ৩০ মিনিটের বেশি পর অ্যাপ আবার খুললে নতুন ভিজিট গোনা হয় | App.tsx
2026-11-15 | claude | অ্যাডমিন ড্যাশবোর্ডে আলাদা ভিজিটর (distinct IP) লাইন; Supabase: get_unique_visitors() | AdminPanel.tsx
2026-11-15 | claude-chat | "নতুন বিজ্ঞাপন" ব্রডকাস্ট এখন লগইনহীন ডিভাইসেও (device_push_tokens): ডুপ্লিকেট টোকেন, পোস্টদাতা ও একই লিস্টিংয়ের পছন্দের-অ্যালার্ট-পাওয়া ডিভাইস বাদ; Supabase: device_push_tokens.last_alert_listing + notify_matching_devices আপডেট | api/send-push.ts
2026-11-15 | claude-chat | নোটিফিকেশন চালুর পপআপ এখন অ্যাপে ঢোকার ৪ সেকেন্ড পর (আগে প্রথম গাড়ি খোলার ৬ সেকেন্ড পর) | MarketplaceTab.tsx
2026-11-15 | claude | Update prompt: big centered card instead of thin top bar | PlayUpdatePrompt.tsx
2026-11-15 | claude | Play in-app rating sheet: own GariReview plugin (play:review 2.0.2), shows after 5th open + 30s, once per 45 days | GariReviewPlugin.java, gariReview.ts, MainActivity.java, build.gradle, main.tsx
2026-11-15 | claude | Privacy Policy-তে YouTube API Services-এর কথা (বাংলা + English) + আপডেটের তারিখ | PrivacyPolicyPage.tsx
2026-11-15 | claude | R8: removed blanket keep for firebase + gms (Play 'DEX obfuscation 16%' warning); test on branch ai-claude/r8-rules before merging | android/app/proguard-rules.pro
2026-11-15 | claude | ভিজিটে ডিভাইস আইডি পাঠানো, আলাদা ব্যবহারকারী ডিভাইস ধরে গোনা (IP পুরনো সারির জন্য); Supabase: site_visits.device_id | deviceId.ts, trackEvent.ts, analytics.ts, api/track-event.ts, AdminPanel.tsx
2026-11-15 | claude | কার্ড থেকে VEHICLE/PART (গাড়ি/পার্ট) লেবেল সরানো (AD ব্যাজ থাকে) | ListingCard.tsx
2026-11-15 | claude | ImageWithFallback: give-up timer starts only when card is near screen (fixes false 'ছবি নেই' on lazy cards) | src/components/ImageWithFallback.tsx
2026-11-15 | claude | Vercel build warning 1: removed unused firebase-app/auth/firestore manualChunks (empty; app uses Supabase) | vite.config.ts
2026-11-16 | claude | Vercel build warnings 3+4: supabase-vendor chunk, chunk limit 800, static capacitor app/push imports | vite.config.ts, App.tsx, UpdateBanner.tsx
2026-11-16 | claude | Merged img-lazy-timeout (ImageWithFallback, was live on Vercel) + build-warnings into main in one push | main
2026-11-16 | claude-chat | AdMob mediation-এ Unity Ads adapter যোগ (unity:4.16.6.0), video_feed_interstitial গ্রুপের Unity bidding-এর জন্য | android/app/build.gradle
2026-11-16 | claude-chat | R8 missing class ফিক্স: Unity adapter-এর সাথে Unity Ads SDK (com.unity3d.ads:unity-ads:4.16.+) আলাদা dependency হিসেবে যোগ | android/app/build.gradle
2026-11-17 | claude | Tips tab renamed to 'গাড়ির সমস্যা?' / 'Car problem?' (with ❓) | VideoFeed.tsx
2026-11-17 | claude | Video header: Tips tab (গাড়ির সমস্যা?) solid orange button, Videos tab bordered, shorter Add button label so nothing overlaps | VideoFeed.tsx
2026-11-17 | claude | Video feed back button: VideoFeed owns one history entry (push on open, popstate closes, X removes entry) | VideoFeed.tsx
2026-11-18 | claude | Guests can see seller numbers (IP limit 30/h); every call click counted; daily_stats views+clicks fixed (DB fns); masked number tap reveals instead of calling | api/get-seller-contact.ts, ListingDetailModal.tsx, VideoFeed.tsx (+Supabase migration count_every_call_click_and_daily_stats)
2026-11-18 | claude | Guest reveal fix: fetch trims empty 'Bearer ' to 'Bearer', server took it as bad token (401); now parsed as guest | api/get-seller-contact.ts
2026-11-18 | claude | Video post: if frame capture fails use a default cover image instead of the add-one-photo error | src/utils/videoPoster.ts, AddPartForm.tsx
2026-11-18 | claude | versionName now 1.9.<run number> (was fixed 1.9); versionCode unchanged | android/app/build.gradle
2026-11-18 | claude | Profile tab: Logout/Login moved out of 'ব্যক্তিগত তথ্য' into its own bottom row of the profile card; old logout button removed from the info box | src/App.tsx
2026-11-18 | claude | Profile tab: logged-out first row says Login/Register and opens login (was 'Personal info'); bottom logout row shown only when logged in | src/App.tsx
2026-11-18 | claude | Favorite-car device alert: removed 200-device cap in api/send-push.ts internalDeviceAlert (ids and dead-token deletes now chunked by 100); DB side (matching_devices no limit, night posts held until 8am) done in Supabase | api/send-push.ts
2026-11-18 | claude | Favorite-car interest: no decay, brand search/save/2nd open = 3 points, interest synced 20s after change; push channel gb_push_v2 with vibration (needs new AAB) | src/utils/feedRanker.ts, devicePush.ts, SearchPage.tsx, ListingDetailModal.tsx, VideoFeed.tsx, GariFcmService.java
2026-11-18 | claude | Share in the Android app opens the real share sheet (@capacitor/share; WebView has no navigator.share, it only copied); web unchanged; needs new APK | src/utils/shareLink.ts, ListingDetailModal.tsx, VideoFeed.tsx, package.json
2026-11-18 | claude | Supabase (via MCP, no repo file): new table category_daily_clicks(day,category,sub_category,clicks; RLS on, no policies); increment_listing_click now also +1 per category/day; backfilled 22 dated clicks | DB only
2026-11-18 | claude | Supabase (via MCP): increment_listing_click per-IP click limit 120 -> 600/hour (shared mobile IPs); counts guests and logged-in | DB only
2026-11-19 | claude | হোম বাটন সারিতে Daraz অ্যাফিলিয়েট 'অনলাইন শপ' বাটন (হেভি ইকুইপমেন্ট ও ভিডিওর মাঝে, নতুন ট্যাবে খোলে); লিংক AFFILIATE_SHOPS লিস্টে | src/components/MarketplaceTab.tsx
2026-11-19 | claude-chat | অনলাইন শপ বাটন নেটিভ অ্যাপে অ্যাপের ব্রাউজারের বদলে AppLauncher দিয়ে ফোনের Chrome/Daraz অ্যাপে খোলে (ওয়েবে আগের মতো); নতুন APK লাগবে | src/components/MarketplaceTab.tsx, package.json, package-lock.json
2026-11-19 | claude-chat | অনলাইন শপ ক্লিক গোনা: অ্যাডমিন 'ইনস্টল সোর্স' কার্ডে 'ক্লিক: অনলাইন শপ (Daraz)' সারি (দিনে ১ জন ১ বার); Supabase: affiliate_clicks টেবিল + log_affiliate_click RPC + get_app_install_sources আপডেট (AdminPanel বদলায়নি) | src/utils/playStore.ts, src/components/MarketplaceTab.tsx, DB
2026-11-19 | claude-chat | অনলাইন শপ বাটন এখন শপ পেজ খোলে: অ্যাডমিন অ্যাপ থেকেই একটা একটা করে প্রোডাক্ট (নাম, affiliate লিংক, ছবি, দাম) যোগ/লুকানো/মোছা করে, সবাই দেখে; প্রোডাক্ট ডাটাবেসে তাই যোগ করতে APK লাগে না; Supabase: shop_products (RLS: লেখা শুধু is_admin) + log_shop_click RPC; নতুন APK লাগবে (প্রথমবার) | src/components/ShopPage.tsx, src/components/MarketplaceTab.tsx, DB
2026-11-19 | claude-chat | শপ ফর্মে Daraz 'Copy Info' পেস্ট-বক্স: নাম, ছাড়ের দাম (আগের দামসহ) ও লিংক নিজে বসে যায় | src/components/ShopPage.tsx
2026-11-19 | claude-chat | শপ ফর্মে গ্যালারি থেকে ছবি বাছাই (আগের uploadToCloudinary = R2 আপলোড ব্যবহার, লগইন লাগে) | src/components/ShopPage.tsx
2026-11-19 | claude | অনলাইন শপ পেজ: ওপরের 'Daraz-এ আরো প্রোডাক্ট দেখুন' বাটন সরানো; প্রতিটা কার্ডে 'Daraz-এ N বিক্রি' (shop_products.sold_text, অ্যাডমিন ফর্মে নতুন ঘর + পেন্সিল বাটনে সম্পাদনা) | src/components/ShopPage.tsx + DB sold_text কলাম
2026-11-19 | claude | Native ad ডিবাগ: backoff-এর সময়ও আসল ব্যর্থতার কারণ (load failed: কোড কারণ) ও বাকি মিনিট হলুদ বক্সে দেখায় (শুধু টেস্ট ইনস্টল; Play Store-এ কিছু বদলায়নি) | src/utils/nativeAdPool.ts
2026-11-18 | claude | Native ad debug box now shows the FIRST load error (was hidden by SDK throttle error); retry gap 1.2s -> 5s | src/utils/nativeAdPool.ts
2026-11-19 | claude | Native ad no-fill backoff shortened from 2/5/15/30 min to 0.5/1/2/5 min (match rate was 63%, requests down 60%) | src/utils/nativeAdPool.ts
2026-11-19 | claude | AdMob mediation: added InMobi adapter com.google.ads.mediation:inmobi:11.1.0.0 (branch ai-claude/inmobi, merge only after green build) | android/app/build.gradle
2026-11-19 | claude | app-ads.txt: added InMobi seller line (Only InMobi list from the InMobi dashboard) | public/app-ads.txt
2026-11-19 | claude-chat | site_visits-এ app_version কলাম (Supabase migration site_visits_app_version); অ্যাপ/ওয়েব ভিজিটে ভার্সন ("web" বা "x.y.z(build)") পাঠানো ও জমা | api/track-event.ts, src/utils/trackEvent.ts
2026-11-20 | claude | টেস্ট ফেরানো: Unity+InMobi adapter চালু, R8 ও PG আগের অবস্থায় (পুরোনো #431 বিল্ডেও No fill, তাই কারণ অ্যাপের বাইরে)
2026-11-20 | claude | Reverted native ad no-fill backoff to 2/5/15/30 min: AdMob data showed requests -60% with impressions +154% after long backoff | src/utils/nativeAdPool.ts
2026-11-20 | claude | sideload APK-র native test ইউনিট 2247696110 → 1044960115 (Interstitial test কাজ করে কিন্তু native সবসময় No fill; শুধু test ইউনিট, Play Store live ইউনিট একই) | src/utils/nativeAds.ts
2026-11-20 | claude | sideload APK-তে native ad আসল ইউনিটে (Google native test ইউনিট দুটোই No fill; ফোন AdMob Test device তাই 'Test Ad' লেবেল); debug বক্স sideload-এ থাকে; Play Store অপরিবর্তিত | src/utils/nativeAds.ts
2026-11-21 | claude | Interstitial ad দেখানোর আগে ৮০০ms বিরতি (AdMob CTR 38% = ভুল ক্লিকের সন্দেহ; Tips প্লে-ট্যাপ ও ভিডিও swipe-এর ঠিক পরে ad আসত) | InterstitialAdsPlugin.java
2026-11-21 | claude | Gemini AI auto-fill (brand/model from listing photo) lives OUTSIDE this repo: Supabase Edge Function ai-fill-listing (backup copy in this file, live copy is deployed via Supabase, do not delete it), queue table public.listing_ai plus RPCs ai_claim/ai_finish/ai_known_brands, pg_cron job ai-fill-batch every 3 min, secret GEMINI_API_KEY set in Supabase, model list starts with gemini-3.5-flash-lite, daily caps 350 batch/480 single, brand applied at confidence 0.85+, model only if written in seller text, verify_jwt is off; test function ai-listing-test is not backed up | supabase/functions/ai-fill-listing/index.ts
2026-11-21 | claude-chat | নোটিফিকেশন ইনবক্স পেজ: 🔔 চাপলে খোলে; পছন্দের মডেল/ব্র্যান্ড ও নতুন পোস্টের কোলাজ কার্ড (অ্যাপেই বানানো, সার্ভার খরচ নেই); নতুন APK লাগবে | src/components/NotificationsInbox.tsx, src/components/MarketplaceTab.tsx
2026-11-21 | claude-chat | প্রোফাইলে 'নোটিফিকেশন' সারি + লাল সংখ্যা (ইনবক্স শেষ খোলার পর নতুন পোস্ট, সর্বোচ্চ ২ দিন, ফোনে জমা); চাপলে ইনবক্স খোলে; ইনবক্স খুললে সংখ্যা ০ | src/utils/notifSeen.ts, src/App.tsx, src/components/MarketplaceTab.tsx, src/components/NotificationsInbox.tsx
2026-11-21 | claude-chat | নোটিফিকেশন ইনবক্স থেকে 'বিজ্ঞাপন দিন' কার্ড সরানো (বলা হয়নি, ভুলে যোগ হয়েছিল); কার্ড না থাকলে 'এখনো কোনো নোটিফিকেশন নেই' | src/components/NotificationsInbox.tsx
2026-11-21 | claude-chat | হোমপেজের 🔔-তে প্রোফাইলের মতো একই লাল সংখ্যা (notifSeen.countUnread); সংখ্যা ০ আর নোটিফিকেশন বন্ধ থাকলে আগের লাল দাগ | src/components/MarketplaceTab.tsx
2026-11-21 | claude-chat | চ্যাট পুশ কার্ড চাপলে সরাসরি ওই কথোপকথন খোলে (window.__gbOpenChatId, ChatView থ্রেড লোডের পর খোলে) | src/components/ChatView.tsx, src/App.tsx
2026-11-21 | claude-chat | পোস্ট ফর্মে লেখা সিলেক্ট/কপির পর স্ক্রল আটকে যাওয়া ঠিক: pull-to-refresh আটকানোর touchmove হ্যান্ডলার এখন touchstart দেখা গেলে এবং লেখা সিলেক্ট না থাকলেই কাজ করে | src/components/AddPartForm.tsx
2026-11-21 | claude-chat | পোস্ট ফর্মে বিবরণ বক্সের লেখা উপরে স্ক্রল না হওয়া ঠিক: পেজ উপরে থাকলে pull-to-refresh আটকানোর touchmove হ্যান্ডলার textarea-র ভেতরের টানাও আটকাত; এখন textarea বাদ, touchstart দেখা গেলে এবং লেখা সিলেক্ট না থাকলেই আটকায়; textarea-তে overscroll-behavior: contain | src/components/AddPartForm.tsx
2026-11-22 | claude-chat | পোস্ট ডিটেইলে (শুধু মালিকের, অবিক্রিত, বুস্ট-না-করা) দামের উপরে 'বিজ্ঞাপন বুস্ট করুন' বক্স: ট্যাপে AD_PACKAGES-এর দিন/দাম তালিকা + WhatsApp বাটন (wa.me, নম্বর BOOST_WHATSAPP) | src/components/ListingDetailModal.tsx
2026-11-22 | claude | ব্যক্তিগত পুশ (চ্যাট মেসেজ, কল-আগ্রহ) পাঠানোর সাথে নতুন টেবিল user_notifications-এ সারি লেখা (🔔 ইনবক্সের ধাপ ২); লেখা ব্যর্থ হলে পুশ আটকায় না | api/send-push.ts + DB user_notifications
2026-11-22 | claude | পোস্ট ডিটেইলে মালিকের জন্য 'পোস্ট ডিলিট করুন' বক্স ('বিক্রিত' বক্সের নিচে); ভুল পোস্টে মানুষ ডিলিটের বদলে 'বিক্রি হয়েছে' চাপত; ডিলিট আগের soft-delete (is_deleted) ব্যবহার করে | src/components/ListingDetailModal.tsx, src/App.tsx
2026-11-23 | claude-chat | 'আমি খুঁজছি' সেভ করা সার্চ: নোটিফিকেশন ইনবক্সের উপরে প্যানেল (ব্র্যান্ড/মডেল/বছর/সর্বোচ্চ দাম, সর্বোচ্চ ৫টা, ফোনে জমা); devicePush interests.ss এ সার্ভারে যায়; Supabase matching_devices ফাংশনে মিল (migration matching_devices_saved_searches) | src/utils/savedSearches.ts, src/components/SavedSearchesPanel.tsx, src/utils/devicePush.ts, src/components/NotificationsInbox.tsx
2026-11-24 | claude-chat | গাড়ির বাজার দামের রিপোর্ট পেজ (প্রোফাইলে 'গাড়ির বাজার দাম' সারি): গত ৬ মাসের পোস্ট থেকে মডেল/বছর অনুযায়ী দামের সীমা (২৫%–৭৫%) ও মধ্যম; Supabase ফাংশন market_price_report (migrations market_price_report, market_price_report_noise_filter); কারো পোস্টকে বেশি/কম বলা হয় না; PriceCheckCard.tsx ব্যবহারে আসেনি (বিক্রেতা বিরক্ত হবে বলে) | src/components/MarketReportPage.tsx, src/App.tsx
2026-11-25 | claude | অ্যাকাউন্ট ছাড়া পোস্টে 'এই নম্বরে অ্যাকাউন্ট আছে' আটকানো ঠিক: গেস্ট-অ্যাকাউন্ট (app_metadata.guest=true) পাসওয়ার্ড হারালে সার্ভার নতুন পাসওয়ার্ড বসিয়ে ঢুকিয়ে দেয়; আসল সাইন-আপ অ্যাকাউন্ট আগের মতোই লগইন চায়; পুরনো গেস্টদের ফ্ল্যাগ আলাদা SQL-এ | api/auth/phone.ts, src/components/AddPartForm.tsx
2026-11-25 | claude-chat | বাজার রিপোর্টে মডেলভিত্তিক মন্তব্য: সবাই পড়ে, লগইন করে লেখে; লিংক/ফোন নম্বর/একই লেখা বারবার/৫ মিনিটে ৫টার বেশি আটকানো (DB ট্রিগার); নিজের মন্তব্য মোছা, অ্যাডমিন যেকোনোটা; Supabase টেবিল market_report_comments (migration market_report_comments, RLS টেস্ট করা); লগইন দরকার হলে রিপোর্ট পেজ বন্ধ করে AuthModal খোলে | src/components/MarketReportComments.tsx, src/components/MarketReportPage.tsx, src/App.tsx
2026-11-25 | claude-chat | পোস্ট ফর্মে 'কোন জেলায়?' ঘর: বিবরণ থেকে জেলা ধরা পড়লে নিজে বসে, না হলে আগেরবারের (localStorage gb_last_city_v1), না হলে ইউজারকে বাছতে হয় (খালি থাকলে পোস্ট হয় না); Chattogram/Cumilla/Jashore/Bogura/Barishal বানানও ধরে; DB: 'Bangladesh' থাকা ৪৮টা পোস্টের জেলা বসানো (location_backfill_log-এ পুরনো মান, migration location_backfill_bangladesh_posts) | src/components/AddPartForm.tsx
2026-11-25 | claude-chat | পোস্ট ফর্ম থেকে 'কোন জেলায়?' ঘর ও বাধ্যতামূলক জেলা সরানো (ফর্মে বাড়তি কিছু না, ইউজার বিরক্ত হবে); জেলা আগের মতোই বিবরণ থেকে নিজে ধরা হয়; শুধু Chattogram/Cumilla/Jashore/Bogura/Barishal বানান ধরার উন্নতিটা রাখা হয়েছে | src/components/AddPartForm.tsx
2026-11-26 | claude-chat | 'ড্যাশবোর্ডে সংরক্ষণ করুন' চাপলে ওই গাড়ির ব্র্যান্ড+মডেল শব্দ (যেমন toyota|axio) 'আমি খুঁজছি' সার্চে নিজে যোগ হয় (৫টা ভরা থাকলে সবচেয়ে পুরনোটা সরে), ফলে ওই মডেলের নতুন পোস্টে পছন্দের নোটিফিকেশন যায়, দাম নির্বিশেষে; মডেলের শব্দ ধরা না গেলে কিছু যোগ হয় না; নতুন বাটন/ঘর নেই | src/utils/savedSearches.ts, src/components/ListingDetailModal.tsx
2026-11-26 | claude-chat | রাতের (১২টা–৮টা) নোটিফিকেশন সকালে: (ক) বিক্রেতার পোস্টে রাতের কল-পুশ জমে সকাল ৮:০৫-এ বিক্রেতাকে একটাই পুশ, (খ) রাতে আসা নতুন বিজ্ঞাপনের ব্রডকাস্ট জমে সকালে সবার কাছে একটাই সারসংক্ষেপ 'রাতে N টি নতুন বিজ্ঞাপন এসেছে'; 'বিক্রি হয়ে গেছে' ও পছন্দের অ্যালার্ট আগের মতো; DB: pending_morning_pushes টেবিল, notify_seller_of_call, flush_morning_pushes, cron flush-morning-pushes (০২:০৫ UTC) (migration pending_morning_pushes); API: internalMorningFlush (dryRun সাপোর্ট) | api/send-push.ts
2026-11-26 | claude-chat | ভিডিও ফিড: প্রথমবার '↑ উপরে সোয়াইপ করুন' ইশারা (gb_video_hint_v1, ৪ সেকেন্ড); ভিডিও ২ বার চললে নিজে পরেরটায় যায় (loop বাদ; বিস্তারিত খোলা থাকলে বা থামানো থাকলে যায় না); সব ভিডিও শেষে 'সব ভিডিও দেখা হয়েছে' পর্দা (ভিডিও যোগ করুন / পোস্ট দেখুন); ফিল্টার বদলালে IntersectionObserver আবার বসে (আগে শুধু videos.length-এ নির্ভর করত, ফিল্টারের পর active ভিডিও আটকে যেতে পারত) | src/components/VideoFeed.tsx
2026-11-27 | claude | Hid the boost-your-ad card on the listing page (owner only) behind SHOW_BOOST_CARD=false in ListingDetailModal.tsx; boost UI in DashboardTab.tsx and PromoteAdModal.tsx left unchanged | src/components/ListingDetailModal.tsx
2026-11-27 | claude | After a successful post the daily lottery wheel opens (3s delay, only if not used today); lottery shows 'loading your new post' while the list refreshes | src/App.tsx, src/components/LotteryModal.tsx
2026-11-27 | claude | লটারি popup ডিটেইল পেজের (z-[65]) পেছনে লুকাচ্ছিল, তাই z-[80] করা হয়েছে; ৩ সেকেন্ড দেরি বাদ | src/App.tsx, src/components/LotteryModal.tsx
2026-11-27 | claude | লটারি চাকা w-52 থেকে w-72 বড় করা, ঘরে '১ দিন'/'২ দিন' লেখা (শুধু ছবি, জেতার লজিক বদলায়নি) | src/components/LotteryModal.tsx
2026-11-27 | claude | api/draw.ts: জিতলে ১ বা ২ দিনের বুস্ট (র‍্যান্ডম ৫০/৫০), রেসপন্সে days পাঠায় | api/draw.ts
2026-11-27 | claude | লটারি চাকা ১৪ ঘর (২টা ১ দিন, ২টা ২ দিন, ১০টা আবার চেষ্টা); সার্ভারের days অনুযায়ী সেই ঘরে থামে | src/components/LotteryModal.tsx
2026-11-27 | claude | লটারি জেতার মেসেজ ও বর্ণনা ১/২ দিন অনুযায়ী (wonDays state) | src/components/LotteryModal.tsx
2026-11-27 | claude | স্পিনের সার্ভার উত্তর আসামাত্র userMetadata.lastLotteryDate আজকের তারিখ (onUsed প্রপ), যাতে একই দিনে পোস্টের পর popup আর না আসে | src/App.tsx, src/components/LotteryModal.tsx
2026-11-27 | claude | applyUserRow-এ last_lottery_date যোগ, যাতে অ্যাপ খুললে সার্ভারের আজকের লটারির তারিখ পড়ে | src/App.tsx
2026-11-28 | claude | পছন্দের অ্যালার্ট: শুধু ব্র্যান্ড মিললে আর যাবে না, মডেল মিলতে হবে (Supabase migration matching_devices_require_model) | DB only
2026-11-28 | claude | সার্চে মডেলের নাম (axio, premio...) দিলে সেই মডেলের পছন্দের অ্যালার্ট চালু হয় (সেভ-সার্চের খালি ঘরে যায়, তালিকা বদলায় না); নতুন APK লাগবে | src/utils/savedSearches.ts, src/components/SearchPage.tsx
2026-11-28 | claude | সার্চ-অ্যালার্টের মডেল তালিকায় ট্রাক, পিকআপ, ভেকু ও আরও বাইক যোগ | src/utils/savedSearches.ts
2026-11-28 | claude | পছন্দের অ্যালার্টে মডেল নম্বর (407, 1109, R15) ব্র্যান্ডসহ মিলবে (Supabase migration matching_devices_model_numbers) | DB only
2026-11-23 | claude | Facebook auto-post limited to 1 per day (MAX_PER_DAY=1 in workflow env) | .github/workflows/fb-comment-bot.yml
2026-11-29 | claude | FB comment bot: log how many comments older than 24h have no page reply (stat.oldNoReply), no behaviour change | scripts/fb-comment-bot.mjs
2026-11-29 | claude | public/app-ads.txt-এ Liftoff (vungle.com) লাইন যোগ | public/app-ads.txt
2026-11-29 | claude | android/app/build.gradle-এ Liftoff adapter vungle 7.7.8.1 merge, build #537 সবুজ | android/app/build.gradle
2026-11-29 | claude-chat | ভিডিও-লিংক পোস্ট (YouTube/Facebook): শুধু লিংক বাধ্যতামূলক; বিবরণ ও ছবি ঐচ্ছিক, লগইন থাকলে ফোন নম্বরও ঐচ্ছিক (লগইন ছাড়া ফোন লাগে কারণ তা দিয়েই অ্যাকাউন্ট খোলে); বিবরণ না থাকলে শিরোনাম 'গাড়ির ভিডিও' ইত্যাদি ডিফল্ট; Facebook লিংকে ছবি না দিলে সাধারণ কভার (makePlaceholderPoster) নিজে আপলোড; ফোন না থাকলে listing_contacts-এ সারি বানানো হয় না | src/components/AddPartForm.tsx
2026-11-29 | claude-chat | ফিল্টার বাটন search bar এর ভেতরে (হোম + search পেজ); 🔔 বড় করে বামে | src/components/MarketplaceTab.tsx, src/components/SearchPage.tsx
2026-11-29 | claude-chat | নোটিফিকেশন মেসেজ স্পষ্ট করা: মডেল/ব্র্যান্ড/আজকের কার্ডে সংখ্যা সহ টাইটেল | src/components/NotificationsInbox.tsx
2026-11-29 | claude-chat | পাসওয়ার্ড রিসেট (OTP ছাড়া, শুধু নম্বর + নতুন পাসওয়ার্ড; অ্যাডমিন অ্যাকাউন্ট ব্লক; IP রেট-লিমিট আগের মতো): api action reset + লগইন ফর্মে 'পাসওয়ার্ড ভুলে গেছেন?' | api/auth/phone.ts, src/components/AuthModal.tsx
2026-11-29 | claude-chat | নোটিফিকেশন নরম পপআপ: ক্যান্সেল করলে পরের বার অ্যাপ খুললেই আবার (মোট ৫ বার, REASK_GAP_DAYS=[0,0,0,0]) | src/utils/devicePush.ts
2026-11-29 | claude-chat | পাবলিক গ্রুপ চ্যাট: Supabase group_messages (RLS: লগইন করা সবাই, ২ সেকেন্ড cooldown, সার্ভার-সেট নাম) + চ্যাট ট্যাবে গ্রুপ কার্ড | src/components/GroupChat.tsx, src/components/ChatView.tsx
2026-11-29 | claude-chat | গ্রুপ চ্যাট: নিজের মেসেজ ডিলিট (Supabase delete policy), অন্যের নামে ট্যাপ করলে SellerShopPage খোলে (z-120 wrapper) | src/components/GroupChat.tsx, src/components/ChatView.tsx, src/App.tsx
2026-11-29 | claude-chat | প্রোফাইল পেজ: ঠিকানা না থাকলে 'ঠিকানা দেওয়া নেই'; নম্বর ছাড়াই 'মেসেজ পাঠান' বাটন (লিস্টিং না থাকলে direct- চ্যাট, থ্রেড ডুপ্লিকেট ঠেকানো); কল বাটন শুধু নম্বর থাকলে | src/components/SellerShopPage.tsx, src/components/ChatView.tsx
2026-11-29 | claude-chat | মেসেজ পাঠান বাটনের রঙ ঠিক (bg-slate-850 ভুল ক্লাস); চ্যাট হেডার ও লিস্টে ব্যক্তির আসল প্রোফাইল ছবি (public_profiles), না থাকলে পোস্টের ছবি | src/components/SellerShopPage.tsx, src/components/ChatView.tsx
2026-11-29 | claude-chat | প্রোফাইল মেনুতে 'অ্যাপ রেট করুন' সারি (Play Store পেজ খোলে, playStoreUrl('rate_button')) | src/App.tsx
2026-11-29 | claude-chat | 'অ্যাপ রেট করুন' বাটন এখন সরাসরি Google In-App Review পপআপ খোলে (requestReviewNow); না এলে Play Store পেজ fallback | src/utils/gariReview.ts, src/App.tsx
2026-11-30 | claude-chat | ভিডিও ফিডে চ্যাট বাটন: ফিড বন্ধের সময় history.back() বাদ, যাতে চ্যাট ট্যাব সাথে সাথে বাতিল না হয় | src/components/VideoFeed.tsx
2026-11-30 | claude-chat | লোডিং স্প্ল্যাশে সাদা লোগো (ওয়েব + অ্যাপের ভেতরের স্প্ল্যাশ); অ্যাপের নেটিভ স্প্ল্যাশ এখনো আগের গাঢ় নীল | index.html, public/logo-white.jpg, public/logo-splash.jpg
2026-11-30 | claude-chat | অ্যাডমিন অ্যানালিটিক্স চার্টে দিন/মাস টগল (গত ৬ মাস, analytics_daily থেকে মাস ধরে যোগফল) | src/components/AdminPanel.tsx
2026-12-01 | claude-chat | অ্যাডমিন লিস্টিং কন্ট্রোল প্যানেলে পোস্ট ট্যাপ করলে পোস্ট খোলে (gari_admin_open_listing ইভেন্ট) | src/components/AdminPanel.tsx, src/App.tsx
2026-12-01 | claude-chat | অ্যাডমিন প্যানেল থেকে 'মক লিস্টিং যোগ করুন' বাটন ও handleSeedMockListings মুছে ফেলা হয়েছে | src/components/AdminPanel.tsx
2026-12-01 | claude-chat | গ্রুপ চ্যাটে ছবি পাঠানো (group_messages.image_url), অ্যাডমিনের নাম 'App Admin' (DB trigger), অ্যাডমিন যেকোনো মেসেজ ডিলিট করতে পারে (DB policy + UI) | src/components/GroupChat.tsx
2026-12-01 | claude-chat | অটো স্টার ও ট্রাস্ট: Supabase seller_trust(p_seller) ফাংশন (পোস্ট, ভিউ, কল ক্লিক, চ্যাট থেকে পয়েন্ট, ১-৬ স্টার), ৩+ স্টারে Verified, ৬ স্টারে Trusted Verified, হার্ডকোড ব্যাজ সরানো | src/components/SellerShopPage.tsx
2026-12-01 | claude | অস্থায়ী patch script দুটো মোছা | delete-post-btn.cjs, guest-recover.cjs
2026-12-01 | claude-chat | সাপোর্ট ফর্ম সরল: শুধু মেসেজ (ধরন/ফোন/নাম/ইমেইল বাদ), লগইন ছাড়া পাঠাতে গেলে লগইন পপআপ; অ্যাডমিন রিপ্লাই আগের মতো 'আমার টিকেট' এ দেখায় (API/AdminPanel অপরিবর্তিত) | src/App.tsx
2026-12-01 | claude-chat | পোস্ট ডিটেইলে কমেন্ট (Supabase listing_comments টেবিল: লগইন ছাড়া শুধু পড়া, ফোন নম্বর/লিংক ব্লক, রেট লিমিট, মালিক/অ্যাডমিন ডিলিট) | src/components/ListingComments.tsx, src/components/ListingDetailModal.tsx
2026-12-01 | claude-chat | কমেন্টে রিপ্লাই (listing_comments.parent_id), প্লেসহোল্ডার থেকে 'ফোন নম্বর' লেখা সরানো | src/components/ListingComments.tsx
2026-12-01 | claude-chat | কমেন্ট/রিপ্লাইয়ে নোটিফিকেশন: DB ট্রিগার notify_listing_comment + api internalCommentPush (ট্যাপে পোস্ট খোলে); রাত ১২-৮টা শুধু ইনবক্স | api/send-push.ts
2026-12-01 | claude-chat | নোটিফিকেশন ইনবক্সে কমেন্ট/রিপ্লাই কার্ড (user_notifications kind=comment, DB ট্রিগারে kind বসে), ট্যাপে পোস্ট খুলে কমেন্টে স্ক্রল | src/components/NotificationsInbox.tsx, src/App.tsx, src/components/ListingComments.tsx
2026-12-01 | claude-chat | কমেন্টের সংখ্যা লাল ও মোটা দেখানো | src/components/ListingComments.tsx
2026-12-01 | claude-chat | চ্যাটে ওপরে পোস্টের কার্ড (ছবি/টাইটেল/দাম, ট্যাপে পোস্ট খোলে, gari_open_listing_by_id ইভেন্ট) ও চ্যাট লিস্টে পোস্টের টাইটেল হাইলাইট | src/components/ChatView.tsx, src/App.tsx
2026-12-01 | claude-chat | চ্যাটের পোস্ট কার্ড ছোট ব্যানার (৯৬px) করা, লেখা ছবির নিচে | src/components/ChatView.tsx
2026-12-01 | claude-chat | চ্যাটে মেসেজ ডিলিট (লং-প্রেস, Supabase delete_chat_message RPC) ও ফেসবুকের মতো দেখেছে/পাঠানো হয়েছে (unread_count থেকে) | src/components/ChatView.tsx
2026-12-01 | claude-chat | গ্রুপ চ্যাটের ছবিতে ট্যাপ করলে পুরো স্ক্রিনে বড় করে দেখা (লাইটবক্স) | src/components/GroupChat.tsx
2026-12-01 | claude-chat | পোস্ট ডিটেইল নতুন সাজানো: দাম, টাইটেল, বিক্রেতা+নম্বর, কল/চ্যাট বাটন ওপরে; মডেল (টাইটেলের সমান হলে লুকানো), বর্ণনা, কমেন্ট নিচে; ক্যাটাগরি চিপ বাদ | src/components/ListingDetailModal.tsx
2026-12-01 | claude-chat | পোস্ট ডিটেইল কমপ্যাক্ট ডিজাইন: দামের বক্স বাদ (এক লাইন), বিক্রেতা এক লাইনে + অটো ভেরিফাইড/স্টার (seller_trust), নম্বর Call বাটনের ভেতরে, বর্ণনা বক্স ছাড়া + আরও দেখুন | src/components/ListingDetailModal.tsx
2026-12-01 | claude-chat | পোস্ট ডিটেইল: নিচের ডুপ্লিকেট 'ইন-অ্যাপ চ্যাট' বাটন সরানো, মডেল বক্স এক লাইনের লেখা | src/components/ListingDetailModal.tsx
2026-12-01 | claude-chat | টেনে রিফ্রেশ বন্ধ (overscroll-behavior-y: none), এখন সামান্য টানে পেজ রিলোড হয় না | src/index.css
2026-12-01 | claude-chat | টেনে রিফ্রেশ বন্ধ (টাচ ধরে: পেজের ওপরে নিচে টানলে preventDefault, ভেতরের স্ক্রল/সোয়াইপ ঠিক থাকে) | src/utils/noPullRefresh.ts, src/main.tsx
2026-12-01 | claude-chat | টেনে রিফ্রেশের ভুল রিলোড ঠিক: ভেতরের তালিকা/মডাল/চ্যাট থেকে টানলে রিলোড নয়, শুধু প্রধান পেজের একদম ওপরে ও বেশি টানলে (THRESHOLD 80) | src/components/PullToRefresh.tsx
2026-12-01 | claude-chat | স্ক্রল সমস্যা: গ্লোবাল noPullRefresh টাচ-ব্লকার সরানো (রিলোডের আসল ফিক্স PullToRefresh.tsx-এ আছে) | src/main.tsx, src/utils/noPullRefresh.ts
2026-12-01 | claude-chat | স্ক্রল ফিক্স: গ্লোবাল noPullRefresh টাচ-ব্লকার সম্পূর্ণ সরানো (১ আঙুলে স্ক্রল আটকাত) | src/main.tsx, src/utils/noPullRefresh.ts
2026-12-01 | claude-chat | স্ক্রল ফিক্স: index.css-এর overscroll-behavior-y নিয়ম সরানো (স্ক্রল আটকানোর সন্দেহ) | src/index.css
2026-12-04 | claude-chat | সাপোর্ট অংশের নাম সহজ: 'সাহায্য চাই', 'আমাদের জানান', 'আপনার কথা লিখুন', 'পাঠিয়ে দিন', 'আমার বার্তা ও উত্তর', 'অপেক্ষায়' (টিকেট শব্দ বাদ; bn+en) | src/App.tsx

2026-12-05 | claude | রেফারেল ডাটাবেস (referral_claims টেবিল ও referral_* ফাংশন, Supabase) | DB only

2026-12-05 | claude | api/draw.ts-এ referral_status ও referral_claim অ্যাকশন (ইনভাইট বুস্ট) | api/draw.ts

2026-12-05 | claude | Services-এ "বন্ধুকে ইনভাইট করুন" বাটন ও নতুন InvitePage (প্রগ্রেস, শেয়ার, ৭ দিনের বুস্ট নেওয়া) | src/components/InvitePage.tsx, src/components/ServicesPage.tsx

2026-12-05 | claude | Free Boost বাটনে দিন লেখা (২/৭ দিনের বুস্ট নিন) ও ১৫-৪৯ ভিডিওর মাঝে সতর্কবার্তা | src/components/ServicesPage.tsx

2026-12-05 | claude | ইনভাইট পেজে "বুস্ট করলে লাভ কী?" কার্ড ও হোম পেজের নমুনা ছবি | src/components/InvitePage.tsx

2026-12-05 | claude | বিক্রেতার নিজের পেজ: ?seller=আইডি লিংকে ওই বিক্রেতার সব সক্রিয় পোস্ট (SellerPage) | src/components/SellerPage.tsx, src/main.tsx

2026-12-05 | claude | Services-এ "আমার দোকানের লিংক শেয়ার করুন" কার্ড (?seller=uid শেয়ার) | src/components/ServicesPage.tsx

2026-12-05 | claude | Services-এ "আমার দোকান" কার্ড এখন আগে নিজের দোকান পেজ খোলে, পেজে শেয়ার বাটন; ব্যাক ঠিক করা | src/components/SellerPage.tsx, src/components/ServicesPage.tsx

2026-12-05 | claude | নিজের দোকান পেজে "সবাইকে জানান" শেয়ার কার্ড; অ্যাপের ভেতরে ইনস্টল বাটন লুকানো | src/components/SellerPage.tsx

2026-12-05 | claude | দোকান শেয়ার লিংক /s/আইডি: ফেসবুক/WhatsApp প্রিভিউ (নাম, পোস্ট সংখ্যা, প্রথম ছবি); শেয়ার বাটন নতুন লিংক দেয় | api/_lib/seller.ts, api/share-listing.ts, vercel.json, src/components/SellerPage.tsx

2026-12-05 | claude | দোকান পেজে হলুদ ইনস্টল বাটনের বদলে অ্যাপ-কার্ড (PlayStoreStrip, আসল লোগো), ক্লিক গণনায় seller_page মাধ্যম (DB ফাংশনসহ) | src/components/PlayStoreInstall.tsx, src/components/SellerPage.tsx

2026-12-05 | claude | দোকান শেয়ার টাইটেল ও পেজে আসল সক্রিয় পোস্টের সংখ্যা; পেজে সর্বোচ্চ ৩০০টি পোস্ট | api/_lib/seller.ts, src/components/SellerPage.tsx

2026-12-05 | claude | দোকান শেয়ার প্রিভিউয়ে ৪ গাড়ির কোলাজ ছবি (/s/আইডি/collage.jpg, sharp), লোগোসহ; ব্যর্থ হলে প্রথম ছবি | api/_lib/seller.ts, api/share-listing.ts, vercel.json, package.json, package-lock.json
2026-12-05 | claude-chat | পোস্ট ডিটেইলের নিচের বাটন গোছানো: Save আইকন হয়ে Call/Chat-এর পাশে, Share ও Report ছোট লেখা এক সারিতে, বড় Save বাটন বাদ | src/components/ListingDetailModal.tsx
2026-12-05 | claude-chat | Chat বাটনে মাঝে মধ্যে হোমে যাওয়া ঠিক: চ্যাট খোলার পর ২.৫ সেকেন্ড পোস্ট-বন্ধের history.back()-এর popstate ট্যাব ফেরানো উপেক্ষা (chatNavLockRef) | src/App.tsx
2026-12-05 | claude-chat | চ্যাটে মেসেজ ডিলিট অন্য জনের খোলা চ্যাটে লাইভ মুছে যাওয়া (Supabase broadcast msg_deleted, কারণ DELETE ইভেন্ট ফিল্টারে আসে না) | src/components/ChatView.tsx

2026-12-05 | claude | কোলাজে আসল লোগো (logo-white.jpg, গোল) ও স্মার্ট ক্রপ | api/_lib/seller.ts

2026-12-06 | claude | দোকান পেজ এখন /s/আইডি ঠিকানাও চেনে (sw.js ধীর নেটওয়ার্কে খোলস দেখালেও দোকান খোলে) | src/components/SellerPage.tsx

2026-12-06 | claude | sw.js: /s/ /l/ /api/ সোজা নেটওয়ার্কে (পুরোনো খোলস দেখানো বন্ধ), ক্যাশ v6 | public/sw.js

2026-12-06 | claude | দোকান শেয়ার প্রিভিউ ও শেয়ার-লাইন আকর্ষণীয় করা (অ্যাপে ফ্রি দেখুন, বাংলা সংখ্যা, og:site_name) | api/_lib/seller.ts, src/components/SellerPage.tsx

2026-12-06 | claude | নোটিফিকেশন পপআপ: লাভ-সহ নতুন লেখা; দেখানো প্রতিদিন ১ বার, মোট ৫ দিন (আগে প্রতি খোলায়) | src/utils/devicePush.ts, src/components/MarketplaceTab.tsx

2026-12-07 | claude | নোটিফিকেশন চালু না থাকলে (না বলা সহ) প্রতিদিন অ্যাপে ঢুকলে একবার পপআপ, ৫ বারের সীমা নেই | src/utils/devicePush.ts, src/components/MarketplaceTab.tsx
2026-12-08 | claude | ওয়েবে Google লগইন বাটন (Supabase OAuth, অ্যাপে আপাতত লুকানো); Google ইউজারের লোকাল সেশন তৈরি | src/components/AuthModal.tsx, src/App.tsx
2026-12-09 | claude | Google লগইনের পর নাম/ছবি/নম্বর নেওয়ার পাতা (নম্বর না থাকলে) | src/components/CompleteProfileModal.tsx, src/components/AuthModal.tsx, src/App.tsx
2026-12-09 | claude | My Shop-এ প্রোফাইল এডিট বাটন (ছবি, নাম, নম্বর, ঠিকানা) | src/components/CompleteProfileModal.tsx, src/components/DashboardTab.tsx, src/App.tsx

2026-12-09 | claude | পোস্ট করার পর বুস্ট পপআপ: হোম নমুনা ছবি + ভিডিও দেখে ও ইনভাইট করে ফ্রি বুস্টের দুটো বাটন (PostBoostPrompt), ServicesPage-এ initialView/preselectId | src/components/PostBoostPrompt.tsx, src/components/ServicesPage.tsx, src/components/AddPartForm.tsx, src/main.tsx

2026-12-10 | claude | বুস্ট পপআপ: দৈনিক লটারি খোলা থাকলে অপেক্ষা, লটারিতে জিতে বুস্ট হয়ে গেলে আর দেখায় না | src/components/PostBoostPrompt.tsx
2026-12-10 | claude-chat | মার্কেটের পোস্ট কার্ডে লাল কমেন্ট সংখ্যা (listings.comment_count কলাম + DB ট্রিগার, কমেন্ট থাকলেই দেখায়) | src/utils/listingsApi.ts, src/types.ts, src/components/ListingCard.tsx
2026-12-10 | claude-chat | হোমের ক্যাটাগরি/ফিচার বাটন একরকম গোল-আইকন গ্রিডে (৫+৪, সব ৯টা একসাথে দেখা যায়), রঙের গোলমাল বাদ; ফিল্টার ও ভিডিও/শপ/সার্ভিস কাজ আগের কোড থেকেই | src/components/MarketplaceTab.tsx
2026-12-10 | claude-chat | হোমের আইকন গ্রিড ছোট (৪৮→৪৪px, ফাঁক কম), Heavy Equipment লেবেল ছোট করে এক লাইনে (Heavy Equip.) | src/components/MarketplaceTab.tsx
2026-12-12 | claude | অ্যাপে Google লগইন: Chrome ট্যাবে খোলে, shop.garibazar.twa://auth-callback দিয়ে ফিরে সেশন বসায় | src/utils/nativeGoogleLogin.ts, AuthModal.tsx, App.tsx, AndroidManifest.xml, package.json
2026-12-13 | claude | Facebook লগইন বাটন (ওয়েব + অ্যাপ), Google-এর সাথে একই ফ্লো; Meta অ্যাপ GariBazar Login | src/utils/nativeGoogleLogin.ts, AuthModal.tsx, App.tsx
2026-12-13 | claude-chat | অনলাইন শপ ভিত্তি: listings.shop_info (DB), মূল তালিকা থেকে online_shop বাদ, নতুন ShopProductForm ও ShopMarket (এখনও মার্কেটের বাটনে জোড়া হয়নি) | src/types.ts, src/utils/listingsApi.ts, src/components/ShopProductForm.tsx, src/components/ShopMarket.tsx
2026-12-13 | claude-chat | Online Shop বাটন এখন নতুন ShopMarket খোলে (পণ্যের গ্রিড, বিক্রেতার ফর্ম, ভেতরে Daraz পেজ); পণ্যে ট্যাপে সাধারণ পোস্ট ডিটেইল | src/components/MarketplaceTab.tsx, src/components/ShopMarket.tsx
2026-12-13 | claude-chat | নতুন Online Shop শুধু অ্যাডমিনের জন্য; ভিজিটরকে 'নতুন আপডেট শীঘ্রই আসছে' ও Daraz বাটন, Sell বাটন লুকানো | src/components/ShopMarket.tsx
2026-12-14 | claude | Facebook লগইন বাটন লুকানো (SHOW_FACEBOOK_LOGIN=false), Meta অ্যাপ Live না হওয়া পর্যন্ত | src/utils/nativeGoogleLogin.ts, AuthModal.tsx
2026-12-16 | claude-chat | register_device_push কমানো: শুধু টোকেন/সেভ-সার্চ বদলালে সাথে সাথে, ব্র্যান্ড-মডেল ক্রম বদলালে ঘণ্টায় ১ বার, না বদলালে দিনে ১ বার; সেশনে টোকেন একবারই register() থেকে (ওজন-মাত্র বদলে আর যায় না) | src/utils/devicePush.ts
2026-12-16 | claude-chat | users.fcm_token PATCH: একই uid+টোকেন ২৪ ঘণ্টায় একবার | src/hooks/usePushNotifications.ts
2026-12-16 | claude-chat | চ্যাট ও গ্রুপ চ্যাটের polling লিক ঠিক (চ্যানেল বন্ধের CLOSED-এ নতুন interval বসত), realtime রিফেচ debounce, লুকানো ট্যাবে poll বন্ধ, গ্রুপ poll ৫s থেকে ১০s | src/components/ChatView.tsx, src/components/GroupChat.tsx
2026-12-16 | claude | Supabase (MCP, DB only): listings-এ auto_sold, auto_sold_at, renewed_at কলাম; ৬০ দিনের বেশি পুরনো ৪৮৬টা পোস্ট is_sold+auto_sold=true (ফেরাতে: where auto_sold=true); ফাংশন auto_mark_old_listings_sold(days), renew_my_listing(uuid); cron auto-sold-old-listings (০২:৩০ UTC, ৬০ দিন); অ্যাপে 'বিক্রিত' ব্যাজ ও রিনিউ বাটন এখনো যোগ হয়নি | DB only
2026-12-16 | claude | notify_sold_listing ট্রিগার ঠিক: আগে is_sold=true পোস্টের যেকোনো UPDATE-এ বিক্রির পুশ যেত (৪৮৬ আপডেটে স্প্যাম), এখন শুধু false→true ও auto_sold না হলে; ট্রিগার সাময়িক বন্ধ করে আবার চালু | DB only
2026-12-16 | claude | বিক্রিত তালিকা (branch ai-claude/sold-list, merge হয়নি): মূল ফিড থেকে is_sold পোস্ট বাদ, কার্ডে লাল বিক্রিত ব্যাজ, হোমে নতুন বিক্রিত বাটন ও পেজ | src/utils/listingsApi.ts, src/components/ListingCard.tsx, src/components/MarketplaceTab.tsx, src/components/SoldListingsPage.tsx
2026-12-16 | claude | আগের বিক্রিত-পেজ ও বাটন বাদ দেওয়া হলো (মালিক চাননি); এখন বিক্রিত পোস্ট ফিডে থাকে কিন্তু সবার নিচে (লাইভ আগে, বিক্রিত পরে), কার্ডে লাল বিক্রিত ব্যাজ | src/utils/listingsApi.ts, src/components/MarketplaceTab.tsx, src/components/ListingCard.tsx
2026-12-16 | claude | সাইটম্যাপে শুধু দাম>0 ও ২+ ছবিওয়ালা পোস্ট (১৯৭৪ থেকে প্রায় ৭৪৯), ভালো পোস্ট <১০০ হলে সব; branch ai-claude/sitemap-quality | api/_lib/sitemap.ts
2026-12-16 | claude-chat | listings পড়া (হোম, আরো দেখুন, বিজ্ঞাপন, ভিডিও) Cloudflare Worker ক্যাশের মাধ্যমে (cache.garibazar.shop, ৩০ সেকেন্ড); Worker ব্যর্থ হলে সরাসরি Supabase; নতুন APK লাগবে | src/supabasePublic.ts, src/utils/listingsApi.ts, src/utils/nativeFetch.ts, cloudflare/listings-cache.js
2026-12-19 | claude | FB comment bot: Meta prompt via Gemini, no link in replies unless asked, fixed last line, emoji/greeting skip AI | scripts/fb-comment-bot.mjs, .github/workflows/fb-comment-bot.yml
