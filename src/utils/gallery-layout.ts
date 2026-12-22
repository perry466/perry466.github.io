/**
 * 编排式照片墙的构建期槽位分配（纯函数，无随机）。
 *
 * 12 列网格，所有图片保留原始宽高比，画框高度由 --ar 决定，不裁切。
 * 8 张的标准节奏：全幅 hero → 7/5 双图底部对齐 → 4/5/3 三联中心对齐
 * → 8 列左缩进 → 6 列居中收尾（1 + 2 + 3 + 1 + 1）。
 * 少于 8 张用对应模板；多于 8 张时前 8 张用标准节奏，其余按 3/2 列交替，
 * 每组只出现一次全幅、一次安静收尾。
 *
 * 输出顺序即 DOM 顺序 = 视觉顺序，键盘与读屏不会乱。
 */

export interface WallPhoto {
  name: string;
  src: string;
  width?: number;
  height?: number;
}

export interface WallSlot {
  photo: WallPhoto;
  /** 1-based 编号，等宽字体显示在画框外 */
  order: number;
  /** 12 列网格的 grid-column 值 */
  column: string;
  /** 行内对齐：start / center / end */
  align: "start" | "center" | "end";
  /** 行序号（0-based），用于滚动揭示按行错开 */
  row: number;
  /** 原图宽高比，写进 style="--ar: W / H" */
  ar: string;
  /** 按槽位宽度写的 img sizes，避免全幅去加载 480w 变体 */
  sizes: string;
  /** 是否全幅 hero */
  hero: boolean;
  /** 移动端单列时的宽度百分比 */
  mobileWidth: "100%" | "86%" | "72%";
}

interface RowDef {
  /** 每格占的列数，总和 ≤ 12 */
  spans: number[];
  /** 起始列；省略则紧接前一格 */
  start?: number;
  align: "start" | "center" | "end";
  hero?: boolean;
  /** 移动端单列宽度节奏，缺省按槽位大小推算 */
  mobile?: Array<"100%" | "86%" | "72%">;
}

/** 列宽 → 浏览器选图用的视口宽度提示（与桌面 12 列实际排版一致） */
const SIZES_BY_SPAN: Record<number, string> = {
  12: "(max-width: 640px) 96vw, 92vw",
  8: "(max-width: 640px) 86vw, 66vw",
  7: "(max-width: 640px) 86vw, 58vw",
  6: "(max-width: 640px) 86vw, 50vw",
  5: "(max-width: 640px) 72vw, 42vw",
  4: "(max-width: 640px) 72vw, 33vw",
  3: "(max-width: 640px) 72vw, 25vw",
};

const mobileFor = (span: number): "100%" | "86%" | "72%" =>
  span >= 12 ? "100%" : span >= 7 ? "86%" : "72%";

/** 一组照片的模板（按数量取），每行 sum(spans) ≤ 12 */
function templateFor(count: number): RowDef[] {
  if (count <= 0) return [];
  if (count === 1) return [{ spans: [12], align: "center", hero: true }];
  if (count === 2) return [{ spans: [7, 5], align: "end" }];
  if (count === 3) return [{ spans: [4, 5, 3], align: "center" }];
  if (count === 4) {
    return [
      { spans: [12], align: "start", hero: true },
      { spans: [6, 6], align: "center" },
    ];
  }
  if (count === 5) {
    return [
      { spans: [12], align: "start", hero: true },
      { spans: [7, 5], align: "end" },
      { spans: [6], start: 4, align: "center" },
    ];
  }
  if (count === 6) {
    return [
      { spans: [12], align: "start", hero: true },
      { spans: [7, 5], align: "end" },
      { spans: [4, 5, 3], align: "center" },
    ];
  }
  if (count === 7) {
    return [
      { spans: [12], align: "start", hero: true },
      { spans: [7, 5], align: "end" },
      { spans: [4, 5, 3], align: "center" },
      { spans: [6], start: 4, align: "center" },
    ];
  }

  const rows: RowDef[] = [
    { spans: [12], align: "start", hero: true },
    { spans: [7, 5], align: "end" },
    { spans: [4, 5, 3], align: "center" },
    { spans: [8], start: 3, align: "start" },
    { spans: [6], start: 4, align: "center" },
  ];
  let used = 8;
  while (count - used >= 3) {
    rows.push({ spans: [4, 4, 4], align: "center" });
    used += 3;
  }
  if (count - used === 2) {
    rows.push({ spans: [6, 6], align: "center" });
    used += 2;
  } else if (count - used === 1) {
    // 最后一张安静收尾，不再出现全幅
    rows.push({ spans: [6], start: 4, align: "center" });
    used += 1;
  }
  return rows;
}

/**
 * 按几何形状把最宽的图放到全幅槽（仅当原图明显宽于其他图时）；
 * 全是方图时不重排，保持后台添加顺序。
 * 重排后仍按最终视觉顺序输出 DOM，DOM 顺序 = 视觉顺序。
 */
function orderByGeometry(photos: WallPhoto[], rows: RowDef[]): WallPhoto[] {
  const heroRow = rows.findIndex((r) => r.hero);
  if (heroRow < 0) return photos;
  const heroIndex = rows.slice(0, heroRow).reduce((n, r) => n + r.spans.length, 0);
  const ratio = (p: WallPhoto): number =>
    p.width && p.height && p.height > 0 ? p.width / p.height : 1;
  const widest = photos.reduce((best, p, i) => (ratio(p) > ratio(photos[best]) + 0.2 ? i : best), 0);
  if (widest === heroIndex || ratio(photos[widest]) < 1.35) return photos;
  const out = photos.slice();
  const tmp = out[heroIndex];
  out[heroIndex] = out[widest];
  out[widest] = tmp;
  return out;
}

export function layoutWall(photos: WallPhoto[]): WallSlot[] {
  const rows = templateFor(photos.length);
  const ordered = orderByGeometry(photos, rows);
  const slots: WallSlot[] = [];
  let cursor = 0;

  rows.forEach((row, rowIndex) => {
    let col = row.start ?? 1;
    row.spans.forEach((span, ci) => {
      const photo = ordered[cursor];
      if (!photo) return;
      const w = photo.width || 1;
      const h = photo.height || 1;
      slots.push({
        photo,
        order: cursor + 1,
        column: `${col} / span ${span}`,
        align: row.align,
        /** CSS grid 行号从 1 开始 */
        row: rowIndex + 1,
        ar: `${w} / ${h}`,
        sizes: SIZES_BY_SPAN[span] || SIZES_BY_SPAN[6],
        hero: row.hero === true,
        mobileWidth: row.mobile?.[ci] || mobileFor(span),
      });
      col += span;
      cursor++;
    });
  });

  return slots;
}
