import React, { useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { SupportedLanguage } from "../types";
import { CITIES } from "../translations";
import { sanitizeText, validateBanglaPhone } from "../utils/sanitizer";
import { supabase } from "../supabase";
import { uploadToCloudinary } from "../utils/cloudinary";
import { compressImageToBlob } from "./AuthModal";

interface CompleteProfileModalProps {
  isOpen: boolean;
  language: SupportedLanguage;
  uid: string;
  initialName?: string;
  initialPicture?: string;
  // "edit" = My Shop থেকে এডিট (বন্ধ করা যায়, ফোন/শহর আগে থেকে বসানো); "complete" = Google-এর পর প্রথমবার
  mode?: "complete" | "edit";
  initialPhone?: string;
  initialCity?: string;
  onClose?: () => void;
  onDone: (profile: { name: string; phone: string; profilePicture: string; city?: string }) => void;
}

// বাংলা সংখ্যা (০-৯) ইংরেজিতে রূপান্তর
const toEnglishDigits = (str: string): string => {
  const bnDigits = "০১২৩৪৫৬৭৮৯";
  return str.replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));
};

// Google দিয়ে প্রথমবার ঢোকার পর নাম, ছবি আর মোবাইল নম্বর নেওয়ার পাতা।
export function CompleteProfileModal({ isOpen, language, uid, initialName, initialPicture, mode = "complete", initialPhone, initialCity, onClose, onDone }: CompleteProfileModalProps) {
  const bn = language === "bn";
  const isEdit = mode === "edit";
  const [name, setName] = useState(initialName && initialName !== "User" ? initialName : "");
  const [phone, setPhone] = useState(toEnglishDigits(initialPhone || ""));
  const [city, setCity] = useState(initialCity || "");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(initialPicture || null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isHeic = lower.endsWith(".heic") || lower.endsWith(".heif") || file.type === "image/heic" || file.type === "image/heif";
    if (!file.type.startsWith("image/") && !isHeic) {
      setError(bn ? "শুধু ছবি ফাইল দিতে পারবেন" : "Only image files are allowed");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(bn ? "ছবির সাইজ ১০MB এর কম হতে হবে" : "Photo must be under 10MB");
      return;
    }
    setError("");
    setPhotoFile(file);
    if (photoPreview && photoPreview.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const cleanName = sanitizeText(name.trim(), 50);
    const cleanPhone = toEnglishDigits(phone).replace(/\D/g, "");
    const cleanCity = sanitizeText(city.trim(), 80);
    if (!cleanName) {
      setError(bn ? "আপনার নাম দিন" : "Enter your name");
      return;
    }
    if (!validateBanglaPhone(cleanPhone)) {
      setError(bn ? "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন" : "Enter a valid 11-digit phone number");
      return;
    }
    if (!photoFile && !photoPreview) {
      setError(bn ? "একটি প্রোফাইল ছবি দিন" : "Please add a profile photo");
      return;
    }
    setSaving(true);
    try {
      let profilePicture = photoPreview && !photoFile ? photoPreview : "";
      if (photoFile) {
        const blob = await compressImageToBlob(photoFile);
        const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("upload/timeout")), 60000));
        profilePicture = await Promise.race([uploadToCloudinary(blob), timeout]);
      }
      const { error: saveError } = await supabase
        .from("users")
        .upsert({ uid, name: cleanName, phone: cleanPhone, profile_picture: profilePicture, ...(isEdit || cleanCity ? { city: cleanCity || null } : {}) }, { onConflict: "uid" });
      if (saveError) throw saveError;
      onDone({ name: cleanName, phone: cleanPhone, profilePicture, ...(isEdit || cleanCity ? { city: cleanCity } : {}) });
    } catch (err: any) {
      console.error("Complete profile failed:", err);
      setError(
        err?.message === "upload/timeout"
          ? (bn ? "ছবি আপলোড আটকে গেছে। আবার চেষ্টা করুন।" : "Photo upload timed out. Please try again.")
          : (bn ? "সেভ করা যায়নি। আবার চেষ্টা করুন।" : "Could not save. Please try again.")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <form onSubmit={submit} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4 relative">
        {isEdit && onClose && (
          <button type="button" onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <X className="w-5 h-5" />
          </button>
        )}
        <div className="text-center">
          <h2 className="text-xl font-black text-slate-900 dark:text-white">
            {isEdit ? (bn ? "প্রোফাইল এডিট করুন" : "Edit Profile") : (bn ? "প্রোফাইল সম্পূর্ণ করুন" : "Complete Your Profile")}
          </h2>
          <p className="text-xs text-slate-500 mt-1">{bn ? "ক্রেতারা যোগাযোগ করতে এই তথ্য দেখবে।" : "Buyers will see this to contact you."}</p>
        </div>

        {error && <div className="p-3 bg-red-500/10 text-red-600 rounded-lg text-xs text-center">{error}</div>}

        <div className="flex justify-center">
          <button type="button" onClick={() => fileRef.current?.click()}
            className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center bg-slate-50 dark:bg-slate-800">
            {photoPreview ? (
              <>
                <img src={photoPreview} alt="preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                <span className="absolute bottom-0 inset-x-0 bg-slate-900/60 text-white flex items-center justify-center py-1">
                  <Camera className="w-3.5 h-3.5" />
                </span>
              </>
            ) : (
              <>
                <Camera className="w-6 h-6 text-slate-400" />
                <div className="absolute bottom-0 inset-x-0 bg-black/50 text-white text-[9px] font-bold text-center py-0.5">{bn ? "ছবি দিন" : "Add Photo"}</div>
              </>
            )}
          </button>
          <input type="file" ref={fileRef} onChange={onPhoto} accept="image/*" className="hidden" />
        </div>

        <div>
          <label className="text-[10px] font-bold block mb-1 text-slate-500">{bn ? "আপনার নাম *" : "Name *"}</label>
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm border rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
            placeholder={bn ? "আপনার নাম লিখুন" : "Your name"} />
        </div>

        <div>
          <label className="text-[10px] font-bold block mb-1 text-slate-500">{bn ? "মোবাইল নম্বর *" : "Mobile Number *"}</label>
          <input type="tel" required value={phone} onChange={(e) => setPhone(toEnglishDigits(e.target.value))}
            className="w-full px-3 py-2 text-sm border rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
            placeholder="01XXXXXXXXX" />
        </div>

        <div>
          <label className="text-[10px] font-bold block mb-1 text-slate-500">{bn ? "ঠিকানা / শহর" : "Address / City"}</label>
          <input type="text" list="gb-city-options" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80}
            className="w-full px-3 py-2 text-sm border rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
            placeholder={bn ? "যেমন: ঢাকা, মিরপুর" : "e.g. Dhaka, Mirpur"} />
          <datalist id="gb-city-options">
            {CITIES.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>

        <button type="submit" disabled={saving}
          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-lg text-sm flex items-center justify-center gap-2">
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {saving ? (bn ? "সেভ হচ্ছে..." : "Saving...") : (bn ? "সেভ করুন" : "Save")}
        </button>
      </form>
    </div>
  );
}
