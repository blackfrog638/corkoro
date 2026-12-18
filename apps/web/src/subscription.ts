import { escapeHtml as e } from "./render.js";

function bindSubscription() {
  const dialog = document.querySelector<HTMLDialogElement>("#rss-dialog")!;
  if (!dialog.showModal) return;
  dialog.hidden = false;
  const trigger = document.querySelector<HTMLAnchorElement>("#rss-open")!;
  const address = dialog.querySelector("input")!;
  const copy = dialog.querySelector<HTMLButtonElement>(".rss-copy")!;
  const status = dialog.querySelector("output")!;
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    status.value = "";
    dialog.showModal();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  address.addEventListener("click", () => address.select());
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      status.value = "订阅地址已复制";
    } catch {
      address.focus();
      address.select();
      status.value = "请手动复制选中的地址";
    }
  });
}

export function subscriptionDialog(path: string, origin: string) {
  const url = origin + path;
  const encoded = encodeURIComponent(url);
  return `<a id="rss-open" href="${e(path)}">RSS 订阅</a>
    <dialog id="rss-dialog" aria-labelledby="rss-title" hidden>
      <form method="dialog">
        <button class="rss-close" aria-label="关闭">×</button>
        <h2 id="rss-title">RSS 订阅</h2>
        <p>将下方地址添加到 RSS 阅读器，即可收到新文章。</p>
        <input aria-label="订阅地址" readonly value="${e(url)}">
        <button type="button" class="rss-copy" autofocus>复制订阅地址</button>
        <output></output>
        <a href="https://feedly.com/i/subscription/feed/${encoded}" target="_blank" rel="noreferrer">使用 Feedly 订阅 ↗</a>
        <a href="https://www.inoreader.com/feed/${encoded}" target="_blank" rel="noreferrer">使用 Inoreader 订阅 ↗</a>
        <a href="${e(path)}">查看原始 XML</a>
      </form>
    </dialog><script>(${bindSubscription.toString()})()</script>`;
}
