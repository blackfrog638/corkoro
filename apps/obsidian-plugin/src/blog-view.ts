import { siteSources } from "../../../packages/content-contract/src/index.js";
import path from "node:path";
import { ItemView, Setting, WorkspaceLeaf, setIcon } from "obsidian";
import type CorkoroPlugin from "./main.js";
import { ArticleList, notePath } from "./articles.js";
import { CommentsModal } from "./comments.js";
import { needsSelectionSync } from "./activity.js";
import { Dashboard } from "./dashboard.js";
import {
  WorkspaceSession,
  requireSuccess,
  messageOf,
} from "./workspace-session.js";
import { WorkspaceBuild } from "./workspace-build.js";
import { WorkspacePublish } from "./workspace-publish.js";
import {
  renderPlan,
  renderComparison,
  renderArticleChanges,
  renderUpload,
} from "./workspace-reports.js";

export const BLOG_VIEW = "corkoro-blog";
export class BlogView extends ItemView {
  private page = "博客";
  private articles = new ArticleList();
  private stage = "正在同步选文";
  private inbox?: HTMLElement;
  updateCount(count: string) {
    this.contentEl?.querySelector(".corkoro-count")?.setText(count);
  }
  private messagePage = "博客";
  private request?: { path: string; action?: string };
  private scroll = new Map<string, number>();
  private renderedPage = "";
  getViewType() {
    return BLOG_VIEW;
  }
  getDisplayText() {
    return "Corkoro 博客";
  }
  getIcon() {
    return "book-open";
  }
  private busy = false;
  private message = "";
  private failed = false;
  private showConfig = false;
  private queued = false;
  private timer?: ReturnType<typeof setTimeout>;

