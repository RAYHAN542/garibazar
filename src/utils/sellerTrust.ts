import { supabase } from "../supabase";

// seller_trust RPC একই বিক্রেতার জন্য ১০ মিনিটে একবারের বেশি ডাকা হয় না (লগ ও অনুরোধ বাঁচে)।
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { t: number; v: any }>();
const inflight = new Map<string, Promise<any>>();

export function fetchSellerTrust(sellerId: string): Promise<any> {
  const hit = cache.get(sellerId);
  if (hit && Date.now() - hit.t < TTL_MS) return Promise.resolve(hit.v);
  const pending = inflight.get(sellerId);
  if (pending) return pending;
  const p = Promise.resolve(supabase.rpc("seller_trust", { p_seller: sellerId })).then(
    ({ data }: any) => {
      inflight.delete(sellerId);
      const r = Array.isArray(data) ? data[0] : data;
      if (r) cache.set(sellerId, { t: Date.now(), v: r });
      return r || null;
    },
    (e: any) => {
      inflight.delete(sellerId);
      throw e;
    }
  );
  inflight.set(sellerId, p);
  return p;
}
