import path from "node:path";
import { Modal, Setting } from "obsidian";
import {
  checkSchema,
  entrySchema,
  inspectSchema,
  planSchema,
  slugSchema,
  type Envelope,
} from "../../../packages/content-contract/src/index.js";
import { z } from "zod";
import { describeDiagnostics, runCli } from "./cli.js";
import type CorkoroPlugin from "./main.js";

const selection = z.object({ entries: z.array(entrySchema) });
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
  private inventory?: z.infer<typeof inspectSchema>;
  private entries?: z.infer<typeof selection>["entries"];
  private entriesConfig?: string;
  private displayedConfig?: string;
  private planData?: z.infer<typeof planSchema>;
  private pending?: { vaultPath: string; slug: string };

  constructor(private readonly plugin: CorkoroPlugin) {
    super(plugin.app);
  }

  onOpen() {
    const config = this.plugin.settings.configPath;
    if (this.displayedConfig !== config) {
      this.displayedConfig = config;
      this.message = "";
      this.entries = undefined;
      this.planData = undefined;
      this.pending = undefined;
    }
    this.visible = true;
    this.setTitle("Corkoro 博客");
    this.render();
  }

  onClose() {
    this.visible = false;
    this.contentEl.empty();
  }

  render() {
    if (!this.visible) return;
    const root = this.contentEl;
    root.empty();
    root.addClass("corkoro-panel");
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
    new Setting(root)
      .setName("网站配置")
      .setDesc(settings.configPath)
      .addButton((button) =>
        button
          .setButtonText("扫描 Vault")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              const result = await this.plugin.inspectVault();
              const parsed = inspectSchema.safeParse(result.data);
              this.inventory = parsed.success ? parsed.data : undefined;
              requireSuccess(result);
              const candidates =
                this.inventory?.inventory.filter(
                  (file) => file.kind === "markdown",
                ).length ?? 0;
              return `CLI 连接正常，找到 ${candidates} 篇 Markdown 候选。`;
            }),
          ),
      )
      .addButton((button) =>
        button
          .setButtonText("初始化空清单")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              if (!path.isAbsolute(settings.outputDirectory))
                throw new Error(
                  "请先在 Corkoro 设置中填写 Vault 外的输出目录绝对路径。",
                );
              const config = await this.plugin.configFile();
              await this.writeSelection(config, () =>
                runCli(settings, "init", [
                  "--source",
                  this.plugin.vaultDirectory,
                  "--config",
                  config,
                  "--out-dir",
                  settings.outputDirectory,
                  "--format",
                  "obsidian-markdown",
                ]),
              );
              return "已初始化，发布清单为空。";
            }),
          ),
      );

    new Setting(root).setName("文章清单").addButton((button) =>
      button
        .setButtonText("读取清单")
        .setDisabled(this.busy)
        .onClick(() =>
          this.act(async () => {
            await this.readEntries(await this.plugin.configFile());
            return `已读取 ${this.entries?.length ?? 0} 个清单条目。`;
          }),
        ),
    );
    this.renderEntries();
    this.renderPending();
    this.renderInventory();

    new Setting(root)
      .setName("检查与构建")
      .addButton((button) =>
        button
          .setButtonText("检查配置")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              await this.plugin.assertEditorsSaved();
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
              await this.plugin.assertEditorsSaved();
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
              await this.plugin.assertEditorsSaved();
              const config = await this.plugin.configFile();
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

  private renderEntries() {
    for (const entry of this.entries ?? []) {
      new Setting(this.contentEl)
        .setName(entry.source)
        .setDesc(`${entry.publish ? "已选" : "已停用"} · ${entry.slug}`)
        .addButton((button) =>
          button
            .setButtonText(entry.publish ? "停用" : "恢复")
            .setDisabled(this.busy)
            .onClick(() =>
              this.act(async () => {
                const config = await this.plugin.configFile();
                if (this.entriesConfig !== config)
                  throw new Error("网站配置已切换，请重新读取清单。");
                const args = ["--config", config];
                await this.writeSelection(config, () =>
                  entry.publish
                    ? runCli(this.plugin.settings, "content remove", [
                        entry.id,
                        ...args,
                      ])
                    : runCli(this.plugin.settings, "content add", [
                        entry.source,
                        "--slug",
                        entry.slug,
                        "--id",
                        entry.id,
                        ...args,
                      ]),
                );
                return entry.publish
                  ? "已停用文章。重新构建后，新的本地站点将反映更改。"
                  : "已恢复文章。";
              }),
            ),
        );
    }
  }

  private renderInventory() {
    if (!this.inventory) return;
    const candidates = this.contentEl.createEl("details");
    candidates.createEl("summary", { text: "Markdown 候选" });
    candidates.open = !this.pending;
    for (const file of this.inventory.inventory) {
      if (file.kind !== "markdown") continue;
      new Setting(candidates)
        .setName(file.source)
        .setDesc(file.publishHint ? "笔记含公开属性" : "")
        .addButton((button) =>
          button
            .setButtonText("选择")
            .setDisabled(this.busy)
            .onClick(() => {
              this.pending = { vaultPath: file.source, slug: "" };
              this.render();
            }),
        );
    }
  }

  private renderPending() {
    const pending = this.pending;
    if (!pending) return;
    new Setting(this.contentEl)
      .setName(`选择 ${pending.vaultPath}`)
      .setDesc("为该文章指定 URL 路径段。")
      .addText((input) =>
        input
          .setPlaceholder("first-post")
          .setDisabled(this.busy)
          .setValue(pending.slug)
          .onChange((value) => {
            pending.slug = value;
          }),
      )
      .addButton((button) =>
        button
          .setButtonText("加入清单")
          .setDisabled(this.busy)
          .onClick(() =>
            this.act(async () => {
              const slug = slugSchema.safeParse(pending.slug);
              if (!slug.success)
                throw new Error("请输入合法的文章路径段，例如 first-post。");
              const config = await this.plugin.configFile();
              const source = await this.plugin.articleSource(
                config,
                pending.vaultPath,
              );
              await this.writeSelection(config, () =>
                runCli(this.plugin.settings, "content add", [
                  source,
                  "--slug",
                  slug.data,
                  "--config",
                  config,
                ]),
              );
              this.pending = undefined;
              return `已选入「${pending.vaultPath}」。`;
            }),
          ),
      )
      .addButton((button) =>
        button
          .setButtonText("关闭")
          .setDisabled(this.busy)
          .onClick(() => {
            this.pending = undefined;
            this.render();
          }),
      );
  }

  private renderPlan() {
    const plan = this.planData;
    if (!plan) return;
    const list = this.contentEl.createEl("ul");
    for (const article of plan.articles)
      list.createEl("li", {
        text: `文章 · ${article.source} → /${article.slug}/`,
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

  private async readEntries(config: string) {
    this.entries = undefined;
    this.entries = selection.parse(
      requireSuccess(
        await runCli(this.plugin.settings, "content list", [
          "--config",
          config,
        ]),
      ),
    ).entries;
    this.entriesConfig = config;
  }

  private async writeSelection(config: string, write: () => Promise<Envelope>) {
    this.planData = undefined;
    let result: Envelope;
    try {
      result = await write();
    } catch (error) {
      await this.recheckSelection(config, messageOf(error));
      return;
    }
    if (result.effect === "unknown")
      await this.recheckSelection(config, describeDiagnostics(result));
    requireSuccess(result);
    try {
      await this.readEntries(config);
    } catch (error) {
      throw new Error(`清单操作已完成，刷新清单失败。${messageOf(error)}`);
    }
  }

  private async recheckSelection(
    config: string,
    error: string,
  ): Promise<never> {
    let detail: string;
    try {
      await this.readEntries(config);
      detail = "已重读清单，请按当前状态核对后再操作。";
    } catch (error) {
      detail = `无法重读清单。${messageOf(error)} 请先用「读取清单」核对状态。`;
    }
    throw new Error(`${error}\n${detail}`);
  }

  private async act(operation: () => Promise<string>) {
    if (this.busy) return;
    this.failed = false;
    this.busy = true;
    this.render();
    try {
      this.message = await operation();
    } catch (error) {
      this.failed = true;
      this.message = messageOf(error);
    } finally {
      this.busy = false;
      this.render();
    }
  }
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
