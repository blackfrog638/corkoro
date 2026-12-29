import {
  annotationLimit,
  annotationText,
  avatarPreset,
} from "../../../packages/api-contract/src/comments.js";
import { escapeHtml as e } from "./render.js";

// Presets are part of the page. Visitor input can only select one by name.
const pictures = {
  leaf: [
    "嫩芽",
    "#448960",
    "M20 33v-8Q20 17 29 12M20 28q-2-6-9-9M18 25C8 25 6 20 6 14c9 0 14 4 14 10M20 21C17 12 24 7 34 7c0 9-4 15-14 14",
  ],
  cat: [
    "小猫",
    "#b27635",
    "M8 20 9 9l8 5a18 18 0 0 1 6 0l8-5 1 11c3 15-27 15-24 0ZM15 21v1m10-1v1m-6 2h2l-1 1zM5 23l5 1m-4 3 5-1m24-3-5 1m4 3-5-1",
  ],
  whale: [
    "鲸鱼",
    "#467fa9",
    "M6 21a10 10 0 0 1 19-3q3 6 6 2-5-2-4-7 4 1 5 4 1-3 4-3 0 4-4 6C30 33 8 34 6 21Zm1 1q3 3 8 2m-2-5v1m3-12q0-2-3-3m6 3q1-3 4-3",
  ],
  fox: [
    "狐狸",
    "#c45e38",
    "m9 18-1-9 9 5q3-1 6 0l9-5-1 9 3 6q-8 2-14 8-5-5-14-8Zm-2 5q7-1 12 6m14-6q-7-1-12 6m-7-9 2 1m10-1-2 1m-6 7h4l-2 2z",
  ],
  flower: [
    "小花",
    "#ba5e81",
    "M20 17a3 3 0 1 0 .01 0ZM15 13c-1-9 11-9 10 0 9-4 13 8 4 10 6 7-5 14-9 6-4 8-15 1-9-6-9-2-5-14 4-10Z",
  ],
  planet: [
    "星球",
    "#8870b5",
    "M30 20a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM10 20C-3 31 18 26 29 19q11-7 0-5M29 6v5m-2.5-2.5h5M9 29v3m-1.5-1.5h3",
  ],
} satisfies Record<
  (typeof avatarPreset.options)[number],
  [string, string, string]
>;

function icon(path: string) {
  return `<svg class="comment-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`;
}
const replyIcon = icon("M9 5 3 11l6 6M3 11h11a7 7 0 0 1 7 7v1");
const githubIcon = `<svg class="comment-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.57.11.78-.24.78-.55v-2.14c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.56-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.58.24 2.75.12 3.04.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.14c0 .31.21.67.79.55A11.5 11.5 0 0 0 12 .7Z"/></svg>`;

export function commentSection(api: string, id: string, script: string) {
  const presets = avatarPreset.options
    .map((key) => {
      const [title, tone, path] = pictures[key];
      return `<label title="${title}"><input type="radio" name="avatar" value="${key}" aria-label="${title}"><span class="portrait"><svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="color-mix(in srgb, ${tone} 70%, currentColor)" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="${path}"/></svg></span></label>`;
    })
    .join("");
  return `<section id="comments" data-api="${e(api)}" data-id="${e(id)}" data-annotation-limit="${annotationLimit}">
    <h2>评论<span data-count></span></h2>
    <div class="annotation-tools" data-text-pattern="${e(annotationText.source)}" hidden>
      <button type="button" aria-label="添加批注" aria-haspopup="dialog">${icon("M21 14a4 4 0 0 1-4 4h-7l-6 4v-5a4 4 0 0 1-1-3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4ZM9 10.5h6m-3-3v6")}</button>
      <span role="status"></span>
    </div>
    <template data-annotation-marker><button class="annotation-marker" type="button">${icon("M21 13a4 4 0 0 1-4 4H9l-5 4v-4a4 4 0 0 1-2-4V7a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4Z")}</button></template>
    <template data-reply-button><button type="button" class="minor">${replyIcon}回复</button></template>
    <p aria-live="polite" data-list-status>正在加载评论…</p>
    <ol></ol><button type="button" data-more hidden>加载更多</button>
    <div class="comment-compose">
      <form hidden aria-labelledby="comment-heading">
        <div class="comment-row comment-heading">
          <h3 id="comment-heading">写评论</h3>
          <small>审核通过后公开</small>
        </div>
        <div data-annotation hidden>
          <span id="annotation-excerpt"></span>
          <button type="button" class="minor" data-dismiss aria-label="取消批注">${icon("M6 6 18 18M6 18 18 6")}</button>
        </div>
        <div data-reply hidden>${replyIcon}<span></span><button type="button" class="minor">取消回复</button></div>
        <fieldset class="comment-author">
          <legend>评论身份</legend>
          <details class="portrait-picker">
            <summary title="选择头像"><span class="portrait" data-preview aria-hidden="true"></span>${icon("m6 9 6 6 6-6")}</summary>
            <fieldset><legend>选择头像</legend><div class="portraits">
              <label hidden title="GitHub 头像"><input type="radio" name="avatar" value="github" aria-label="GitHub 头像" disabled><span class="portrait"></span></label>
              <label title="显示名首字"><input type="radio" name="avatar" value="" aria-label="显示名首字" checked><span class="portrait">访</span></label>
              ${presets}
            </div></fieldset>
          </details>
          <div class="comment-identity">
            <label class="guest"><span>昵称</span><input name="displayName" maxlength="80" required autocomplete="nickname" placeholder="你的昵称"></label>
            <div data-account hidden><strong></strong></div>
            <label><span>邮箱（选填，仅供联系，不公开）</span><input type="email" name="email" maxlength="254" autocomplete="email" placeholder="邮箱 · 选填，不公开" title="仅供联系，不公开"></label>
          </div>
          <button type="button" data-auth hidden>${githubIcon}<span>GitHub 登录</span></button>
        </fieldset>
        <small data-anonymous-note hidden>本次留言不附带昵称、邮箱、头像或 GitHub 账号。</small>
        <textarea name="body" aria-label="留言" maxlength="4000" required rows="3" placeholder="写下你的想法…"></textarea>
        <div class="comment-row comment-actions">
          <label class="anonymous-option"><input type="checkbox" data-anonymous autocomplete="off">匿名评论</label>
          <button type="submit">${icon("M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3")}<span>提交评论</span></button>
        </div>
        <p role="status"></p>
      </form>
    </div>
    <dialog class="annotation-dialog" aria-labelledby="comment-heading" aria-describedby="annotation-excerpt"></dialog>
    <p role="status" class="annotation-result"></p>
    <noscript>请启用 JavaScript 查看评论。</noscript>
  </section><script type="module" src="${e(script)}"></script>`;
}

export function loginCallback(api: string) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>GitHub 登录</title></head><body><p role="status" data-login-api="${e(api)}">正在完成 GitHub 登录…</p>
    <script type="module" src="../comment-auth.js"></script></body></html>`;
}
