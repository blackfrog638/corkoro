import path from "node:path";
import { buildResult } from "../../../packages/content-contract/src/results.js";
import {
  articleComparison,
  checkSchema,
  planSchema,
  siteComparisonSchema,
  type Envelope,
} from "../../../packages/content-contract/src/index.js";
import { capture } from "./activity.js";
import { runCli, describeDiagnostics } from "./cli.js";
import {
  type WorkspaceSession,
  requireSuccess,
  messageOf,
} from "./workspace-session.js";

export class WorkspaceBuild {
  previewArticle = "";
  private get plugin() {
    return this.session.plugin;
  }
  constructor(
    private readonly session: WorkspaceSession,
    private readonly progress: (stage: string) => void,
  ) {}

  async check() {
    const verify = this.session.guard();
    this.progress("正在检查网站配置");
    const ctx = await this.session.sync();
    verify();
    const revision = this.session.noteRevision;
    const result = await runCli(
      this.plugin.settings,
      "check",
      ["--config", ctx.filename],
      verify,
    );
    verify();
    const data = checkSchema.parse(requireSuccess(result));
    if (
      result.configVersion !== ctx.version ||
      revision !== this.session.noteRevision
    )
      throw new Error("输入已变化，请重新检查。");
    return data.complete && data.buildable
      ? "检查完成，可以构建。"
      : "检查未通过全部构建条件，请查看发布计划。";
  }

  async plan() {
    const verify = this.session.guard();
    this.progress("正在核对文章、页面和附件");
    this.session.planData = undefined;
    const ctx = await this.session.sync();
    const revision = this.session.noteRevision;
    const result = await runCli(
      this.plugin.settings,
      "plan",
      ["--config", ctx.filename],
      verify,
    );
    verify();
    if (
      result.configVersion !== ctx.version ||
      this.session.noteRevision !== revision
    ) {
      if (!result.ok && result.data === null) requireSuccess(result);
      throw new Error("输入已变化，请重新查看发布计划。");
    }
    const parsed = planSchema.safeParse(result.data);
    this.session.planData = parsed.success ? parsed.data : undefined;
    requireSuccess(result);
    return this.session.planData?.buildable
      ? "计划可构建。"
      : "计划暂不可构建，请核对选文和引用。";
  }

  async previewExisting() {
    const verify = this.session.guard();
    this.previewArticle = "";
    const directory = await this.plugin.configuredOutput();
    verify();
    const preview = await this.plugin.startPreview(
      this.plugin.settings,
      directory,
      undefined,
      verify,
    );
    verify();
    return preview ? "当前可预览版本 " + preview.buildId : "预览已停止。";
  }
  async build(review: boolean, source?: string) {
    const verify = this.session.guard();
    const settings = this.plugin.settings;
    const ctx = await this.session.sync();
    verify();
    const revision = this.session.noteRevision;
    this.session.online = undefined;
    const stamps = capture(this.plugin, ctx, this.session.selection!);
    const config = ctx.filename;
    const articles = this.session
      .selection!.entries.filter((e) => e.publish)
      .map((e) => [e.id, e.slug]);
    this.session.comparison = undefined;
    this.session.lastCommit = undefined;
    let result: Envelope;
    try {
      result = await runCli(settings, "build", ["--config", config], verify);
    } catch (error) {
      throw new Error(
        `${messageOf(error)} 如构建已启动，请先用「预览已有构建」核对当前版本。`,
      );
    }
    if (result.effect === "unknown")
      throw new Error(
        `${describeDiagnostics(result)}\n请先用「预览已有构建」核对当前版本。`,
      );
    verify();
    const output = buildResult.parse(requireSuccess(result));
    if (ctx.version !== result.configVersion)
      throw new Error("构建期间配置已变化，请重新构建。");
    if (revision !== this.session.noteRevision)
      throw new Error("构建期间笔记有变化，请重新构建。");
    settings.activity = stamps;
    settings.builtArticles = JSON.stringify({
      scope: ctx.scope,
      articles,
    });
    settings.builtSelection = this.session.buildKey(ctx, output.buildId);
    await this.plugin.saveData(settings);
    verify();

    if (revision !== this.session.noteRevision)
      throw new Error("构建期间笔记有变化，请重新构建。");
    this.session.dirty = false;
    this.previewArticle = "";
    if (review) {
      if (this.plugin.previewRunning) await this.plugin.stopPreview();
      verify();
      this.progress("正在核对本地分支");
      return this.compare();
    }
    this.progress("正在启动本地预览");
    const preview = await this.plugin.startPreview(
      settings,
      output.outputDirectory,
      output.buildId,
      verify,
    );
    verify();
    if (!preview) return "预览已停止。";
    if (source) {
      const entry = this.session.selection?.entries.find(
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
  async compare() {
    const verify = this.session.guard();
    if (this.session.dirty) throw new Error("笔记有变化，请重新构建。");
    this.session.comparison = undefined;
    const { blogRepository, publishBranch, ...location } = this.plugin.settings;
    if (!path.isAbsolute(blogRepository) || !publishBranch)
      throw new Error("请先在 Corkoro 设置中填写博客仓库绝对路径和发布分支。");

    const revision = this.session.noteRevision;
    const ctx = await this.session.sync();
    const outputDirectory = await this.plugin.configuredOutput();
    const result = await runCli(
      location,
      "compare-site",
      [
        "--out-dir",
        outputDirectory,
        "--repo",
        blogRepository,
        "--branch",
        publishBranch,
      ],
      verify,
    );
    verify();
    if (result.data === null) throw new Error(describeDiagnostics(result));
    const report = siteComparisonSchema.parse(result.data);
    if (report.branch !== publishBranch)
      throw new Error("发布分支不一致，请重新核对。");
    this.session.assertBuild(ctx, report.buildId);
    if (revision !== this.session.noteRevision)
      throw new Error("笔记已变化，请重新构建。");

    this.session.comparison = {
      repository: blogRepository,
      outputDirectory,
      report,
    };
    if (!result.ok)
      throw new Error("发现发布路径冲突，请检查下方的「冲突」列表。");

    return "已核对本地分支。请检查整站变化后再提交。";
  }
  async compareOnline(site: { origin: string; base: string }) {
    const verify = this.session.guard();
    const base = site.origin + site.base;
    this.session.online = undefined;

    const note = this.session.noteRevision;
    const ctx = await this.session.sync();
    if (ctx.address?.origin !== site.origin || ctx.address.base !== site.base)
      throw new Error("站点地址已变化，请重新核对。");
    const report = articleComparison.parse(
      requireSuccess(
        await runCli(
          this.plugin.settings,
          "compare-online",
          [base, "--out-dir", await this.plugin.configuredOutput()],
          verify,
        ),
      ),
    );
    this.session.assertBuild(ctx, report.buildId);
    if (note !== this.session.noteRevision)
      throw new Error("笔记已变化，请重新构建。");
    verify();
    this.session.online = { report, time: new Date().toLocaleString() };
    return "已读取线上公开内容包。此结果不代表 Pages 部署状态。";
  }
}
