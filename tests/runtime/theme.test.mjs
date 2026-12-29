import test from "node:test";
import assert from "node:assert/strict";
import {
  sealBundle,
  digestJson,
} from "../../dist/packages/content-contract/src/bundle.js";
import { renderPages } from "../../dist/apps/web/src/pages.js";
import { editorPosition } from "../../dist/apps/web/src/comment-annotations.js";
import { renderRss } from "../../dist/apps/web/src/rss.js";
import {
  themeSchema,
  themeDefaults,
  initialTheme,
  themeApiVersion,
} from "../../dist/packages/content-contract/src/theme.js";
import { themes } from "../../dist/apps/web/src/theme.js";

function sample({
  article = true,
  commentsOrigin,
  profile = null,
  friends = [],
  mode = "system",
} = {}) {
  const body = {
    type: "root",
    children: [
      {
        type: "paragraph",
        children: [{ type: "text", value: "正文 <script>不是代码</script>" }],
      },
    ],
  };
  return sealBundle({
    format: "corkoro-content",
    schemaVersion: 1,
    manifest: {
      site: {
        title: "测试站点",
        ...(commentsOrigin ? { commentsOrigin } : {}),
        profile,
        friends,
        address: { origin: "https://example.org", base: "/blog/" },
      },
      theme: {
        name: "default",
        settings: { colorMode: mode, accentColor: "#ffffff" },
      },
      documents: [
        {
          id: "entry",
          kind: article ? "article" : "page",
          title: "没有一级标题的内容",
          route: "/entry/",
          contentHash: digestJson(body),
        },
      ],
      assets: [],
    },
    documents: [{ id: "entry", body }],
    assets: [],
  });
}
test("RSS follows the public article identity, site address and article selection", () => {
  const bundle = sample();
  bundle.manifest.site.address.base = "/";
  const article = bundle.manifest.documents[0];
  article.title = "中文 & <标题>\u0001";
  article.route = "/中文/";
  const feed = renderRss(bundle);
  assert.ok(feed.includes("<title>中文 &amp; &lt;标题&gt;�</title>"));
  assert.ok(
    feed.includes("<link>https://example.org/%E4%B8%AD%E6%96%87/</link>"),
  );
  const guid = '<guid isPermaLink="false">entry</guid>';
  assert.ok(feed.includes(guid));
  assert.doesNotMatch(feed, /<pubDate>/);
  assert.ok(
    feed.includes(
      "<description>正文 &amp;lt;script&amp;gt;不是代码&amp;lt;/script&amp;gt;</description>",
    ),
  );
  article.details = { date: "2026-12-18", summary: "摘要 & <标签>" };
  const dated = renderRss(bundle);
  assert.ok(dated.includes("<pubDate>Fri, 18 Dec 2026 00:00:00 GMT</pubDate>"));
  assert.ok(
    dated.includes(
      "<description>摘要 &amp;amp; &amp;lt;标签&amp;gt;</description>",
    ),
  );
  assert.doesNotMatch(dated, /正文/);
  article.route = "/renamed/";
  assert.ok(renderRss(bundle).includes(guid));
  assert.doesNotMatch(renderRss(sample({ article: false })), /<item>/);
  delete bundle.manifest.site.address;
  assert.equal(renderRss(bundle), undefined);
  assert.doesNotMatch(
    renderPages(bundle)[0].html,
    /application\/rss\+xml|feed\/rss\.xml/,
  );
});

test("Dawn keeps the sky, navigation and public content across routes", () => {
  const { buildId, ...payload } = sample({
    commentsOrigin: "https://comments.example.org",
    friends: [
      { name: "朋友", url: "https://example.net", description: "介绍" },
    ],
  });
  payload.manifest.theme = {
    name: "dawn",
    settings: {
      ...initialTheme("dawn").settings,
      homeLabel: "<test>",
      colorMode: "dark",
    },
  };
  const pages = renderPages(sealBundle(payload));
  assert.equal(pages.length, 3);
  for (const { html } of pages) {
    assert.match(html, /data-theme="dawn"/);
    assert.match(html, /class="sky"/);
    assert.match(html, /id="clock"/);
    const home = html.indexOf(">首页</a>");
    const search = html.indexOf('<details class="site-search">');
    assert.ok(home > 0 && home < search && search < html.indexOf('id="clock"'));
    assert.match(html, /--reading-width:808px/);
    assert.match(html, /href="\/blog\/friends\/"/);
  }
  assert.match(pages[0].html, /&lt;test&gt;/);
  assert.match(pages[0].html, /href="\/blog\/entry\/"/);
  assert.match(pages[1].html, /data-content-id="entry"/);
  assert.match(pages[1].html, /data-id="entry"/);
  assert.match(pages[1].html, /&lt;script&gt;不是代码&lt;\/script&gt;/);
});

