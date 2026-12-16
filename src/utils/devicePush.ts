import { isGariBadgeAvailable } from "./gariBadge";
import { PushNotifications } from "@capacitor/push-notifications";
import { supabase } from "../supabase";
import { loadInterest } from "./feedRanker";
import { savedSearchesPayload } from "./savedSearches";

// ---------------------------------------------------------------------------
// 🔔 লগইন ছাড়া ক্রেতার জন্য পুশ নোটিফিকেশন (পছন্দের গাড়ির অ্যালার্ট)।
//
// আগে ডিভাইসের পুশ টোকেন শুধু লগইন করা ইউজারের `users.fcm_token` এ যেত, আর
// ফোনের অনুমতিও শুধু লগইনের সময় চাওয়া হতো -- তাই লগইনহীন ডিভাইসে পুশ পাঠানোর
// উপায় ছিল না। এখন টোকেন আর পছন্দ (ব্র্যান্ড/মডেল) `device_push_tokens` টেবিলে
// (register_device_push RPC দিয়ে) জমা হয়; কোনো অ্যাকাউন্ট লাগে না।
// ---------------------------------------------------------------------------

const DEVICE_KEY = "gb_device_id";
const ASK_KEY = "gb_notif_ask_v1";
const NATIVE_PUSH_STATUS_KEY = "gari_bazar_native_push_status";
const LAST_SENT_KEY = "gb_push_last_sent";
// নোটিফিকেশন চালু না থাকলে প্রতিদিন অ্যাপে ঢুকলে একবার পপআপ (চালু করলে আর নয়)

export type PushPerm = "granted" | "denied" | "default" | "unsupported";

export const isNativeDevice = (): boolean => {
  try {
    const c = (window as any).Capacitor;
    return !!c && typeof c.isNativePlatform === "function" && c.isNativePlatform();
  } catch (_) {
    return false;
  }
};

// trackAppInstall.ts এর মতোই একই চাবিতে ডিভাইস আইডি (না থাকলে বানায়)
function getDeviceId(): string {
  let id = "";
  try { id = localStorage.getItem(DEVICE_KEY) || ""; } catch (_) {}
  if (!/^[A-Za-z0-9-]{16,64}$/.test(id)) {
    const c: any = (globalThis as any).crypto;
    id =
      c && typeof c.randomUUID === "function"
        ? c.randomUUID()
        : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    try { localStorage.setItem(DEVICE_KEY, id); } catch (_) {}
  }
  return id;
}

function topEntries(map: Record<string, number>, n: number): Record<string, number> {
  return Object.fromEntries(
    Object.entries(map || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, v]) => [k, Math.round(v * 100) / 100])
  );
}

// সার্ভারে যাবে শুধু ব্র্যান্ড/মডেল/গড় দাম -- কোনো নাম, নম্বর বা লিস্টিং নয়
function interestsPayload() {
  const it = loadInterest();
  return {
    b: topEntries(it.b, 8),
    m: topEntries(it.m, 8),
    p: it.pW > 0 ? Math.round(it.pSum / it.pW) : 0,
    v: isGariBadgeAvailable() ? 2 : 1,
    ss: savedSearchesPayload(),
  };
}

export async function checkPushPerm(): Promise<PushPerm> {
  if (!isNativeDevice()) return "unsupported";
  try {
    const p = await PushNotifications.checkPermissions();
    if (p.receive === "granted") return "granted";
    if (p.receive === "denied") return "denied";
    return "default";
  } catch (_) {
    return "unsupported";
  }
}

let syncing = false;
let syncedThisSession = false;
let sessionToken = "";
let retryTimer: any = null;

// register_device_push কখন যাবে (রিকোয়েস্ট ও লগ বাঁচানোর নিয়ম):
//  - টোকেন বা সেভ-সার্চ বদলালে: সাথে সাথে
//  - পছন্দের ব্র্যান্ড-মডেলের তালিকা বা ক্রম সত্যিই বদলালে: ঘণ্টায় সর্বোচ্চ ১ বার
//  - কিছুই না বদলালে: দিনে ১ বার (সার্ভারে ৬০ দিন না এলে ডিভাইস বাদ পড়ে)
// শুধু ভিউয়ের ওজন বাড়লে কিছু পাঠানো হয় না, কারণ সার্ভারের matching_devices দেখে শুধু
// ব্র্যান্ডের তালিকা, মডেলের ক্রম (ওজন ২ বা বেশি) আর সেভ-সার্চ।
const CHANGED_GAP_MS = 60 * 60 * 1000;
const SAME_GAP_MS = 24 * 60 * 60 * 1000;

function coarseSig(p: any): string {
  const b = Object.keys((p && p.b) || {}).sort();
  const m = Object.entries(((p && p.m) || {}) as Record<string, number>)
    .sort((x, y) => (Number(y[1]) - Number(x[1])) || (x[0] < y[0] ? -1 : 1))
    .map(([k, v]) => k + (Number(v) >= 2 ? "!" : ""));
  return JSON.stringify([b, m, p && p.v]);
}

