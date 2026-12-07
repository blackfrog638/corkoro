async function setup(root: HTMLElement) {
  const endpoint = new URL("/comments", root.dataset.api);
  if (endpoint.protocol === "http:" && location.hostname !== "127.0.0.1") {
    root.hidden = true;
    return;
  }
  const articleId = root.dataset.id!;
  const list = root.querySelector("ol")!;
  const listStatus = root.querySelector<HTMLElement>("[data-list-status]")!;
  const more = root.querySelector<HTMLButtonElement>("[data-more]")!;
  const form = root.querySelector("form")!;
  let after = 0;
  let closed = false;
  function closeComments() {
    closed = true;
    list.replaceChildren();
    more.hidden = true;
    listStatus.textContent = "";
    if (form.hidden) {
      root.hidden = true;
      return;
    }
    form.querySelector("button")!.disabled = true;
    form.querySelector("p")!.textContent =
      "这篇文章的评论区已关闭。你可以复制留在输入框里的文字。";
  }
  async function load() {
    more.disabled = true;
    try {
      const url = new URL(endpoint);
      url.search = new URLSearchParams({
        articleId,
        after: String(after),
        limit: "20",
      }).toString();
      const res = await fetch(url, { credentials: "omit", redirect: "error" });
      if (closed) return;
      if (res.status === 404) {
        closeComments();
        return;
      }
      if (!res.ok) throw new Error();
      const { comments } = await res.json();
      if (closed) return;
      if (!Array.isArray(comments)) throw new Error();
      for (const item of comments) {
        if (
          item.articleId !== articleId ||
          !Number.isSafeInteger(item.id) ||
          item.id <= after ||
          typeof item.displayName !== "string" ||
          typeof item.body !== "string"
        )
          throw new Error();
        const li = document.createElement("li"),
          name = document.createElement("strong"),
          body = document.createElement("p");
        name.textContent = item.displayName;
        body.textContent = item.body;
        const time = document.createElement("time");
        time.dateTime = item.createdAt;
        time.textContent = new Date(item.createdAt).toLocaleString("zh-CN");
        li.append(name, " · ", time, body);
        list.append(li);
        after = item.id;
      }
      listStatus.textContent = after ? "" : "还没有公开评论。";
      more.hidden = comments.length < 20;
      more.textContent = "加载更多";
      form.hidden = false;
    } catch {
      if (closed) return;
      listStatus.textContent = "暂时无法加载评论。";
      more.hidden = false;
      more.textContent = "重新加载";
    } finally {
      more.disabled = false;
    }
  }
  more.addEventListener("click", load);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button")!,
      status = form.querySelector("p")!;
    if (button.disabled) return;
    button.disabled = true;
    const data = new FormData(form);
    status.textContent = "正在提交…";
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articleId,
          displayName: data.get("displayName"),
          body: data.get("body"),
        }),
      });
      if (res.status === 202) {
        form.reset();
        status.textContent = "已提交，审核通过后会显示在这里。";
      } else if (res.status === 404) {
        closeComments();
        status.textContent =
          "这篇文章的评论区已关闭。留言未提交，你可以复制留存。";
      } else if (res.status === 429)
        status.textContent = "提交过于频繁，请稍后再试。";
      else if (res.status === 400)
        status.textContent = "请检查显示名和留言内容。";
      else throw new Error();
    } catch {
      status.textContent = "无法确认提交结果，你的留言已保留。";
    } finally {
      button.disabled = closed;
    }
  });
  await load();
}
const root = document.querySelector<HTMLElement>("#comments");
if (root) void setup(root);