test("Dawn attaches one inline viewer only to documents with images", () => {
  const doc = {
    id: "illustrated",
    homeUrl: "/",
    topicsHtml: "",
    commentsHtml: "",
    contentHtml: "<p>Text</p>",
  };
  assert.doesNotMatch(themes.dawn.document(doc), /<dialog/);
  doc.contentHtml =
    '<img class="cover" alt="cover" src="/a.png"><p><img src="/b.png" alt="figure"></p>';
  const html = themes.dawn.document(doc);
  assert.equal(html.match(/<dialog /g)?.length, 1);
  assert.ok(html.includes(doc.contentHtml));
  assert.doesNotMatch(html, /_blank/);
});

test("Dawn enhances only the tag index and retains static count and fragment links", () => {
  const { buildId, ...payload } = sample();
  payload.manifest.theme = initialTheme("dawn");
  payload.manifest.documents[0].taxonomy = {
    category: ["笔记", "读书"],
    tags: ["天空", "A & B"],
  };
  const pages = renderPages(sealBundle(payload));
  const tags = pages.find((page) => page.slug === "topics/tags").html;
  assert.match(tags, /function startTagCloud/);
  assert.match(tags, /aria-label="A &amp; B（1 篇）">A &amp; B<span>1<\/span>/);
  const href = tags.match(/href="#(term-\w+)" aria-label="天空/)[1];
  assert.ok(tags.includes(`id="${href}"`));
  assert.ok(pages[1].html.includes(`/blog/topics/tags/#${href}`));
  for (const page of pages.filter((p) => p.slug !== "topics/tags"))
    assert.doesNotMatch(page.html, /function startTagCloud/);
});

test("Dawn illustrates only top-level chapters and keeps nested categories addressable", () => {
  const { buildId, ...payload } = sample();
  payload.manifest.theme = initialTheme("dawn");
  payload.manifest.documents[0].taxonomy = {
    category: ["山与海", "随笔", "冬日 & 夏日"],
    tags: ["旅行"],
  };
  const pages = renderPages(sealBundle(payload));
  const categories = pages.find((p) => p.slug === "topics/categories").html;
  assert.equal(categories.match(/class="chapter-sky"/g)?.length, 1);
  assert.match(categories, /<svg aria-hidden="true" class="chapter-sky"/);
  assert.match(categories, /山与海 › 随笔 › 冬日 &amp; 夏日（1 篇）/);
  const links = [...categories.matchAll(/href="#(term-\w+)"/g)];
  assert.equal(links.length, 3);
  for (const [, id] of links) {
    assert.ok(categories.includes(`id="${id}"`));
    assert.ok(pages[1].html.includes(`/blog/topics/categories/#${id}`));
  }
  for (const p of pages.filter((p) => p.slug !== "topics/categories"))
    assert.doesNotMatch(p.html, /class="chapter-sky"/);
  payload.manifest.theme = initialTheme("default");
  const basic = renderPages(sealBundle(payload));
  assert.doesNotMatch(
    basic.find((p) => p.slug === "topics/categories").html,
    /chapter-sky/,
  );
});

test("default theme supplies accessible navigation and a title for a headingless document", () => {
  const pages = renderPages(sample());
  const home = pages[0].html,
    article = pages[1].html;
  assert.match(home, /<title>测试站点<\/title>/);
  assert.match(home, /href="#main-content"/);
  assert.match(home, /aria-current="page"/);
  assert.match(article, /<h1>没有一级标题的内容<\/h1>/);
  assert.match(article, /&lt;script&gt;不是代码&lt;\/script&gt;/);
  assert.doesNotMatch(article, /<script>/);
  assert.match(home, /href="\/blog\/entry\/"/);
  assert.match(home, /bundle-path="\/blog\/pagefind\/" base-url="\/"/);
});
test("page-only sites hide the article section; profile and friends are optional and escaped", () => {
  const pages = renderPages(
    sample({
      article: false,
      profile: { name: "作者 <b>", bio: "简介", socials: [] },
      friends: [
        { name: "友链 <x>", url: "https://example.net", description: "说明" },
      ],
    }),
  );
  assert.doesNotMatch(pages[0].html, /id="articles"/);
  assert.match(pages[0].html, /作者 &lt;b&gt;/);
  assert.doesNotMatch(pages[0].html, /<img/);
  assert.match(pages.find((p) => p.slug === "friends").html, /友链 &lt;x&gt;/);
  assert.match(pages[1].html, /aria-current="page"[^>]*>没有一级标题的内容/);
  assert.equal(
    renderPages(sample()).some((p) => p.slug === "friends"),
    false,
  );
});
test("theme honors all configured color modes and does not mutate the public package", () => {
  for (const mode of ["light", "dark", "system"]) {
    const bundle = sample({ mode }),
      before = JSON.stringify(bundle);
    assert.match(
      renderPages(bundle)[0].html,
      new RegExp(`color-scheme:${mode === "system" ? "light dark" : mode}`),
    );
    assert.equal(JSON.stringify(bundle), before);
  }
});

test("profile-only and friend-only sites render without article placeholders", () => {
  for (const site of [
    { profile: { name: "作者", bio: "公开资料", socials: [] }, friends: [] },
    { profile: null, friends: [{ name: "朋友", url: "https://example.net" }] },
  ]) {
    const { buildId, ...payload } = sample(site);
    payload.documents = [];
    payload.manifest.documents = [];
    const pages = renderPages(sealBundle(payload));
    assert.doesNotMatch(pages[0].html, /<pagefind-|src="[^"]*pagefind/);
    assert.doesNotMatch(pages[0].html, /id="articles"/);
    if (site.profile) assert.match(pages[0].html, /公开资料/);
    else assert.ok(pages.find((p) => p.slug === "friends"));
  }
});

