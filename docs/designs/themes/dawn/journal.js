// The prototype uses only the sample documents in index.html.
const $ = (selector) => document.querySelector(selector);
const articles = [...document.querySelectorAll(".entries article")];
const covers = articles.flatMap((article) => {
  const cover = article.querySelector(".cover");
  return cover ? [{ article, cover }] : [];
});
const articleLink = (article) => article.querySelector("h2 a");
const title = $("h1");
const subtitle = $(".masthead p");
const home = [title.textContent, subtitle.textContent];
const back = $(".back");
const journal = $(".journal");
const profile = $(".profile");
const topics = $(".topics");
const categoryGroups = new Map();
const tagGroups = new Map();
const pages = {
  home,
  archive: ["归档", articles.length + " 篇文章"],
  categories: ["分类", "从不同的书架上，挑一篇文章。"],
  tags: ["标签", "沿着一个词，找回几段记忆。"],
  friends: ["友链", "一些常去的地方。"],
  about: ["关于", "Dawn"],
};
function element(tag, text, href) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (href) node.href = href;
  return node;
}
function addTopic(groups, name, article) {
  if (!groups.has(name)) groups.set(name, []);
  groups.get(name).push(article);
}
for (const article of articles) {
  const meta = element("div", "");
  meta.className = "meta";
  const time = article.querySelector("time");
  if (time) meta.append(time);
  const { kind, tags } = article.dataset;
  if (kind) {
    addTopic(categoryGroups, kind, article);
    meta.append(element("a", kind, "#categories/" + kind));
  }
  for (const tag of tags?.split(" ") ?? []) {
    addTopic(tagGroups, tag, article);
    meta.append(element("a", "#" + tag, "#tags/" + tag));
  }
  article.append(meta);
}
const filters = $(".filters");
let category = "全部";
for (const kind of [category, ...categoryGroups.keys()]) {
  const button = element("button", kind);
  button.onclick = () => {
    category = kind;
    showPage();
  };
  filters.append(button);
}

function showTopics(groups, page, active) {
  topics.replaceChildren();
  const links = element("div", "");
  links.className = "terms";
  if (active) links.append(element("a", "全部", "#" + page));
  for (const [name, items] of groups) {
    const link = element(
      "a",
      (page === "tags" ? "#" : "") + name,
      "#" + page + "/" + name,
    );
    link.append(element("sup", items.length));
    if (name === active) link.setAttribute("aria-current", "page");
    links.append(link);
  }
  topics.append(links);
  for (const [name, items] of groups) {
    if (active && active !== name) continue;
    const section = element("section", "");
    if (!active) section.append(element("h2", name));
    for (const article of items) {
      const link = articleLink(article).cloneNode(true);
      link.append(article.querySelector("time").cloneNode(true));
      section.append(link);
    }
    topics.append(section);
  }
}

let indexHash = "#home";
let indexTitle = "首页";
function showPage() {
  const hash = location.hash || "#home";
  const [route, slug] = hash.slice(1).split("/");
  const pagesOnly = $("#sample").value === "pages";
  const current =
    !pagesOnly &&
    articles.find((article) => articleLink(article).hash === hash);
  let page = current ? "article" : Object.hasOwn(pages, route) ? route : "home";
  if (pagesOnly && !["home", "friends", "about"].includes(page)) page = "home";
  const groups =
    page === "tags" ? tagGroups : page === "categories" ? categoryGroups : null;
  const active =
    groups &&
    [...groups.keys()].find((name) => encodeURIComponent(name) === slug);
  document.body.dataset.page = page;
  const heading = current
    ? [
        articleLink(current).textContent,
        current.querySelector("time")?.textContent ?? "",
      ]
    : active
      ? [
          (page === "tags" ? "#" : "") + active,
          pages[page][0] + " · " + groups.get(active).length + " 篇",
        ]
      : pages[page];
  [title.textContent, subtitle.textContent] = heading;
  subtitle.hidden = !heading[1];
  document.title = page === "home" ? "Dawn" : title.textContent + " · Dawn";
  for (const link of document.querySelectorAll("nav a")) {
    link.hidden =
      pagesOnly && ["#archive", "#tags", "#categories"].includes(link.hash);
    if (link.hash === "#" + page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (!current) {
    indexHash = page === "home" ? "#home" : hash;
    indexTitle = page === "home" ? "首页" : title.textContent;
  }
  back.hidden = !current;
  back.href = indexHash;
  back.textContent = "← 返回" + indexTitle;
  // Move the original SVG so its gradient IDs stay unique across views.
  for (const { article, cover } of covers) {
    if (article === current && $("#sample").value !== "plain") {
      $(".masthead").append(cover);
    } else if (cover.parentElement !== article) {
      article.querySelector("h2").after(cover);
    }
  }
  $(".about").hidden = page !== "about";
  $(".friends").hidden = page !== "friends";
  topics.hidden = !groups;
  if (groups) showTopics(groups, page, active);
  profile.hidden =
    page !== "about" && (page !== "home" || $("#author").value === "none");
  journal.hidden = pagesOnly || !["home", "article", "archive"].includes(page);
  $(".index-head").hidden = !!current;
  $(".index-head h2").textContent = page === "archive" ? "年集" : "近作";
  for (const button of filters.children)
    button.setAttribute("aria-pressed", button.textContent === category);
  let previousYear = "";
  for (const article of articles) {
    article.hidden = current
      ? current !== article
      : category !== "全部" && article.dataset.kind !== category;
    delete article.dataset.year;
    if (page === "archive" && !article.hidden) {
      const year =
        article.querySelector("time")?.dateTime.slice(0, 4) || "未注明日期";
      if (year !== previousYear) article.dataset.year = year;
      previousYear = year;
    }
  }
  $("#feed").hidden = pagesOnly;
  showComments(current);
}
window.addEventListener("hashchange", () => {
  showPage();
  window.scrollTo(0, 0);
});

const more = $("#more");
function closeMenu() {
  more.setAttribute("aria-expanded", "false");
}
more.onclick = () =>
  more.setAttribute(
    "aria-expanded",
    more.getAttribute("aria-expanded") !== "true",
  );
document.addEventListener("click", (event) => {
  if (!more.contains(event.target)) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && more.getAttribute("aria-expanded") === "true") {
    closeMenu();
    more.focus();
  }
});

const dialog = $("#search");
const query = $("#query");
const results = $("#results");
function search() {
  const term = query.value.trim().toLowerCase();
  results.replaceChildren();
  if ($("#sample").value !== "pages") {
    for (const article of articles) {
      if (article.textContent.toLowerCase().includes(term))
        results.append(articleLink(article).cloneNode(true));
    }
  }
  if (
    ("关于" + $(".about").textContent + profile.textContent)
      .toLowerCase()
      .includes(term)
  )
    results.append(element("a", "关于", "#about"));
  if (!results.childElementCount)
    results.textContent = "没有找到相关文章或页面";
}
$("#find").onclick = () => {
  query.value = "";
  search();
  dialog.showModal();
  query.focus();
};
query.oninput = search;
query.onkeydown = (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    results.querySelector("a")?.click();
  }
};
for (const modal of document.querySelectorAll("dialog")) {
  modal.onclick = (event) => {
    if (event.target.closest("a") || event.target === modal) modal.close();
  };
}

