import { escapeHtml as e } from "./render.js";
import type {
  ArticleView,
  DocumentView,
  HomeView,
  ThemeV1,
} from "./theme-api.js";

export function media({
  date,
  coverUrl,
  title,
}: Pick<ArticleView, "date" | "coverUrl" | "title">) {
  return (
    (date ? `<time datetime="${e(date)}">${e(date)}</time>` : "") +
    (coverUrl
      ? `<img class="cover" loading="lazy" src="${e(coverUrl)}" alt="${e(title)}">`
      : "")
  );
}

export function listings({ settings, articles, profileHtml }: HomeView) {
  if (!articles.length) return profileHtml;
  const rows = articles
    .map(
      (doc, index) =>
        `<li class="article-row"><span class="article-number">${String(index + 1).padStart(2, "0")}</span><div><h3><a href="${e(doc.url)}">${e(doc.title)}</a></h3>${media(doc)}${doc.excerpt ? `<p>${e(doc.excerpt)}</p>` : ""}${doc.topicsHtml}</div></li>`,
    )
    .join("");
  const list = `<section id="articles" aria-labelledby="articles-title"><div class="section-title"><h2 id="articles-title">文章</h2><span>${articles.length} 篇</span></div><ol class="article-list ${settings.articleLayout}">${rows}</ol></section>`;
  if (!profileHtml) return list;
  return settings.profilePosition === "top"
    ? `<div class="profile-top">${profileHtml}</div>${list}`
    : `<div class="home-grid with-profile">${list}${profileHtml}</div>`;
}

export function reading(doc: DocumentView) {
  return `<div class="reading"><a class="back-link" href="${e(doc.homeUrl)}">← 返回首页</a>${doc.topicsHtml}<article class="prose" data-content-id="${e(doc.id)}"><p class="eyebrow">${doc.kind === "article" ? "文章" : "页面"}</p>${doc.contentHtml}</article>${doc.commentsHtml}</div>`;
}

export const friendList: NonNullable<ThemeV1["friends"]> = (items) =>
  `<div class="reading"><p class="eyebrow">友链</p><h1>在别处相遇</h1><ul class="friend-list">${items.map((f) => `<li>${f.avatarUrl ? `<img class="friend-avatar" width="52" height="52" loading="lazy" alt="" src="${e(f.avatarUrl)}">` : `<span class="friend-avatar" aria-hidden="true">${e(Array.from(f.name.trim())[0]!)}</span>`}<div><h2><a href="${e(f.url)}">${e(f.name)}</a></h2>${f.description ? `<p>${e(f.description)}</p>` : ""}</div></li>`).join("")}</ul></div>`;