test("comments are opt-in and mount only on article routes", () => {
  const commentsOrigin = "https://comments.example.org";
  const [home, article] = renderPages(sample({ commentsOrigin }));
  assert.match(article.html, /data-id="entry"/);
  assert.match(article.html, /src="\/blog\/comment-client.js"/);
  assert.match(article.html, /data-auth hidden/);
  assert.match(
    article.html,
    /type="checkbox" data-anonymous autocomplete="off">匿名评论/,
  );
  assert.match(
    article.html,
    /<ol><\/ol>[\s\S]*<h3 id="comment-heading">写评论<\/h3>[\s\S]*<fieldset class="comment-author">[\s\S]*name="displayName"[\s\S]*name="email"[\s\S]*<\/fieldset>[\s\S]*<textarea [\s\S]*comment-actions[\s\S]*data-anonymous/,
  );
  assert.match(article.html, /邮箱（选填，仅供联系，不公开）/);
  assert.doesNotMatch(article.html, /换头像|写批注|data-annotation-hint/);
  assert.match(article.html, /<summary title="选择头像">/);
  assert.match(
    article.html,
    /<dialog class="annotation-dialog" aria-labelledby="comment-heading"/,
  );
  assert.match(
    article.html,
    /<input type="email" name="email" maxlength="254" autocomplete="email"/,
  );
  assert.doesNotMatch(article.html, /<input type="email"[^>]*required/);
  assert.match(article.html, /取消回复/);
  assert.match(article.html, /data-annotation-limit="120"/);
  assert.match(
    article.html,
    /<button type="button" aria-label="添加批注" aria-haspopup="dialog"><svg [^>]*aria-hidden="true"[^>]*><path [^>]*><\/svg><\/button>/,
  );
  assert.match(
    article.html,
    /<div data-annotation hidden>\s*<span id="annotation-excerpt"><\/span>\s*<button [^>]*data-dismiss/,
  );
  assert.match(article.html, /取消批注/);
  assert.match(article.html, /<details class="portrait-picker">/);
  assert.match(article.html, /data-preview aria-hidden="true"/);
  assert.match(article.html, /<textarea name="body" aria-label="留言"/);
  assert.equal(article.html.match(/name="avatar"/g)?.length, 8);
  assert.doesNotMatch(
    article.html,
    /GITHUB_CLIENT_SECRET|https:\/\/avatars\.githubusercontent\.com/,
  );
  for (const page of [
    home,
    renderPages(sample())[1],
    renderPages(sample({ commentsOrigin, article: false }))[1],
  ])
    assert.doesNotMatch(
      page.html,
      /comment-client.js|#comments |添加批注|data-annotation-limit/,
    );
  assert.throws(() => sample({ commentsOrigin: "http://example.org" }));
});

