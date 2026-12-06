import { CommentsModal } from "./comments.js";
import {
  publicationReceipt,
  githubUrl,
} from "../../../packages/content-contract/src/github.js";
import path from "node:path";
import { Modal, Setting } from "obsidian";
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

export class PublishModal extends Modal {
  visible = false;
  private busy = false;
  private message = "";
  private failed = false;
  private context?: Context;
  private selection?: z.infer<typeof syncedSelection>;
  private showConfig = false;
  private missing = false;
  private query = "";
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

  constructor(private readonly plugin: CorkoroPlugin) {
    super(plugin.app);
  }

  onOpen() {
    this.showConfig = false;
    this.visible = true;
    this.message = "";
    this.query = "";
    this.selection = undefined;
    this.planData = undefined;
    this.context = undefined;
    this.missing = false;
    this.setTitle("Corkoro 博客");
    if (this.busy) {
      this.queued = true;
      this.render();
    } else void this.act(() => this.load());
  }

  notesChanged() {
    this.noteRevision++;
    this.planData = undefined;
    if (!this.visible) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.busy) this.queued = true;
      else if (!this.failed) void this.act(() => this.load());
    }, 350);
  }

  onClose() {
    this.online = undefined;
    this.visible = false;
    clearTimeout(this.timer);
    this.queued = false;
    this.panelRevision++;
    this.comparison = undefined;
    this.contentEl.empty();
  }

  render() {
    if (!this.visible) return;
    const root = this.contentEl;
    root.empty();
    root.addClass("corkoro-panel");
    root.createEl("button", { text: "审核评论" }).onclick = () =>
      new CommentsModal(this.plugin).open();
    if (this.message || this.busy) {
      const status = root.createEl("pre", {
        text: this.busy ? "正在运行 Corkoro CLI…" : this.message,
      });
      status.setAttribute(
        "role",
        this.failed && !this.busy ? "alert" : "status",
      );
    }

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
      refresh.onclick = () => void this.act(() => this.load());
      details.createEl("pre", { text: this.context.json });
    }
    if (!this.selection || !this.context) {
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
                return this.load();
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
                  return this.load();
                }),
              ),
          );
      }
      if (this.failed)
        row.addButton((b) =>
          b
            .setButtonText("重试同步")
            .onClick(() => this.act(() => this.load())),
        );
      this.renderPreview();
      return;
    }
    this.renderEntries();

    new Setting(root)
      .setName("检查与构建")
      .addButton((button) =>
        button
          .setButtonText("检查配置")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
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
          .setButtonText("构建并预览")
          .setCta()
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              const ctx = await this.sync();
              this.online = undefined;
              const config = ctx.filename;
              const articles = this.selection!.entries.filter(
                (e) => e.publish,
              ).map((e) => [e.id, e.slug]);
              this.comparison = undefined;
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
              settings.builtArticles = JSON.stringify({
                scope: ctx.scope,
                articles,
              });
              settings.builtSelection = this.buildKey(ctx, output.buildId);
              await this.plugin.saveData(settings);
              const preview = await this.plugin.startPreview(
                settings,
                output.outputDirectory,
                output.buildId,
              );
              return preview
                ? "网站已构建，预览可以打开。"
                : "网站已构建，预览已停止。";
            }),
          ),
      )
      .addButton((button) =>
        button
          .setButtonText("预览已有构建")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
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
    this.renderPlan();
    this.renderOnline();
    this.renderPreview();
    if (settings.blogRepository && settings.publishBranch) {
      this.renderComparison();
      this.renderUpload();
    } else
      root.createEl("p", {
        cls: "corkoro-hint",
        text: "要发布到 GitHub，请在设置里连接博客仓库和分支。",
      });
  }

  private renderPreview() {
    const root = this.contentEl;

    if (this.plugin.preview) {
      const link = root.createEl("a", {
        text: "在浏览器打开本地预览",
        href: this.plugin.preview.url,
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

  private renderOnline() {
    const site = this.context?.address;
    if (!site?.origin.startsWith("https://")) {
      this.contentEl.createEl("p", {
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
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              this.online = undefined;
              const revision = this.panelRevision;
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
    for (const { before, after, reused } of report.changes) {
      const moved = before && after && before.url !== after.url;
      const kind = !before ? "新增" : !after ? "移出" : moved ? "换址" : "更新";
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
          text: reused
            ? "原网址将指向其他内容。"
            : "部署后旧链接可能失效，不会自动跳转。",
        });
    }
  }

  private renderComparison() {
    new Setting(this.contentEl)
      .setName("发布差异")
      .setDesc("将当前磁盘上的构建与博客仓库的本地分支比较。")
      .addButton((button) =>
        button
          .setButtonText("查看发布差异")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              this.comparison = undefined;
              const { blogRepository, publishBranch, ...location } =
                this.plugin.settings;
              if (!path.isAbsolute(blogRepository) || !publishBranch)
                throw new Error(
                  "请先在 Corkoro 设置中填写博客仓库绝对路径和发布分支。",
                );
              const panel = this.panelRevision;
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
              if (result.data === null)
                throw new Error(describeDiagnostics(result));
              const report = siteComparisonSchema.parse(result.data);
              this.assertBuild(ctx, report.buildId);
              if (this.panelRevision === panel)
                this.comparison = {
                  repository: blogRepository,
                  outputDirectory,
                  report,
                };
              if (!result.ok)
                throw new Error("发现发布路径冲突，请检查下方的「冲突」列表。");
              return "已完成本地差异比较。";
            }),
          ),
      );
    if (!this.comparison) return;
    const { repository, outputDirectory, report } = this.comparison;
    const summary = this.contentEl.createEl("div");
    summary.addClass("corkoro-comparison");
    summary.createEl("p", { text: `${repository} · ${report.branch}` });
    summary.createEl("p", {
      text: `基准提交 ${report.commit} · 构建 ${report.buildId.slice(7, 19)}`,
    });
    if (report.articles)
      this.renderArticleChanges(summary, report.articles, "本地发布分支");
    else
      summary.createEl("p", {
        text: "本地分支没有可验证的内容包，无法按文章比较。请核对下方文件差异。",
      });
    const identities = summary.createEl("details");
    identities.createEl("summary", { text: "构建和快照信息" });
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
      const group = summary.createEl("details");
      group.createEl("summary", { text: `${title}（${files.length}）` });
      group.open =
        (title === "冲突" || title === "本次移除") && files.length > 0;
      const list = group.createEl("ul");
      for (const file of files) list.createEl("li", { text: file });
    }
    if (
      !report.conflict.length &&
      (report.add.length || report.update.length || report.remove.length)
    ) {
      const reviewed = this.comparison;
      new Setting(summary)
        .setName("本地 Git 提交")
        .setDesc("确认以上文件后更新本地分支。远端推送需要单独执行。")
        .addButton((button) =>
          button
            .setButtonText("确认并提交到本地分支")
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
                  this.comparison !== reviewed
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
                  await this.plugin.saveData(settings);
                }
                return [
                  `本地分支 ${report.branch} 已就绪，尚未推送。`,
                  `仓库 ${repository}`,
                  `基准提交 ${report.commit}`,
                  `本地提交 ${data.commit}`,
                  `快照 ${report.deploymentId}`,
                ].join("\n");
              }),
            ),
        );
    }
  }

  private renderUpload() {
    const settings = this.plugin.settings;
    let saved: unknown;
    try {
      saved = JSON.parse(settings.receipt);
    } catch {
      return;
    }
    const parsed = publicationReceipt.safeParse(saved);
    if (!parsed.success) return;
    const r = parsed.data;
    if (
      settings.remote !== r.remote ||
      settings.blogRepository !== r.repository ||
      settings.publishBranch !== r.branch
    )
      return;
    const revision = this.panelRevision;
    const repo = r.remote.slice("https://github.com/".length, -4);
    const row = new Setting(this.contentEl)
      .setClass("corkoro-github-release")
      .setName("GitHub 发布")
      .setDesc(r.remote + " · " + r.branch + " · " + r.commit);
    row.addButton((b) =>
      b
        .setButtonText(
          "确认推送 " + r.commit.slice(0, 8) + " 到 " + repo + " / " + r.branch,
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
              settings.remote !== r.remote ||
              settings.blogRepository !== r.repository ||
              settings.publishBranch !== r.branch
            )
              throw new Error("发布目标已变化，请重新核对。");
            const data = await runGithub(settings, "push", [
              r.repository,
              r.remote,
              r.branch,
              r.output,
              r.expected,
              r.commit,
              r.id,
            ]);
            return (
              "远端分支已确认提交 " + data.commit + "。可查询 Pages 上线状态。"
            );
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
            const result = await runCli(settings, "status", [
              "--repo",
              repo,
              "--branch",
              r.branch,
              "--expected",
              r.commit,
            ]);
            const { state } = z
              .object({
                state: z.enum([
                  "live",
                  "pending",
                  "failed",
                  "superseded",
                  "unknown",
                ]),
              })
              .parse(requireSuccess(result));
            return (
              repo +
              " / " +
              r.branch +
              " · " +
              r.commit.slice(0, 8) +
              " · " +
              {
                live: "已上线",
                pending: "部署中",
                failed: "部署失败",
                superseded: "已被后续部署替代",
                unknown: "暂无可确认的部署记录",
              }[state]
            );
          }),
        ),
    );
  }

  private renderEntries() {
    const ctx = this.context!;
    const { entries, sources } = this.selection!;
    const active = new Map(
      entries.filter((e) => e.publish).map((e) => [e.source, e]),
    );
    const root = this.contentEl;
    root.createEl("h3", { text: "纳入发布 · " + active.size + " 篇" });
    root.createEl("p", {
      cls: "corkoro-hint",
      text:
        "勾选会修改笔记的「" +
        ctx.key +
        "」。已上线的文章取消勾选后，下次发布成功才会下线。",
    });
    this.renderSelectionChanges(ctx);
    const search = root.createEl("input", {
      type: "search",
      cls: "corkoro-search",
      placeholder: "搜索笔记名称或路径，勾选加入",
    });
    search.setAttribute("aria-label", "搜索笔记");
    search.value = this.query;
    const list = root.createDiv({ cls: "corkoro-articles" });
    const draw = () => {
      list.empty();
      const query = this.query.trim().toLowerCase();
      const rows = query
        ? sources.filter((s) => s.toLowerCase().includes(query))
        : [...active.keys()];
      if (!rows.length)
        list.createEl("p", {
          text: query
            ? "没有匹配的笔记。"
            : "尚未选择文章。搜索笔记或在 Bases 中勾选。",
        });
      let shown = 0;
      const more = () => {
        for (const source of rows.slice(shown, shown + 80)) {
          shown++;
          const label = list.createEl("label", { cls: "corkoro-article" });
          const box = label.createEl("input", { type: "checkbox" });
          box.checked = active.has(source);
          box.disabled = this.busy;
          box.setAttribute("aria-label", "纳入发布 " + source);
          label.createEl("span", { text: source });
          const entry = active.get(source);
          if (entry) label.createEl("small", { text: "/" + entry.slug + "/" });
          box.onchange = () => {
            const checked = box.checked;
            void this.act(async () => {
              try {
                await this.plugin.setSelected(
                  source,
                  checked,
                  ctx.scope,
                  ctx.version,
                );
                await this.sync();
                if (
                  this.selection?.entries.some(
                    (e) => e.source === source && e.publish,
                  ) !== checked
                )
                  throw new Error("笔记属性已变化。");
                return (
                  source +
                  (checked
                    ? " 已纳入下次构建。"
                    : " 已移出。若已上线，下次发布后下线。")
                );
              } catch (error) {
                this.invalidate();
                throw new Error(
                  source + " 未能确认选文状态。" + messageOf(error),
                );
              }
            });
          };
        }
        if (shown < rows.length) {
          const button = list.createEl("button", { text: "显示更多" });
          button.onclick = () => {
            button.remove();
            more();
          };
        }
      };
      more();
    };
    search.oninput = () => {
      this.query = search.value;
      draw();
    };
    draw();
  }

  private renderSelectionChanges(ctx: Context) {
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
    const details = this.contentEl.createEl("details");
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

  private async load() {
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

  private async act(operation: () => Promise<string>) {
    if (this.busy) return;
    const panel = this.panelRevision;
    if (this.failed) this.message = "";
    this.failed = false;
    this.busy = true;
    this.render();
    try {
      const message = await operation();
      if (panel === this.panelRevision) this.message = message;
    } catch (error) {
      if (panel === this.panelRevision) {
        this.failed = true;
        this.message = messageOf(error);
      }
    } finally {
      this.busy = false;
      this.render();
      if (this.queued) {
        this.queued = false;
        if (this.visible && !this.failed) void this.act(() => this.load());
      }
    }
  }
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
