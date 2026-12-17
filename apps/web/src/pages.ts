import type {
  ContentBundle,
  ContentNode,
} from "../../../packages/content-contract/src/bundle.js";
import { themeDefaults } from "../../../packages/content-contract/src/theme.js";
import { Failure } from "../../../packages/publisher/src/errors.js";
import { topics } from "./topics.js";
import {
  contentRenderer,
  documentParts,
  escapeHtml as e,
  plainText,
} from "./render.js";
import { rssRoute } from "./rss.js";
import { themes, friendList, media } from "./theme.js";
import { themeStyles } from "./theme-styles.js";
import type { ArticleView } from "./theme-api.js";

function excerpt(body: ContentNode) {
  const paragraph =
    "children" in body &&
    body.children.find(
      (n) =>
        n.type === "paragraph" &&
        n.children.some((x) => x.type !== "image" && plainText(x).trim()),
    );
  if (!paragraph) return "";
  const chars = Array.from(plainText(paragraph).replace(/\s+/g, " ").trim());
  return chars.slice(0, 140).join("") + (chars.length > 140 ? "…" : "");
}

function routeSlug(route: string) {
  const slug = decodeURIComponent(route.slice(1, -1)).normalize("NFC");
  // These directory names cannot be served consistently on Windows.
  if (
    /[<>:"\\|?*]/.test(slug) ||
    /[. ]$/.test(slug) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(slug)
  )
    throw new Failure("SITE_ROUTE_UNSUPPORTED", 3);
  return slug;
}

// Project public data into theme views. Templates never receive the bundle,
// choose the route set or resolve file paths.
export function renderPages(bundle: ContentBundle) {
  const { render, local } = contentRenderer(bundle);
  const { site, documents, theme } = bundle.manifest;
  const template = themes[theme.name];
  const settings = { ...themeDefaults[theme.name], ...theme.settings };
  const styles = themeStyles(settings) + template.styles;
  const bodies = new Map(bundle.documents.map((d) => [d.id, d.body]));
  const { indexes, badges } = topics(documents, local, template.categoryMark);
  const navItems = [
    { title: "首页", route: "/" },
    ...indexes,
    ...documents.filter((d) => d.kind === "page"),
    ...(site.friends.length ? [{ title: "友链", route: "/friends/" }] : []),
  ].map(({ title, route }) => ({ title, url: local(route) }));
  const search = documents.length
    ? `<details class="site-search"><summary aria-label="搜索文章与页面" title="搜索文章与页面"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"><circle cx="10.5" cy="10.5" r="6.75"/><path d="m16 16 5 5"/></svg></summary><div class="search-panel"><link href="${e(local("/pagefind/pagefind-component-ui.css"))}" rel="stylesheet"><script src="${e(local("/pagefind/pagefind-component-ui.js"))}" type="module"></script><pagefind-config bundle-path="${e(local("/pagefind/"))}" base-url="/" lang="zh-CN"></pagefind-config><pagefind-input placeholder="搜索公开内容"></pagefind-input><pagefind-summary></pagefind-summary><pagefind-results></pagefind-results><noscript>搜索需要启用 JavaScript；也可以通过首页和导航浏览内容。</noscript></div></details>`
    : "";
  const rssUrl = site.address ? e(local(rssRoute)) : undefined;
  const layout = (title: string, route: string, body: string) => {
    const navigation = navItems
      .map(
        (item) =>
          `<a href="${e(item.url)}"${item.url === local(route) ? ' aria-current="page"' : ""}>${e(item.title)}</a>`,
      )
      .join("");
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(route === "/" ? site.title : title + " · " + site.title)}</title>${site.address ? `<link rel="canonical" href="${e(site.address.origin + local(route))}">` : ""}${rssUrl ? `<link rel="alternate" type="application/rss+xml" title="RSS" href="${rssUrl}">` : ""}<style>${styles}</style></head><body data-theme="${theme.name}"><a class="skip-link" href="#main-content">跳到正文</a><header class="shell site-header"><a class="brand" href="${e(local("/"))}">${e(site.title)}</a><nav aria-label="主导航">${navigation}${search}</nav>${template.header?.(settings, route) ?? ""}</header><main id="main-content" class="shell" tabindex="-1">${body}</main><footer class="shell site-footer"><span>${e(site.title)}</span>${rssUrl ? `<a href="${rssUrl}">RSS 订阅</a>` : ""}<span>由 Corkoro 生成</span></footer></body></html>`;
  };
  const profile = site.profile
    ? `<aside class="profile" aria-label="作者资料">${site.profile.avatar ? `<img class="avatar" src="${e(local("/assets/" + site.profile.avatar))}" alt="${e(site.profile.name)}" width="68" height="68">` : ""}<h2>${e(site.profile.name)}</h2><p>${e(site.profile.bio)}</p>${site.profile.socials.length ? `<div class="socials">${site.profile.socials.map((s) => `<a href="${e(s.url)}">${e(s.label)}</a>`).join("")}</div>` : ""}</aside>`
    : "";

  const view = (doc: (typeof documents)[number]) => ({
    id: doc.id,
    title: doc.title,
    url: local(doc.route),
    date: doc.details?.date,
    coverUrl: doc.details?.cover
      ? local("/assets/" + doc.details.cover)
      : undefined,
    topicsHtml: badges(doc),
  });
  const articles: ArticleView[] = documents
    .filter((d) => d.kind === "article")
    .map((d) => ({
      ...view(d),
      excerpt: d.details?.summary ?? excerpt(bodies.get(d.id)!),
    }))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const pages = [
    {
      slug: undefined as string | undefined,
      html: layout(
        site.title,
        "/",
        template.home({
          title: site.title,
          settings,
          articles,
          profileHtml: profile,
        }),
      ),
    },
  ];

  for (const doc of documents) {
    const slug = routeSlug(doc.route);
    const body = bodies.get(doc.id)!;
    const { title, content, showCover } = documentParts(doc, body);
    const item = view(doc);
    if (!showCover) item.coverUrl = undefined;
    const summary = template.listOnlySummary ? undefined : doc.details?.summary;
    const lead = content.children[0];
    const repeatsLead =
      summary && lead && plainText(lead).trim().startsWith(summary.trim());
    const contentHtml =
      `<header class="document-header">${render(title)}${media(item)}</header>` +
      (summary && !repeatsLead
        ? `<p class="document-summary">${e(summary)}</p>`
        : "") +
      render(content);
    const commentsHtml =
      doc.kind === "article" && site.commentsOrigin
        ? `<section id="comments" data-api="${e(site.commentsOrigin)}" data-id="${e(doc.id)}"><h2>评论</h2><p aria-live="polite" data-list-status>正在加载评论…</p><ol></ol><button type="button" data-more hidden>加载更多</button><form hidden><label>显示名<input name="displayName" maxlength="80" required autocomplete="nickname"></label><label>留言<textarea name="body" maxlength="4000" required rows="4"></textarea></label><small>审核通过后公开</small><button>提交评论</button><p role="status"></p></form><noscript>请启用 JavaScript 查看评论。</noscript></section><script type="module" src="${e(local("/comment-client.js"))}"></script>`
        : "";
    const html = template.document({
      kind: doc.kind,
      id: doc.id,
      title: doc.title,
      homeUrl: local("/"),
      topicsHtml: item.topicsHtml,
      contentHtml,
      commentsHtml,
    });
    pages.push({ slug, html: layout(doc.title, doc.route, html) });
  }
  if (site.friends.length)
    pages.push({
      slug: "friends",
      html: layout(
        "友链",
        "/friends/",
        (template.friends ?? friendList)(site.friends),
      ),
    });
  for (const i of indexes)
    pages.push({ slug: i.slug, html: layout(i.title, i.route, i.body) });
  return pages;
}
