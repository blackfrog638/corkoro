import { topics } from "./topics.js";
import type {
  ContentBundle,
  ContentNode,
} from "../../../packages/content-contract/src/bundle.js";
import { contentRenderer, escapeHtml as e } from "./render.js";
import { rssRoute } from "./rss.js";
import { defaultStyles } from "./theme-styles.js";

function plainText(node: ContentNode): string {
  if ("value" in node) return node.value;
  if ("children" in node) return node.children.map(plainText).join("");
  return node.type === "image" ? node.alt : " ";
}

export function defaultPages(bundle: ContentBundle) {
  const { render, local } = contentRenderer(bundle);
  const { site, documents, theme } = bundle.manifest;
  const bodies = new Map(bundle.documents.map((d) => [d.id, d.body]));
  const { indexes, badges } = topics(documents, local);
  const navItems = [
    { title: "首页", route: "/" },
    ...indexes,
    ...documents.filter((d) => d.kind === "page"),
    ...(site.friends.length ? [{ title: "友链", route: "/friends/" }] : []),
  ];
  const search = documents.length
    ? `<details class="site-search"><summary>搜索文章与页面</summary><link href="${e(local("/pagefind/pagefind-component-ui.css"))}" rel="stylesheet"><script src="${e(local("/pagefind/pagefind-component-ui.js"))}" type="module"></script><pagefind-config bundle-path="${e(local("/pagefind/"))}" base-url="/" lang="zh-CN"></pagefind-config><pagefind-input placeholder="搜索公开内容"></pagefind-input><pagefind-summary></pagefind-summary><pagefind-results></pagefind-results><noscript>搜索需要启用 JavaScript；也可以通过首页和导航浏览内容。</noscript></details>`
    : "";
  const rssUrl = site.address ? e(local(rssRoute)) : undefined;
  const layout = (title: string, route: string, body: string) => {
    const navigation = navItems
      .map(
        (item) =>
          `<a href="${e(local(item.route))}"${local(item.route) === local(route) ? ' aria-current="page"' : ""}>${e(item.title)}</a>`,
      )
      .join("");
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(route === "/" ? site.title : title + " · " + site.title)}</title>${site.address ? `<link rel="canonical" href="${e(site.address.origin + local(route))}">` : ""}${rssUrl ? `<link rel="alternate" type="application/rss+xml" title="RSS" href="${rssUrl}">` : ""}<style>:root{color-scheme:${theme.settings.colorMode === "system" ? "light dark" : theme.settings.colorMode};--accent:${theme.settings.accentColor}}${defaultStyles}.topic-links{display:flex;flex-wrap:wrap;gap:.4rem 1rem;margin:.8rem 0;font-size:.92rem}.topic-links a,.topic-group{overflow-wrap:anywhere;max-width:100%}.topic-group{margin-top:2rem;scroll-margin-top:2rem}.topic-group li{margin:.5rem 0}</style></head><body><a class="skip-link" href="#main-content">跳到正文</a><header class="shell site-header"><a class="brand" href="${e(local("/"))}">${e(site.title)}</a><nav aria-label="主导航">${navigation}</nav></header><main id="main-content" class="shell" tabindex="-1">${search}${body}</main><footer class="shell site-footer"><span>${e(site.title)}</span>${rssUrl ? `<a href="${rssUrl}">RSS 订阅</a>` : ""}<span>由 Corkoro 生成</span></footer></body></html>`;
  };
  const profile = site.profile
    ? `<aside class="profile" aria-label="作者资料">${site.profile.avatar ? `<img class="avatar" src="${e(local("/assets/" + site.profile.avatar))}" alt="${e(site.profile.name)}" width="68" height="68">` : ""}<h2>${e(site.profile.name)}</h2><p>${e(site.profile.bio)}</p>${site.profile.socials.length ? `<div class="socials">${site.profile.socials.map((s) => `<a href="${e(s.url)}">${e(s.label)}</a>`).join("")}</div>` : ""}</aside>`
    : "";
  const articles = documents
    .filter((d) => d.kind === "article")
    .sort((a, b) =>
      (b.details?.date ?? "").localeCompare(a.details?.date ?? ""),
    );
  const media = (doc: (typeof documents)[number]) => {
    const { date, cover } = doc.details ?? {};
    return (
      (date ? `<time datetime="${e(date)}">${e(date)}</time>` : "") +
      (cover
        ? `<img style="display:block;width:100%;max-height:20rem;object-fit:cover;border-radius:.6rem;margin-block:.8rem" loading="lazy" src="${e(local("/assets/" + cover))}" alt="${e(doc.title)}">`
        : "")
    );
  };
  const articleList = articles.length
    ? `<section id="articles" aria-labelledby="articles-title"><div class="section-title"><h2 id="articles-title">文章</h2><span>${articles.length} 篇</span></div><ol class="article-list">${articles
        .map((doc, index) => {
          const body = bodies.get(doc.id)!;
          const paragraph =
            "children" in body
              ? body.children.find((n) => n.type === "paragraph")
              : undefined;
          const text = paragraph
            ? plainText(paragraph).replace(/\s+/g, " ").trim()
            : "";
          const characters = Array.from(text);
          const excerpt =
            doc.details?.summary ??
            characters.slice(0, 140).join("") +
              (characters.length > 140 ? "…" : "");
          return `<li class="article-row"><span class="article-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span><div><h3><a href="${e(local(doc.route))}">${e(doc.title)}</a></h3>${media(doc)}${excerpt ? `<p>${e(excerpt)}</p>` : ""}${badges(doc)}</div></li>`;
        })
        .join("")}</ol></section>`
    : "";
  const pages = [
    {
      slug: undefined as string | undefined,
      html: layout(
        site.title,
        "/",
        `<div class="home-heading"><p class="eyebrow">文字与记录</p><h1>${e(site.title)}</h1></div><div class="home-grid${articles.length && profile ? " with-profile" : ""}">${articleList}${profile}</div>`,
      ),
    },
  ];
  for (const doc of documents) {
    const slug = decodeURIComponent(doc.route.slice(1, -1)).normalize("NFC");
    // Windows cannot represent these route directory names.
    if (
      /[<>:"\\|?*]/.test(slug) ||
      /[. ]$/.test(slug) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(slug)
    )
      throw new Error("SITE_ROUTE_UNSUPPORTED");
    const body = structuredClone(bodies.get(doc.id)!);
    if (doc.details?.title && "children" in body) {
      // Keep the source body intact while replacing the displayed heading.
      const heading = body.children.find(
        (n) => n.type === "heading" && n.depth === 1 && plainText(n).trim(),
      );
      if (heading?.type === "heading")
        heading.children = [{ type: "text", value: doc.title }];
    }
    const hasTitle =
      "children" in body &&
      body.children.some(
        (n) => n.type === "heading" && n.depth === 1 && plainText(n).trim(),
      );
    pages.push({
      slug,
      html: layout(
        doc.title,
        doc.route,
        `<div class="reading"><a class="back-link" href="${e(local("/"))}">← 返回首页</a>${badges(doc)}<article class="prose" data-content-id="${e(doc.id)}"><p class="eyebrow">${doc.kind === "article" ? "文章" : "页面"}</p>${hasTitle ? "" : `<h1>${e(doc.title)}</h1>`}${media(doc)}${doc.details?.summary ? `<p>${e(doc.details.summary)}</p>` : ""}${render(body)}</article>${doc.kind === "article" && site.commentsOrigin ? `<section id="comments" data-api="${e(site.commentsOrigin)}" data-id="${e(doc.id)}"><h2>评论</h2><p aria-live="polite" data-list-status>正在加载评论…</p><ol></ol><button type="button" data-more hidden>加载更多</button><form hidden><label>显示名<input name="displayName" maxlength="80" required autocomplete="nickname"></label><label>留言<textarea name="body" maxlength="4000" required rows="4"></textarea></label><small>审核通过后公开</small><button>提交评论</button><p role="status"></p></form><noscript>请启用 JavaScript 查看评论。</noscript></section><script type="module" src="${e(local("/comment-client.js"))}"></script>` : ""}</div>`,
      ),
    });
  }
  if (site.friends.length)
    pages.push({
      slug: "friends",
      html: layout(
        "友链",
        "/friends/",
        `<div class="reading"><p class="eyebrow">友链</p><h1>在别处相遇</h1><ul class="friend-list">${site.friends.map((f) => `<li><h2><a href="${e(f.url)}">${e(f.name)}</a></h2>${f.description ? `<p>${e(f.description)}</p>` : ""}</li>`).join("")}</ul></div>`,
      ),
    });
  for (const i of indexes)
    pages.push({ slug: i.slug, html: layout(i.title, i.route, i.body) });
  return pages;
}
