// পোস্ট ডিটেইলে "বিক্রিত" বক্সের নিচে মালিকের জন্য "পোস্ট ডিলিট করুন" বক্স যোগ করে।
const fs = require("fs");
const LDM = "src/components/ListingDetailModal.tsx";
const APP = "src/App.tsx";
const LOG = "AI_LOG.md";

let ldm = fs.readFileSync(LDM, "utf8");
let app = fs.readFileSync(APP, "utf8");

if (ldm.includes("handleDeletePost")) { console.log("ALREADY_PATCHED"); process.exit(0); }

function rep(src, from, to, label) {
  const n = src.split(from).length - 1;
  if (n !== 1) { console.error("ANCHOR_FAIL(" + n + "): " + label); process.exit(1); }
  return src.replace(from, () => to);
}

// ---- ListingDetailModal.tsx ----
ldm = rep(ldm, "Loader2, ShoppingBag, MessageSquare, Share2 }", "Loader2, ShoppingBag, MessageSquare, Share2, Trash2 }", "lucide import");
ldm = rep(ldm,
  "  isAdmin?: boolean;\n}\n",
  "  isAdmin?: boolean;\n  onDeleteListing?: (listingId: string) => Promise<void>;\n}\n", "props");
ldm = rep(ldm,
  "onViewSellerShop, isAdmin = false }: ListingDetailModalProps",
  "onViewSellerShop, isAdmin = false, onDeleteListing }: ListingDetailModalProps", "signature");
ldm = rep(ldm,
  "  const [soldLoading, setSoldLoading] = useState(false);\n",
  "  const [soldLoading, setSoldLoading] = useState(false);\n" +
  "  // 🗑️ মালিক ভুল পোস্ট নিজে ডিলিট করতে পারবে (আগে অনেকে ডিলিট না বুঝে 'বিক্রি হয়েছে' চাপত)\n" +
  "  const [deleteLoading, setDeleteLoading] = useState(false);\n", "state");
ldm = rep(ldm,
  "  const handleToggleSold = async () => {\n",
  "  const handleDeletePost = async () => {\n" +
  "    if (!isOwner || !onDeleteListing) return;\n" +
  "    const ok = window.confirm(\n" +
  "      language === \"bn\"\n" +
  "        ? \"এই পোস্টটি স্থায়ীভাবে মুছে ফেলবেন? এটা আর ফেরত আনা যাবে না।\"\n" +
  "        : \"Delete this post permanently? This can't be undone.\"\n" +
  "    );\n" +
  "    if (!ok) return;\n" +
  "    setDeleteLoading(true);\n" +
  "    try {\n" +
  "      await onDeleteListing(listing.id);\n" +
  "    } catch {\n" +
  "      // ব্যর্থ হলে App.tsx আগেই alert দেখিয়েছে; মোডাল খোলা থাকবে\n" +
  "    } finally {\n" +
  "      setDeleteLoading(false);\n" +
  "    }\n" +
  "  };\n\n" +
  "  const handleToggleSold = async () => {\n", "handler");
