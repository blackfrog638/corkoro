import type CorkoroPlugin from "./main.js";
import type { z } from "zod";
import {
  syncedSelection,
  type PlanData,
  type Envelope,
  type articleComparison,
  type siteComparisonSchema,
} from "../../../packages/content-contract/src/index.js";
import { trackAdditions } from "./activity.js";
import { describeDiagnostics, runCli } from "./cli.js";

export type Context = Awaited<ReturnType<CorkoroPlugin["selectionContext"]>>;
export type Comparison = {
  repository: string;
  outputDirectory: string;
  report: z.infer<typeof siteComparisonSchema>;
};
export type Selection = z.infer<typeof syncedSelection>;

export function requireSuccess(result: Envelope) {
  if (!result.ok) throw new Error(describeDiagnostics(result));
  return result.data;
}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export class WorkspaceSession {
  visible = false;
  panelRevision = 0;
  noteRevision = 0;
  dirty = false;
  missing = false;
  context?: Context;
  selection?: Selection;
  lastCommit?: string;
  comparison?: Comparison;
  online?: { report: z.infer<typeof articleComparison>; time: string };
  planData?: PlanData;

  constructor(
    readonly plugin: CorkoroPlugin,
    private readonly beforeSync: () => void,
  ) {}

  open() {
    this.lastCommit = undefined;
    this.panelRevision++;
    this.visible = true;
    this.missing = false;
    this.context = undefined;
    this.invalidate();
  }

  close() {
    this.visible = false;
    this.panelRevision++;
    this.context = undefined;
    this.invalidate();
  }

  // Capture the selected settings before awaiting a CLI preflight. A reopened
  // view or a change of target must not receive a stale result.
  guard() {
    const panel = this.panelRevision;
    const expected = this.plugin.publishingSettings();
    const verify = () => {
      if (
        !this.visible ||
        panel !== this.panelRevision ||
        expected !== this.plugin.publishingSettings()
      )
        throw new Error("工作台已关闭或目标已变化，请重新核对。");
    };
    verify();
    return verify;
  }

  invalidateReview() {
    this.noteRevision++;
    this.online = undefined;
    this.comparison = undefined;
    this.dirty = true;
    this.planData = undefined;
  }
  async toggle(source: string, checked: boolean) {
    const verify = this.guard();
    const ctx = this.context!;
    try {
      await this.plugin.setSelected(
        source,
        checked,
        ctx.scope,
        ctx.version,
        verify,
      );
      verify();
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
      verify();
      this.invalidate();
      throw new Error(source + " 未能确认选文状态。" + messageOf(error));
    }
  }
  private invalidate() {
    this.online = undefined;
    this.selection = undefined;
    this.comparison = undefined;
    this.planData = undefined;
  }

  buildKey(ctx: Context, buildId: string) {
    return JSON.stringify([ctx.scope, ctx.version, buildId]);
  }

  assertBuild(ctx: Context, buildId: string) {
    if (this.plugin.settings.builtSelection !== this.buildKey(ctx, buildId))
      throw new Error("当前构建与选文或配置不一致，请重新构建并预览。");
  }

  async reload(message: string) {
    const verify = this.guard();
    this.missing = false;
    try {
      const ctx = await this.plugin.selectionContext();
      verify();
      if (ctx.scope !== this.plugin.settings.selectionScope) {
        this.invalidate();
        this.context = ctx;
        return "";
      }
      const previous = this.context;
      const current = await this.sync();
      return previous?.scope === current.scope &&
        previous.version === current.version
        ? message
        : "";
    } catch (error) {
      verify();
      this.invalidate();
      this.context = undefined;
      if (
        (error as NodeJS.ErrnoException).code === "ENOENT" &&
        (error as NodeJS.ErrnoException).path ===
          (await this.plugin.configFile())
      ) {
        verify();
        this.missing = true;
        return "尚未建站。请先初始化空清单。";
      }
      throw error;
    }
  }

  async sync(retry = true): Promise<Context> {
    const verify = this.guard();
    const revision = this.noteRevision;
    this.beforeSync();
    try {
      await this.plugin.assertEditorsSaved();
      verify();
      const ctx = await this.plugin.selectionContext();
      if (ctx.scope !== this.plugin.settings.selectionScope)
        throw new Error("选文范围已变化，请重新打开面板。");
      verify();
      const result = await this.writeConfig(ctx.filename, "content sync", [
        ctx.key,
        "--config",
        ctx.filename,
        "--source",
        ctx.root,
        "--version",
        ctx.version,
      ]);
      verify();
      const current = await this.plugin.selectionContext();
      verify();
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
      verify();
      if (this.noteRevision !== revision) {
        if (retry) return await this.sync(false);
        throw new Error("保存选文期间笔记仍在变化，请保存后重试。");
      }
      this.context = current;
      return current;
    } catch (error) {
      verify();
      this.invalidate();
      throw error;
    }
  }

  async writeConfig(
    config: string,
    command: "init" | "content sync",
    args: string[],
  ) {
    const verify = this.guard();
    let result: Envelope;
    try {
      result = await runCli(this.plugin.settings, command, args, verify);
      if (result.effect === "unknown")
        throw new Error(describeDiagnostics(result));
    } catch (error) {
      verify();
      const current = await runCli(
        this.plugin.settings,
        "content list",
        ["--config", config],
        verify,
      ).catch(() => undefined);
      verify();
      throw new Error(
        messageOf(error) +
          (current?.ok
            ? " 已重读清单，请重试同步。"
            : " 无法重读清单，请检查连接后重试。"),
      );
    }
    verify();
    requireSuccess(result);
    return result;
  }
}
