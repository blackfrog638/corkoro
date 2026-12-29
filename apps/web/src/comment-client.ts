import type {
  Annotation,
  GithubProfile,
  PublicComment,
} from "../../../packages/api-contract/src/comments.js";
import { articleAnnotations } from "./comment-annotations.js";
import {
  type InlineDraft,
  startLogin,
  fetchOptions,
  readSession,
  returnedDraft,
  forgetSession,
} from "./comment-auth.js";

type Parent = Pick<PublicComment, "id" | "displayName">;
function initial(name: string) {
  return Array.from(name.trim())[0] || "访";
}

function githubAvatar(id: number, name: string) {
  const image = new Image(40, 40);
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.onerror = () => image.replaceWith(initial(name));
  image.src = "https://avatars.githubusercontent.com/u/" + id + "?s=96";
  return image;
}

async function setup(root: HTMLElement) {
  const api = root.dataset.api!;
  const endpoint = new URL("/comments", api);
  if (endpoint.protocol === "http:" && location.hostname !== "127.0.0.1") {
    root.hidden = true;
    return;
  }
  const articleId = root.dataset.id!;
  const list = root.querySelector("ol")!;
  const count = root.querySelector<HTMLElement>("[data-count]")!;
  const replyButton = root
    .querySelector<HTMLTemplateElement>("[data-reply-button]")!
    .content.querySelector("button")!;
  const listStatus = root.querySelector<HTMLElement>("[data-list-status]")!;
  const more = root.querySelector<HTMLButtonElement>("[data-more]")!;
  const form = root.querySelector("form")!;
  const slot = form.parentElement!;
  const heading = form.querySelector("h3")!;
  const dialog = root.querySelector("dialog")!;
  const dismiss = form.querySelector<HTMLButtonElement>("[data-dismiss]")!;
  const result = root.querySelector<HTMLElement>(".annotation-result")!;
  const submit = form.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  )!;
  const status = form.querySelector<HTMLElement>('[role="status"]')!;
  const anonymous = form.querySelector<HTMLInputElement>("[data-anonymous]")!;
  const author = form.querySelector<HTMLFieldSetElement>(".comment-author")!;
  const note = form.querySelector<HTMLElement>("[data-anonymous-note]")!;
  function updateAuthor() {
    author.hidden = author.disabled = anonymous.checked;
    note.hidden = !anonymous.checked;
  }
  anonymous.addEventListener("change", updateAuthor);
  updateAuthor();
  const guest = form.querySelector<HTMLElement>(".guest")!;
  const name = guest.querySelector("input")!;
  const email = form.querySelector<HTMLInputElement>('input[name="email"]')!;
  const body = form.querySelector("textarea")!;
  const banner = form.querySelector<HTMLElement>("[data-reply]")!;
  const excerpt = form.querySelector<HTMLElement>("[data-annotation]")!;
  const auth = form.querySelector<HTMLButtonElement>("[data-auth]")!;
  const account = form.querySelector<HTMLElement>("[data-account]")!;
  const picker = form.querySelector("details")!;
  const summary = picker.querySelector("summary")!;
  const preview = picker.querySelector<HTMLElement>("[data-preview]")!;
  const choices = Array.from(
    form.querySelectorAll<HTMLInputElement>('input[name="avatar"]'),
  );
  const github = choices.find((choice) => choice.value === "github")!;
  const letter = choices.find((choice) => !choice.value)!;
  const messages = new Map<number, PublicComment>();
  let parent: Parent | undefined;
  let annotation: Annotation | undefined;
  let annotations: ReturnType<typeof articleAnnotations>;
  let editor: { inline: InlineDraft; close: () => void } | undefined;
  const drafts = new Map<string, { body: string; anonymous: boolean }>();
  let feedbackTimer: number;
  let token = readSession(api);
  let clientId: string | undefined;
  let after = 0;
  let closed = false;

  function setTarget(item?: Parent, selected?: Annotation) {
    parent = item && { id: item.id, displayName: item.displayName };
    annotation = item ? undefined : selected;
    heading.textContent = item ? "写回复" : annotation ? "写批注" : "写评论";
    dismiss.hidden = !annotation;
    excerpt.hidden = !annotation;
    excerpt.querySelector("span")!.textContent = annotation?.quote ?? "";
    banner.hidden = !item;
    banner.querySelector("span")!.textContent = item
      ? "回复 " + item.displayName
      : "";
    submit.querySelector("span")!.textContent = item
      ? "提交回复"
      : annotation
        ? "提交批注"
        : "提交评论";
  }
  function edit(item?: Parent) {
    if (submit.disabled) return;
    setTarget(item);
    status.textContent = "";
    if (item) body.scrollIntoView({ block: "center" });
    body.focus({ preventScroll: true });
  }
  banner.querySelector("button")!.addEventListener("click", () => edit());

  function openAnnotation(selected: Annotation, returning = false) {
    if (!annotations || editor || submit.disabled) return;
    const inline = { body: body.value, parent, anonymous: anonymous.checked };
    result.textContent = status.textContent = "";
    picker.open = false;
    // Preserve the page height, even when the article fits in one screen.
    slot.style.minHeight = slot.offsetHeight + "px";
    dialog.append(form);
    setTarget(undefined, selected);
    const saved = drafts.get(JSON.stringify(selected));
    body.value = saved?.body ?? "";
    anonymous.checked = saved?.anonymous ?? inline.anonymous;
    updateAuthor();
    body.autofocus = true;
    editor = { inline, close: annotations.openEditor(selected, returning) };
    body.autofocus = false;
    body.focus({ preventScroll: true });
  }
  function closeAnnotation(sent = false) {
    if (!editor || (!sent && submit.disabled && !closed)) return;
    const key = JSON.stringify(annotation);
    if (!sent && body.value)
      drafts.set(key, { body: body.value, anonymous: anonymous.checked });
    else drafts.delete(key);
    const { inline, close } = editor;
    close();
    editor = undefined;
    picker.open = false;
    slot.append(form);
    slot.style.minHeight = "";
    body.value = inline.body;
    anonymous.checked = inline.anonymous;
    updateAuthor();
    setTarget(closed ? undefined : inline.parent);
    status.textContent = closed ? "这篇文章的评论区已关闭。" : "";
    if (sent) {
      result.textContent = "批注已提交，审核通过后公开。";
      clearTimeout(feedbackTimer);
      feedbackTimer = window.setTimeout(() => (result.textContent = ""), 4000);
    }
  }
  dismiss.addEventListener("click", () => closeAnnotation());
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (picker.open) closePicker();
    else closeAnnotation();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeAnnotation();
  });

  function updatePreview() {
    const selected = choices.find((choice) => choice.checked)!;
    summary.setAttribute(
      "aria-label",
      "选择头像，当前为" + selected.getAttribute("aria-label"),
    );
    const source = selected.nextElementSibling!;
    const image = source.querySelector("img");
    if (image) {
      const copy = image.cloneNode() as HTMLImageElement;
      copy.onerror = () =>
        copy.replaceWith(letter.nextElementSibling!.textContent!);
      preview.replaceChildren(copy);
    } else preview.replaceChildren(source.firstChild!.cloneNode(true));
  }
  function closePicker() {
    picker.open = false;
    summary.focus({ preventScroll: true });
  }
  picker.addEventListener("change", updatePreview);
  picker.addEventListener("click", (event) => {
    if (event.detail && event.target instanceof HTMLInputElement) closePicker();
  });
  picker.addEventListener("keydown", (event) => {
    if (
      picker.open &&
      (event.key === "Escape" ||
        (event.key === "Enter" && event.target instanceof HTMLInputElement))
    ) {
      event.preventDefault();
      closePicker();
    }
  });
  document.addEventListener("click", (event) => {
    if (picker.open && !picker.contains(event.target as Node))
      picker.open = false;
  });
  picker.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !picker.contains(event.relatedTarget as Node))
      picker.open = false;
  });

  function setIdentity(viewer?: GithubProfile) {
    if (!viewer && token) {
      token = null;
      forgetSession(api);
    }
    guest.hidden = name.disabled = !!viewer;
    account.hidden = github.parentElement!.hidden = github.disabled = !viewer;
    auth.hidden = !clientId;
    account.querySelector("strong")!.textContent = viewer
      ? "@" + viewer.login
      : "";
    auth.querySelector("span")!.textContent = viewer
      ? "退出登录"
      : "GitHub 登录";
    letter.nextElementSibling!.textContent = initial(
      viewer?.login ?? name.value,
    );
    if (viewer) {
      github.nextElementSibling!.replaceChildren(
        githubAvatar(viewer.id, viewer.login),
      );
      github.checked = true;
    } else if (github.checked) letter.checked = true;
    updatePreview();
  }
  name.addEventListener("input", () => {
    letter.nextElementSibling!.textContent = initial(name.value);
    if (letter.checked) updatePreview();
  });
  function headers(): Record<string, string> {
    return token ? { Authorization: "Bearer " + token } : {};
  }
  auth.addEventListener("click", async () => {
    if (closed || !clientId || submit.disabled) return;
    anonymous.disabled = auth.disabled = submit.disabled = true;
    try {
      if (token) {
        const res = await fetch(new URL("/auth/github", api), {
          ...fetchOptions,
          method: "DELETE",
          signal: AbortSignal.timeout(15000),
          headers: headers(),
        });
        if (!res.ok) throw new Error();
        setIdentity();
        status.textContent = "已退出 GitHub 登录。";
      } else {
        await startLogin(api, clientId, {
          displayName: name.value,
          email: email.value,
          body: body.value,
          parent,
          annotation,
          inline: editor?.inline,
          avatar: choices.find((c) => c.checked)?.value ?? "",
        });
      }
    } catch {
      status.textContent = token
        ? "退出失败，请重试。"
        : "无法登录，请允许当前标签页保存登录信息后重试。";
    } finally {
      anonymous.disabled = auth.disabled = submit.disabled = closed;
    }
  });

  function closeComments() {
    closed = true;
    annotations?.close();
    list.replaceChildren();
    count.textContent = "";
    more.hidden = true;
    listStatus.textContent = "";
    if (form.hidden) {
      root.hidden = true;
      return;
    }
    anonymous.disabled = submit.disabled = auth.disabled = true;
    if (!editor) setTarget();
    status.textContent =
      "这篇文章的评论区已关闭。你可以复制留在输入框里的文字。";
  }

  function render(item: PublicComment) {
    const li = document.createElement("li");
    li.id = "comment-" + item.id;
    const icon = document.createElement("span");
    icon.className = "portrait";
    icon.setAttribute("aria-hidden", "true");
    const picture = choices
      .find((c) => c.value === item.avatar)
      ?.nextElementSibling?.querySelector("svg");
    if (item.avatar === "github" && item.githubId)
      icon.append(githubAvatar(item.githubId, item.displayName));
    else if (picture) icon.append(picture.cloneNode(true));
    else icon.textContent = initial(item.displayName);
    const content = document.createElement("div");
    const meta = document.createElement("div");
    meta.className = "comment-meta";
    const author = document.createElement("strong");
    author.textContent = item.displayName;
    meta.append(author);
    if (item.githubId) {
      const badge = document.createElement("span");
      badge.className = "github-badge";
      badge.title = "通过 GitHub 登录";
      badge.textContent = "GitHub";
      meta.append(badge);
    }
    const time = document.createElement("time");
    time.dateTime = item.createdAt;
    time.textContent = new Date(item.createdAt).toLocaleString("zh-CN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
    const reply = replyButton.cloneNode(true) as HTMLButtonElement;
    reply.setAttribute("aria-label", "回复 " + item.displayName);
    reply.addEventListener("click", () => edit(item));
    meta.append(time, reply);
    content.append(meta);
    if (item.annotation && annotations)
      content.append(annotations.reference(item));
    const target = item.parentId && messages.get(item.parentId);
    if (target) {
      const reference = document.createElement("a");
      reference.className = "comment-reference";
      reference.href = "#comment-" + target.id;
      reference.textContent =
        "回复 " + target.displayName + " · " + target.body;
      content.append(reference);
    }
    const text = document.createElement("p");
    text.textContent = item.body;
    content.append(text);
    li.append(icon, content);
    list.append(li);
    messages.set(item.id, item);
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
      const res = await fetch(url, { ...fetchOptions, headers: headers() });
      if (closed) return;
      if (res.status === 404) {
        closeComments();
        return;
      }
      if (!res.ok) throw new Error();
      const { comments, githubClientId, viewer } = await res.json();
      if (closed) return;
      if (!Array.isArray(comments)) throw new Error();
      if (form.hidden) {
        annotations ??= articleAnnotations(root, openAnnotation);
        clientId = githubClientId;
        const returned = returnedDraft(api);
        const expired = token && !viewer;
        if (returned) name.value = returned.draft.displayName;
        setIdentity(viewer);
        const choice = choices.find(
          (c) => c.value === returned?.draft.avatar && !c.disabled,
        );
        if (choice?.value) {
          choice.checked = true;
          updatePreview();
        }
        if (returned) {
          const { draft, error } = returned;
          email.value = draft.email ?? "";
          if (draft.annotation && annotations) {
            form.hidden = false;
            body.value = draft.inline?.body ?? "";
            setTarget(draft.inline?.parent);
            anonymous.checked = !!draft.inline?.anonymous;
            openAnnotation(draft.annotation, true);
            anonymous.checked = false;
            updateAuthor();
          } else setTarget(draft.parent);
          body.value = draft.body;
          status.textContent = error ?? "";
        }
        if (expired) status.textContent = "登录已过期，请重新登录。";
      }
      for (const item of comments) {
        if (
          item.articleId !== articleId ||
          !Number.isSafeInteger(item.id) ||
          item.id <= after ||
          typeof item.displayName !== "string" ||
          typeof item.body !== "string" ||
          (item.annotation !== undefined &&
            (!item.annotation ||
              item.parentId !== undefined ||
              typeof item.annotation.quote !== "string" ||
              !item.annotation.quote.trim() ||
              Array.from(item.annotation.quote).length >
                Number(root.dataset.annotationLimit) ||
              !Number.isSafeInteger(item.annotation.start) ||
              item.annotation.start < 0 ||
              !Number.isSafeInteger(item.annotation.block) ||
              item.annotation.block < 0)) ||
          (item.githubId !== undefined &&
            (!Number.isSafeInteger(item.githubId) || item.githubId <= 0))
        )
          throw new Error();
        render(item);
        after = item.id;
      }
      listStatus.textContent = after ? "" : "还没有公开评论。";
      more.hidden = comments.length < 20;
      count.textContent =
        more.hidden && messages.size ? String(messages.size) : "";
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
    if (submit.disabled) return;
    anonymous.disabled = auth.disabled = submit.disabled = true;
    body.readOnly = email.readOnly = true;
    const data = new FormData(form);
    const identity = anonymous.checked
      ? { displayName: "匿名" }
      : {
          displayName: token ? undefined : data.get("displayName"),
          email: email.value.trim() || undefined,
          avatar: data.get("avatar") || undefined,
        };
    status.textContent = "正在提交…";
    try {
      const res = await fetch(endpoint, {
        ...fetchOptions,
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          ...(anonymous.checked ? {} : headers()),
        },
        body: JSON.stringify({
          articleId,
          ...identity,
          body: data.get("body"),
          parentId: parent?.id,
          annotation,
        }),
      });
      if (res.status === 202) {
        body.value = "";
        if (editor) closeAnnotation(true);
        else {
          if (!anonymous.checked) email.value = "";
          setTarget();
          status.textContent = "已提交，审核通过后会显示在这里。";
        }
      } else if (res.status === 404) {
        closeComments();
        status.textContent =
          "这篇文章的评论区已关闭。留言未提交，你可以复制留存。";
      } else if (res.status === 401) {
        setIdentity();
        status.textContent =
          "登录已过期，留言已保留。请重新登录或以访客身份提交。";
      } else if (res.status === 409)
        status.textContent = "这条评论已不可回复。请取消回复或选择其他评论。";
      else if (res.status === 429)
        status.textContent = "提交过于频繁，请稍后再试。";
      else if (res.status === 400)
        status.textContent = "请检查留言内容和已填写的身份信息。";
      else throw new Error();
    } catch {
      status.textContent = "无法确认提交结果，你的留言已保留。";
    } finally {
      body.readOnly = email.readOnly = false;
      anonymous.disabled = auth.disabled = submit.disabled = closed;
    }
  });
  await load();
}
const root = document.querySelector<HTMLElement>("#comments");
if (root) void setup(root);
