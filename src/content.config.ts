import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { site } from "./site.config";

/**
 * 分类取值来自 site.config.ts 的 categories 表（封闭集合）。
 * 这里用 z.enum 而不是自由字符串：写错 slug 会在构建期直接报错，而不是多出一个空分类。
 */
const categorySlugs = site.categories.map((item) => item.slug) as [string, ...string[]];

/**
 * 文章集合。
 * - 以 `_` 开头的文件不进入集合（可作为草稿池）。
 * - `draft: true` 与 `pubDate` 晚于构建时间的文章在 utils/posts.ts 中统一过滤，
 *   页面模板不自行判断。
 * - `pubDate` / `updatedDate` 可省略，由 utils/posts.ts 结合 git 提交时间补齐。
 */
const posts = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/posts" }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(1).max(60),
      description: z.string().min(20).max(160),
      /**
       * 发布日期：可以不写。
       * 不写时取该文件的首次 git 提交时间（= 第一次推送的时间），见 utils/git-dates.ts。
       * 手写优先，用于补录旧文或定时发布。
       */
      pubDate: z.coerce.date().optional(),
      /**
       * 更新日期：一般不用写。
       * 不写时，如果该文件有超过一次提交，自动取最后一次提交时间。
       */
      updatedDate: z.coerce.date().optional(),
      /** 栏目：单选，取值见 site.config.ts 的 categories */
      category: z.enum(categorySlugs).default(site.categoryDefault),
      tags: z.array(z.string().min(1).max(24)).max(5).default([]),
      draft: z.boolean().default(false),
      pinned: z.boolean().default(false),
      cover: image().optional(),
      coverAlt: z.string().optional(),
      slug: z
        .string()
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug 只能包含小写字母、数字与连字符")
        .optional(),
      lang: z.enum(["zh", "en"]).default("zh"),
      i18nKey: z.string().optional(),
    }),
});

/**
 * 碎碎念：一句话的短内容，不需要标题、分类、标签。
 * 正文就是内容本身；日期不写，由 git 首次提交时间补齐（见 pages/whispers.astro）。
 * 以 `_` 开头的文件同样不进入集合，可当草稿。
 */
const whispers = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/whispers" }),
  schema: z.object({}),
});

/**
 * 自定义页面：由「白砚」后台新建，统一挂在 /p/{slug}/ 下。
 *
 * 数据是结构化 JSON（不是 Markdown）：后台选一个页面类型，填对应表单，
 * 前台按类型渲染成完整页面。四种类型：
 *   - about    个人名片页（头像 / 名字 / 一句话 / 正文 / 联系方式）
 *   - gallery  相册（相册名 + 若干分组，每组有名字和照片，照片可点开放大）
 *   - text     图文页（标题 + 正文，做隐私、友链这类纯文字页）
 *   - posts    文章列表（标题 + 简介 + 按分类筛选文章）
 *
 * 以 `_` 开头的文件不进入集合（草稿池）。`slug` 省略时取文件名。
 * 约定：slug 只含小写字母/数字/连字符，发布后不要改（改了等于换 URL）。
 */
export const pageTypes = ["about", "gallery", "text", "posts"] as const;

const contact = z.object({
  label: z.string(),
  value: z.string(),
});

const photo = z.object({
  name: z.string(),
  src: z.string(),
});

const photoGroup = z.object({
  name: z.string(),
  photos: z.array(photo).default([]),
});

/** 关于/图文页的组件块：后台按类型填专门表单，前台按块渲染（不解析整段 Markdown） */
const pageBlock = z.discriminatedUnion("type", [
  z.object({ type: z.literal("paragraph"), text: z.string() }),
  z.object({ type: z.literal("heading"), text: z.string() }),
  z.object({ type: z.literal("list"), items: z.array(z.string()).default([]) }),
  z.object({
    type: z.literal("table"),
    headers: z.array(z.string()).default([]),
    rows: z.array(z.array(z.string())).default([]),
  }),
]);

const pages = defineCollection({
  loader: glob({ pattern: "**/[^_]*.json", base: "./src/content/pages" }),
  schema: z.object({
    type: z.enum(pageTypes),
    title: z.string().min(1),
    titleEn: z.string().optional(),
    description: z.string().optional(),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug 只能包含小写字母、数字与连字符")
      .optional(),
    /** 覆盖默认 /p/{slug}/ 路由，用于把内置页（如 /about/）交给后台维护 */
    href: z.string().regex(/^\/[a-z0-9/_-]*\/$/, "href 必须是站内以 / 结尾的路径").optional(),
    draft: z.boolean().default(false),
    /** about：头像地址（/images/...） */
    avatar: z.string().optional(),
    /** about：显示名；不填用 title */
    name: z.string().optional(),
    /** about / text：旧版纯段落正文，保留兼容；新页面用 blocks */
    body: z.string().optional(),
    /** about / text：组件块，后台可视化编辑 */
    blocks: z.array(pageBlock).default([]),
    /** about：联系方式，label + value（邮箱/网址/纯文本） */
    contacts: z.array(contact).default([]),
    /** gallery：照片分组，每组有名字和照片 */
    groups: z.array(photoGroup).default([]),
    /** posts：只列出该分类的文章；留空则全部 */
    category: z.string().optional(),
  }),
});

export const collections = { posts, whispers, pages };
