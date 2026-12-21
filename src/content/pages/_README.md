# 自定义页面目录

这里的每个 `.md` 会生成 `/p/{slug}/` 页面，由「白砚」后台的「页面」入口管理。

- 文件名即 URL 片段（slug），只含小写字母、数字、连字符；发布后不要改。
- 以 `_` 开头的文件不生成页面，可当草稿池（本文件即如此）。
- front matter 字段见 `src/content.config.ts` 的 `pages` 集合：
  - `title` / `titleEn`：中英文标题
  - `description`：简介
  - `template`：`content` / `posts` / `gallery` / `whispers`
  - `category`：`posts` 模板按分类过滤，留空为全部
  - `slug`：覆盖 URL 片段，留空取文件名
  - `draft`：true 不生成页面
- 正文是 Markdown（单语），界面文字由 `data-locale` 切换。
