import { activity } from "./activity.js";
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
  refresh?: () => void;
  category = "";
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
      placeholder: "搜索当前列表的标题或路径",
    });
    search.setAttribute("aria-label", "搜索笔记");
    search.value = this.query;
    const tabs = root.createDiv({ cls: "corkoro-actions" });
    const hint = root.createEl("p", { cls: "corkoro-hint" });
    hint.setText(
      comparison
        ? (online ? "对比线上文章" : "对比本地分支") +
            " · 仅反映本次构建时的内容。"
        : "本地状态按上次构建的选文和修改时间估算，发布前将重新核对。",
    );
    const controls = root.createDiv({ cls: "corkoro-actions" });
    const sort = controls.createEl("select", {
      attr: { "aria-label": "排序" },
    });
    for (const value of [
      "最近修改",
      "发布时间",
      "变化优先",
      "标题",
      "最近加入",
    ])
      sort.createEl("option", { value, text: value });
    sort.value = plugin.settings.sort;
    const category = controls.createEl("select", {
      attr: { "aria-label": "分类" },
    });
    const columns = controls.createEl("button", { text: "显示字段" });
    const fields = new Set(plugin.settings.columns.split(",").filter(Boolean));
    columns.onclick = (ev) => {
      const menu = new Menu();
      for (const key of [
        "分类",
        "日期",
        "标签",
        "修改时间",
        "路径",
        "网址",
        "评论数",
      ])
        menu.addItem((i) =>
          i
            .setTitle(key)
            .setChecked(fields.has(key))
            .onClick(() => {
              if (fields.has(key)) fields.delete(key);
              else fields.add(key);
              plugin.settings.columns = [...fields].join(",");
              void plugin.saveData(plugin.settings);
              draw();
            }),
        );
      menu.showAtMouseEvent(ev);
    };
    const list = root.createDiv({ cls: "corkoro-table" });
    const property = (source: string, key?: string) => {
      if (!key) return;
      const file = plugin.app.vault.getFileByPath(notePath(ctx, source));
      return (
        file && plugin.app.metadataCache.getFileCache(file)?.frontmatter?.[key]
      );
    };
    const mapped = (source: string, key?: string) => {
      const value = property(source, key);
      return Array.isArray(value)
        ? value.filter((v) => typeof v === "string").join(" ")
        : typeof value === "string"
          ? value
          : undefined;
    };
    const title = (source: string, id?: string) =>
      (id && (changes.get(id)?.after?.title || metadata.get(id)?.title)) ||
      mapped(source, ctx.config.site.taxonomy?.title) ||
      path.basename(source, ".md");
    const signatures = new WeakMap<HTMLElement, string>();
    const draw = () => {
      const focused = list.ownerDocument.activeElement;
      const activeControl =
        focused instanceof HTMLElement && list.contains(focused)
          ? focused
          : undefined;
      const old = new Map(
        Array.from(list.querySelectorAll<HTMLElement>(".corkoro-article")).map(
          (el) => [el.dataset.source, el],
        ),
      );
      const query = this.query.trim().toLowerCase();
      const info = new Map(
        activity(plugin, ctx, selection).map((r) => [r.entry.source, r]),
      );
      const data = (
        this.filter === "添加文章"
          ? selection.sources
          : selection.entries.map((e) => e.source)
      )
        .map((source) => {
          const e = entries.get(source);
          const item = info.get(source);
          const category = property(source, ctx.config.site.taxonomy?.category);
          const levels = (Array.isArray(category) ? category : [category])
            .filter((s): s is string => typeof s === "string" && !!s.trim())
            .map((s) => s.trim().normalize("NFC"));
          const paths = levels.map((_, i) =>
            levels.slice(0, i + 1).join(" › "),
          );
          if (!paths.length) paths.push("未分类");
          const changed = e && (comparison ? changes.has(e.id) : item?.changed);
          const date =
            (e && metadata.get(e.id)?.date) ||
            mapped(source, ctx.config.site.taxonomy?.date) ||
            "";
          return {
            source,
            paths,
            changed,
            date,
            mtime:
              item?.mtime ??
              plugin.app.vault.getFileByPath(notePath(ctx, source))?.stat
                .mtime ??
              0,
            rank: item?.rank ?? Infinity,
            match:
              this.filter === "添加文章"
                ? !e?.publish
                : this.filter === "已选"
                  ? e?.publish
                  : this.filter === "已停用"
                    ? e && !e.publish
                    : changed,
          };
        })
        .filter((r) => r.match);
      const categories = [...new Set(data.flatMap((r) => r.paths))].sort();
      category.empty();
      category.createEl("option", { text: "全部分类", value: "" });
      for (const value of categories)
        category.createEl("option", { text: value, value });
      if (!categories.includes(this.category)) this.category = "";
      category.value = this.category;
      const rows = data
        .filter(
          (r) =>
            (!this.category || r.paths.includes(this.category)) &&
            (!query ||
              (r.source + " " + title(r.source, entries.get(r.source)?.id))
                .toLowerCase()
                .includes(query)),
        )
        .sort((a, b) => {
          const byName = () =>
            title(a.source, entries.get(a.source)?.id).localeCompare(
              title(b.source, entries.get(b.source)?.id),
              "zh",
            );
          switch (sort.value) {
            case "标题":
              return byName();
            case "变化优先":
              return (
                Number(!!b.changed) - Number(!!a.changed) || b.mtime - a.mtime
              );
            case "最近加入":
              return a.rank - b.rank || byName();
            case "发布时间":
              return b.date.localeCompare(a.date) || byName();
            default:
              return b.mtime - a.mtime || byName();
          }
        });
      search.placeholder =
        this.filter === "添加文章"
          ? "在源目录搜索未选笔记"
          : "搜索「" + this.filter + "」的标题或路径";
      const next: HTMLElement[] = [];
      tabs
        .querySelectorAll("button")
        .forEach((b) =>
          b.setAttribute("aria-pressed", String(b.textContent === this.filter)),
        );
      if (!rows.length) {
        list.empty();
        list.createEl("p", {
          text: query
            ? "没有匹配的笔记。"
            : this.filter === "已选"
              ? "点击「添加文章」选择笔记，或在 Bases 中勾选。"
              : "暂无匹配文章。",
        });
        return;
      }
      for (const { source, paths, date, mtime } of rows.slice(0, this.limit)) {
        const entry = entries.get(source);
        const diff = entry && changes.get(entry.id);
        const details = [
          fields.has("分类") && paths.at(-1),
          fields.has("日期") && date,
          fields.has("修改时间") && mtime && new Date(mtime).toLocaleString(),
          fields.has("路径") && source,
          fields.has("网址") &&
            entry &&
            (ctx.address ? ctx.address.origin + ctx.address.base : "/") +
              entry.slug +
              "/",
          fields.has("标签") && mapped(source, ctx.config.site.taxonomy?.tags),
          fields.has("评论数") &&
            entry &&
            plugin.commentCounts.has(entry.id) &&
            plugin.commentCounts.get(entry.id) + " 条公开评论",
        ].filter(Boolean);
        const label = diff
          ? changeLabel(diff)
          : entry?.publish
            ? comparison
              ? online
                ? "线上一致"
                : "分支一致"
              : (info.get(source)?.state ?? "已选")
            : entry
              ? (info.get(source)?.state ?? "已停用")
              : "未选择";
        const heading = title(source, entry?.id);
        const signature = JSON.stringify([heading, details, label]);
        const prior = old.get(source);
        if (prior && signatures.get(prior) === signature) {
          next.push(prior);
          continue;
        }
        const row = createDiv({ cls: "corkoro-article" });
        row.dataset.source = source;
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
          text: heading,
        });
        name.title = source;
        if (file)
          name.onclick = () =>
            void plugin.app.workspace.getLeaf("tab").openFile(file);
        if (details.length)
          name.createEl("small", { text: details.join(" · ") });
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
        signatures.set(row, signature);
        next.push(row);
      }
      const keep = new Set(next);
      for (const child of Array.from(list.children))
        if (!keep.has(child as HTMLElement)) child.remove();
      next.forEach((row, i) => {
        const here = list.children.item(i);
        if (here !== row) list.insertBefore(row, here);
      });
      if (
        activeControl?.isConnected &&
        activeControl !== list.ownerDocument.activeElement
      )
        activeControl.focus({ preventScroll: true });
      if (rows.length > this.limit)
        list.createEl("button", { text: "显示更多" }).onclick = () => {
          this.limit += 80;
          draw();
        };
    };
    this.refresh = draw;
    sort.onchange = () => {
      plugin.settings.sort = sort.value;
      void plugin.saveData(plugin.settings);
      draw();
    };
    category.onchange = () => {
      this.category = category.value;
      this.limit = 80;
      draw();
    };
    for (const name of ["已选", "有变化", "已停用", "添加文章"]) {
      const b = tabs.createEl("button", { text: name });
      if (name === "添加文章") b.addClass("corkoro-add");
      b.onclick = () => {
        this.filter = name;
        this.category = "";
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
