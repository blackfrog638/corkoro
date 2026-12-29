import type {
  Annotation,
  PublicComment,
} from "../../../packages/api-contract/src/comments.js";

// Keep DOM offsets intact, including across links, emphasis and soft breaks.
const singleLine = (text: string) => text.replace(/[\n\r\t]/g, " ");
const excluded = "img,br,.math,.image-unavailable,[hidden]";

function textRange(block: HTMLElement, start: number, quote: string) {
  const end = start + quote.length;
  if (singleLine(block.textContent.slice(start, end)) !== quote) return;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const next = offset + node.textContent!.length;
    if (offset <= start && start < next) range.setStart(node, start - offset);
    if (end <= next) {
      range.setEnd(node, end - offset);
      if (
        Array.from(block.querySelectorAll(excluded)).some((el) =>
          range.intersectsNode(el),
        )
      )
        return;
      return range;
    }
    offset = next;
  }
}

function position(panel: HTMLElement, rect: DOMRect, preferBelow = false) {
  const { offsetWidth: width, offsetHeight: height } = panel;
  panel.style.left =
    Math.max(
      8,
      Math.min(rect.left + rect.width / 2 - width / 2, innerWidth - width - 8),
    ) + "px";
  const above = rect.top - height - 10;
  const below = rect.bottom + 10;
  const bottom = innerHeight - height - 8;
  const top = above < 8 || (preferBelow && below <= bottom) ? below : above;
  panel.style.top = Math.max(8, Math.min(top, bottom)) + "px";
}

export function editorPosition(
  viewport: { width: number; height: number; top: number; compact: boolean },
  size: { width: number; height: number },
  articleRight: number,
  rect?: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
) {
  const { width, height, top } = viewport;
  const bottom = top + height;
  const center = (width - size.width) / 2;
  if (viewport.compact) return { x: center, y: bottom - size.height };
  if (!rect) return { x: center, y: top + (height - size.height) / 2 };

  const right = width - size.width - 12;
  let x: number;
  let y = rect.top - 12;
  if (rect.right + 16 <= right) {
    x = Math.min(right, articleRight + 20);
  } else if (rect.left >= size.width + 28) {
    x = rect.left - size.width - 16;
  } else {
    x = Math.max(12, Math.min(rect.left, right));
    const below = bottom - rect.bottom;
    y =
      below >= size.height + 24 || below >= rect.top - top
        ? rect.bottom + 12
        : rect.top - size.height - 12;
  }
  return { x, y: Math.max(top + 12, Math.min(y, bottom - size.height - 12)) };
}

