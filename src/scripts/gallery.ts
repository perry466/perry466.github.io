/**
 * 相册轮播交互（配合 components/Gallery.astro）。
 *
 * 思路：滚动本身完全交给浏览器原生 scroll-snap（触摸板/手机滑动零延迟），
 * JS 只在滚动帧里按每张图离中心的距离写两个 CSS 变量（--o 方向偏移、--d 距离），
 * 由 CSS transform 做缩放/侧转——动画全在合成层，不触发布局。
 *
 * 功能：箭头 / 缩略图 / 键盘左右切换；自动播放（悬停、键盘聚焦、离屏、
 * 切后台、灯箱打开时自动暂停；系统「减少动态效果」时不自动播放）；
 * 点侧边的图先滑到中间，点中间那张交给灯箱放大。
 */

const AUTOPLAY_MS = 4500;
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");

function setupCarousel(root: HTMLElement): void {
  const track = root.querySelector<HTMLElement>("[data-carousel-track]");
  if (!track) return;
  const slides = Array.from(track.querySelectorAll<HTMLElement>("[data-carousel-slide]"));
  const total = slides.length;
  if (total === 0) return;

  const carousel = root.querySelector<HTMLElement>(".carousel") ?? root;
  const counter = root.querySelector<HTMLElement>("[data-carousel-counter]");
  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-carousel-dot]"));
  const prevBtn = root.querySelector<HTMLButtonElement>("[data-carousel-prev]");
  const nextBtn = root.querySelector<HTMLButtonElement>("[data-carousel-next]");
  const toggleBtn = root.querySelector<HTMLButtonElement>("[data-carousel-toggle]");

  let index = 0;
  let frame = 0;

  // ---- 1. 跟手：按滚动位置更新每张图的偏移 ----
  const update = (): void => {
    frame = 0;
    const center = track.scrollLeft + track.clientWidth / 2;
    let nearest = 0;
    let nearestDist = Number.POSITIVE_INFINITY;
    const slideW = slides[0].offsetWidth || 1;

    for (let i = 0; i < total; i++) {
      const el = slides[i];
      const dist = el.offsetLeft + el.offsetWidth / 2 - center;
      const off = dist / slideW;
      const abs = Math.min(2, Math.abs(off));
      el.style.setProperty("--o", off.toFixed(3));
      el.style.setProperty("--d", abs.toFixed(3));
      const absoluteDist = Math.abs(dist);
      if (absoluteDist < nearestDist) {
        nearestDist = absoluteDist;
        nearest = i;
      }
    }

    if (nearest !== index) {
      index = nearest;
      syncUi();
    }
  };

  const requestUpdate = (): void => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  const syncUi = (): void => {
    slides.forEach((el, i) => el.toggleAttribute("data-active", i === index));
    dots.forEach((dot, i) => {
      if (i === index) dot.setAttribute("aria-current", "true");
      else dot.removeAttribute("aria-current");
    });
    if (counter) counter.textContent = `${index + 1} / ${total}`;
  };

  // ---- 2. 切换 ----
  const goTo = (target: number): void => {
    const i = ((target % total) + total) % total;
    const el = slides[i];
    const left = el.offsetLeft + el.offsetWidth / 2 - track.clientWidth / 2;
    track.scrollTo({ left, behavior: REDUCED.matches ? "auto" : "smooth" });
  };

  // ---- 3. 自动播放 ----
  let playing = total > 1 && !REDUCED.matches;
  let hoverHold = false;
  let focusHold = false;
  let tempHold = false;
  let tempTimer = 0;
  let inView = true;
  let timer = 0;

  const canPlay = (): boolean => playing && !hoverHold && !focusHold && !tempHold && inView && !document.hidden;

  const schedule = (delay = AUTOPLAY_MS): void => {
    window.clearTimeout(timer);
    if (!canPlay()) return;
    timer = window.setTimeout(tick, delay);
  };

  const tick = (): void => {
    // 灯箱开着时先不切，过一会儿再看（灯箱关闭后自动续上）
    if (document.documentElement.classList.contains("is-locked")) {
      schedule(900);
      return;
    }
    goTo(index + 1);
    schedule();
  };

  /** 用户刚操作过：暂停几秒再恢复自动播放 */
  const pauseBriefly = (): void => {
    if (!tempHold) {
      tempHold = true;
      schedule(); // 立刻清掉旧定时器
    }
    window.clearTimeout(tempTimer);
    tempTimer = window.setTimeout(() => {
      tempHold = false;
      schedule();
    }, 6000);
  };

  const renderPlayState = (): void => {
    if (!toggleBtn) return;
    toggleBtn.setAttribute("aria-pressed", playing ? "true" : "false");
    carousel.dataset.playing = playing ? "true" : "false";
  };
  renderPlayState();

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      playing = !playing;
      renderPlayState();
      schedule();
    });
  }

  if (total > 1) {
    // 鼠标悬停暂停；触摸设备不触发 pointerenter(mouse) 的判断
    root.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      hoverHold = true;
      schedule();
    });
    root.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "mouse") return;
      hoverHold = false;
      schedule();
    });
    // 键盘 Tab 聚焦时暂停（鼠标点按钮造成的聚焦不暂停，否则自动播放会一直停着）
    root.addEventListener("focusin", (event) => {
      const target = event.target as HTMLElement | null;
      if (target && target.matches(":focus-visible")) {
        focusHold = true;
        schedule();
      }
    });
    root.addEventListener("focusout", () => {
      if (focusHold) {
        focusHold = false;
        schedule();
      }
    });

    track.addEventListener("pointerdown", pauseBriefly, { passive: true });
    track.addEventListener("touchstart", pauseBriefly, { passive: true });
    track.addEventListener("wheel", pauseBriefly, { passive: true });

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          inView = entries[0]?.isIntersecting ?? true;
          schedule();
        },
        { threshold: 0.2 },
      );
      observer.observe(root);
    }
    document.addEventListener("visibilitychange", () => schedule());

    REDUCED.addEventListener("change", () => {
      if (REDUCED.matches) {
        playing = false;
        renderPlayState();
      }
      schedule();
    });

    schedule();
  }

  // ---- 4. 事件绑定 ----
  track.addEventListener("scroll", requestUpdate, { passive: true });

  new ResizeObserver(() => update()).observe(track);

  prevBtn?.addEventListener("click", () => {
    pauseBriefly();
    goTo(index - 1);
  });
  nextBtn?.addEventListener("click", () => {
    pauseBriefly();
    goTo(index + 1);
  });
  dots.forEach((dot, i) => {
    dot.addEventListener("click", () => {
      pauseBriefly();
      goTo(i);
    });
  });

  // 捕获阶段先于灯箱（直接绑在 img 上）执行：
  // 点侧边的图 → 滑到中间并拦下放大；点中间那张 → 放行给灯箱
  track.addEventListener(
    "click",
    (event) => {
      const target = event.target as Element | null;
      const slide = target?.closest("[data-carousel-slide]") as HTMLElement | null;
      if (!slide) return;
      pauseBriefly();
      const i = slides.indexOf(slide);
      if (i !== index) {
        event.preventDefault();
        event.stopPropagation();
        goTo(i);
      }
    },
    true,
  );

  track.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      pauseBriefly();
      goTo(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      pauseBriefly();
      goTo(index + 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(total - 1);
    }
  });

  update();
  syncUi();
}

export function initGallery(): void {
  document.querySelectorAll<HTMLElement>("[data-carousel]").forEach(setupCarousel);
}
