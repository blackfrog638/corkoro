import { z } from "zod";
import { editSite } from "./site-editor.js";
import { activity, snapshot } from "./activity.js";
import { recentReleases } from "./releases.js";
import { changeLabel } from "./articles.js";
import type {
  Context,
  Selection,
  WorkspaceSession,
} from "./workspace-session.js";

interface Actions {
  manageArticles: (filter: "已选" | "添加文章") => void;
  build: (review: boolean) => void;
  reports: (online: boolean, connected: boolean) => void;
  tools: (root: HTMLElement) => void;
}

export class Dashboard {
  private advanced = false;
  private guideOpen?: boolean;

  render(
    root: HTMLElement,
    session: WorkspaceSession,
    context: Context,
    selection: Selection,
    busy: boolean,
    callbacks: Actions,
  ) {
    const plugin = session.plugin;
    const settings = plugin.settings;
    const site = context.config.site;
    const hero = root.createDiv({ cls: "corkoro-hero" });
    const header = hero.createDiv({ cls: "corkoro-header" });
    header.createEl("h2", { text: site.title });
    if (site.address)
      header.createEl("a", {
        text: "访问网站 ↗",
        href: site.address.origin + site.address.base,
        attr: { target: "_blank", rel: "noopener" },
      });
    const count = selection.entries.filter((e) => e.publish).length;
    const items = activity(plugin, context, selection);
    const history = recentReleases(settings);
    hero.createEl("p", {
      cls: "corkoro-hint",
      text:
        "已选 " +
        count +
        " 篇文章 · " +
        (history[0]
          ? "上次发布记录　" + history[0].state + " · " + history[0].time
          : settings.remote
            ? "尚未核对部署状态"
            : "未连接 GitHub"),
    });
    const report =
      session.online?.report ?? session.comparison?.report.articles;
    if (report) {
      const stats = hero.createDiv({ cls: "corkoro-stats" });
      const totals = new Map<string, number>();
      for (const change of report.changes) {
        const label = changeLabel(change);
        totals.set(label, (totals.get(label) ?? 0) + 1);
      }
      for (const label of ["新增", "更新", "换址", "移出"]) {
        const n = totals.get(label) ?? 0;
        const metric = stats.createDiv();
        metric.createEl("strong", {
          text: String(n),
          cls: n && (label === "移出" || label === "换址") ? "is-risk" : "",
        });
        metric.createSpan({ text: label });
      }
      hero.createDiv({
        cls: "corkoro-hint",
        text: session.online
          ? "本次构建与线上文章对比 · " + session.online.time
          : "本次构建与本地发布分支对比",
      });
    }
    this.renderSelectionChanges(
      context,
      hero,
      selection,
      settings.builtArticles,
    );
    const pending = items.filter((r) => r.changed);
    hero.createDiv({
      cls: "corkoro-local",
      text:
        "本地内容　" +
        (!snapshot(settings.activity, context.scope)?.files
          ? "尚未构建"
          : pending.length
            ? pending.length + " 篇待核对"
            : session.dirty
              ? "输入有变化，请重新构建"
              : "已选笔记修改时间与上次构建一致") +
        "　·　预览" +
        (plugin.previewRunning ? "运行中" : "未开启"),
    });

    const actions = hero.createDiv({ cls: "corkoro-actions" });
    const action = (text: string, fn: () => void, primary = false) => {
      const b = actions.createEl("button", { text });
      b.onclick = fn;
      b.disabled = busy;
      if (primary) b.addClass("mod-cta");
    };
    const connected = !!(settings.blogRepository && settings.publishBranch);
    action(
      count ? "管理文章" : "添加文章",
      () => callbacks.manageArticles(count ? "已选" : "添加文章"),
      !count,
    );
    action("本地预览", () => callbacks.build(false), !!count && !connected);
    if (connected)
      action(
        "核对并发布",
        () => callbacks.build(true),
        !!count &&
          !session.comparison &&
          (session.dirty || history[0]?.state !== "已在本地提交"),
      );
    else
      hero.createEl("p", {
        cls: "corkoro-hint",
        text: "可以先在本机预览。要发布网站，请到设置 → Corkoro 连接 GitHub 仓库和分支。",
      });
    callbacks.reports(!!site.address?.origin.startsWith("https://"), connected);
    const steps: [boolean, string, () => void][] = [
      [true, "初始化网站", () => plugin.settingsDialog()],
      [
        !!count || site.pages.some((p) => p.publish),
        "选择文章或页面",
        () => callbacks.manageArticles(count ? "已选" : "添加文章"),
      ],
      [
        site.title !== "我的博客" || !!site.profile || !!site.address,
        "填写网站资料",
        () => void editSite(plugin),
      ],
      [!!site.address, "设置站点地址", () => void editSite(plugin)],
      [
        connected && !!settings.remote,
        "配置 GitHub",
        () => plugin.settingsDialog(),
      ],
      [
        history.some((h) => h.state === "已上线"),
        "首次发布",
        () => {
          if (!connected || !settings.remote) plugin.settingsDialog();
          else callbacks.build(true);
        },
      ],
    ];
    const done = steps.filter(([ok]) => ok).length;
    const guide = root.createEl("details", { cls: "corkoro-guide" });
    guide.open = this.guideOpen ?? (!connected && !count);
    guide.ontoggle = () => {
      if (guide.isConnected) this.guideOpen = guide.open;
    };
    guide.createEl("summary", {
      text:
        "完善博客　" +
        done +
        " / " +
        steps.length +
        "　·　仅本地预览可跳过发布设置",
    });
    for (const [ok, title, go] of steps)
      guide.createEl("button", { text: (ok ? "✓ " : "○ ") + title }).onclick =
        go;

    const shelf = root.createDiv({ cls: "corkoro-shelf" });
    const selected = items.filter((r) => r.entry.publish);
    for (const [heading, rows] of [
      ["最近修改", [...selected].sort((a, b) => b.mtime - a.mtime)],
      ["最近加入", [...selected].sort((a, b) => a.rank - b.rank)],
    ] as const) {
      const card = shelf.createDiv();
      card.createEl("h3", { text: heading });
      if (!rows.length)
        card.createEl("p", {
          cls: "corkoro-hint",
          text: "选入文章后在这里显示。",
        });
      for (const r of rows.slice(0, 5)) {
        const b = card.createEl("button", { cls: "corkoro-recent" });
        b.createSpan({ text: r.file?.basename ?? r.entry.source });
        b.createEl("small", {
          text:
            heading === "最近修改" && r.mtime
              ? new Date(r.mtime).toLocaleDateString()
              : r.state,
        });
        const file = r.file;
        if (file)
          b.onclick = () =>
            void plugin.app.workspace.getLeaf("tab").openFile(file);
      }
    }

    if (history.length) {
      root.createEl("h3", { text: "最近发布记录" });
      for (const event of history.slice(0, 5))
        root.createDiv({
          cls: "corkoro-event",
          text: [event.state, event.time, event.commit.slice(0, 8)].join(" · "),
        });
    }
    if (session.lastCommit) {
      const details = root.createEl("details");
      details.createEl("summary", { text: "本次本地提交详情" });
      details.createEl("pre", { text: session.lastCommit });
    }
    const tools = root.createEl("details");
    tools.open = this.advanced;
    tools.ontoggle = () => {
      if (tools.isConnected) this.advanced = tools.open;
    };
    tools.createEl("summary", { text: "检查、发布计划与高级工具" });
    callbacks.tools(tools);
  }
  private renderSelectionChanges(
    ctx: Context,
    root: HTMLElement,
    selection: Selection,
    saved: string,
  ) {
    if (!saved) return;
    let data: unknown;
    try {
      data = JSON.parse(saved);
    } catch {
      return;
    }
    const baseline = z
      .object({
        scope: z.string(),
        articles: z.array(z.tuple([z.string(), z.string()])),
      })
      .safeParse(data);
    if (!baseline.success || baseline.data.scope !== ctx.scope) return;
    const removed = new Map(baseline.data.articles);
    const added: string[] = [];
    for (const entry of selection.entries) {
      if (entry.publish && !removed.delete(entry.id)) added.push(entry.slug);
    }
    if (!removed.size && !added.length) return;
    const details = root.createEl("details");
    details.open = true;
    details.createEl("summary", {
      text:
        "相比上次本地构建 · 新增 " +
        added.length +
        " 篇 · 移出 " +
        removed.size +
        " 篇",
    });
    const list = details.createEl("ul", { cls: "corkoro-plan" });
    for (const slug of added)
      list.createEl("li", { text: "新增 /" + slug + "/" });
    for (const slug of removed.values())
      list.createEl("li", {
        text: "移出 /" + slug + "/ · 若已上线，下次发布后下线",
      });
  }
}