  private readonly dashboard = new Dashboard();
  private readonly session: WorkspaceSession;
  private readonly builds: WorkspaceBuild;
  private readonly publishing: WorkspacePublish;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: CorkoroPlugin,
  ) {
    super(leaf);
    this.session = new WorkspaceSession(plugin, () => {
      clearTimeout(this.timer);
      this.queued = false;
    });
    this.builds = new WorkspaceBuild(this.session, (text) =>
      this.progress(text),
    );
    this.publishing = new WorkspacePublish(
      this.session,
      (text) => this.progress(text),
      (op, stage) => this.act(op, stage),
    );
  }

  async onOpen() {
    this.showConfig = false;
    this.session.open();
    this.message = "";
    this.failed = false;
    if (this.busy) {
      this.queued = true;
      this.render();
    } else void this.act(() => this.reloadBlog());
  }

  private redrawTimer?: ReturnType<typeof setTimeout>;
  private sourceOf(file: string) {
    const ctx = this.session.context;
    return ctx
      ? path
          .relative(ctx.root, path.join(ctx.vault, file))
          .split(path.sep)
          .join("/")
      : "";
  }
  fileEdited(file: string) {
    const ctx = this.session.context;
    if (!ctx || !this.session.visible) return;
    const source = this.sourceOf(file);
    const full = path.resolve(ctx.vault, file);
    if (ctx.filename === full) {
      if (!this.busy) this.notesChanged();
      return;
    }
    if (
      file.endsWith(".md") &&
      !this.session.selection?.entries.some(
        (e) => e.publish && e.source === source,
      ) &&
      !siteSources(ctx.config.site).some(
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
    const hadReport = !!(this.session.online || this.session.comparison);
    this.invalidateReview();
    this.queueRedraw(hadReport);
  }
  private queueRedraw(full = false) {
    if (full) this.refreshAll = true;
    clearTimeout(this.redrawTimer);
    this.redrawTimer = setTimeout(() => {
      if (!this.session.visible || this.busy) return;
      if (this.page === "文章" && !this.refreshAll) this.articles.refresh?.();
      else if (this.page !== "评论") this.render();
      this.refreshAll = false;
    }, 300);
  }
  private refreshAll = false;
  connectionChanged() {
    if (this.page === "评论") this.switchPage("博客");
  }
  metadataChanged(file: string, properties?: Record<string, unknown>) {
    const ctx = this.session.context;
    if (!ctx || !this.session.visible) return;
    const source = this.sourceOf(file);
    if (!this.session.selection?.sources.includes(source)) {
      if (this.busy) this.queued = true;
      return;
    }
    const entry = this.session.selection.entries.find(
      (e) => e.source === source,
    );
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
    this.session.invalidateReview();
    this.message = "";
  }
  notesChanged() {
    this.invalidateReview();
    if (!this.session.visible) return;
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
    clearTimeout(this.timer);
    this.publishing.stopPolling();
    this.session.close();
    this.request = undefined;
    this.inbox = undefined;
    this.page = "博客";
    this.queued = false;
    this.refreshAll = false;
    this.builds.previewArticle = "";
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
        if (!this.session.visible || this.inbox !== host) return;
        this.plugin.reminders.update(count);
      },
    );
    this.render();
  }
  private async handleNote() {
    const request = this.request;
    this.request = undefined;
    if (!request || !this.session.context || !this.session.selection) return "";
    const verify = this.session.guard();
    const source = await this.plugin.articleSource(
      this.session.context.filename,
      request.path,
    );
    verify();
    if (!this.session.selection.sources.includes(source))
      throw new Error("这篇笔记不在可选范围内。");
    this.scroll.set("文章", 0);
    this.articles.filter = this.session.selection.entries.some(
      (e) => e.source === source && e.publish,
    )
      ? "已选"
      : "添加文章";
    this.articles.category = "";
    this.articles.query = source;
    this.page = "文章";
    const entry = this.session.selection.entries.find(
      (e) => e.source === source,
    );
    if (request.action === "comments" && entry) {
      this.comments(entry.id);
      return "";
    }
    if (request.action === "preview" && entry?.publish) {
      this.page = "博客";
      return this.builds.build(false, source);
    }
    return entry?.publish ? "" : "勾选这篇笔记后即可预览。";
  }
  private progress(text: string) {
    this.stage = text;
    this.contentEl.querySelector(".corkoro-progress")?.setText(text + "…");
  }
  render() {
    if (!this.session.visible) return;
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
      if (this.failed && this.session.context) {
        const ctx = this.session.context;
        const source = ctx.config.publication.entries.find((e) =>
          this.message.includes(e.source),
        )?.source;
        const file =
          source && this.app.vault.getFileByPath(notePath(ctx, source));
        if (file)
          status.createEl("button", { text: "打开 " + file.basename }).onclick =
            () => void this.app.workspace.getLeaf("tab").openFile(file);
      }
      if (this.failed && this.session.selection)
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
    if (!this.session.selection || !this.session.context) {
      root.createEl("h2", { text: "开始使用 Corkoro" });
      root.createEl("p", {
        text: "① 创建或打开网站配置　② 启用属性选文　③ 添加文章并预览　④ 连接 GitHub（可选）",
      });
      if (this.session.missing) {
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
      if (this.session.missing)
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
                const verify = this.session.guard();
                requireSuccess(await this.plugin.inspectVault());
                const config = await this.plugin.configFile();
                verify();
                await this.session.writeConfig(config, "init", [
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
      const ctx = this.session.context;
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
                  if (!this.session.visible || this.session.context !== ctx)
                    throw new Error("选文范围已变化，请重新核对。");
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
        this.session.context,
        this.session.selection,
        this.session.planData,
        this.session.online?.report ??
          this.session.comparison?.report.articles ??
          undefined,
        !!this.session.online,
        this.busy,
        {
          toggle: (source, checked) =>
            void this.act(
              () => this.session.toggle(source, checked),
              "正在保存笔记属性",
            ),
          comments: (id, access) => this.comments(id, access),
          preview: (source) => {
            this.page = "博客";
            void this.act(
              () => this.builds.build(false, source),
              "正在生成文章预览",
            );
          },
        },
      );
      return;
    }
    this.dashboard.render(
      root,
      this.session,
      this.session.context,
      this.session.selection,
      this.busy,
      {
        manageArticles: (filter) => {
          this.articles.filter = filter;
          this.articles.query = "";
          this.articles.category = "";
          this.switchPage("文章");
        },
        build: (review) =>
          void this.act(
            () => this.builds.build(review),
            review ? "正在构建并核对整站" : "正在生成网站",
          ),
        reports: (online, connected) => {
          this.renderPreview();
          if (online) this.renderOnline();
          if (connected) {
            const reviewed = this.session.comparison;
            const target = settings.remote;
            if (reviewed)
              renderComparison(
                root,
                reviewed,
                this.busy,
                () =>
                  void this.act(() => this.publishing.commit(reviewed, target)),
              );
            renderUpload(
              root,
              this.session,
              this.publishing,
              this.busy,
              (operation) => void this.act(operation),
            );
          }
          renderPlan(root, this.session.planData);
        },
        tools: (tools) => {
          this.renderTools(tools);
          if (!this.session.context?.address?.origin.startsWith("https://"))
            this.renderOnline(tools);
        },
      },
    );
  }
  private renderConfig(root: HTMLElement) {
    const settings = this.plugin.settings;
    if (this.session.context) {
      const details = root.createEl("details");
      details.open = this.showConfig;
      details.ontoggle = () => {
        if (details.isConnected) this.showConfig = details.open;
      };
      details.createEl("summary", {
        text: "网站配置 · " + settings.configPath,
      });
      const refresh = details.createEl("button", {
        text: this.session.selection ? "刷新并同步选文" : "刷新配置",
      });
      refresh.disabled = this.busy;
      refresh.onclick = () => void this.act(() => this.reloadBlog());
      details.createEl("pre", { text: this.session.context.json });
    }
  }
  private renderTools(root: HTMLElement) {
    const settings = this.plugin.settings;
    this.renderConfig(root);
    if (settings.blogRepository && settings.publishBranch)
      new Setting(root).setName("已有构建").addButton((b) =>
        b
          .setButtonText("查看发布差异")
          .setDisabled(this.busy || this.session.dirty)
          .onClick(() =>
            this.act(() => this.builds.compare(), "正在核对已有构建"),
          ),
      );
    new Setting(root)
      .setName("检查与构建")
      .addButton((button) =>
        button
          .setButtonText("检查配置")
          .setDisabled(this.busy)
          .onClick(() => this.act(() => this.builds.check())),
      )
      .addButton((button) =>
        button
          .setButtonText("查看发布计划")
          .setDisabled(this.busy)
          .onClick(() => this.act(() => this.builds.plan())),
      )
      .addButton((button) =>
        button
          .setButtonText("预览已有构建")
          .setDisabled(this.busy)
          .onClick(() => this.act(() => this.builds.previewExisting())),
      );
  }
  private renderPreview() {
    const root = this.contentEl;

    if (this.plugin.preview) {
      const link = root.createEl("a", {
        text: this.builds.previewArticle
          ? "打开这篇文章的预览 ↗"
          : "打开本地预览 ↗",
        href: this.builds.previewArticle || this.plugin.preview.url,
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
    const site = this.session.context?.address;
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
          .setDisabled(this.busy || this.session.dirty)
          .onClick(() => this.act(() => this.builds.compareOnline(site))),
      );
    if (this.session.online)
      renderArticleChanges(
        this.contentEl,
        this.session.online.report,
        "线上内容包 · " + this.session.online.time,
      );
  }

  private reloadBlog() {
    return this.session.reload(this.message);
  }
  private async act(operation: () => Promise<string>, stage = "正在同步选文") {
    if (this.busy || !this.session.visible) return;
    const panel = this.session.panelRevision;
    if (this.failed) this.message = "";
    this.failed = false;
    this.stage = stage;
    this.busy = true;
    this.render();
    try {
      let message = await operation();
      if (
        this.request &&
        this.session.visible &&
        panel === this.session.panelRevision
      )
        message = await this.handleNote();
      if (panel === this.session.panelRevision) {
        if (message !== this.message) this.messagePage = this.page;
        this.message = message;
      }
    } catch (error) {
      if (panel === this.session.panelRevision) {
        this.request = undefined;
        this.failed = true;
        this.message = messageOf(error);
      }
    } finally {
      this.busy = false;
      if (panel === this.session.panelRevision) this.render();
      if (this.queued) {
        this.queued = false;
        if (this.session.visible && !this.failed)
          void this.act(() => this.reloadBlog());
      }
    }
  }
}
