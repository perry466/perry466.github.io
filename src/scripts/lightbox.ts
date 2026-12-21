import { lockBackground } from "./focus";

/** 取 srcset 里最宽的那张：currentSrc 是按视口选中的缩略图，放大后会糊 */
function largestSource(img: HTMLImageElement): string {
  const srcset = img.getAttribute("srcset") ?? "";
  let best = "";
  let bestWidth = 0;
  for (const part of srcset.split(",")) {
    const [url, descriptor] = part.trim().split(/\s+/);
    if (!url) continue;
    const width = descriptor?.endsWith("w") ? Number.parseInt(descriptor, 10) : 0;
    if (width > bestWidth) {
      bestWidth = width;
      best = url;
    }
  }
  return best || img.currentSrc || img.src;
}

/** 放大用的大图：相册图带 data-full（构建期生成的大档 webp），正文图从 srcset 取最大 */
function fullSource(img: HTMLImageElement): string {
  return img.dataset.full || largestSource(img);
}

/**
 * 图片灯箱：点击放大、左右切换、Esc 关闭、触摸左右滑动、加载淡入。
 * 容器标记在 Lightbox.astro。
 * 作用域：相册里每组是一个 [data-lightbox-scope]，左右切换只在本组内循环；
 * 正文图片没有作用域标记，仍是整篇正文一起切换。
 */
export function initLightbox(): void {
  const root = document.querySelector<HTMLElement>("[data-lightbox]");
  const image = root?.querySelector<HTMLImageElement>("[data-lightbox-img]");
  const counter = root?.querySelector<HTMLElement>("[data-lightbox-counter]");
  const caption = root?.querySelector<HTMLElement>("[data-lightbox-caption]");
  if (!root || !image) return;

  const all = Array.from(document.querySelectorAll<HTMLImageElement>("img[data-zoomable]"));
  if (all.length === 0) return;

  const html = document.documentElement;
  let items: HTMLImageElement[] = [];
  let index = 0;
  let lastFocus: HTMLElement | null = null;
  let releaseLock: (() => void) | null = null;
  let token = 0; // 快速连点时丢弃过期的加载回调

  const scopeOf = (img: HTMLImageElement): Element | Document =>
    img.closest("[data-lightbox-scope]") ?? document;

  /** 预加载相邻大图，切换时不用等 */
  const preload = (img: HTMLImageElement | undefined): void => {
    if (!img) return;
    const pre = new Image();
    pre.decoding = "async";
    pre.src = fullSource(img);
  };

  const render = (): void => {
    const source = items[index];
    if (!source) return;
    const my = ++token;
    image.classList.remove("is-loaded");
    image.alt = source.alt;
    image.onload = (): void => {
      if (my === token) image.classList.add("is-loaded");
    };
    image.onerror = (): void => {
      if (my === token) image.classList.add("is-loaded");
    };
    image.src = fullSource(source);
    if (image.complete && image.naturalWidth > 0) image.classList.add("is-loaded");

    if (counter) counter.textContent = `${index + 1} / ${items.length}`;
    const text = source.dataset.caption ?? source.alt;
    if (caption) {
      caption.textContent = text;
      caption.hidden = text.trim().length === 0;
    }
    preload(items[index - 1]);
    preload(items[index + 1]);
  };

  const open = (clicked: HTMLImageElement): void => {
    const scope = scopeOf(clicked);
    items = all.filter((img) => scopeOf(img) === scope);
    index = Math.max(0, items.indexOf(clicked));
    lastFocus = document.activeElement as HTMLElement | null;
    render();
    root.classList.add("is-open");
    html.classList.add("is-locked");
    releaseLock = lockBackground(root);
    root.querySelector<HTMLElement>("button")?.focus();
  };

  const close = (): void => {
    if (!root.classList.contains("is-open")) return;
    root.classList.remove("is-open");
    html.classList.remove("is-locked");
    releaseLock?.();
    releaseLock = null;
    token++;
    image.classList.remove("is-loaded");
    image.removeAttribute("src");
    (lastFocus ?? document.body).focus();
  };

  const step = (delta: number): void => {
    if (items.length === 0) return;
    index = (index + delta + items.length) % items.length;
    render();
  };

  all.forEach((item) => {
    item.addEventListener("click", (event) => {
      // 图片被链接包住时（Markdown 的 [![alt](img)](url)），点击不该同时导航走
      event.preventDefault();
      open(item);
    });
    if (!item.hasAttribute("tabindex")) item.setAttribute("tabindex", "0");
    if (!item.hasAttribute("role")) item.setAttribute("role", "button");
    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open(item);
      }
    });
  });

  root.querySelectorAll<HTMLElement>("[data-lightbox-close]").forEach((btn) => {
    btn.addEventListener("click", close);
  });
  root.querySelector<HTMLElement>("[data-lightbox-prev]")?.addEventListener("click", () => step(-1));
  root.querySelector<HTMLElement>("[data-lightbox-next]")?.addEventListener("click", () => step(1));
  root.querySelector<HTMLElement>("[data-lightbox-backdrop]")?.addEventListener("click", close);

  // 触摸左右滑动切换
  let touchX = 0;
  let touchY = 0;
  let tracking = false;
  root.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length !== 1) {
        tracking = false;
        return;
      }
      tracking = true;
      touchX = event.touches[0].clientX;
      touchY = event.touches[0].clientY;
    },
    { passive: true },
  );
  root.addEventListener(
    "touchend",
    (event) => {
      if (!tracking) return;
      tracking = false;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - touchX;
      const dy = touch.clientY - touchY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );

  document.addEventListener("keydown", (event) => {
    if (!root.classList.contains("is-open")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowLeft") {
      step(-1);
    } else if (event.key === "ArrowRight") {
      step(1);
    }
  });
}
