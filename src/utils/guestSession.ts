import { supabase } from "../supabase";
import { nativeFetch } from "./nativeFetch";
import { apiUrl } from "./apiBase";

// লগআউট ইউজারের জন্য ফোন নম্বর দিয়ে গেস্ট অ্যাকাউন্ট (AddPartForm-এর মতোই)।
// false = নম্বরে আগে থেকেই আসল অ্যাকাউন্ট আছে, লগইন করতে হবে।
export async function ensureGuestSession(cleanPhone: string): Promise<boolean> {
  const callAuth = async (action: "signup" | "login", password: string, guest = false) => {
    const resp = await nativeFetch(apiUrl("/api/auth/phone"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, phone: cleanPhone, password, ...(guest ? { guest: true } : {}) }),
    });
    return { ok: resp.ok, data: await resp.json() } as { ok: boolean; data: any };
  };

  let saved: { phone: string; password: string } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem("gari_bazar_guest_cred") || "null");
  } catch (e) {}

  const guestSignup = async () => {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const password = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const r = await callAuth("signup", password, true);
    if (r.ok) {
      try {
        localStorage.setItem("gari_bazar_guest_cred", JSON.stringify({ phone: cleanPhone, password }));
      } catch (e) {}
    }
    return r;
  };

  let result: { ok: boolean; data: any };
  if (saved && saved.phone === cleanPhone) {
    result = await callAuth("login", saved.password);
    if (!result.ok) result = await guestSignup();
  } else {
    result = await guestSignup();
  }

  if (!result.ok) {
    if (result.data?.code === "ALREADY_REGISTERED") return false;
    throw new Error(result.data?.error || "Account could not be created");
  }

  await supabase.auth.setSession({
    access_token: result.data.access_token,
    refresh_token: result.data.refresh_token,
  });
  return true;
}
