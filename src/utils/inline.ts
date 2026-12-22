/** 页面组件块里的行内链接：[文字](https://... / mailto:... / /...) */
const SAFE_URL = /^(https?:\/\/|mailto:|\/)[^\s<>"']*$/i;

export function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 只解析安全的 [文字](链接)，其余文本一律转义后原样输出 */
export function renderInline(text: string): string {
  const src = String(text ?? "");
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const url = m[2];
    if (!SAFE_URL.test(url)) continue;
    out += escapeHtml(src.slice(last, m.index));
    const rel = /^https?:\/\//i.test(url) ? ' rel="noopener noreferrer"' : "";
    out += `<a href="${escapeHtml(url)}"${rel}>${escapeHtml(m[1])}</a>`;
    last = m.index + m[0].length;
  }
  return out + escapeHtml(src.slice(last));
}
