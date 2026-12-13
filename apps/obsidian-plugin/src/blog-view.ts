import { editSite } from "./site-editor.js";
import {
  activity,
  capture,
  trackAdditions,
  needsSelectionSync,
  snapshot,
} from "./activity.js";
import {
  recentReleases,
  currentReceipt,
  matches,
  recordRelease,
} from "./releases.js";
import { CommentsModal } from "./comments.js";
import {
  publicationReceipt,
  githubUrl,
} from "../../../packages/content-contract/src/github.js";
import path from "node:path";
import { ArticleList, changeLabel, notePath } from "./articles.js";
import { ItemView, Setting, WorkspaceLeaf, setIcon } from "obsidian";
import {
  checkSchema,
  syncedSelection,
  planSchema,
  siteComparisonSchema,
  articleComparison,
  type Envelope,
} from "../../../packages/content-contract/src/index.js";
import { z } from "zod";
import { describeDiagnostics, runCli, runGithub } from "./cli.js";
import type CorkoroPlugin from "./main.js";

type Context = Awaited<ReturnType<CorkoroPlugin["selectionContext"]>>;
const builtSite = z.object({
  outputDirectory: z.string(),
  buildId: z.string(),
});

function requireSuccess(result: Envelope) {
  if (!result.ok) throw new Error(describeDiagnostics(result));
  return result.data;
}

export const BLOG_VIEW = "corkoro-blog";
type Receipt = z.infer<typeof publicationReceipt>;
const stateLabels = {
  live: "已上线",
  pending: "部署中",
  failed: "部署失败",
  superseded: "已被后续部署替代",
  unknown: "暂无可确认的部署记录",
};
export class BlogView extends ItemView {
  private page = "博客";
  private articles = new ArticleList();
  private stage = "正在同步选文";
  private advanced = false;
  private inbox?: HTMLElement;
  updateCount(count: string) {
    this.contentEl?.querySelector(".corkoro-count")?.setText(count);
  }
  private messagePage = "博客";
  private request?: { path: string; action?: string };
  private previewArticle = "";
  private poll?: ReturnType<typeof setTimeout>;
  private scroll = new Map<string, number>();
  private renderedPage = "";
  private dirty = false;
  private lastCommit?: string;
  getViewType() {
    return BLOG_VIEW;
  }
  getDisplayText() {
    return "Corkoro 博客";
  }
  getIcon() {
    return "book-open";
  }
  visible = false;
  private busy = false;
  private message = "";
  private failed = false;
  private context?: Context;
  private selection?: z.infer<typeof syncedSelection>;
  private showConfig = false;
  private missing = false;

