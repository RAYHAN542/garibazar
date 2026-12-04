import { registerPlugin } from "@capacitor/core";
import { NativeAds, initNativeAds, isNativeAdsSupported } from "./nativeAds";

interface RewardedAdsPlugin {
  load(options: { adUnitId: string }): Promise<{ loaded: boolean; error?: string }>;
  show(): Promise<{ rewarded: boolean }>;
}

const RewardedAds = registerPlugin<RewardedAdsPlugin>("RewardedAds");

// Google-এর অফিশিয়াল test Rewarded ইউনিট
const TEST_REWARDED_UNIT = "ca-app-pub-3940256099942544/5224354917";
// আসল (live) Rewarded ইউনিট: boost_reward
const LIVE_REWARDED_UNIT = "ca-app-pub-1085596401571838/9186174467";

let unitPromise: Promise<string> | null = null;

/** আসল ইউনিট শুধু Play Store থেকে ইনস্টল করা অ্যাপে; sideload APK-তে test ad। */
function resolveRewardedUnit(): Promise<string> {
  if (!unitPromise) {
    unitPromise = (async () => {
      try {
        const r = await NativeAds.installSource();
        return r.fromPlayStore ? LIVE_REWARDED_UNIT : TEST_REWARDED_UNIT;
      } catch {
        return TEST_REWARDED_UNIT;
      }
    })();
  }
  return unitPromise;
}

export const isRewardedSupported = (): boolean => isNativeAdsSupported();

/** ad আগে থেকে লোড করে রাখে। লোড হলে true। */
export async function preloadRewarded(): Promise<boolean> {
  if (!isNativeAdsSupported()) return false;
  try {
    await initNativeAds();
    const adUnitId = await resolveRewardedUnit();
    const r = await RewardedAds.load({ adUnitId });
    return !!r.loaded;
  } catch {
    return false;
  }
}

/** ad দেখায়। ইউজার পুরো ভিডিও দেখলে true; না দেখলে বা ad না থাকলে false। */
export async function showRewarded(): Promise<boolean> {
  if (!isNativeAdsSupported()) return false;
  try {
    const r = await RewardedAds.show();
    return !!r.rewarded;
  } catch {
    return false;
  }
}
