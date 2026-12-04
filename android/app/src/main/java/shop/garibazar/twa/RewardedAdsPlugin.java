package shop.garibazar.twa;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;

/**
 * Rewarded ad: load() আগে থেকে ad রেডি রাখে, show() দেখায়।
 * ইউজার পুরো ভিডিও দেখলে (reward earned) show() { rewarded: true } দিয়ে resolve করে।
 * কিছুই reject করে না।
 */
@CapacitorPlugin(name = "RewardedAds")
public class RewardedAdsPlugin extends Plugin {

    private RewardedAd rewarded;
    private boolean loading = false;

    @PluginMethod
    public void load(PluginCall call) {
        final String adUnitId = call.getString("adUnitId");
        final JSObject ret = new JSObject();
        if (adUnitId == null) {
            ret.put("loaded", false);
            ret.put("error", "adUnitId is required");
            call.resolve(ret);
            return;
        }
        if (rewarded != null) {
            ret.put("loaded", true);
            call.resolve(ret);
            return;
        }
        if (loading) {
            ret.put("loaded", false);
            call.resolve(ret);
            return;
        }
        loading = true;
        getActivity().runOnUiThread(() ->
            RewardedAd.load(
                getContext(),
                adUnitId,
                new AdRequest.Builder().build(),
                new RewardedAdLoadCallback() {
                    @Override
                    public void onAdLoaded(RewardedAd ad) {
                        rewarded = ad;
                        loading = false;
                        JSObject r = new JSObject();
                        r.put("loaded", true);
                        call.resolve(r);
                    }

                    @Override
                    public void onAdFailedToLoad(LoadAdError error) {
                        rewarded = null;
                        loading = false;
                        JSObject r = new JSObject();
                        r.put("loaded", false);
                        r.put("error", error.getCode() + " " + error.getMessage());
                        call.resolve(r);
                    }
                }
            )
        );
    }

    @PluginMethod
    public void show(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            final RewardedAd ad = rewarded;
            if (ad == null) {
                JSObject r = new JSObject();
                r.put("rewarded", false);
                call.resolve(r);
                return;
            }
            rewarded = null; // একটা ad একবারই দেখানো যায়
            final boolean[] earned = { false };
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override
                public void onAdDismissedFullScreenContent() {
                    JSObject r = new JSObject();
                    r.put("rewarded", earned[0]);
                    call.resolve(r);
                }

                @Override
                public void onAdFailedToShowFullScreenContent(AdError error) {
                    JSObject r = new JSObject();
                    r.put("rewarded", false);
                    call.resolve(r);
                }
            });
            try {
                ad.show(getActivity(), rewardItem -> { earned[0] = true; });
            } catch (Exception e) {
                JSObject r = new JSObject();
                r.put("rewarded", false);
                call.resolve(r);
            }
        });
    }
}
