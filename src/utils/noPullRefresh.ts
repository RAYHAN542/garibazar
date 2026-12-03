// 🔄 (2026-12-01) টেনে-রিফ্রেশ (pull-to-refresh) বন্ধ: পেজের একদম ওপরে নিচে টানলে ব্রাউজার রিলোড করত
let startX = 0;
let startY = 0;

const canScrollUp = (start: EventTarget | null): boolean => {
  let el = start as HTMLElement | null;
  while (el && el !== document.documentElement) {
    if (el instanceof HTMLElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight && el.scrollTop > 0) return true;
    }
    el = el.parentElement;
  }
  return (window.scrollY || document.documentElement.scrollTop || 0) > 0;
};

if (typeof window !== "undefined") {
  window.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  window.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 1 || !e.cancelable) return;
    const dy = e.touches[0].clientY - startY;
    const dx = e.touches[0].clientX - startX;
    if (dy <= 0 || Math.abs(dy) < Math.abs(dx)) return;
    if (canScrollUp(e.target)) return;
    e.preventDefault();
  }, { passive: false });
}

export {};
