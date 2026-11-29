// অ্যাকাউন্ট ছাড়া পোস্ট: নম্বরে আগের গেস্ট অ্যাকাউন্ট থাকলে (পাসওয়ার্ড হারানো) সার্ভার নতুন পাসওয়ার্ড দিয়ে ঢুকিয়ে দেবে।
const fs = require("fs");
const API = "api/auth/phone.ts";
const FORM = "src/components/AddPartForm.tsx";
const LOG = "AI_LOG.md";
let api = fs.readFileSync(API, "utf8");
let form = fs.readFileSync(FORM, "utf8");
if (api.includes("recoverGuestAccount")) { console.log("ALREADY_PATCHED"); process.exit(0); }
function rep(src, from, to, label) {
  const n = src.split(from).length - 1;
  if (n !== 1) { console.error("ANCHOR_FAIL(" + n + "): " + label); process.exit(1); }
  return src.replace(from, () => to);
}

// ---------- api/auth/phone.ts ----------
api = rep(api, "async function handleSignup(req: any, res: any) {\n  const phone = normalizeBanglaPhone(req.body?.phone);\n  const password = String(req.body?.password || \"\");\n",
`// 🔑 গেস্ট পুনরুদ্ধার: অ্যাকাউন্ট ছাড়া পোস্টে নম্বরে নিজে থেকে অ্যাকাউন্ট খোলা হয়, এলোমেলো পাসওয়ার্ড
// শুধু ওই ডিভাইসের localStorage-এ থাকে। অন্য ডিভাইস/ব্রাউজার/অ্যাপ বা ডাটা ক্লিয়ারে সেটা হারালে
// ইউজার নিজের নম্বরেই আটকে যেত। শুধু app_metadata.guest=true অ্যাকাউন্টে (আসল সাইন-আপ অ্যাকাউন্টে নয়)
// নতুন পাসওয়ার্ড বসিয়ে ঢুকতে দেওয়া হয়। app_metadata শুধু সার্ভার লিখতে পারে, ইউজার বদলাতে পারে না।
async function recoverGuestAccount(phone: string, password: string): Promise<any | null> {
  const digits = phone.replace(/^\\+/, "");
  let found: any = null;
  for (let page = 1; page <= 10 && !found; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) { console.error("guest recover listUsers failed:", error.message); return null; }
    const users = data?.users || [];
    found = users.find((u: any) => String(u.phone || "").replace(/^\\+/, "") === digits) || null;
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
`, "signup head");
api = rep(api, "    password,\n    phone_confirm: true,\n  });\n\n  if (createError) {\n    if (createError.status === 422 || /already.*registered|already.*exists/i.test(createError.message || \"\")) {\n",
`    password,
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
`, "signup create");

// ---------- AddPartForm.tsx ----------
form = rep(form, "    const callAuth = async (action: \"signup\" | \"login\", password: string) => {",
  "    const callAuth = async (action: \"signup\" | \"login\", password: string, guest = false) => {", "callAuth sig");
form = rep(form, "        body: JSON.stringify({ action, phone: cleanPhone, password }),\n      });\n      return { ok: resp.ok, data: await resp.json() } as { ok: boolean; data: any };",
  "        body: JSON.stringify({ action, phone: cleanPhone, password, ...(guest ? { guest: true } : {}) }),\n      });\n      return { ok: resp.ok, data: await resp.json() } as { ok: boolean; data: any };", "callAuth body");
form = rep(form, `    let result: { ok: boolean; data: any };
    const hasSaved = !!saved && saved.phone === cleanPhone;
    if (hasSaved && saved) {
      result = await callAuth("login", saved.password);
    } else {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      const password = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      result = await callAuth("signup", password);
      if (result.ok) {
        try {
          localStorage.setItem("gari_bazar_guest_cred", JSON.stringify({ phone: cleanPhone, password }));
        } catch (e) {}
      }
    }

    if (!result.ok) {
      if (hasSaved || result.data?.code === "ALREADY_REGISTERED") return false;
      throw new Error(result.data?.error || "Account could not be created");
    }
`, `    // নতুন এলোমেলো পাসওয়ার্ডে গেস্ট সাইন-আপ। নম্বরে আগের গেস্ট অ্যাকাউন্ট থাকলে সার্ভার
    // পাসওয়ার্ড বদলে ঢুকিয়ে দেয় (পাসওয়ার্ড হারানো ডিভাইসের সমস্যা মেটাতে)।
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
    const hasSaved = !!saved && saved.phone === cleanPhone;
    if (hasSaved && saved) {
      result = await callAuth("login", saved.password);
      if (!result.ok) result = await guestSignup();
    } else {
      result = await guestSignup();
    }

    if (!result.ok) {
      if (result.data?.code === "ALREADY_REGISTERED") return false;
      throw new Error(result.data?.error || "Account could not be created");
    }
`, "ensureGuestSession body");

fs.writeFileSync(API, api);
fs.writeFileSync(FORM, form);
let log = fs.readFileSync(LOG, "utf8");
if (!log.endsWith("\n")) log += "\n";
log += "2026-11-25 | claude | অ্যাকাউন্ট ছাড়া পোস্টে 'এই নম্বরে অ্যাকাউন্ট আছে' আটকানো ঠিক: গেস্ট-অ্যাকাউন্ট (app_metadata.guest=true) পাসওয়ার্ড হারালে সার্ভার নতুন পাসওয়ার্ড বসিয়ে ঢুকিয়ে দেয়; আসল সাইন-আপ অ্যাকাউন্ট আগের মতোই লগইন চায়; পুরনো গেস্টদের ফ্ল্যাগ আলাদা SQL-এ | api/auth/phone.ts, src/components/AddPartForm.tsx\n";
fs.writeFileSync(LOG, log);
console.log("PATCH_OK");
