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

export function commentSection(api: string, id: string, script: string) {
  const presets = avatarPreset.options
    .map((key) => {
      const [title, fill, shape] = pictures[key];
      return `<label title="${title}"><input type="radio" name="avatar" value="${key}" aria-label="${title}"><span class="portrait"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="${fill}"/>${shape}</svg></span></label>`;
    })
    .join("");
  return `<section id="comments" data-api="${e(api)}" data-id="${e(id)}">
    <h2>评论</h2>
    <p aria-live="polite" data-list-status>正在加载评论…</p>
    <ol></ol><button type="button" data-more hidden>加载更多</button>
    <form hidden>
      <div class="comment-row" data-reply hidden><span></span><button type="button" class="minor">取消回复</button></div>
      <div class="comment-row comment-identity">
        <label class="guest">显示名<input name="displayName" maxlength="80" required autocomplete="nickname" placeholder="你的昵称"></label>
        <strong data-account hidden></strong>
        <label class="contact"><span>邮箱 <small>选填，仅供联系，不公开</small></span><input type="email" name="email" maxlength="254" autocomplete="email" placeholder="name@example.com"></label>
        <button type="button" data-auth hidden>使用 GitHub 登录</button>
      </div>
      <fieldset><legend>选择头像</legend><div class="portraits">
        <label hidden title="GitHub 头像"><input type="radio" name="avatar" value="github" aria-label="GitHub 头像" disabled><span class="portrait"></span></label>
        <label title="显示名首字"><input type="radio" name="avatar" value="" aria-label="显示名首字" checked><span class="portrait">访</span></label>
        ${presets}
      </div></fieldset>
      <label>留言<textarea name="body" maxlength="4000" required rows="4" placeholder="写下你的想法…"></textarea></label>
      <div class="comment-row"><small>审核通过后公开</small><button type="submit">提交评论</button></div>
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