function readLast(): { sig: string; ss: string; t: number; token: string } {
  try {
    const o = JSON.parse(localStorage.getItem(LAST_SENT_KEY) || "{}");
    return { sig: String(o.sig || ""), ss: String(o.ss || ""), t: Number(o.t) || 0, token: String(o.token || "") };
  } catch (_) {
    return { sig: "", ss: "", t: 0, token: "" };
  }
}

function scheduleRetry(ms: number) {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void syncDeviceToken(true);
  }, Math.min(ms + 1000, 2 * 60 * 60 * 1000));
}

async function pushToServer(token: string): Promise<void> {
  const payload = interestsPayload();
  const sig = coarseSig(payload);
  const ss = JSON.stringify((payload as any).ss || []);
  const last = readLast();
  const age = Date.now() - last.t;
  const mustNow = token !== last.token || ss !== last.ss;
  if (!mustNow) {
    const changed = sig !== last.sig;
    const gap = changed ? CHANGED_GAP_MS : SAME_GAP_MS;
    if (age < gap) {
      if (changed) scheduleRetry(gap - age);
      return;
    }
  }
  const { error } = await supabase.rpc("register_device_push", {
    p_device_id: getDeviceId(),
    p_token: token,
    p_interests: payload,
  });
  if (error) return;
  try { localStorage.setItem(LAST_SENT_KEY, JSON.stringify({ sig, ss, t: Date.now(), token })); } catch (_) {}
}

/** অনুমতি থাকলে ডিভাইসের টোকেন + আগ্রহ সার্ভারে জমা দেয় (নিয়ম ওপরে)। force=true হলে এই সেশনে আবারও চেষ্টা। */
export async function syncDeviceToken(force = false): Promise<void> {
  if (!isNativeDevice() || syncing) return;
  if (syncedThisSession && !force) return;
  syncing = true;
  try {
    const perm = await PushNotifications.checkPermissions();
    if (perm.receive !== "granted") return;
    // টোকেন সেশনে একবারই ফোন থেকে নিই। বারবার register() ডাকলে registration ইভেন্ট ছুটে
    // usePushNotifications-এর users টেবিলের PATCH-ও বারবার চলত।
    if (sessionToken) {
      await pushToServer(sessionToken);
      syncedThisSession = true;
      return;
    }
    let handle: { remove: () => Promise<void> } | null = null;
    handle = await PushNotifications.addListener("registration", async (token) => {
      try {
        if (token?.value) {
          sessionToken = token.value;
          await pushToServer(token.value);
          syncedThisSession = true;
        }
      } catch (_) {
        // নেটওয়ার্ক না থাকলে চুপচাপ বাদ, পরের বার খুললে আবার চেষ্টা হবে
      }
      try { await handle?.remove(); } catch (_) {}
    });
    await PushNotifications.register();
  } catch (_) {
    // পুশ কখনো অ্যাপ ভাঙবে না
  } finally {
    syncing = false;
  }
}

/** ফোনের আসল অনুমতি চায় (প্রথমবার)। সফল হলে টোকেন জমা দেয়। */
export async function requestDevicePush(): Promise<PushPerm> {
  if (!isNativeDevice()) return "unsupported";
  try {
    let p = await PushNotifications.checkPermissions();
    if (p.receive === "prompt" || p.receive === "prompt-with-rationale") {
      p = await PushNotifications.requestPermissions();
    }
    const result: PushPerm = p.receive === "granted" ? "granted" : "denied";
    try { localStorage.setItem(NATIVE_PUSH_STATUS_KEY, result); } catch (_) {}
    if (result === "granted") await syncDeviceToken(true);
    return result;
  } catch (_) {
    return "unsupported";
  }
}

// ---- নরম পপআপ কবে দেখানো হবে (প্রথমবার, তারপর ২/৫/১০ দিন পরে, সর্বোচ্চ ৩ বার আবার) ----

export function shouldAutoAsk(): boolean {
  try {
    const s = JSON.parse(localStorage.getItem(ASK_KEY) || "{}");
    const n = Number(s.n) || 0;
    const last = Number(s.last) || 0;
    if (n === 0) return true;
    return new Date(last).toDateString() !== new Date().toDateString();
  } catch (_) {
    return false;
  }
}

export function recordAsked(): void {
  try {
    const s = JSON.parse(localStorage.getItem(ASK_KEY) || "{}");
    localStorage.setItem(ASK_KEY, JSON.stringify({ n: (Number(s.n) || 0) + 1, last: Date.now() }));
  } catch (_) {}
}

// 🎯 পছন্দ বদলালে (গাড়ি খোলা/সেভ/সার্চ) ২০ সেকেন্ড পরে সার্ভারে পাঠাই, যাতে অ্যাপ আবার না খুললেও নোটিফিকেশন ঠিক মেলে
let interestTimer: any = null;
try {
  window.addEventListener("gb:interest-changed", () => {
    if (!isNativeDevice()) return;
    if (interestTimer) clearTimeout(interestTimer);
    interestTimer = setTimeout(() => { void syncDeviceToken(true); }, 120000); // ২ মিনিট
  });
} catch (_) {}
