package shop.garibazar.twa;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeAdsPlugin.class);
        registerPlugin(InterstitialAdsPlugin.class);
        registerPlugin(RewardedAdsPlugin.class);
        registerPlugin(DohHttpPlugin.class);
        registerPlugin(InstallReferrerPlugin.class);
        registerPlugin(GariBadgePlugin.class);
        registerPlugin(GariReviewPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
