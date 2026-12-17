import { avatarPreset } from "../../../packages/api-contract/src/comments.js";
import { escapeHtml as e } from "./render.js";

// Presets are part of the page. Visitor input can only select one by name.
const pictures = {
  leaf: [
    "嫩芽",
    "#d9efda",
    '<path fill="#368354" d="M21 31C5 30 7 15 7 15c11 0 16 6 14 16"/><path fill="#72ae4e" d="M19 24C17 9 33 8 33 8s1 16-14 16"/><path stroke="#285e40" stroke-width="2" fill="none" d="M21 34Q16 22 27 14"/>',
  ],
  cat: [
    "小猫",
    "#fae2ae",
    '<path fill="#fffaf0" d="M7 23 8 8l9 6h6l9-6 1 15q0 10-13 10T7 23"/><path fill="#dc9148" d="m8 8 9 6-10 6zm24 0-9 6 10 6z"/><g fill="#524239"><circle cx="14" cy="23" r="1.7"/><circle cx="26" cy="23" r="1.7"/><path d="M18 26h4l-2 2z"/></g>',
  ],
  whale: [
    "鲸鱼",
    "#d6ecff",
    '<path fill="#4482b3" d="M5 21a11 11 0 0 1 21-2q4 6 6 1-5-1-4-7 5 0 5 4 2-4 6-3 0 5-5 7C33 34 8 35 5 21"/><path fill="#fff" d="M6 24q9 4 21 4-15 7-21-4"/><circle cx="12" cy="20" r="1.5" fill="#16314e"/>',
  ],
  fox: [
    "狐狸",
    "#ffdecf",
    '<path fill="#db6536" d="M6 7l10 6h8l10-6-2 17-12 10L8 24z"/><path fill="#fff6e8" d="M7 20q9 1 13 10 4-9 13-10v5L20 35 7 25z"/><g fill="#532f28"><circle cx="14" cy="21" r="1.6"/><circle cx="26" cy="21" r="1.6"/><path d="M17 29h6l-3 4z"/></g>',
  ],
  flower: [
    "小花",
    "#f8dfe7",
    '<g fill="#fff9ee"><circle cx="20" cy="12" r="7"/><circle cx="28" cy="18" r="7"/><circle cx="25" cy="27" r="7"/><circle cx="15" cy="27" r="7"/><circle cx="12" cy="18" r="7"/></g><circle cx="20" cy="20" r="6" fill="#f3b23c"/>',
  ],
  planet: [
    "星球",
    "#e5e0ff",
    '<circle cx="20" cy="20" r="11" fill="#8373c8"/><path fill="none" stroke="#fffbef" stroke-width="2.4" d="M10 20C-9 37 47 15 30 13"/><path fill="#fff" d="m29 5 1.5 3L34 9l-3.5 1L29 14l-1-4-4-1 4-1z"/>',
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
      const [title, fill, shape] = pictures[key];
      return `<label title="${title}"><input type="radio" name="avatar" value="${key}" aria-label="${title}"><span class="portrait"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="${fill}"/>${shape}</svg></span></label>`;
    })
    .join("");
  return `<section id="comments" data-api="${e(api)}" data-id="${e(id)}">
    <h2>评论<span data-count></span></h2>
    <template data-reply-button><button type="button" class="minor">${replyIcon}回复</button></template>
    <p aria-live="polite" data-list-status>正在加载评论…</p>
    <ol></ol><button type="button" data-more hidden>加载更多</button>
    <form hidden>
      <div class="comment-row">
        <details class="portrait-picker">
          <summary><span class="portrait" data-preview aria-hidden="true"></span>换头像${icon("m6 9 6 6 6-6")}</summary>
          <fieldset><legend>选择头像</legend><div class="portraits">
            <label hidden title="GitHub 头像"><input type="radio" name="avatar" value="github" aria-label="GitHub 头像" disabled><span class="portrait"></span></label>
            <label title="显示名首字"><input type="radio" name="avatar" value="" aria-label="显示名首字" checked><span class="portrait">访</span></label>
            ${presets}
          </div></fieldset>
        </details>
        <button type="button" data-auth hidden>${githubIcon}<span>GitHub 登录</span></button>
      </div>
      <div class="comment-identity">
        <label class="guest">显示名<input name="displayName" maxlength="80" required autocomplete="nickname" placeholder="你的昵称"></label>
        <div data-account hidden>GitHub 账号<strong></strong></div>
        <label><span>邮箱 <small>选填，仅供联系，不公开</small></span><input type="email" name="email" maxlength="254" autocomplete="email" placeholder="name@example.com"></label>
      </div>
      <div class="comment-editor">
        <div data-reply hidden>${replyIcon}<span></span><button type="button" class="minor">取消回复</button></div>
        <textarea name="body" aria-label="留言" maxlength="4000" required rows="4" placeholder="写下你的想法…"></textarea>
      </div>
      <div class="comment-row comment-actions">
        <small>${icon("M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2")}审核通过后公开</small>
        <button type="submit">${icon("M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3")}<span>提交评论</span></button>
      </div>
      <p role="status"></p>
    </form>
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
