import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { App } from "@capacitor/app";
import { supabase } from "../supabase";

// Google/Facebook লগইন অ্যাপের WebView-তে আটকায়, তাই Chrome ট্যাবে খোলা হয়
// এবং এই লিংক দিয়ে অ্যাপে ফিরে আসে (AndroidManifest-এ intent-filter আছে)।
export const NATIVE_OAUTH_REDIRECT = "shop.garibazar.twa://auth-callback";

export async function startNativeOAuthLogin(provider: "google" | "facebook"): Promise<void> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: NATIVE_OAUTH_REDIRECT,
      skipBrowserRedirect: true,
      queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
    },
  });
  if (error || !data?.url) throw error || new Error("no oauth url");
  await Browser.open({ url: data.url });
}

export const startNativeGoogleLogin = () => startNativeOAuthLogin("google");

export function registerNativeOAuthListener(onDone?: () => void): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  let handle: { remove: () => Promise<void> } | null = null;
  let cancelled = false;
  App.addListener("appUrlOpen", async (ev: { url: string }) => {
    const url = ev?.url || "";
    if (!url.startsWith(NATIVE_OAUTH_REDIRECT)) return;
    try {
      const part = url.includes("#") ? url.split("#")[1] : (url.split("?")[1] || "");
      const params = new URLSearchParams(part);
      const at = params.get("access_token");
      const rt = params.get("refresh_token");
      try { await Browser.close(); } catch (e) {}
      if (at && rt) {
        await supabase.auth.setSession({ access_token: at, refresh_token: rt });
      }
    } catch (e) {
      console.warn("Native OAuth login callback failed");
    } finally {
      if (onDone) onDone();
    }
  }).then((h) => {
    if (cancelled) h.remove();
    else handle = h;
  });
  return () => {
    cancelled = true;
    if (handle) handle.remove();
  };
}

// Facebook লগইন বাটন: Meta অ্যাপ Live না হওয়া পর্যন্ত লুকানো। চালু করতে true করুন।
export const SHOW_FACEBOOK_LOGIN = false;