ldm = rep(ldm,
  "            {/* Quick Actions (Add to Dashboard, Report) */}\n",
  "            {/* Owner-only: Delete post (ভুল পোস্ট হলে বিক্রিত না করে ডিলিট) */}\n" +
  "            {isOwner && onDeleteListing && (\n" +
  "              <div className=\"flex items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-850 rounded-xl\">\n" +
  "                <div>\n" +
  "                  <p className=\"text-xs font-extrabold text-slate-800 dark:text-slate-100\">\n" +
  "                    {language === \"bn\" ? \"ভুল পোস্ট হয়েছে বা আর রাখতে চান না?\" : \"Posted by mistake or no longer needed?\"}\n" +
  "                  </p>\n" +
  "                  <p className=\"text-[11px] font-bold text-slate-500 mt-0.5\">\n" +
  "                    {language === \"bn\" ? \"বিক্রি হলে উপরের বাটন, ভুল হলে ডিলিট করুন\" : \"Sold? Use the button above. Mistake? Delete it.\"}\n" +
  "                  </p>\n" +
  "                </div>\n" +
  "                <button\n" +
  "                  type=\"button\"\n" +
  "                  onClick={handleDeletePost}\n" +
  "                  disabled={deleteLoading}\n" +
  "                  className=\"px-4 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shrink-0 bg-red-500 text-white disabled:opacity-60\"\n" +
  "                >\n" +
  "                  {deleteLoading ? (\n" +
  "                    <Loader2 className=\"w-3.5 h-3.5 animate-spin\" />\n" +
  "                  ) : (\n" +
  "                    <>\n" +
  "                      <Trash2 className=\"w-3.5 h-3.5\" />\n" +
  "                      {language === \"bn\" ? \"পোস্ট ডিলিট করুন\" : \"Delete post\"}\n" +
  "                    </>\n" +
  "                  )}\n" +
  "                </button>\n" +
  "              </div>\n" +
  "            )}\n\n" +
  "            {/* Quick Actions (Add to Dashboard, Report) */}\n", "button box");

// ---- App.tsx ----
app = rep(app,
  "  const handleDeleteListingBySeller = async (itemId: string) => {\n    const confirmDelete = window.confirm(\n      language === \"bn\" \n        ? \"আপনি কি নিশ্চিত যে আপনি স্থায়ীভাবে এই বিজ্ঞাপনটি মুছে ফেলতে চান?\" \n        : \"Are you sure you want to permanently delete this listing?\"\n    );\n    if (!confirmDelete) return;\n",
  "  const handleDeleteListingBySeller = async (itemId: string, skipConfirm = false) => {\n" +
  "    // skipConfirm: পোস্ট ডিটেইল মোডাল নিজে নিশ্চিত করে নিয়েছে\n" +
  "    if (!skipConfirm) {\n" +
  "      const confirmDelete = window.confirm(\n" +
  "        language === \"bn\" \n" +
  "          ? \"আপনি কি নিশ্চিত যে আপনি স্থায়ীভাবে এই বিজ্ঞাপনটি মুছে ফেলতে চান?\" \n" +
  "          : \"Are you sure you want to permanently delete this listing?\"\n" +
  "      );\n" +
  "      if (!confirmDelete) return;\n" +
  "    }\n", "delete handler head");
app = rep(app,
  "      alert(language === \"bn\" ? \"মুছে ফেলতে ব্যর্থ হয়েছে\" : \"Failed to delete listing.\");\n    }\n  };\n",
  "      alert(language === \"bn\" ? \"মুছে ফেলতে ব্যর্থ হয়েছে\" : \"Failed to delete listing.\");\n      if (skipConfirm) throw err;\n    }\n  };\n", "delete handler tail");
app = rep(app,
  "          onViewSellerShop={(sellerId, fallbackName, fallbackPhoto, fallbackLocation, fallbackContact) => {\n            setActiveSellerShopId(sellerId);",
  "          onDeleteListing={async (id) => {\n            await handleDeleteListingBySeller(id, true);\n            closeListingDetail();\n          }}\n" +
  "          onViewSellerShop={(sellerId, fallbackName, fallbackPhoto, fallbackLocation, fallbackContact) => {\n            setActiveSellerShopId(sellerId);", "modal usage");

fs.writeFileSync(LDM, ldm);
fs.writeFileSync(APP, app);
let log = fs.readFileSync(LOG, "utf8");
if (!log.endsWith("\n")) log += "\n";
log += "2026-11-22 | claude | পোস্ট ডিটেইলে মালিকের জন্য 'পোস্ট ডিলিট করুন' বক্স ('বিক্রিত' বক্সের নিচে); ভুল পোস্টে মানুষ ডিলিটের বদলে 'বিক্রি হয়েছে' চাপত; ডিলিট আগের soft-delete (is_deleted) ব্যবহার করে | src/components/ListingDetailModal.tsx, src/App.tsx\n";
fs.writeFileSync(LOG, log);
console.log("PATCH_OK");
