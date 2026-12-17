import { Setting } from "obsidian";
import { z } from "zod";
import { changeLabel } from "./articles.js";
import type {
  articleComparison,
  PlanData,
} from "../../../packages/content-contract/src/index.js";
import type { Comparison, WorkspaceSession } from "./workspace-session.js";
import type { WorkspacePublish } from "./workspace-publish.js";
import { currentReceipt } from "./releases.js";
export function renderArticleChanges(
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

export function renderComparison(
  root: HTMLElement,
  comparison: Comparison,
  busy: boolean,
  commit: () => void,
) {
  const { repository, outputDirectory, report } = comparison;
  const summary = root.createEl("div");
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
    renderArticleChanges(summary, report.articles, "本地发布分支");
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
    new Setting(summary)
      .setName("本地 Git 提交")
      .setDesc("确认以上文件后更新本地分支。远端推送需要单独执行。")
      .addButton((button) =>
        button
          .setButtonText("确认并提交到本地分支")
          .setCta()
          .setDisabled(busy)
          .onClick(commit),
      );
  }
}
export function renderUpload(
  root: HTMLElement,
  session: WorkspaceSession,
  publish: WorkspacePublish,
  busy: boolean,
  act: (operation: () => Promise<string>) => void,
) {
  const settings = session.plugin.settings;
  const r = currentReceipt(settings);
  if (!r) return;
  const revision = session.panelRevision;
  const repo = r.remote.slice("https://github.com/".length, -4);
  const row = new Setting(root)
    .setClass("corkoro-github-release")
    .setName("GitHub 发布")
    .setDesc(repo + " / " + r.branch + " · " + r.commit.slice(0, 8));

  const diff = session.comparison?.report;
  if (
    !session.dirty &&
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
          "确认推送 " + r.commit.slice(0, 8) + " 到 " + repo + " / " + r.branch,
        )
        .setDisabled(busy)
        .onClick(() => act(() => publish.push(r, revision))),
    );
  row.addButton((b) =>
    b
      .setButtonText("核对推送状态")
      .setDisabled(busy)
      .onClick(() => act(() => publish.verifyPush(r))),
  );
  row.addButton((b) =>
    b
      .setButtonText("查询 Pages 状态")
      .setDisabled(busy)
      .onClick(() => act(() => publish.pages(r))),
  );
}
export function renderPlan(root: HTMLElement, plan?: PlanData) {
  if (!plan) return;
  const details = root.createEl("details");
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
        article.taxonomy?.category &&
          "分类 " + [article.taxonomy.category].flat().join(" › "),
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
