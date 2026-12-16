import { useEffect } from "react";
import { PushNotifications } from "@capacitor/push-notifications";
import { supabase } from "../supabase";

// Native push (Capacitor + FCM). Web-এ no-op।
export function usePushNotifications(uid: string | null | undefined) {
  useEffect(() => {
    if (!uid) return;
    const w = window as any;
    if (
      !w.Capacitor ||
      typeof w.Capacitor.isNativePlatform !== "function" ||
      !w.Capacitor.isNativePlatform()
    ) {
      return;
    }

    let cancelled = false;
    const handles: any[] = [];

    (async () => {
      try {
        let perm = await PushNotifications.checkPermissions();
        if (perm.receive === "prompt") {
          perm = await PushNotifications.requestPermissions();
        }
        if (perm.receive !== "granted") return;

        handles.push(
          await PushNotifications.addListener("registration", async (token) => {
            if (cancelled || !token?.value) return;
            // একই ইউজার+টোকেন ২৪ ঘণ্টায় একবারই users টেবিলে সেভ
            const savedKey = String(uid) + "|" + token.value;
            try {
              const sv = JSON.parse(localStorage.getItem("gb_fcm_saved_v1") || "{}");
              if (sv.k === savedKey && Date.now() - (Number(sv.t) || 0) < 24 * 60 * 60 * 1000) return;
            } catch (_) {}
            try {
              await supabase
                .from("users")
                .update({ fcm_token: token.value })
                .eq("uid", uid)
                .then(({ error }) => {
                  if (!error) {
                    try { localStorage.setItem("gb_fcm_saved_v1", JSON.stringify({ k: savedKey, t: Date.now() })); } catch (_) {}
                  }
                });
            } catch (e) {
              console.warn("Failed to save FCM token:", e);
            }
          })
        );
        handles.push(
          await PushNotifications.addListener("registrationError", (err: any) => {
            console.warn("FCM registration failed:", err);
          })
        );

        handles.push(
          await PushNotifications.addListener(
            "pushNotificationActionPerformed",
            (action: any) => {
              const data = action?.notification?.data || {};
              try {
                const n: any = action?.notification || {};
                const id = String(n.id || Date.now());
                const old = JSON.parse(localStorage.getItem("gari_push_inbox") || "[]");
                const list = [{ id, title: String(data.push_title || data.gb_title || n.title || ""), body: String(data.push_body || data.gb_body || n.body || ""), chatId: data.chatId ? String(data.chatId) : "", listingId: data.listingId ? String(data.listingId) : "", ts: Date.now() }, ...old.filter((x: any) => x.id !== id)];
                localStorage.setItem("gari_push_inbox", JSON.stringify(list.slice(0, 20)));
              } catch (_) {}
              window.dispatchEvent(new CustomEvent("gari_push_open", { detail: data }));
            }
          )
        );

        await PushNotifications.register();
      } catch (e) {
        console.warn("Push notifications error:", e);
      }
    })();

    return () => {
      cancelled = true;
      handles.forEach((h) => h?.remove?.());
    };
  }, [uid]);
}