  private queued = false;
  private noteRevision = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private panelRevision = 0;
  private planData?: z.infer<typeof planSchema>;
  private online?: { report: z.infer<typeof articleComparison>; time: string };
  private comparison?: {
    repository: string;
    outputDirectory: string;
    report: z.infer<typeof siteComparisonSchema>;
  };

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: CorkoroPlugin,
  ) {
    super(leaf);
  }
  async onOpen() {
    this.showConfig = false;
    this.visible = true;
    this.message = "";

    this.selection = undefined;
    this.planData = undefined;
    this.context = undefined;
    this.missing = false;

    if (this.busy) {
      this.queued = true;
      this.render();
    } else void this.act(() => this.reloadBlog());
  }

  private redrawTimer?: ReturnType<typeof setTimeout>;
  private sourceOf(file: string) {
    const ctx = this.context;
    return ctx
      ? path
          .relative(ctx.root, path.join(ctx.vault, file))
          .split(path.sep)
          .join("/")
      : "";
  }
  fileEdited(file: string) {
    const ctx = this.context;
    if (!ctx || !this.visible) return;
    const source = this.sourceOf(file);
    const full = path.resolve(ctx.vault, file);
    if (ctx.filename === full) {
      if (!this.busy) this.notesChanged();
      return;
    }
    if (
      file.endsWith(".md") &&
      !this.selection?.entries.some((e) => e.publish && e.source === source) &&
      !ctx.config.site.pages.some(
        (p) =>
          p.publish &&
          path.resolve(path.dirname(ctx.filename), p.source) === full,
      )
    )
      return;
    if (
      !file.endsWith(".md") &&
      !/\.(png|jpe?g|gif|webp|svg|avif|pdf|mp3|mp4)$/i.test(file)
    )
      return;
    const hadReport = !!(this.online || this.comparison);
    this.invalidateReview();
    this.queueRedraw(hadReport);
  }
  private queueRedraw(full = false) {
    if (full) this.refreshAll = true;
    clearTimeout(this.redrawTimer);
    this.redrawTimer = setTimeout(() => {
      if (!this.visible || this.busy) return;
      if (this.page === "文章" && !this.refreshAll) this.articles.refresh?.();
      else if (this.page !== "评论") this.render();
      this.refreshAll = false;
    }, 300);
  }
  private refreshAll = false;
  private guideOpen?: boolean;
  connectionChanged() {
    if (this.page === "评论") this.switchPage("博客");
  }
  metadataChanged(file: string, properties?: Record<string, unknown>) {
    const ctx = this.context;
    if (!ctx || !this.visible) return;
    const source = this.sourceOf(file);
    if (!this.selection?.sources.includes(source)) {
      if (this.busy) this.queued = true;
      return;
    }
    const entry = this.selection.entries.find((e) => e.source === source);
    const key = ctx.config.site.taxonomy?.slug;
    if (
      needsSelectionSync(
        !!entry?.publish,
        entry?.slug,
        properties?.[ctx.key],
        key ? properties?.[key] : undefined,
      )
    )
      this.notesChanged();
    else if (
      this.page === "文章" &&
      (entry?.publish ||
        this.articles.filter === "添加文章" ||
        (entry && this.articles.filter === "已停用"))
    )
      this.queueRedraw();
  }
  private invalidateReview() {
    this.noteRevision++;
    this.online = undefined;
    this.comparison = undefined;
    this.dirty = true;
    this.message = "";
    this.planData = undefined;
  }
  notesChanged() {
    this.invalidateReview();
    if (!this.visible) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.busy) this.queued = true;
      else void this.act(() => this.reloadBlog());
    }, 750);
  }

  async onClose() {
    this.shutdown();
  }
  shutdown() {
    clearTimeout(this.redrawTimer);
    clearTimeout(this.poll);
    this.online = undefined;
    this.visible = false;
    clearTimeout(this.timer);
    this.queued = false;
    this.panelRevision++;
    this.comparison = undefined;
    this.contentEl.empty();
  }

  navigate(file?: string, action?: string) {
    if (file) {
      this.request = { path: file, action };
      if (!this.busy) void this.act(() => this.reloadBlog());
    } else this.switchPage("博客");
  }
  private switchPage(name: string) {
    this.page = name;
    if (name !== "评论") this.inbox = undefined;
    this.render();
  }
  comments(id?: string, access = false) {
    this.scroll.set("评论", 0);
    this.page = "评论";
    this.inbox = createDiv();
    const host = this.inbox;
    void new CommentsModal(this.plugin).displayInbox(
      host,
      id,
      access,
      (count) => {
        if (this.inbox !== host) return;
        this.plugin.reminders.update(count);
      },
    );
    this.render();
  }
  private async handleNote() {
    const request = this.request;
    this.request = undefined;
    if (!request || !this.context || !this.selection) return "";
    const source = await this.plugin.articleSource(
      this.context.filename,
      request.path,
    );
    if (!this.selection.sources.includes(source))
      throw new Error("这篇笔记不在可选范围内。");
    this.scroll.set("文章", 0);
    this.articles.filter = this.selection.entries.some(
      (e) => e.source === source && e.publish,
    )
      ? "已选"
      : "添加文章";
    this.articles.category = "";
    this.articles.query = source;
    this.page = "文章";
    const entry = this.selection.entries.find((e) => e.source === source);
    if (request.action === "comments" && entry) {
      this.comments(entry.id);
      return "";
    }
    if (request.action === "preview" && entry?.publish) {
      this.page = "博客";
      return this.build(false, source);
    }
    return entry?.publish ? "" : "勾选这篇笔记后即可预览。";
  }
  private progress(text: string) {
    this.stage = text;
    this.contentEl.querySelector(".corkoro-progress")?.setText(text + "…");
  }
  render() {
    if (!this.visible) return;
    const root = this.contentEl;
    const prev = this.renderedPage;
    if (prev) this.scroll.set(prev, root.scrollTop);
    const search = root.querySelector<HTMLInputElement>(".corkoro-search");
    const focused = search && search === root.ownerDocument.activeElement;
    const caret = search?.selectionStart;
    root.empty();
    root.addClass("corkoro-panel");
    const nav = root.createDiv({ cls: "corkoro-nav" });
    const mark = nav.createDiv({ cls: "corkoro-brand" });
    setIcon(mark.createSpan(), "book-open");
    mark.createSpan({ text: "Corkoro" });
    for (const page of ["博客", "文章", "评论"]) {
      const tab = nav.createEl("button", { text: page });
      tab.setAttribute("aria-pressed", String(this.page === page));
      if (page === "评论")
        tab.createSpan({
          cls: "corkoro-count",
          text: this.plugin.pendingCount,
        });
      tab.onclick = () =>
        page === "评论" ? this.comments() : this.switchPage(page);
    }
    const settingsButton = nav.createEl("button", {
      cls: "clickable-icon",
      attr: { "aria-label": "建站与连接" },
    });
    setIcon(settingsButton, "settings");
    settingsButton.onclick = () => this.plugin.settingsDialog();
    const refresh = nav.createEl("button", {
      cls: "clickable-icon",
      attr: { "aria-label": "刷新并同步选文" },
    });
    setIcon(refresh, "refresh-cw");
    refresh.disabled = this.busy;
    refresh.onclick = () => void this.act(() => this.reloadBlog());
    if (
      (this.message && (this.failed || this.messagePage === this.page)) ||
      this.busy
    ) {
      const status = root.createDiv({
        cls: "corkoro-status" + (this.failed ? " is-risk" : ""),
      });
      status.setAttribute("role", this.failed ? "alert" : "status");
      status.createDiv({
        cls: this.busy ? "corkoro-progress" : "",
        text: this.busy ? this.stage + "…" : this.message,
      });
      if (this.failed && this.context) {
        const ctx = this.context;
        const source = ctx.config.publication.entries.find((e) =>
          this.message.includes(e.source),
        )?.source;
        const file =
          source && this.app.vault.getFileByPath(notePath(ctx, source));
        if (file)
          status.createEl("button", { text: "打开 " + file.basename }).onclick =
            () => void this.app.workspace.getLeaf("tab").openFile(file);
      }
      if (this.failed && this.selection)
        status.createEl("button", { text: "重新同步" }).onclick = () =>
          void this.act(() => this.reloadBlog());
    }
    if (this.page === "评论" && this.inbox) root.append(this.inbox);
    else this.renderBody(root);
    this.renderedPage = this.page;
    root.scrollTop = this.scroll.get(this.page) ?? 0;
    if (focused && caret != null) {
      const input = root.querySelector<HTMLInputElement>(".corkoro-search");
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(caret, caret);
    }
  }
  private renderBody(root: HTMLElement) {
    const settings = this.plugin.settings;
    if (!this.selection || !this.context) {
      root.createEl("h2", { text: "开始使用 Corkoro" });
      root.createEl("p", {
        text: "① 创建或打开网站配置　② 启用属性选文　③ 添加文章并预览　④ 连接 GitHub（可选）",
      });
      if (this.missing) {
        const input = root.createEl("input", {
          cls: "corkoro-search",
          type: "text",
          placeholder: "填写 Vault 外的输出目录绝对路径",
        });
        input.value = settings.outputDirectory;
        input.onchange = () => {
          settings.outputDirectory = input.value.trim();
          void this.plugin.saveData(settings);
        };
      }
      this.renderConfig(root);
      const row = new Setting(root)
        .setName("网站配置")
        .setDesc(settings.configPath);
      if (this.missing)
        row.addButton((b) =>
          b
            .setButtonText("初始化空清单")
            .setDisabled(this.busy)
            .onClick(() =>
              this.act(async () => {
                if (!path.isAbsolute(settings.outputDirectory))
                  throw new Error(
                    "请先在设置中填写 Vault 外的输出目录绝对路径。",
                  );
                requireSuccess(await this.plugin.inspectVault());
                const config = await this.plugin.configFile();
                await this.writeConfig(config, "init", [
                  "--source",
                  this.plugin.vaultDirectory,
                  "--config",
                  config,
                  "--out-dir",
                  settings.outputDirectory,
                  "--format",
                  "obsidian-markdown",
                ]);
                return this.reloadBlog();
              }),
            ),
        );
      const ctx = this.context;
      if (ctx && ctx.scope !== settings.selectionScope) {
        new Setting(root)
          .setName("用「" + ctx.key + "」决定是否发布")
          .setDesc(
            "目录 " +
              ctx.root +
              "。启用后显示文章清单、构建预览和发布入口。只有此属性为 true 的文章纳入清单。false 或缺少属性会停用文章。可在设置中更换属性名。",
          )
          .addButton((b) =>
            b
              .setButtonText("启用属性选文")
              .setCta()
              .setDisabled(this.busy)
              .onClick(() =>
                this.act(async () => {
                  settings.selectionScope = ctx.scope;
                  try {
                    await this.plugin.saveData(settings);
                  } catch (error) {
                    settings.selectionScope = "";
                    throw error;
                  }
                  return this.reloadBlog();
                }),
              ),
          );
      }
      if (this.failed)
        row.addButton((b) =>
          b
            .setButtonText("重试同步")
            .onClick(() => this.act(() => this.reloadBlog())),
        );
      this.renderPreview();
      return;
    }
    if (this.page === "文章") {
      this.articles.render(
        root,
        this.plugin,
        this.context,
        this.selection,
        this.planData,
        this.online?.report ?? this.comparison?.report.articles ?? undefined,
        !!this.online,
        this.busy,
        {
          toggle: (source, checked) =>
            void this.act(
              () => this.toggle(source, checked),
              "正在保存笔记属性",
            ),
          comments: (id, access) => this.comments(id, access),
          preview: (source) => {
            this.page = "博客";
            void this.act(() => this.build(false, source), "正在生成文章预览");
          },
        },
      );
      return;
    }
    const site = this.context.config.site;
    const hero = root.createDiv({ cls: "corkoro-hero" });
    const header = hero.createDiv({ cls: "corkoro-header" });
    header.createEl("h2", { text: site.title });
    if (site.address)
      header.createEl("a", {
        text: "访问网站 ↗",
        href: site.address.origin + site.address.base,
        attr: { target: "_blank", rel: "noopener" },
      });
    const count = this.selection.entries.filter((e) => e.publish).length;
    const items = activity(this.plugin, this.context, this.selection);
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
    const report = this.online?.report ?? this.comparison?.report.articles;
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
        text: this.online
          ? "本次构建与线上文章对比 · " + this.online.time
          : "本次构建与本地发布分支对比",
      });
    }
    this.renderSelectionChanges(this.context, hero);
    const pending = items.filter((r) => r.changed);
    hero.createDiv({
      cls: "corkoro-local",
      text:
        "本地内容　" +
        (!snapshot(settings.activity, this.context.scope)?.files
          ? "尚未构建"
          : pending.length
            ? pending.length + " 篇待核对"
            : this.dirty
              ? "输入有变化，请重新构建"
              : "已选笔记修改时间与上次构建一致") +
        "　·　预览" +
        (this.plugin.previewRunning ? "运行中" : "未开启"),
    });

    const actions = hero.createDiv({ cls: "corkoro-actions" });
    const action = (text: string, fn: () => void, primary = false) => {
      const b = actions.createEl("button", { text });
      b.onclick = fn;
      b.disabled = this.busy;
      if (primary) b.addClass("mod-cta");
    };
    const connected = !!(settings.blogRepository && settings.publishBranch);
    action(
      count ? "管理文章" : "添加文章",
      () => {
        this.articles.filter = count ? "已选" : "添加文章";
        this.articles.query = "";
        this.articles.category = "";
        this.switchPage("文章");
      },
      !count,
    );
    action(
      "本地预览",
      () => void this.act(() => this.build(false), "正在生成网站"),
      !!count && !connected,
    );
    if (connected)
      action(
        "核对并发布",
        () => void this.act(() => this.build(true), "正在构建并核对整站"),
        !!count &&
          !this.comparison &&
          (this.dirty || history[0]?.state !== "已在本地提交"),
      );
    else
      hero.createEl("p", {
        cls: "corkoro-hint",
        text: "可以先在本机预览。要发布网站，请到设置 → Corkoro 连接 GitHub 仓库和分支。",
      });
    this.renderPreview();
    if (site.address?.origin.startsWith("https://")) this.renderOnline();
    if (connected) {
      this.renderComparison();
      this.renderUpload();
    }
    this.renderPlan();
    const steps: [boolean, string, () => void][] = [
      [true, "初始化网站", () => this.plugin.settingsDialog()],
      [
        !!count || site.pages.some((p) => p.publish),
        "选择文章或页面",
        () => {
          this.articles.filter = count ? "已选" : "添加文章";
          this.switchPage("文章");
        },
      ],
      [
        site.title !== "我的博客" || !!site.profile || !!site.address,
        "填写网站资料",
        () => void editSite(this.plugin),
      ],
      [!!site.address, "设置站点地址", () => void editSite(this.plugin)],
      [
        connected && !!settings.remote,
        "配置 GitHub",
        () => this.plugin.settingsDialog(),
      ],
      [
        history.some((h) => h.state === "已上线"),
        "首次发布",
        () => {
          if (!connected || !settings.remote) this.plugin.settingsDialog();
          else void this.act(() => this.build(true), "正在核对整站");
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
            void this.app.workspace.getLeaf("tab").openFile(file);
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
    if (this.lastCommit) {
      const details = root.createEl("details");
      details.createEl("summary", { text: "本次本地提交详情" });
      details.createEl("pre", { text: this.lastCommit });
    }
    const tools = root.createEl("details");
    tools.open = this.advanced;
    tools.ontoggle = () => {
      if (tools.isConnected) this.advanced = tools.open;
    };
    tools.createEl("summary", { text: "检查、发布计划与高级工具" });
    this.renderTools(tools);
    if (!site.address?.origin.startsWith("https://")) this.renderOnline(tools);
  }
  private renderConfig(root: HTMLElement) {
    const settings = this.plugin.settings;
    if (this.context) {
      const details = root.createEl("details");
      details.open = this.showConfig;
      details.ontoggle = () => {
        if (details.isConnected) this.showConfig = details.open;
      };
      details.createEl("summary", {
        text: "网站配置 · " + settings.configPath,
      });
      const refresh = details.createEl("button", {
        text: this.selection ? "刷新并同步选文" : "刷新配置",
      });
      refresh.disabled = this.busy;
      refresh.onclick = () => void this.act(() => this.reloadBlog());
      details.createEl("pre", { text: this.context.json });
    }
  }
  private renderTools(root: HTMLElement) {
    const settings = this.plugin.settings;
    this.renderConfig(root);
    if (settings.blogRepository && settings.publishBranch)
      new Setting(root).setName("已有构建").addButton((b) =>
        b
          .setButtonText("查看发布差异")
          .setDisabled(this.busy || this.dirty)
          .onClick(() => this.act(() => this.compare(), "正在核对已有构建")),
      );
    new Setting(root)
      .setName("检查与构建")
      .addButton((button) =>
        button
          .setButtonText("检查配置")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              this.progress("正在检查网站配置");
              await this.sync();
              const data = checkSchema.parse(
                requireSuccess(
                  await runCli(settings, "check", [
                    "--config",
                    await this.plugin.configFile(),
                  ]),
                ),
              );
              return data.complete && data.buildable
                ? "检查完成，可以构建。"
                : "检查未通过全部构建条件，请查看发布计划。";
            }),
          ),
      )
      .addButton((button) =>
        button
          .setButtonText("查看发布计划")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              this.progress("正在核对文章、页面和附件");
              this.planData = undefined;
              await this.sync();
              const result = await runCli(settings, "plan", [
                "--config",
                await this.plugin.configFile(),
              ]);
              const parsed = planSchema.safeParse(result.data);
              this.planData = parsed.success ? parsed.data : undefined;
              requireSuccess(result);
              return this.planData?.buildable
                ? "计划可构建。"
                : "计划暂不可构建，请核对选文和引用。";
            }),
          ),
      )
      .addButton((button) =>
        button
          .setButtonText("预览已有构建")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              this.previewArticle = "";
              const preview = await this.plugin.startPreview(
                settings,
                await this.plugin.configuredOutput(),
              );
              return preview
                ? `当前可预览版本 ${preview.buildId}`
                : "预览已停止。";
            }),
          ),
      );
  }
  private async build(review: boolean, source?: string) {
    const settings = this.plugin.settings;
    const revision = this.noteRevision;

    const ctx = await this.sync();
    this.online = undefined;
    const stamps = capture(this.plugin, ctx, this.selection!);
    const config = ctx.filename;
    const articles = this.selection!.entries.filter((e) => e.publish).map(
      (e) => [e.id, e.slug],
    );
    this.comparison = undefined;
    this.lastCommit = undefined;
    let result: Envelope;
    try {
      result = await runCli(settings, "build", ["--config", config]);
    } catch (error) {
      throw new Error(
        `${messageOf(error)} 如构建已启动，请先用「预览已有构建」核对当前版本。`,
      );
    }
    if (result.effect === "unknown")
      throw new Error(
        `${describeDiagnostics(result)}\n请先用「预览已有构建」核对当前版本。`,
      );
    const output = builtSite.parse(requireSuccess(result));
    if (ctx.version !== result.configVersion)
      throw new Error("构建期间配置已变化，请重新构建。");
    if (revision === this.noteRevision) settings.activity = stamps;
    settings.builtArticles = JSON.stringify({
      scope: ctx.scope,
      articles,
    });
    settings.builtSelection = this.buildKey(ctx, output.buildId);
    await this.plugin.saveData(settings);

    if (revision !== this.noteRevision)
      throw new Error("构建期间笔记有变化，请重新构建。");
    this.dirty = false;
    this.previewArticle = "";
    if (review) {
      if (this.plugin.previewRunning) await this.plugin.stopPreview();
      this.progress("正在核对本地分支");
      return this.compare();
    }
    this.progress("正在启动本地预览");
    const preview = await this.plugin.startPreview(
      settings,
      output.outputDirectory,
      output.buildId,
    );
    if (!preview) return "预览已停止。";
    if (source) {
      const entry = this.selection?.entries.find(
        (e) => e.source === source && e.publish,
      );
      if (!entry) throw new Error("文章已移出，请重新选文。");
      this.previewArticle = new URL(
        encodeURIComponent(entry.slug) + "/",
        preview.url,
      ).href;
    }
    return "本地预览已就绪，线上网站未改变。";
  }
  private async compare() {
    if (this.dirty) throw new Error("笔记有变化，请重新构建。");
    this.comparison = undefined;
    const { blogRepository, publishBranch, ...location } = this.plugin.settings;
    if (!path.isAbsolute(blogRepository) || !publishBranch)
      throw new Error("请先在 Corkoro 设置中填写博客仓库绝对路径和发布分支。");
    const panel = this.panelRevision;
    const revision = this.noteRevision;
    const ctx = await this.sync();
    const outputDirectory = await this.plugin.configuredOutput();
    const result = await runCli(location, "compare-site", [
      "--out-dir",
      outputDirectory,
      "--repo",
      blogRepository,
      "--branch",
      publishBranch,
    ]);
    if (result.data === null) throw new Error(describeDiagnostics(result));
    const report = siteComparisonSchema.parse(result.data);
    this.assertBuild(ctx, report.buildId);
    if (revision !== this.noteRevision)
      throw new Error("笔记已变化，请重新构建。");
    if (this.panelRevision === panel)
      this.comparison = {
        repository: blogRepository,
        outputDirectory,
        report,
      };
    if (!result.ok)
      throw new Error("发现发布路径冲突，请检查下方的「冲突」列表。");

    return "已核对本地分支。请检查整站变化后再提交。";
  }
  private renderPreview() {
    const root = this.contentEl;

    if (this.plugin.preview) {
      const link = root.createEl("a", {
        text: this.previewArticle ? "打开这篇文章的预览 ↗" : "打开本地预览 ↗",
        href: this.previewArticle || this.plugin.preview.url,
      });
      link.setAttr("target", "_blank");
      link.setAttr("rel", "noopener");
    }
    if (this.plugin.previewRunning) {
      new Setting(root)
        .setName("本地预览")
        .setDesc(this.plugin.preview?.url ?? "正在启动…")
        .addButton((button) =>
          button.setButtonText("停止预览").onClick(async () => {
            if (this.busy) {
              button.setDisabled(true);
              await this.plugin.stopPreview();
            } else {
              await this.act(async () => {
                await this.plugin.stopPreview();
                return "预览已停止。";
              });
            }
          }),
        );
    }
  }

  private renderOnline(root: HTMLElement = this.contentEl) {
    const site = this.context?.address;
    if (!site?.origin.startsWith("https://")) {
      root.createEl("p", {
        cls: "corkoro-hint",
        text: "配置 HTTPS 站点地址 site.address 并构建后，可对比线上文章。",
      });
      return;
    }
    const base = site.origin + site.base;
    new Setting(this.contentEl)
      .setName("线上文章")
      .setDesc("点击后读取 " + base + "content.bundle.json，与本地构建比较。")
      .addButton((b) =>
        b
          .setButtonText("对比线上文章")
          .setDisabled(this.busy || this.dirty)
          .onClick(() =>
            this.act(async () => {
              this.online = undefined;
              const revision = this.panelRevision;
              const note = this.noteRevision;
              const ctx = await this.sync();
              if (
                ctx.address?.origin !== site.origin ||
                ctx.address.base !== site.base
              )
                throw new Error("站点地址已变化，请重新核对。");
              const report = articleComparison.parse(
                requireSuccess(
                  await runCli(this.plugin.settings, "compare-online", [
                    base,
                    "--out-dir",
                    await this.plugin.configuredOutput(),
                  ]),
                ),
              );
              this.assertBuild(ctx, report.buildId);
              if (note !== this.noteRevision)
                throw new Error("笔记已变化，请重新构建。");
              if (revision === this.panelRevision)
                this.online = { report, time: new Date().toLocaleString() };
              return "已读取线上公开内容包。此结果不代表 Pages 部署状态。";
            }),
          ),
      );
    if (this.online)
      this.renderArticleChanges(
        this.contentEl,
        this.online.report,
        "线上内容包 · " + this.online.time,
      );
  }

  private renderArticleChanges(
    root: HTMLElement,
    report: z.infer<typeof articleComparison>,
    label: string,
  ) {
    const panel = root.createEl("details");
    panel.open = true;
    panel.createEl("summary", {
      text: label + " → 本地构建 · " + report.changes.length + " 篇文章有变化",
    });
    panel.createEl("p", {
      cls: "corkoro-hint",
      text:
        "基准 " +
        report.baselineId.slice(7, 19) +
        " · 本地 " +
        report.buildId.slice(7, 19) +
        " · 仅比较文章内容、属性和网址。",
    });
    const list = panel.createDiv({ cls: "corkoro-plan" });
    for (const change of report.changes) {
      const { before, after, reused } = change;
      const moved = before && after && before.url !== after.url;
      const kind = changeLabel(change);
      const row = list.createDiv({ cls: "corkoro-review" });
      row.createEl("strong", { text: kind + " · " + (after ?? before)!.title });
      if (before && after && before.title !== after.title)
        row.createEl("small", { text: "原标题 · " + before.title });
      const urls = row.createDiv({ cls: "corkoro-urls" });
      if (before && (!after || moved))
        urls.createEl("span", { text: "原网址 · " + before.url });
      if (after)
        urls.createEl("span", {
          text: (moved ? "新网址 · " : "网址 · ") + after.url,
        });
      if (moved || !after)
        row.createEl("small", {
          cls: "is-risk",
          text: reused
            ? "原网址将指向其他内容。"
            : "部署后旧链接可能失效，不会自动跳转。",
        });
    }
  }

  private renderComparison() {
    if (!this.comparison) return;
    const { repository, outputDirectory, report } = this.comparison;
    const summary = this.contentEl.createEl("div");
    summary.addClass("corkoro-comparison");
    summary.createEl("h3", { text: "核对整站变化 · " + report.branch });
    summary.createEl("p", { text: repository, cls: "corkoro-hint" });
    if (
      !report.conflict.length &&
      !report.add.length &&
      !report.update.length &&
      !report.remove.length
    )
      summary.createEl("p", { text: "构建与本地分支一致，无需提交。" });
    const identities = summary.createEl("details");
    identities.createEl("summary", { text: "构建和快照信息" });
    identities.createEl("p", {
      text: `基准提交 ${report.commit} · 构建 ${report.buildId.slice(7, 19)}`,
    });
    if (report.articles)
      this.renderArticleChanges(summary, report.articles, "本地发布分支");
    else
      summary.createEl("p", {
        text: "本地分支没有可验证的内容包，无法按文章比较。请核对下方文件差异。",
      });

    identities.createEl("p", { text: outputDirectory });
    identities.createEl("p", { text: `构建 ${report.buildId}` });
    identities.createEl("p", { text: `快照 ${report.deploymentId}` });
    if (report.preserve.length)
      summary.createEl("p", {
        text: "「保留」中的文件未能确认归属，发布后仍可访问。",
      });
    for (const [title, files] of [
      ["冲突", report.conflict],
      ["新增", report.add],
      ["更新", report.update],
      ["本次移除", report.remove],
      ["保留", report.preserve],
      ["未变化", report.unchanged],
    ] as const) {
      if (!files.length) continue;
      const group = summary.createEl("details");
      group.createEl("summary", { text: `${title}（${files.length}）` });
      group.open =
        title === "冲突" ||
        (title === "本次移除" && files.some((f) => !f.startsWith("pagefind/")));
      const list = group.createEl("ul");
      const generated = files.filter((f) => f.startsWith("pagefind/"));
      for (const file of files)
        if (!file.startsWith("pagefind/"))
          list.createEl("li", {
            text: file,
            cls: title === "本次移除" ? "is-risk" : "",
          });
      if (generated.length) {
        const indices = group.createEl("details");
        indices.createEl("summary", { text: "搜索索引 · " + generated.length });
        indices.createEl("pre", { text: generated.join("\n") });
      }
    }
    if (
      !report.conflict.length &&
      (report.add.length || report.update.length || report.remove.length)
    ) {
      const reviewed = this.comparison;
      const target = this.plugin.settings.remote;
      new Setting(summary)
        .setName("本地 Git 提交")
        .setDesc("确认以上文件后更新本地分支。远端推送需要单独执行。")
        .addButton((button) =>
          button
            .setButtonText("确认并提交到本地分支")
            .setCta()
            .setDisabled(this.busy)
            .onClick(() =>
              this.act(async () => {
                const ctx = await this.sync();
                this.assertBuild(ctx, report.buildId);
                const currentOutput = await this.plugin.configuredOutput();
                const settings = this.plugin.settings;
                if (
                  settings.blogRepository !== repository ||
                  settings.publishBranch !== report.branch ||
                  currentOutput !== outputDirectory ||
                  this.comparison !== reviewed ||
                  settings.remote !== target ||
                  !this.visible
                )
                  throw new Error("发布目标已变化，请重新查看差异。");
                this.comparison = undefined;
                const remote = githubUrl.safeParse(settings.remote);
                let result: Envelope;
                try {
                  result = await runCli(settings, "deploy", [
                    "--out-dir",
                    outputDirectory,
                    "--repo",
                    repository,
                    "--branch",
                    report.branch,
                    "--expected",
                    report.commit,
                    "--deployment-id",
                    report.deploymentId,
                  ]);
                } catch (error) {
                  throw new Error(
                    messageOf(error) + " 请重新查看差异，核对本地分支提交号。",
                  );
                }
                const data = z
                  .object({ commit: z.string() })
                  .parse(requireSuccess(result));
                this.lastCommit = [
                  "仓库 " + repository,
                  "分支 " + report.branch,
                  "基准提交 " + report.commit,
                  "本地提交 " + data.commit,
                  "快照 " + report.deploymentId,
                ].join("\n");
                if (remote.success) {
                  settings.committedSelection = JSON.stringify([
                    ctx.scope,
                    ctx.version,
                    report.deploymentId,
                  ]);
                  settings.receipt = JSON.stringify({
                    repository,
                    branch: report.branch,
                    remote: remote.data,
                    output: outputDirectory,
                    expected: report.commit,
                    commit: data.commit,
                    id: report.deploymentId,
                  });
                  await recordRelease(
                    this.plugin,
                    publicationReceipt.parse(JSON.parse(settings.receipt)),
                    "已在本地提交",
                  );
                }
                return (
                  "本地分支已就绪，尚未推送。" +
                  (remote.success
                    ? "请确认下方推送目标。"
                    : "未配置有效远端，仅完成本地提交。")
                );
              }),
            ),
        );
    }
  }

  private async pages(r: Receipt, remaining = 0): Promise<string> {
    const settings = this.plugin.settings;
    if (!matches(settings, r) || !this.visible)
      return "发布目标已变化，已停止查询。";
    const repo = r.remote.slice("https://github.com/".length, -4);
    this.progress("正在查询 Pages 部署");
    const result = await runCli(settings, "status", [
      "--repo",
      repo,
      "--branch",
      r.branch,
      "--expected",
      r.commit,
    ]);
    const { state, liveCommit } = z
      .object({
        repository: z.literal(repo),
        branch: z.literal(r.branch),
        expected: z.literal(r.commit),
        liveCommit: z.string().nullable(),
        state: z.enum(["live", "pending", "failed", "superseded", "unknown"]),
      })
      .parse(requireSuccess(result));

    if (state === "live" && liveCommit !== r.commit)
      throw new Error("部署记录与目标提交不一致。");
    if (!matches(settings, r)) return "发布目标已变化，已停止查询。";
    const label = stateLabels[state];
    await recordRelease(this.plugin, r, label);
    if (
      remaining > 0 &&
      (state === "pending" || state === "unknown") &&
      this.visible
    ) {
      clearTimeout(this.poll);
      this.poll = setTimeout(() => {
        if (this.visible && matches(settings, r) && !this.busy)
          void this.act(
            () => this.pages(r, remaining - 1),
            "正在查询 Pages 部署",
          );
      }, 15000);
    }
    return (
      repo + " / " + r.branch + " · " + r.commit.slice(0, 8) + " · " + label
    );
  }
  private renderUpload() {
    const settings = this.plugin.settings;
    const r = currentReceipt(settings);
    if (!r) return;
    const revision = this.panelRevision;
    const repo = r.remote.slice("https://github.com/".length, -4);
    const row = new Setting(this.contentEl)
      .setClass("corkoro-github-release")
      .setName("GitHub 发布")
      .setDesc(repo + " / " + r.branch + " · " + r.commit.slice(0, 8));

    const diff = this.comparison?.report;
    if (
      !this.dirty &&
      settings.pushedCommit !== r.commit &&
      (!diff ||
        (!diff.add.length &&
          !diff.update.length &&
          !diff.remove.length &&
          !diff.conflict.length &&
          diff.commit === r.commit))
    )
      row.addButton((b) =>
        b
          .setCta()
          .setButtonText(
            "确认推送 " +
              r.commit.slice(0, 8) +
              " 到 " +
              repo +
              " / " +
              r.branch,
          )
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              const ctx = await this.sync();
              if (
                settings.committedSelection !==
                JSON.stringify([ctx.scope, ctx.version, r.id])
              )
                throw new Error("选文或配置已变化，请重新构建并核对发布差异。");
              if (
                (await this.plugin.configuredOutput()) !== r.output ||
                this.panelRevision !== revision ||
                !this.visible ||
                this.dirty ||
                !matches(settings, r) ||
                settings.remote !== r.remote ||
                settings.blogRepository !== r.repository ||
                settings.publishBranch !== r.branch
              )
                throw new Error("发布目标已变化，请重新核对。");
              this.progress("正在推送已确认的提交");
              const data = await runGithub(settings, "push", [
                r.repository,
                r.remote,
                r.branch,
                r.output,
                r.expected,
                r.commit,
                r.id,
              ]);
              if (data.commit !== r.commit)
                throw new Error("提交号不一致，请核对推送状态。");
              await recordRelease(this.plugin, r, "已推送");
              try {
                return await this.pages(r, 8);
              } catch {
                return "远端提交已确认。暂时无法查询部署，请稍后查询 Pages 状态。";
              }
            }),
          ),
      );
    row.addButton((b) =>
      b
        .setButtonText("核对推送状态")
        .setDisabled(this.busy)
        .onClick(() =>
          this.act(async () => {
            const { commit, localCommit } = await runGithub(settings, "test", [
              r.repository,
              r.remote,
              r.branch,
            ]);
            if (commit === r.commit) {
              await recordRelease(this.plugin, r, "已推送");
            }
            if (commit === r.commit)
              return (
                "已推送，远端已包含目标提交 " + commit + "。可查询 Pages 状态。"
              );
            if (commit !== r.expected)
              return "远端已有其他提交 " + commit + "，请核对分支历史。";
            if (localCommit !== r.commit)
              return "本地分支已变化，请重新核对差异。";
            return "远端仍在基准提交，可用「确认推送」重试。推送时会重新校验构建快照。";
          }),
        ),
    );
    row.addButton((b) =>
      b
        .setButtonText("查询 Pages 状态")
        .setDisabled(this.busy)
        .onClick(() =>
          this.act(async () => {
            return this.pages(r);
          }),
        ),
    );
  }

  private async toggle(source: string, checked: boolean) {
    const ctx = this.context!;
    try {
      await this.plugin.setSelected(source, checked, ctx.scope, ctx.version);
      await this.sync();
      if (
        this.selection?.entries.some(
          (e) => e.source === source && e.publish,
        ) !== checked
      )
        throw new Error("笔记属性已变化。");
      return (
        source +
        (checked ? " 已纳入下次构建。" : " 已移出。若已上线，下次发布后下线。")
      );
    } catch (error) {
      this.invalidate();
      throw new Error(source + " 未能确认选文状态。" + messageOf(error));
    }
  }
  private renderSelectionChanges(ctx: Context, root: HTMLElement) {
    const saved = this.plugin.settings.builtArticles;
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
    for (const entry of this.selection!.entries) {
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

  private renderPlan() {
    const plan = this.planData;
    if (!plan) return;
    const details = this.contentEl.createEl("details");
    details.open = true;
    details.createEl("summary", {
      text:
        "发布计划 · " +
        plan.articles.length +
        " 篇文章 · " +
        plan.pages.length +
        " 个页面 · " +
        plan.assets.length +
        " 个附件",
    });
    const list = details.createEl("ul", { cls: "corkoro-plan" });
    for (const article of plan.articles)
      list.createEl("li", {
        text: [
          `文章 · ${article.source} → /${article.slug}/`,
          article.details?.title,
          article.details?.date,
          article.details?.summary,
          article.details?.cover && "封面 " + article.details.cover,
          article.taxonomy?.category && "分类 " + article.taxonomy.category,
          article.taxonomy?.tags &&
            "标签 " + JSON.stringify(article.taxonomy.tags),
        ]
          .filter(Boolean)
          .join(" · "),
      });
    for (const page of plan.pages)
      list.createEl("li", { text: `页面 · ${page.source} → ${page.route}` });
    if (plan.profile) list.createEl("li", { text: "个人资料 · 来自站点配置" });
    if (plan.friends.length)
      list.createEl("li", { text: `友链 · ${plan.friends.length} 项` });
    const documents = new Map(
      [...plan.articles, ...plan.pages].map((item) => [item.id, item.source]),
    );
    for (const asset of plan.assets) {
      const reasons = asset.reasons
        .map((reason) =>
          reason.fromId ? documents.get(reason.fromId) : reason.field,
        )
        .filter(Boolean)
        .join("、");
      list.createEl("li", {
        text: `附件 · ${asset.path}${reasons ? `，来自 ${reasons}` : ""}`,
      });
    }
  }

  private invalidate() {
    this.online = undefined;
    this.selection = undefined;
    this.comparison = undefined;
    this.planData = undefined;
  }

  private buildKey(ctx: Context, buildId: string) {
    return JSON.stringify([ctx.scope, ctx.version, buildId]);
  }

  private assertBuild(ctx: Context, buildId: string) {
    if (this.plugin.settings.builtSelection !== this.buildKey(ctx, buildId))
      throw new Error("当前构建与选文或配置不一致，请重新构建并预览。");
  }

  private async reloadBlog() {
    this.missing = false;
    try {
      const ctx = await this.plugin.selectionContext();
      if (ctx.scope !== this.plugin.settings.selectionScope) {
        this.invalidate();
        this.context = ctx;
        return "";
      }
      const previous = this.context;
      const current = await this.sync();
      return previous?.scope === current.scope &&
        previous.version === current.version
        ? this.message
        : "";
    } catch (error) {
      this.invalidate();
      this.context = undefined;
      if (
        (error as NodeJS.ErrnoException).code === "ENOENT" &&
        (error as NodeJS.ErrnoException).path ===
          (await this.plugin.configFile())
      ) {
        this.missing = true;
        return "尚未建站。请先初始化空清单。";
      }
      throw error;
    }
  }

  private async sync(retry = true): Promise<Context> {
    const revision = this.noteRevision;
    clearTimeout(this.timer);
    this.queued = false;
    try {
      await this.plugin.assertEditorsSaved();
      const ctx = await this.plugin.selectionContext();
      if (ctx.scope !== this.plugin.settings.selectionScope)
        throw new Error("选文范围已变化，请重新打开面板。");
      const result = await this.writeConfig(ctx.filename, "content sync", [
        ctx.key,
        "--config",
        ctx.filename,
        "--source",
        ctx.root,
        "--version",
        ctx.version,
      ]);
      const current = await this.plugin.selectionContext();
      const previous =
        (this.context?.scope === current.scope ? this.selection : undefined) ??
        ctx.config.publication;
      if (
        current.version !== result.configVersion ||
        current.scope !== ctx.scope
      )
        throw new Error("同步期间配置已变化。");
      if (
        this.context?.version !== current.version ||
        this.context.scope !== current.scope
      )
        this.invalidate();
      if (this.noteRevision !== revision) {
        if (retry) return await this.sync(false);
        throw new Error("同步期间笔记仍在变化，请保存后重试。");
      }
      this.selection = syncedSelection.parse(result.data);
      if (trackAdditions(this.plugin, current, previous, this.selection))
        await this.plugin.saveData(this.plugin.settings);
      this.context = current;
      return current;
    } catch (error) {
      this.invalidate();
      throw error;
    }
  }

  private async writeConfig(
    config: string,
    command: "init" | "content sync",
    args: string[],
  ) {
    let result: Envelope;
    try {
      result = await runCli(this.plugin.settings, command, args);
      if (result.effect === "unknown")
        throw new Error(describeDiagnostics(result));
    } catch (error) {
      const current = await runCli(this.plugin.settings, "content list", [
        "--config",
        config,
      ]).catch(() => undefined);
      throw new Error(
        messageOf(error) +
          (current?.ok
            ? " 已重读清单，请重试同步。"
            : " 无法重读清单，请检查连接后重试。"),
      );
    }
    requireSuccess(result);
    return result;
  }

  private async act(operation: () => Promise<string>, stage = "正在同步选文") {
    if (this.busy) return;
    const panel = this.panelRevision;
    if (this.failed) this.message = "";
    this.failed = false;
    this.stage = stage;
    this.busy = true;
    this.render();
    try {
      let message = await operation();
      if (this.request && this.visible) message = await this.handleNote();
      if (panel === this.panelRevision) {
        if (message !== this.message) this.messagePage = this.page;
        this.message = message;
      }
    } catch (error) {
      if (panel === this.panelRevision) {
        this.request = undefined;
        this.failed = true;
        this.message = messageOf(error);
      }
    } finally {
      this.busy = false;
      this.render();
      if (this.queued) {
        this.queued = false;
        if (this.visible && !this.failed)
          void this.act(() => this.reloadBlog());
      }
    }
  }
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
