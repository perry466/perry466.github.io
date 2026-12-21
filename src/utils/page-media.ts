import fs from "node:fs";
import path from "node:path";

/**
 * 页面图片（相册/头像）的响应式地址查找。
 * 产物由 src/integrations/page-media.ts 在构建前生成到 public/images/_opt/。
 * 查不到（比如刚在 dev 里新增了图片还没重启、或原图不存在）就退回原始路径，
 * 页面照样能显示，只是没有多尺寸优化。
 */

export interface MediaVariant {
  w: number;
  url: string;
}

interface MediaEntry {
  width: number;
  height: number;
  variants: MediaVariant[];
}

export interface ResolvedImage {
  /** 默认 src（中等档） */
  src: string;
  /** 多尺寸候选，未优化时为空 */
  srcset: string;
  /** 灯箱用最大档 */
  full: string;
  /** 缩略图（下方小圆点用，约 240px 宽） */
  thumb: string;
  /** 原图宽高，用于占位防抖动 */
  width?: number;
  height?: number;
}

let cached: { mtimeMs: number; images: Record<string, MediaEntry> } | null = null;

function manifest(): Record<string, MediaEntry> {
  const file = path.join(process.cwd(), "public", "images", "_opt", "manifest.json");
  try {
    const stat = fs.statSync(file);
    if (!cached || cached.mtimeMs !== stat.mtimeMs) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { images?: Record<string, MediaEntry> };
      cached = { mtimeMs: stat.mtimeMs, images: parsed.images ?? {} };
    }
    return cached.images;
  } catch {
    return {};
  }
}

/** @param src 页面 JSON 里保存的原始路径（/images/xxx.png） */
export function resolveImage(src: string): ResolvedImage {
  const entry = manifest()[src];
  if (!entry || entry.variants.length === 0) {
    return { src, srcset: "", full: src, thumb: src };
  }
  const variants = entry.variants;
  const mid = variants.find((v) => v.w >= 960) ?? variants[variants.length - 1];
  return {
    src: mid.url,
    srcset: variants.map((v) => `${v.url} ${v.w}w`).join(", "),
    full: variants[variants.length - 1].url,
    thumb: variants[0].url,
    width: entry.width,
    height: entry.height,
  };
}