export function articleAnnotations(
  root: HTMLElement,
  pick: (annotation: Annotation) => void,
) {
  const article = document.querySelector<HTMLElement>(
    "article.prose[data-content-id]",
  );
  if (!article || article.dataset.contentId !== root.dataset.id) return;
  const blocks = Array.from(
    article.querySelectorAll<HTMLElement>(
      "p:not(.eyebrow,.document-summary),h2,h3,h4,h5,h6,th,td",
    ),
  );
  const limit = Number(root.dataset.annotationLimit);
  const tools = root.querySelector<HTMLElement>(".annotation-tools")!;
  const validText = new RegExp(tools.dataset.textPattern!, "u");
  const write = tools.querySelector("button")!;
  const notice = tools.querySelector("span")!;
  const marker = root
    .querySelector<HTMLTemplateElement>("[data-annotation-marker]")!
    .content.querySelector("button")!;
  const editor = root.querySelector("dialog")!;
  // A fixed control inside a theme's comment container can be clipped.
  root.before(tools);
  const events = new AbortController();
  const { signal } = events;
  let selection: Annotation | undefined;
  let activeRange: Range | undefined;
  function hide() {
    tools.hidden = true;
    activeRange = undefined;
    selection = undefined;
  }
  function reposition() {
    if (!activeRange) return;
    const rect = activeRange.getBoundingClientRect();
    tools.hidden = rect.bottom < 0 || rect.top > innerHeight;
    if (!tools.hidden)
      position(tools, rect, matchMedia("(pointer:coarse)").matches);
  }
  function update() {
    hide();
    if (editor.open) return;
    const current = window.getSelection();
    if (!current || current.rangeCount !== 1 || current.isCollapsed) return;
    const range = current.getRangeAt(0);
    const common = range.commonAncestorContainer;
    if (!article!.contains(common)) return;
    const container = common instanceof Element ? common : common.parentElement;
    if (
      container?.closest(
        ".document-header,.eyebrow,.document-summary,pre,.math",
      )
    )
      return;
    const block = blocks.findIndex((el) => el.contains(common));
    const el = blocks[block];
    let message = "";
    if (!el) message = "请在同一段正文内选文";
    else {
      const raw = singleLine(range.toString());
      const quote = raw.trim();
      if (!quote) return;
      if (raw.length > 2 * limit || Array.from(raw).length > limit)
        message = "批注最多选 " + limit + " 个字符，请缩短选文";
      else if (!validText.test(quote)) message = "请选择可见的正文文字";
      else {
        const prefix = range.cloneRange();
        prefix.selectNodeContents(el);
        prefix.setEnd(range.startContainer, range.startOffset);
        const start = prefix.toString().length + raw.indexOf(quote);
        if (!textRange(el, start, quote)) message = "请选择连续的正文文字";
        else selection = { quote, block, start };
      }
    }
    write.hidden = !selection;
    notice.textContent = message;
    activeRange = range;
    reposition();
  }
  document.addEventListener("selectionchange", update, { signal });
  document.addEventListener("scroll", reposition, { capture: true, signal });
  window.addEventListener("resize", reposition, { signal });
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") hide();
    },
    { signal },
  );
  write.addEventListener("pointerdown", (event) => event.preventDefault());
  write.addEventListener("click", () => {
    if (!selection) return;
    pick(selection);
    hide();
    window.getSelection()?.removeAllRanges();
  });
  update();

  // Keep the original DOM intact while the dialog takes focus from the selection.
  function openEditor({ block, start, quote }: Annotation, returning: boolean) {
    const el = blocks[block];
    const range = el && textRange(el, start, quote);
    if (el && range && returning) el.scrollIntoView({ block: "center" });
    if (range && marks)
      CSS.highlights.set("annotation-draft", new Highlight(range));

    const viewport = window.visualViewport;
    function place() {
      const top = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? innerHeight;
      const compact = matchMedia("(max-width: 40rem)").matches;
      editor.style.maxHeight = Math.max(0, height - 24) + "px";
      const { x, y } = editorPosition(
        { width: document.documentElement.clientWidth, height, top, compact },
        editor.getBoundingClientRect(),
        article!.getBoundingClientRect().right,
        range?.getBoundingClientRect(),
      );
      editor.style.left = x + "px";
      editor.style.top = y + "px";
    }
    editor.showModal();
    place();
    const observer = new ResizeObserver(place);
    observer.observe(editor);
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      if (marks) CSS.highlights.delete("annotation-draft");
      editor.close();
    };
  }

  const groups = new Map<
    HTMLElement,
    { button: HTMLButtonElement; items: PublicComment[] }
  >();
  const marks = typeof Highlight === "function" ? new Highlight() : undefined;
  if (marks) CSS.highlights.set("annotations", marks);
  const panel = document.createElement("div");
  panel.className = "annotation-panel";
  panel.popover = "auto";
  if (typeof panel.showPopover === "function") document.body.append(panel);
  function addMarker(block: HTMLElement, item: PublicComment) {
    let group = groups.get(block);
    if (!group) {
      const button = marker.cloneNode(true) as HTMLButtonElement;
      const items: PublicComment[] = [];
      group = { button, items };
      groups.set(block, group);
      block.append(button);
      button.addEventListener("click", () => {
        if (!panel.showPopover) {
          location.hash = "comment-" + items[0]!.id;
          return;
        }
        panel.replaceChildren();
        for (const entry of items) {
          const link = document.createElement("a");
          link.href = "#comment-" + entry.id;
          const quote = document.createElement("small");
          quote.textContent = entry.annotation!.quote;
          const message = document.createElement("span");
          message.textContent = entry.displayName + " · " + entry.body;
          link.append(quote, message);
          link.onclick = () => panel.hidePopover();
          panel.append(link);
        }
        panel.showPopover();
        position(panel, button.getBoundingClientRect(), true);
        panel.querySelector("a")!.focus({ preventScroll: true });
      });
    }
    group.items.push(item);
    group.button.dataset.count = String(group.items.length);
    group.button.setAttribute(
      "aria-label",
      "查看本段 " + group.items.length + " 条批注",
    );
  }

  return {
    openEditor,
    reference(item: PublicComment) {
      const { block, start, quote } = item.annotation!;
      const el = blocks[block];
      const range = el && textRange(el, start, quote);
      if (!el || !range) {
        const note = document.createElement("small");
        note.textContent = "批注 · 在当前正文中未找到选文";
        return note;
      }
      marks?.add(range);
      addMarker(el, item);
      const jump = document.createElement("button");
      jump.type = "button";
      jump.className = "annotation-quote";
      jump.title = "定位到正文";
      jump.textContent = quote;
      jump.addEventListener("click", () => {
        el.scrollIntoView({ block: "center", inline: "nearest" });
        const rect = range.getBoundingClientRect();
        window.scrollBy(0, rect.top + rect.height / 2 - innerHeight / 2);
        if (marks) {
          const focus = new Highlight(range);
          CSS.highlights.set("annotation-focus", focus);
          setTimeout(() => {
            if (CSS.highlights.get("annotation-focus") === focus)
              CSS.highlights.delete("annotation-focus");
          }, 3000);
        }
        groups.get(el)!.button.focus({ preventScroll: true });
      });
      return jump;
    },
    close() {
      events.abort();
      tools.remove();
      panel.remove();
      for (const { button } of groups.values()) button.remove();
      if (marks) {
        CSS.highlights.delete("annotations");
        CSS.highlights.delete("annotation-focus");
      }
    },
  };
}
