import type { AstroIntegration } from "astro";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

/**
 * 页面图片的构建期优化（相册照片、头像等，引用自 src/content/pages/*.json）。
 *
 * 为什么需要：相册原图放在 public/images/，是 1–3MB 的 PNG；直接上页面
 * 一次要拉几十 MB，轮播和灯箱都会卡。这里在构建（以及 dev 启动）时，
 * 把被页面引用的原图用 sharp 压成多档 webp 缩略图：
 *   480 / 960 / 1600（按原图宽度裁剪档位，最大不超过 2000）
 * 输出到 public/images/_opt/（已 gitignore，不进仓库），并写一份 manifest.json
 * 给页面在构建期查（见 src/utils/page-media.ts）。
 *
 * 文件名带原图内容哈希：原图改了自然生成新文件，没改则直接复用已有产物。
 * 注意：只有产物在仓库外、CI 每次构建重新生成，所以改 QUALITY 只需重跑构建，
 * 不需要清缓存（哈希只取原图内容）。
 */

const OUT_REL = "images/_opt"; // 相对 public
const TARGET_WIDTHS = [240, 480, 960, 1600]; // 240 给下方缩略图，480 给手机/侧边图，960/1600 给主图与灯箱
const MAX_WIDTH = 2000; // 超过此宽度的原图，最大档封顶 1600
const QUALITY = 80;
const IMAGE_EXT = /\.(png|jpe?g|webp|avif)$/i;
const REF_PREFIX = "/images/";

interface SharpLike {
  metadata(): Promise<{ width?: number; height?: number }>;
  rotate(): SharpLike;
  resize(opts: { width: number; withoutEnlargement?: boolean }): SharpLike;
  webp(opts: { quality: number; effort?: number }): SharpLike;
  toFile(file: string): Promise<unknown>;
}
type SharpFactory = (input: string) => SharpLike;

interface Variant {
  w: number;
  url: string;
}
interface MediaEntry {
  width: number;
  height: number;
  variants: Variant[];
}
interface Manifest {
  images: Record<string, MediaEntry>;
}

function loadSharp(): SharpFactory {
  // pnpm 严格依赖：根目录没有声明 sharp，但 astro 自身依赖它，从 astro 的位置解析
  const fromRoot = createRequire(path.join(process.cwd(), "package.json"));
  const astroPkg = fromRoot.resolve("astro/package.json");
  const fromAstro = createRequire(astroPkg);
  return fromAstro("sharp") as SharpFactory;
}

/** 递归找页面 JSON（跳过 `_` 开头的草稿池文件） */
function listPageJson(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith("_")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listPageJson(full));
    else if (entry.name.endsWith(".json")) out.push(full);
  }
  return out;
}

/** 从任意 JSON 值里收集形如 /images/xxx.png 的字符串（照片、头像都覆盖） */
function collectRefs(value: unknown, into: Set<string>): void {
  if (typeof value === "string") {
    if (value.startsWith(REF_PREFIX) && IMAGE_EXT.test(value) && !value.includes("/_opt/")) {
      into.add(value);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, into);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectRefs(item, into);
  }
}

function hashFile(file: string): string {
  return crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 10);
}

function widthsFor(origWidth: number): number[] {
  const cap = Math.min(origWidth, MAX_WIDTH);
  const set = new Set<number>();
  for (const w of TARGET_WIDTHS) if (w <= cap) set.add(w);
  // 原图本身比最大档小时，补一个原尺寸档，避免灯箱拿小图硬放大
  if (cap < TARGET_WIDTHS[TARGET_WIDTHS.length - 1]) set.add(cap);
  return [...set].sort((a, b) => a - b);
}

async function runPool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]();
    }
  });
  await Promise.all(workers);
  return results;
}

export function pageMedia(): AstroIntegration {
  return {
    name: "page-media",
    hooks: {
      "astro:config:setup": async ({ command, config, logger }) => {
        // astro check / sync 等命令只做类型检查，不生成图片
        if (command !== "build" && command !== "dev") return;
        const root = fileURLToPath(config.root);
        const publicDir = path.join(root, "public");
        const outDir = path.join(publicDir, OUT_REL);
        const pagesDir = path.join(root, "src", "content", "pages");

        const refs = new Set<string>();
        for (const file of listPageJson(pagesDir)) {
          try {
            collectRefs(JSON.parse(fs.readFileSync(file, "utf8")), refs);
          } catch {
            // JSON 解析失败时交给 Astro 内容集合报错，这里不抢戏
          }
        }

        const sharp = loadSharp();
        fs.mkdirSync(outDir, { recursive: true });

        const images: Record<string, MediaEntry> = {};
        const keep = new Set<string>(["manifest.json"]);
        let encoded = 0;
        let reused = 0;

        const tasks: (() => Promise<void>)[] = [];
        for (const ref of [...refs].sort()) {
          const abs = path.join(publicDir, ref.slice(1));
          if (!abs.startsWith(publicDir + path.sep)) continue; // 防越界
          if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;

          tasks.push(async () => {
            try {
              const meta = await sharp(abs).metadata();
              const origW = meta.width ?? 0;
              const origH = meta.height ?? 0;
              if (!origW || !origH) return;
              const hash = hashFile(abs);
              const entry: MediaEntry = { width: origW, height: origH, variants: [] };
              for (const w of widthsFor(origW)) {
                const name = `${hash}-${w}.webp`;
                const outFile = path.join(outDir, name);
                keep.add(name);
                if (fs.existsSync(outFile)) {
                  reused++;
                } else {
                  await sharp(abs)
                    .rotate() // 按 EXIF 方向摆正
                    .resize({ width: w, withoutEnlargement: true })
                    .webp({ quality: QUALITY, effort: 4 })
                    .toFile(outFile);
                  encoded++;
                }
                entry.variants.push({ w, url: `/${OUT_REL}/${name}` });
              }
              images[ref] = entry;
            } catch (error) {
              logger.warn(`跳过 ${ref}：${error instanceof Error ? error.message : String(error)}`);
            }
          });
        }

        await runPool(tasks, 3);

        // 清理不再被引用的旧产物，避免目录越积越多
        for (const name of fs.readdirSync(outDir)) {
          if (!keep.has(name)) fs.rmSync(path.join(outDir, name), { force: true });
        }

        const manifest: Manifest = { images };
        const tmp = path.join(outDir, "manifest.json.tmp");
        fs.writeFileSync(tmp, JSON.stringify(manifest));
        fs.renameSync(tmp, path.join(outDir, "manifest.json"));

        if (refs.size > 0) {
          logger.info(`${Object.keys(images).length} 张图片，生成 ${encoded} 个尺寸，复用 ${reused} 个`);
        }
      },
    },
  };
}
