import type { z } from "zod";
import {
  deployResult,
  pagesStatus,
} from "../../../packages/content-contract/src/results.js";
import {
  publicationReceipt,
  githubUrl,
} from "../../../packages/content-contract/src/github.js";
import type { Envelope } from "../../../packages/content-contract/src/index.js";
import {
  type WorkspaceSession,
  type Comparison,
  requireSuccess,
  messageOf,
} from "./workspace-session.js";
import { matches, recordRelease } from "./releases.js";
import { runCli, runGithub } from "./cli.js";
export type Receipt = z.infer<typeof publicationReceipt>;
const stateLabels = {
  live: "已上线",
  pending: "部署中",
  failed: "部署失败",
  superseded: "已被后续部署替代",
  unknown: "暂无可确认的部署记录",
};

export class WorkspacePublish {
  private poll?: ReturnType<typeof setTimeout>;
  private get plugin() {
    return this.session.plugin;
  }

  constructor(
    private readonly session: WorkspaceSession,
    private readonly progress: (text: string) => void,
    private readonly act: (
      operation: () => Promise<string>,
      stage: string,
    ) => Promise<void>,
  ) {}

  stopPolling() {
    clearTimeout(this.poll);
    this.poll = undefined;
  }

  async commit(reviewed: Comparison, target: string) {
    const verify = this.session.guard();
    const { repository, outputDirectory, report } = reviewed;
    if (
      this.session.comparison !== reviewed ||
      report.conflict.length ||
      this.session.dirty
    )
      throw new Error("请重新核对发布差异。");
    const ctx = await this.session.sync();
    this.session.assertBuild(ctx, report.buildId);
    const currentOutput = await this.plugin.configuredOutput();
    const settings = this.plugin.settings;
    const assertTarget = () => {
      verify();
      if (
        settings.blogRepository !== repository ||
        settings.publishBranch !== report.branch ||
        currentOutput !== outputDirectory ||
        this.session.comparison !== reviewed ||
        settings.remote !== target ||
        this.session.dirty
      )
        throw new Error("发布目标已变化，请重新查看差异。");
    };
    assertTarget();
    const remote = githubUrl.safeParse(settings.remote);
    let result: Envelope;
    try {
      result = await runCli(
        settings,
        "deploy",
        [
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
        ],
        assertTarget,
      );
    } catch (error) {
      throw new Error(
        messageOf(error) + " 请重新查看差异，核对本地分支提交号。",
      );
    } finally {
      if (this.session.comparison === reviewed)
        this.session.comparison = undefined;
    }
    verify();
    const data = deployResult.parse(requireSuccess(result));
    if (
      data.deploymentId !== report.deploymentId ||
      data.branch !== report.branch
    )
      throw new Error("提交结果与已核对的快照不一致，请核对本地分支。");
    this.session.lastCommit = [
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
  }

  async push(r: Receipt, revision: number) {
    const verify = this.session.guard();
    const settings = this.plugin.settings;
    const assertTarget = () => {
      verify();
      if (
        this.session.panelRevision !== revision ||
        this.session.dirty ||
        !matches(settings, r)
      )
        throw new Error("发布目标已变化，请重新核对。");
    };
    assertTarget();
    const ctx = await this.session.sync();
    if (
      settings.committedSelection !==
        JSON.stringify([ctx.scope, ctx.version, r.id]) ||
      (await this.plugin.configuredOutput()) !== r.output
    )
      throw new Error("选文或配置已变化，请重新构建并核对发布差异。");
    assertTarget();
    this.progress("正在推送已确认的提交");
    const data = await runGithub(
      settings,
      "push",
      [r.repository, r.remote, r.branch, r.output, r.expected, r.commit, r.id],
      assertTarget,
    );
    verify();
    if (data.commit !== r.commit)
      throw new Error("提交号不一致，请核对推送状态。");
    await recordRelease(this.plugin, r, "已推送");
    try {
      verify();
      return await this.pages(r, 8);
    } catch {
      return "远端提交已确认。暂时无法查询部署，请稍后查询 Pages 状态。";
    }
  }

  async verifyPush(r: Receipt) {
    const verify = this.session.guard();
    const settings = this.plugin.settings;
    if (!matches(settings, r)) throw new Error("发布目标已变化，请重新核对。");
    const { commit, localCommit } = await runGithub(
      settings,
      "test",
      [r.repository, r.remote, r.branch],
      verify,
    );
    verify();
    if (!matches(settings, r)) throw new Error("发布目标已变化，请重新核对。");
    if (commit === r.commit) {
      await recordRelease(this.plugin, r, "已推送");
      return "已推送，远端已包含目标提交 " + commit + "。可查询 Pages 状态。";
    }
    if (commit !== r.expected)
      return "远端已有其他提交 " + commit + "，请核对分支历史。";
    if (localCommit !== r.commit) return "本地分支已变化，请重新核对差异。";
    return "远端仍在基准提交，可用「确认推送」重试。推送时会重新校验构建快照。";
  }
  async pages(r: Receipt, remaining = 0): Promise<string> {
    const settings = this.plugin.settings;
    if (!matches(settings, r) || !this.session.visible)
      return "发布目标已变化，已停止查询。";
    const verify = this.session.guard();
    this.stopPolling();
    const repo = r.remote.slice("https://github.com/".length, -4);
    this.progress("正在查询 Pages 部署");
    const result = await runCli(
      settings,
      "status",
      ["--repo", repo, "--branch", r.branch, "--expected", r.commit],
      verify,
    );
    verify();
    const { repository, branch, expected, state } = pagesStatus.parse(
      requireSuccess(result),
    );
    if (repository !== repo || branch !== r.branch || expected !== r.commit)
      throw new Error("部署记录与目标提交不一致。");
    if (!matches(settings, r)) return "发布目标已变化，已停止查询。";
    const label = stateLabels[state];
    await recordRelease(this.plugin, r, label);
    verify();
    if (
      remaining > 0 &&
      (state === "pending" || state === "unknown") &&
      this.session.visible
    ) {
      const revision = this.session.panelRevision;
      this.poll = setTimeout(() => {
        if (
          this.session.visible &&
          revision === this.session.panelRevision &&
          matches(settings, r)
        )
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
}
