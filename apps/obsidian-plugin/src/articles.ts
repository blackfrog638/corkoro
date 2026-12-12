import { Menu, Notice, normalizePath } from "obsidian";
import path from "node:path";
import type CorkoroPlugin from "./main.js";
import type {
  articleComparison,
  syncedSelection,
  planSchema,
} from "../../../packages/content-contract/src/index.js";
import type { z } from "zod";

type Context = Awaited<ReturnType<CorkoroPlugin["selectionContext"]>>;
type Comparison = z.infer<typeof articleComparison>;
export function changeLabel({ before, after }: Comparison["changes"][number]) {
  return !before
    ? "新增"
    : !after
      ? "移出"
      : before.url !== after.url
        ? "换址"
        : "更新";
}
export function notePath(ctx: Context, source: string) {
  return normalizePath(path.relative(ctx.vault, path.join(ctx.root, source)));
}
export class ArticleList {
  query = "";
  filter = "已选";
  limit = 80;
  focusSource = "";
  render(
    root: HTMLElement,
    plugin: CorkoroPlugin,
    ctx: Context,
    selection: z.infer<typeof syncedSelection>,
    plan: z.infer<typeof planSchema> | undefined,
    comparison: Comparison | undefined,
    online: boolean,
    busy: boolean,
    actions: {
      toggle: (source: string, value: boolean) => void;
      comments: (id: string, access: boolean) => void;
      preview: (source: string) => void;
    },
  ) {
    const entries = new Map(selection.entries.map((e) => [e.source, e]));
    const changes = new Map(comparison?.changes.map((row) => [row.id, row]));
    const metadata = new Map(plan?.articles.map((a) => [a.id, a.details]));
    const selected = selection.entries.filter((e) => e.publish);
    root.createEl("h2", { text: "纳入发布 · " + selected.length + " 篇" });
    root.createEl("p", {
      cls: "corkoro-hint",
      text:
        "勾选会修改笔记的「" +
        ctx.key +
        "」。取消勾选后，下次发布成功才会下线。",
    });
    const search = root.createEl("input", {
      type: "search",
      cls: "corkoro-search",
      placeholder: "搜索整个源目录，按标题、笔记名或路径加入文章",
    });
    search.setAttribute("aria-label", "搜索笔记");
    search.value = this.query;
    const tabs = root.createDiv({ cls: "corkoro-actions" });
    const hint = root.createEl("p", { cls: "corkoro-hint" });
    hint.setText(
      comparison
        ? (online ? "对比线上文章" : "对比本地分支") +
            " · 仅反映本次构建时的内容。"
        : "尚未对比。请在博客页核对发布差异或对比线上文章。",
    );
    const list = root.createDiv({ cls: "corkoro-table" });
    const mapped = (source: string, key?: string) => {
      if (!key) return;
      const file = plugin.app.vault.getFileByPath(notePath(ctx, source));
      const value =
        file && plugin.app.metadataCache.getFileCache(file)?.frontmatter?.[key];
      return typeof value === "string" ? value : undefined;
    };
    const title = (source: string, id?: string) =>
      (id && (changes.get(id)?.after?.title || metadata.get(id)?.title)) ||
      mapped(source, ctx.config.site.taxonomy?.title) ||
      path.basename(source, ".md");
    if (!comparison && this.filter === "有变化") this.filter = "已选";
    const draw = () => {
      list.empty();
      const query = this.query.trim().toLowerCase();
      const rows = selection.sources.filter((source) => {
        const e = entries.get(source);
        if (query)
          return (source + " " + title(source, e?.id))
            .toLowerCase()
            .includes(query);
        return (
          !!e &&
          (this.filter === "已选"
            ? e.publish
            : this.filter === "已停用"
              ? !e.publish
              : changes.has(e.id))
        );
      });
      tabs
        .querySelectorAll("button")
        .forEach((b) =>
          b.setAttribute(
            "aria-pressed",
            String(!query && b.textContent === this.filter),
          ),
        );
      if (!rows.length)
        list.createEl("p", {
          text: query
            ? "没有匹配的笔记。"
            : this.filter === "已选"
              ? "尚未选择文章。搜索笔记或在 Bases 中勾选。"
              : "暂无匹配文章。",
        });
      for (const source of rows.slice(0, this.limit)) {
        const entry = entries.get(source);
        const diff = entry && changes.get(entry.id);
        const row = list.createDiv({ cls: "corkoro-article" });
        const box = row.createEl("input", { type: "checkbox" });
        box.checked = !!entry?.publish;
        box.disabled = busy;
        box.setAttribute("aria-label", "纳入发布 " + source);
        box.dataset.source = source;
        box.onchange = () => {
          this.focusSource = source;
          actions.toggle(source, box.checked);
        };
        const file = plugin.app.vault.getFileByPath(notePath(ctx, source));
        const name = row.createEl("button", {
          cls: "corkoro-title",
          text: title(source, entry?.id),
        });
        name.title = source;
        if (file)
          name.onclick = () =>
            void plugin.app.workspace.getLeaf("tab").openFile(file);
        const date =
          entry &&
          (metadata.get(entry.id)?.date ??
            mapped(source, ctx.config.site.taxonomy?.date));
        name.createEl("small", {
          text: [source, entry && "/" + entry.slug + "/", date]
            .filter(Boolean)
            .join(" · "),
        });
        const label = diff
          ? changeLabel(diff)
          : entry?.publish
            ? comparison
              ? online
                ? "线上一致"
                : "分支一致"
              : "已选"
            : entry
              ? "已停用"
              : "未选择";
        const state = row.createEl("span", {
          cls: "corkoro-badge",
          text: label,
        });
        if (diff)
          state.addClass(
            diff.before && (!diff.after || diff.before.url !== diff.after.url)
              ? "is-risk"
              : "is-new",
          );
        const more = row.createEl("button", {
          text: "•••",
          cls: "clickable-icon",
          attr: { "aria-label": "更多操作 " + source },
        });
        more.disabled = busy;
        more.onclick = (ev) => {
          const menu = new Menu();
          const item = (label: string, fn: () => void) =>
            menu.addItem((i) => i.setTitle(label).onClick(fn));
          if (entry) {
            const site = ctx.address;
            if (entry.publish)
              item("预览这篇文章", () => actions.preview(source));
            const url =
              online && diff
                ? diff.before?.url
                : site &&
                  site.origin +
                    site.base +
                    encodeURIComponent(entry.slug) +
                    "/";
            if (url && /^https?:\/\//.test(url)) {
              item("访问文章网址", () =>
                window.open(url, "_blank", "noopener"),
              );
              item(
                "复制文章链接",
                () =>
                  void navigator.clipboard.writeText(url).then(
                    () => new Notice("已复制文章链接"),
                    () => new Notice("无法访问剪贴板"),
                  ),
              );
            }
            item("查看评论", () => actions.comments(entry.id, false));
            if (entry.publish)
              item("评论权限", () => actions.comments(entry.id, true));
          }
          item(
            "复制笔记路径",
            () => void navigator.clipboard.writeText(source),
          );
          menu.showAtMouseEvent(ev);
        };
      }
      if (rows.length > this.limit)
        list.createEl("button", { text: "显示更多" }).onclick = () => {
          this.limit += 80;
          draw();
        };
    };
    for (const name of ["已选", "有变化", "已停用"]) {
      const b = tabs.createEl("button", { text: name });
      b.disabled = name === "有变化" && !comparison;
      b.onclick = () => {
        this.filter = name;
        search.value = this.query = "";
        this.limit = 80;
        draw();
      };
    }
    search.oninput = () => {
      this.query = search.value;
      this.limit = 80;
      draw();
    };
    draw();
    if (!busy && this.focusSource) {
      const target = Array.from(list.querySelectorAll("input")).find(
        (e) => e.dataset.source === this.focusSource,
      );
      (target ?? search).focus({ preventScroll: true });
      this.focusSource = "";
    }
  }
}
