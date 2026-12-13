import React, { useRef, useState } from "react";
import { X, Camera, Loader2 } from "lucide-react";
import type { SupportedLanguage } from "../types";
import { supabase } from "../supabase";
import { uploadToCloudinary } from "../utils/cloudinary";
import { sanitizeText } from "../utils/sanitizer";

type Opt = { id: string; bn: string; en: string };
export const SHOP_CATS: Opt[] = [
  { id: "accessories", bn: "এক্সেসরিজ", en: "Accessories" },
  { id: "tyres", bn: "টায়ার ও চাকা", en: "Tyres & wheels" },
  { id: "electrical", bn: "ইলেকট্রিক্যাল", en: "Electrical" },
  { id: "tools", bn: "টুলস", en: "Tools" },
  { id: "car_care", bn: "কার কেয়ার", en: "Car care" },
  { id: "audio", bn: "অডিও ও গ্যাজেট", en: "Audio & gadgets" },
  { id: "other", bn: "অন্যান্য", en: "Other" },
];
export const DELIVERY: Opt[] = [
  { id: "courier", bn: "কুরিয়ারে সারা দেশে", en: "Courier, all Bangladesh" },
  { id: "dhaka", bn: "শুধু ঢাকায়", en: "Dhaka only" },
  { id: "pickup", bn: "নিজে এসে নেবেন", en: "Pickup only" },
];
const PAYMENT: Opt[] = [
  { id: "cod", bn: "ক্যাশ অন ডেলিভারি", en: "Cash on delivery" },
  { id: "mobile", bn: "বিকাশ / নগদ", en: "bKash / Nagad" },
  { id: "pickup", bn: "নিজে এসে টাকা দেবেন", en: "Pay at pickup" },
];
const toEn = (s: string) => String(s || "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "");
const normPhone = (s: string) => {
  let d = toEn(s);
  if (d.startsWith("880")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return d;
};
const IN = "w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 outline-none rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100";
const Chip = ({ on, onClick, children }: any) => (
  <button type="button" onClick={onClick} className={"px-3 py-1.5 rounded-full border text-xs cursor-pointer " + (on ? "bg-amber-500 text-slate-950 border-amber-500 font-bold" : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300")}>{children}</button>
);
const Field = ({ label, children }: any) => (
  <div><span className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">{label}</span>{children}</div>
);

interface Props { language: SupportedLanguage; currentUser: any; onClose: () => void; onPosted: () => void; onLoginPrompt?: () => void; }

export default function ShopProductForm({ language, currentUser, onClose, onPosted, onLoginPrompt }: Props) {
  const L = (b: string, e: string) => (language === "bn" ? b : e);
  const nm = (o: Opt) => (language === "bn" ? o.bn : o.en);
  const fileRef = useRef<HTMLInputElement>(null);
  const [imgs, setImgs] = useState<{ file: File; url: string }[]>([]);
  const [f, setF] = useState<Record<string, string>>({ title: "", price: "", oldPrice: "", stock: "", fits: "", warranty: "", description: "", location: "", phone: normPhone(currentUser?.phoneNumber || "") });
  const [cat, setCat] = useState("");
  const [cond, setCond] = useState("new");
  const [delivery, setDelivery] = useState("courier");
  const [pay, setPay] = useState<string[]>(["cod"]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: string) => (e: any) => setF((p) => ({ ...p, [k]: e.target.value }));
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fs = Array.from(e.target.files || []).filter((x) => x.type.startsWith("image/"));
    e.target.value = "";
    setImgs((p) => [...p, ...fs.map((x) => ({ file: x, url: URL.createObjectURL(x) }))].slice(0, 5));
  };

  const submit = async () => {
    setErr("");
    const uid = currentUser?.uid;
    if (!uid) { if (onLoginPrompt) onLoginPrompt(); return; }
    const t = sanitizeText(f.title).trim();
    const p = Number(toEn(f.price));
    const op = Number(toEn(f.oldPrice)) || 0;
    const ph = normPhone(f.phone);
    const bad = imgs.length === 0 ? L("কমপক্ষে একটা ছবি দিন", "Add at least one photo")
      : t.length < 3 ? L("পণ্যের নাম লিখুন", "Enter the product name")
      : !cat ? L("ক্যাটাগরি বাছুন", "Choose a category")
      : !(p > 0 && p < 1e8) ? L("সঠিক দাম লিখুন", "Enter a valid price")
      : !f.location.trim() ? L("লোকেশন (জেলা) লিখুন", "Enter your location")
      : !/^01[3-9]\d{8}$/.test(ph) ? L("সঠিক মোবাইল নম্বর দিন (০১...)", "Enter a valid mobile number") : "";
    if (bad) { setErr(bad); return; }
    setBusy(true);
    try {
      const urls = await Promise.all(imgs.map((i) => uploadToCloudinary(i.file)));
      const info: any = { condition: cond, delivery, payment: pay };
      if (op > p) info.oldPrice = op;
      const st = Number(toEn(f.stock));
      if (st > 0 && st < 1e5) info.stock = st;
      const fits = sanitizeText(f.fits).trim().slice(0, 80);
      if (fits) info.fits = fits;
      const w = sanitizeText(f.warranty).trim().slice(0, 60);
      if (w) info.warranty = w;
      const desc = sanitizeText(f.description).trim().slice(0, 2500);
      const { data, error } = await supabase.from("listings").insert({
        title: t, model: t, category: "online_shop", sub_category: cat, brand: "", price: p,
        description: desc || t, location: sanitizeText(f.location).trim().slice(0, 80), images: urls,
        seller_id: uid, seller_name: currentUser?.displayName || L("বেনামী", "Anonymous"),
        type: "shop", shop_info: info,
      }).select("id").single();
      if (error) throw error;
      await supabase.from("listing_contacts").insert({ listing_id: data.id, seller_id: uid, phone: ph });
      onPosted();
    } catch (e: any) {
      console.error("shop post failed:", e);
      setErr(e?.code === "P0001" || /cooldown/i.test(String(e?.message)) ? L("৩০ সেকেন্ড পর আবার পোস্ট করুন", "Please wait 30 seconds between posts") : L("পোস্ট হয়নি, আবার চেষ্টা করুন", "Could not post, try again"));
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[130] bg-slate-50 dark:bg-slate-950 flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <h2 className="text-base font-black text-slate-900 dark:text-white">{L("পণ্য পোস্ট করুন", "Post a product")}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 text-slate-500 cursor-pointer"><X className="w-6 h-6" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        <Field label={L("ছবি (সর্বোচ্চ ৫টা) *", "Photos (up to 5) *")}>
          <div className="flex gap-2 flex-wrap">
            {imgs.map((im, i) => (
              <div key={i} className="relative w-16 h-16 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800">
                <img src={im.url} alt="" className="w-full h-full object-cover" />
                {i === 0 && <span className="absolute bottom-0 inset-x-0 text-[9px] font-bold text-center bg-amber-500 text-slate-950">{L("মূল", "Main")}</span>}
                <button type="button" onClick={() => setImgs((p) => p.filter((_, k) => k !== i))} className="absolute top-0 right-0 bg-black/60 text-white rounded-bl-lg p-0.5 cursor-pointer"><X className="w-3 h-3" /></button>
              </div>
            ))}
            {imgs.length < 5 && <button type="button" onClick={() => fileRef.current?.click()} className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400 cursor-pointer"><Camera className="w-6 h-6" /></button>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={pick} />
        </Field>
        <Field label={L("পণ্যের নাম *", "Product name *")}><input className={IN} value={f.title} maxLength={120} onChange={set("title")} placeholder={L("যেমন: ১২ ভোল্ট জোরালো হর্ন", "e.g. 12V loud horn")} /></Field>
        <Field label={L("ক্যাটাগরি *", "Category *")}><div className="flex gap-2 flex-wrap">{SHOP_CATS.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{nm(c)}</Chip>)}</div></Field>
        <Field label={L("অবস্থা *", "Condition *")}>
          <div className="flex gap-2"><Chip on={cond === "new"} onClick={() => setCond("new")}>{L("নতুন", "New")}</Chip><Chip on={cond === "used"} onClick={() => setCond("used")}>{L("ব্যবহৃত", "Used")}</Chip></div>
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label={L("দাম ৳ *", "Price ৳ *")}><input className={IN} inputMode="numeric" value={f.price} onChange={set("price")} /></Field>
          <Field label={L("আগের দাম", "Old price")}><input className={IN} inputMode="numeric" value={f.oldPrice} onChange={set("oldPrice")} /></Field>
          <Field label={L("স্টক", "Stock")}><input className={IN} inputMode="numeric" value={f.stock} onChange={set("stock")} /></Field>
        </div>
        <Field label={L("কোন গাড়ি/বাইকের জন্য? (ঐচ্ছিক)", "Fits which car or bike? (optional)")}><input className={IN} value={f.fits} maxLength={80} onChange={set("fits")} placeholder="Toyota Axio" /></Field>
        <Field label={L("ডেলিভারি", "Delivery")}><div className="flex gap-2 flex-wrap">{DELIVERY.map((d) => <Chip key={d.id} on={delivery === d.id} onClick={() => setDelivery(d.id)}>{nm(d)}</Chip>)}</div></Field>
        <Field label={L("পেমেন্ট (ক্রেতার সাথে নিজে মিটিয়ে নেবেন)", "Payment (settled with the buyer)")}>
          <div className="flex gap-2 flex-wrap">{PAYMENT.map((d) => <Chip key={d.id} on={pay.includes(d.id)} onClick={() => setPay((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]))}>{nm(d)}</Chip>)}</div>
        </Field>
        <Field label={L("ওয়ারেন্টি (ঐচ্ছিক)", "Warranty (optional)")}><input className={IN} value={f.warranty} maxLength={60} onChange={set("warranty")} /></Field>
        <Field label={L("বিবরণ (ব্র্যান্ড, মাপ, বিশেষত্ব)", "Details (brand, size, features)")}><textarea className={IN + " h-24 resize-none"} value={f.description} maxLength={2500} onChange={set("description")} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={L("লোকেশন (জেলা) *", "Location *")}><input className={IN} value={f.location} maxLength={80} onChange={set("location")} /></Field>
          <Field label={L("মোবাইল নম্বর *", "Mobile number *")}><input className={IN} inputMode="tel" value={f.phone} onChange={set("phone")} /></Field>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{L("টাকা লেনদেন ও ডেলিভারি আপনি ও ক্রেতা নিজেরা মিটিয়ে নেবেন, অ্যাপ টাকা ধরে না। প্রথম ৩ মাস পোস্ট করা সম্পূর্ণ ফ্রি।", "Payment and delivery are settled between you and the buyer. Posting is free for the first 3 months.")}</p>
      </div>
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
        {err && <p className="text-xs font-bold text-red-500 mb-2">{err}</p>}
        <button type="button" onClick={submit} disabled={busy} className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-black text-base flex items-center justify-center gap-2 cursor-pointer">
          {busy && <Loader2 className="w-5 h-5 animate-spin" />}{busy ? L("পোস্ট হচ্ছে...", "Posting...") : L("পণ্য পোস্ট করুন (ফ্রি)", "Post product (free)")}
        </button>
      </div>
    </div>
  );
}