// Only these fictional, already public comments appear in the list.
const notes = {
  "#winter-light": [
    ["许川", "2026.12.13", "我家窗台上的光，刚好够一只猫从午睡睡到傍晚。"],
    ["遥遥", "2026.12.15", "读到最后一行，也抬头看了一眼自己的窗。"],
    ["木禾", "2026.12.16", "拿铅笔记时间的办法真好，明天我也试试。"],
  ],
  "#coast": [
    ["小屿", "2026.11.08", "喜欢慢车。尤其是开窗的时候，能闻到海的味道。"],
  ],
};
const comments = $(".comments");
const form = $(".comments form");
const statusText = $(".comments [role=status]");
const loadMore = $(".comments .load");
function showComments(article) {
  comments.hidden = !article || article.hasAttribute("data-closed");
  if (comments.hidden) return;
  const items = notes[articleLink(article).hash] ?? [];
  const list = $(".comments ol");
  list.replaceChildren();
  $(".comments .empty").hidden = !!items.length;
  form.reset();
  statusText.textContent = "";
  function next() {
    const start = list.childElementCount;
    for (const [name, date, body] of items.slice(start, start + 2)) {
      const item = element("li", "");
      item.append(
        element("strong", name),
        element("time", date),
        element("p", body),
      );
      list.append(item);
    }
    loadMore.hidden = list.childElementCount >= items.length;
  }
  next();
  loadMore.onclick = next;
}
form.onsubmit = (event) => {
  event.preventDefault();
  if (
    !form.querySelector("#comment-name").value.trim() ||
    !form.querySelector("textarea").value.trim()
  ) {
    statusText.textContent = "请填写显示名和留言。";
    return;
  }
  statusText.textContent = "模拟提交成功，留言待审核。预览没有发送或保存内容。";
  form.reset();
};
form.oninput = () => (statusText.textContent = "");

$("#feed").onclick = () => {
  const feed = document.implementation.createDocument(null, "rss");
  feed.documentElement.setAttribute("version", "2.0");
  function xml(parent, tag, text) {
    const node = feed.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  const channel = xml(feed.documentElement, "channel");
  xml(channel, "title", home[0]);
  xml(channel, "link", "https://example.com/");
  xml(channel, "description", home[1]);
  for (const article of articles) {
    const item = xml(channel, "item");
    const link = articleLink(article);
    xml(item, "title", link.textContent);
    xml(item, "link", "https://example.com/" + link.hash.slice(1) + "/");
    xml(
      item,
      "description",
      article.querySelector(".summary")?.textContent.trim(),
    );
  }
  $("#rss a").href =
    "data:application/rss+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(feed));
  $("#rss").showModal();
};

const options = $("#options");
$("#settings").onclick = () => options.showModal();
function applyOptions() {
  document.body.dataset.layout = $("#layout").value;
  document.body.dataset.author = $("#author").value;
  document.body.dataset.sample = $("#sample").value;
  category = "全部";
  options.close();
  location.hash = "home";
  showPage();
  window.scrollTo(0, 0);
}
$("#reset").onclick = () => {
  for (const select of options.querySelectorAll("select"))
    select.selectedIndex = 0;
  applyOptions();
};
$("#apply").onclick = applyOptions;
options.onclose = () => {
  for (const select of options.querySelectorAll("select"))
    select.value = document.body.dataset[select.id] || select.options[0].value;
};
showPage();
