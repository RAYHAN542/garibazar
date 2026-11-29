import { createClient } from "@supabase/supabase-js";
import { applyCors } from "../_lib/cors.js";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabaseAdmin = createClient(SUPABASE_URL as string, SUPABASE_SERVICE_ROLE_KEY as string, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Sign-in must NOT use the shared admin client: supabase-js keeps the signed-in
// user's session on the client instance, so later "admin" queries on a warm
// instance could silently run as that user. Use a throwaway client instead.
function newSignInClient() {
  return createClient(SUPABASE_URL as string, SUPABASE_SERVICE_ROLE_KEY as string, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 10;

function normalizeBanglaPhone(raw: string): string | null {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  let local = digits;
  if (local.startsWith("880")) local = local.slice(3);
  if (local.startsWith("0")) local = local.slice(1);
  if (!/^1[3-9]\d{8}$/.test(local)) return null;
  return `+880${local}`;
}

function getClientIp(req: any): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) return fwd.split(",")[0].trim();
  if (Array.isArray(fwd) && fwd.length > 0) return fwd[0].split(",")[0].trim();
  return req.headers["x-real-ip"] || req.socket?.remoteAddress || "unknown";
}

async function isRateLimited(key: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("check_and_bump_rate_limit", {
    p_key: `auth_ip_${key}`,
    p_window_ms: RATE_LIMIT_WINDOW_MS,
    p_max_count: RATE_LIMIT_MAX,
  });
  if (error) {
    console.error("auth rate limit rpc failed:", error.message);
    return false;
  }
  return data !== true;
}

// 🔑 গেস্ট পুনরুদ্ধার: অ্যাকাউন্ট ছাড়া পোস্টে নম্বরে নিজে থেকে অ্যাকাউন্ট খোলা হয়, এলোমেলো পাসওয়ার্ড
// শুধু ওই ডিভাইসের localStorage-এ থাকে। অন্য ডিভাইস/ব্রাউজার/অ্যাপ বা ডাটা ক্লিয়ারে সেটা হারালে
// ইউজার নিজের নম্বরেই আটকে যেত। শুধু app_metadata.guest=true অ্যাকাউন্টে (আসল সাইন-আপ অ্যাকাউন্টে নয়)
// নতুন পাসওয়ার্ড বসিয়ে ঢুকতে দেওয়া হয়। app_metadata শুধু সার্ভার লিখতে পারে, ইউজার বদলাতে পারে না।
async function recoverGuestAccount(phone: string, password: string): Promise<any | null> {
  const digits = phone.replace(/^\+/, "");
  let found: any = null;
  for (let page = 1; page <= 10 && !found; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) { console.error("guest recover listUsers failed:", error.message); return null; }
    const users = data?.users || [];
    found = users.find((u: any) => String(u.phone || "").replace(/^\+/, "") === digits) || null;
    if (users.length < 1000) break;
  }
  if (!found || found.app_metadata?.guest !== true) return null;
  const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(found.id, { password, phone_confirm: true });
  if (updErr) { console.error("guest recover update failed:", updErr.message); return null; }
  const { data: sessionData, error: signInError } = await newSignInClient().auth.signInWithPassword({ phone, password });
  if (signInError || !sessionData.session) { console.error("guest recover signin failed:", signInError?.message); return null; }
  return sessionData;
}

async function handleSignup(req: any, res: any) {
  const phone = normalizeBanglaPhone(req.body?.phone);
  const password = String(req.body?.password || "");
  const isGuestSignup = req.body?.guest === true;

  if (!phone) {
    return res.status(400).json({ error: "সঠিক মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX)।" });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "পাসওয়ার্ড কমপক্ষে ৮ ক্যারেক্টার হতে হবে।" });
  }

  const { error: createError } = await supabaseAdmin.auth.admin.createUser({
    phone,
    password,
    phone_confirm: true,
    ...(isGuestSignup ? { app_metadata: { guest: true } } : {}),
  });

  if (createError) {
    if (createError.status === 422 || /already.*registered|already.*exists/i.test(createError.message || "")) {
      if (isGuestSignup) {
        const recovered = await recoverGuestAccount(phone, password);
        if (recovered) {
          return res.status(200).json({
            access_token: recovered.session.access_token,
            refresh_token: recovered.session.refresh_token,
            uid: recovered.user.id,
            phone,
          });
        }
      }
      return res.status(409).json({
        error: "এই নম্বরে আগে থেকেই অ্যাকাউন্ট আছে। লগইন করুন।",
        code: "ALREADY_REGISTERED",
      });
    }
    throw createError;
  }

  const { data: sessionData, error: signInError } = await newSignInClient().auth.signInWithPassword({ phone, password });
  if (signInError || !sessionData.session) throw signInError || new Error("no session after signup");

  await supabaseAdmin.from("users").upsert(
    { uid: sessionData.user.id, phone, created_at: new Date().toISOString() },
    { onConflict: "uid" }
  );

  return res.status(200).json({
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
    uid: sessionData.user.id,
    phone,
  });
}