test("the annotation editor follows the selection and the visible viewport", () => {
  const screen = { width: 1600, height: 800, top: 0, compact: false };
  const size = { width: 384, height: 320 };
  const rect = { top: 240, bottom: 265, left: 420, right: 600 };
  const right = editorPosition(screen, size, 1150, rect);
  assert.ok(right.x > 1150 && right.x + size.width < screen.width);
  assert.ok(right.y <= rect.top && right.y + size.height > rect.bottom);

  const narrow = { ...screen, width: 900 };
  const left = editorPosition(narrow, size, 830, rect);
  assert.ok(left.x > 0 && left.x + size.width < rect.left);
  const wide = { ...rect, left: 120, right: 800 };
  assert.ok(editorPosition(narrow, size, 830, wide).y > wide.bottom);
  const low = { ...wide, top: 690, bottom: 750 };
  const above = editorPosition(narrow, size, 830, low);
  assert.ok(above.y > 0 && above.y + size.height < low.top);

  const phone = { width: 384, height: 370, top: 42, compact: true };
  const sheet = editorPosition(phone, size, 364, rect);
  assert.equal(sheet.x, 0);
  assert.equal(sheet.y + size.height, phone.top + phone.height);
});

test("all registered templates implement the current API and strict theme settings", () => {
  const names = themeSchema.shape.name.options;
  assert.deepEqual(Object.keys(themes), names);
  for (const name of names) {
    const template = themes[name];
    assert.equal(template.apiVersion, themeApiVersion);
    assert.equal(typeof template.home, "function");
    assert.equal(typeof template.document, "function");
    themeSchema.parse({
      name,
      apiVersion: template.apiVersion,
      settings: themeDefaults[name],
    });
    assert.deepEqual(themeSchema.parse(initialTheme(name)), initialTheme(name));
  }
  const base = initialTheme("default");
  for (const invalid of [
    { name: "../other" },
    { name: "constructor" },
    { apiVersion: 0 },
    { apiVersion: "1" },
    { url: "https://example.org" },
    { script: "x" },
    { settings: {} },
    ...[
      { palette: "url(x)" },
      { articleLayout: "hidden" },
      { profilePosition: "none" },
      { fontFamily: "custom" },
      { fontSize: 13 },
      { fontSize: 24.5 },
      { fontSize: "18" },
      { contentWidth: 961 },
      { contentWidth: 559 },
      { homeLabel: "a\nb" },
      { homeLabel: "a\u2028b" },
      { homeLabel: "   " },
      { homeLabel: "一".repeat(49) },
      { accentColor: "#123456;display:none" },
      { css: "body{}" },
    ].map((extra) => ({ settings: { ...base.settings, ...extra } })),
  ]) {
    const theme = { ...base, ...invalid };
    assert.equal(
      themeSchema.safeParse(theme).success,
      false,
      JSON.stringify(theme),
    );
    const { buildId, ...payload } = sample();
    payload.manifest.theme = theme;
    assert.throws(() => sealBundle(payload));
  }
});

