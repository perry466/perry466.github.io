# 自定义页面目录（由「白砚」后台维护）

这里的文件由白砚后台「页面」入口生成，手改也可以，但建议走后台。

- 文件名即 URL：`{slug}.json` → `/p/{slug}/`；带 `href` 字段时按 `href` 挂到对应路由（如 `about.json` 的 `href: "/about/"`）。`_` 开头的文件不生成页面，可当草稿。
- 四种类型（`type` 字段）：`about`（个人名片）/ `gallery`（相册，按分组轮播）/ `text`（图文）/ `posts`（文章列表）。
- `about` / `text` 的正文用 `blocks` 组件块：`paragraph`（段落）、`heading`（小标题）、`list`（列表）、`table`（表格）；段落文字支持 `[文字](链接)` 行内链接。
- 内容是结构化 JSON，字段含义见 `src/content.config.ts` 的 `pages` 集合注释。
- 发布后不要改 slug（等于换网址）。