async function handleLogin(req: any, res: any) {
  const phone = normalizeBanglaPhone(req.body?.phone);
  const password = String(req.body?.password || "");

  if (!phone || !password) {
    return res.status(400).json({ error: "মোবাইল নম্বর ও পাসওয়ার্ড দিন।" });
  }

  const { data: lockUntil, error: reserveErr } = await supabaseAdmin.rpc("reserve_login_attempt", {
    p_phone: phone,
    p_max: MAX_FAILED_ATTEMPTS,
    p_lock_ms: LOCK_DURATION_MS,
  });
  if (reserveErr) {
    console.error("reserve_login_attempt failed:", reserveErr.message);
  } else if (lockUntil) {
    const waitMin = Math.max(1, Math.ceil((new Date(lockUntil as string).getTime() - Date.now()) / 60000));
    return res.status(429).json({
      error: `অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। ${waitMin} মিনিট পর আবার চেষ্টা করুন।`,
    });
  }

  const { data: sessionData, error } = await newSignInClient().auth.signInWithPassword({ phone, password });

  if (error) {
    if (/invalid login credentials/i.test(error.message || "")) {
      return res.status(400).json({ error: "ভুল পাসওয়ার্ড অথবা এই নম্বরে কোনো অ্যাকাউন্ট নেই।" });
    }
    throw error;
  }

  await supabaseAdmin.from("login_lockouts").update({ failed_attempts: 0, lock_until: null }).eq("phone", phone);

  return res.status(200).json({
    access_token: sessionData.session!.access_token,
    refresh_token: sessionData.session!.refresh_token,
    uid: sessionData.user!.id,
    phone,
  });
}

async function handleReset(req: any, res: any) {
  const phone = normalizeBanglaPhone(req.body?.phone);
  const password = String(req.body?.password || "");
  if (!phone) {
    return res.status(400).json({ error: "সঠিক মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX)।" });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "পাসওয়ার্ড কমপক্ষে ৮ ক্যারেক্টার হতে হবে।" });
  }
  const digits = phone.replace(/^\+/, "");
  let found: any = null;
  for (let page = 1; page <= 10 && !found; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = data?.users || [];
    found = users.find((u: any) => String(u.phone || "").replace(/^\+/, "") === digits) || null;
    if (users.length < 1000) break;
  }
  if (!found) {
    return res.status(404).json({ error: "এই নম্বরে কোনো অ্যাকাউন্ট নেই।", code: "NOT_REGISTERED" });
  }
  const { data: adminRow } = await supabaseAdmin.from("admins").select("uid").eq("uid", found.id).maybeSingle();
  if (adminRow) {
    return res.status(403).json({ error: "এই অ্যাকাউন্টের পাসওয়ার্ড এখানে রিসেট করা যাবে না।" });
  }
  const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(found.id, { password, phone_confirm: true });
  if (updErr) throw updErr;
  await supabaseAdmin.from("login_lockouts").update({ failed_attempts: 0, lock_until: null }).eq("phone", phone);
  const { data: sd, error: siErr } = await newSignInClient().auth.signInWithPassword({ phone, password });
  if (siErr || !sd.session) throw siErr || new Error("no session after reset");
  return res.status(200).json({
    access_token: sd.session.access_token,
    refresh_token: sd.session.refresh_token,
    uid: sd.user.id,
    phone,
  });
}

export default async function handler(req: any, res: any) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const clientIp = getClientIp(req);
    if (await isRateLimited(clientIp)) {
      return res.status(429).json({ error: "অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।" });
    }

    const action = req.body?.action;
    if (action === "signup") return await handleSignup(req, res);
    if (action === "login") return await handleLogin(req, res);
    if (action === "reset") return await handleReset(req, res);
    return res.status(400).json({ error: "Invalid action." });
  } catch (err: any) {
    console.error("phone auth failed:", err);
    return res.status(500).json({ error: "অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।" });
  }
}