test("custom settings control layout and reading styles, never inject markup or select new routes", () => {
  const original = sample({
    profile: { name: "作者", bio: "简介", socials: [] },
    friends: [{ name: "甲", url: "https://example.org" }],
    commentsOrigin: "https://comments.example.org",
  });
  const { buildId, ...payload } = structuredClone(original);
  const base = renderPages(original);
  const doc = payload.manifest.documents[0];
  doc.taxonomy = { category: "笔记", tags: ["记录"] };
  doc.details = { summary: "自定义摘要", title: "标题 <x>" };
  doc.title = doc.details.title;
  const body = payload.documents[0].body;
  body.children.unshift({
    type: "heading",
    depth: 1,
    children: [{ type: "text", value: "原题" }],
  });
  doc.contentHash = digestJson(body);
  payload.manifest.theme = {
    name: "folio",
    apiVersion: 1,
    settings: {
      ...original.manifest.theme.settings,
      contentWidth: 816,
      fontSize: 20,
      homeLabel: "<img src=x onerror=alert(1)>",
      palette: "slate",
      fontFamily: "sans",
    },
  };
  const bundle = sealBundle(payload);
  const before = structuredClone(bundle);
  const pages = renderPages(bundle);
  assert.deepEqual(bundle, before);
  assert.deepEqual(
    pages.map((p) => p.slug),
    [...base.map((p) => p.slug), "topics/categories", "topics/tags"],
  );
  const [home, article] = pages.map((p) => p.html);
  assert.match(home, /class="masthead"/);
  assert.match(home, /class="article-list cards"/);
  assert.match(home, /class="profile-top"/);
  assert.match(home, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(home, /<img src=x/);
  assert.match(home, /自定义摘要/);
  assert.match(article, /<h1>标题 &lt;x&gt;<\/h1>/);
  assert.doesNotMatch(article, /原题/);
  assert.match(article, /data-id="entry"/);
  for (const { html } of pages) {
    assert.match(html, /--reading-width:816px;--reading-size:1.25rem/);
    assert.match(html, /--body-font:system-ui/);
    assert.match(html, /--paper:light-dark\(#f6f8fc/);
    assert.match(html, /href="\/blog\/friends\/"/);
    assert.match(html, /href="\/blog\/topics\/tags\/"/);
    assert.match(html, /href="\/blog\/feed\/rss.xml"/);
  }
  const settings = payload.manifest.theme.settings;
  settings.articleLayout = "list";
  settings.profilePosition = "sidebar";
  const overridden = renderPages(sealBundle(payload))[0].html;
  assert.match(overridden, /class="article-list list"/);
  assert.match(overridden, /class="home-grid with-profile"/);
});

test("both themes support pages, friends or profiles without articles", () => {
  for (const name of themeSchema.shape.name.options) {
    const { buildId, ...payload } = sample({
      article: false,
      profile: { name: "作者", bio: "简介", socials: [] },
      friends: [{ name: "甲", url: "https://example.org" }],
    });
    payload.manifest.theme = initialTheme(name);
    const [home, page, friends] = renderPages(sealBundle(payload));
    assert.match(home.html, /作者/);
    assert.match(home.html, /href="\/blog\/entry\/"/);
    assert.doesNotMatch(home.html, /id="articles"/);
    assert.match(page.html, /正文/);
    assert.match(friends.html, /甲/);
    payload.manifest.documents = [];
    payload.documents = [];
    const empty = renderPages(sealBundle(payload));
    assert.equal(empty.length, 2);
    assert.doesNotMatch(empty[0].html, /pagefind-input placeholder/);
    assert.match(empty[0].html, /简介/);
  }
});

test("Dawn offers public subscription links and a local XML fallback", () => {
  const bundle = sample();
  assert.doesNotMatch(renderPages(bundle)[0].html, /id="rss-dialog"/);
  bundle.manifest.theme = { name: "dawn", settings: {} };
  const url = "https://example.org/blog/feed/rss.xml";
  for (const { html } of renderPages(bundle)) {
    assert.ok(html.includes('id="rss-open" href="/blog/feed/rss.xml"'));
    assert.ok(html.includes(`readonly value="${url}"`));
    assert.ok(html.includes('href="/blog/feed/rss.xml">查看原始 XML'));
    for (const prefix of [
      "https://feedly.com/i/subscription/feed/",
      "https://www.inoreader.com/feed/",
    ])
      assert.ok(html.includes(prefix + encodeURIComponent(url)));
  }
  delete bundle.manifest.site.address;
  assert.doesNotMatch(
    renderPages(bundle)[0].html,
    /id="rss-dialog"|feedly.com|inoreader.com/,
  );
});
