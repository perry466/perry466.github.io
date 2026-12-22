/**
 * 编排式照片墙的滚动揭示（配合 components/Gallery.astro）。
 *
 * 每行进入视口时，画框用 clip-path 从下往上揭开、图片从 1.04 回到 1（700ms），
 * 按行错开 60ms，只播一次。系统「减少动态效果」时退化为简单淡入。
 * 无 IntersectionObserver 或 JS 未执行时，HTML 默认完全可见。
 */

const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");

export function initGallery(): void {
  const items = Array.from(document.querySelectorAll<HTMLElement>("[data-wall-item]"));
  if (items.length === 0) return;

  const reveal = (el: HTMLElement): void => {
    if (el.dataset.reveal === "done") return;
    el.style.setProperty("--delay", "0ms");
    el.dataset.reveal = "done";
  };

  // 点击前先把所在画框彻底显示，避免灯箱共享元素放大时画框还被 clip 着
  document.addEventListener(
    "click",
    (event) => {
      const frame = (event.target as Element | null)?.closest("[data-wall-item]") as HTMLElement | null;
      if (frame) reveal(frame);
    },
    true,
  );

  if (!("IntersectionObserver" in window)) return;

  for (const el of items) {
    const row = Math.max(0, Number(el.dataset.wallRow || "1") - 1);
    el.style.setProperty("--delay", `${row * 60}ms`);
    el.dataset.reveal = "pending";
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        observer.unobserve(el);
        // 错开 60ms 仅在非减弱动效时生效；减弱动效下直接淡入
        if (REDUCED.matches) el.style.setProperty("--delay", "0ms");
        requestAnimationFrame(() => {
          el.dataset.reveal = "done";
        });
      }
    },
    { threshold: 0.08, rootMargin: "0px 0px -32px 0px" },
  );

  // 等一帧再开始观察，让 pending 状态先绘制，首屏也能看到揭示
  requestAnimationFrame(() => {
    for (const el of items) observer.observe(el);
  });
}
