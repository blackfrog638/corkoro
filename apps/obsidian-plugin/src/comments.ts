import { requestUrl, Modal, Setting, TFile, normalizePath } from "obsidian";
import { relative, join } from "node:path";
import type CorkoroPlugin from "./main.js";
import { moderate, runCli } from "./cli.js";
import {
  moderationList,
  moderationReceipt,
} from "../../../packages/api-contract/src/comments.js";

export class CommentsModal extends Modal {
  constructor(
    private plugin: CorkoroPlugin,
    private settings = false,
  ) {
    super(plugin.app);
  }
  async onOpen() {
    this.titleEl.setText(this.settings ? "评论服务" : "待审评论");
    const root = this.contentEl.createEl("fieldset", {
      cls: "corkoro-comments",
    });
    const origin = process.env.CORKORO_ADMIN_ORIGIN;
    root.createEl("p", {
      text:
        "管理服务 · " +
        (origin ?? "未设置") +
        " · " +
        (process.env.CORKORO_ADMIN_TOKEN ? "已提供令牌" : "缺少令牌"),
    });
    const status = root.createEl("p", { attr: { role: "status" } });
    const run = async (task: () => Promise<void>) => {
      root.disabled = true;
      status.setText("处理中…");
      try {
        await task();
      } catch {
        status.setText("操作未确认，请检查连接、配置版本和管理凭据后刷新。");
      } finally {
        root.disabled = false;
      }
    };
    const ctx = await this.plugin.selectionContext().catch(() => undefined);
    const entries = ctx?.config.publication.entries ?? [];
    if (this.settings && ctx) {
      let address = ctx.config.site.commentsOrigin ?? "";
      new Setting(root)
        .setName("公开服务 HTTPS 地址")
        .setDesc("留空关闭。保存后重新构建。")
        .addText((t) =>
          t.setValue(address).onChange((v) => {
            address = v.trim();
          }),
        )
        .addButton((b) =>
          b.setButtonText("保存").onClick(() =>
            run(async () => {
              if ((await this.plugin.configFile()) !== ctx.filename)
                throw new Error();
              const result = await runCli(
                this.plugin.settings,
                "content comments",
                [
                  address || "null",
                  "--version",
                  ctx.version,
                  "--config",
                  ctx.filename,
                ],
              );
              if (!result.ok) throw new Error();
              this.close();
            }),
          ),
        );
      const details = root.createEl("details");
      details.createEl("summary", { text: "检查已选文章的评论权限" });
      for (const entry of entries.filter((e) => e.publish)) {
        const row = new Setting(details)
          .setName(entry.source)
          .setDesc(entry.id);
        const publicOrigin = ctx.config.site.commentsOrigin;
        if (publicOrigin)
          row.addButton((b) =>
            b.setButtonText("检查").onClick(() =>
              run(async () => {
                const response = await requestUrl({
                  url:
                    publicOrigin +
                    "/comments?limit=1&articleId=" +
                    encodeURIComponent(entry.id),
                  throw: false,
                });
                status.setText(
                  entry.id +
                    " · " +
                    (response.status === 404
                      ? "未开放"
                      : response.status === 200
                        ? "已开放"
                        : "连接失败"),
                );
              }),
            ),
          );
      }
    }
    if (!ctx) root.createEl("p", { text: "无法读取博客配置，请检查路径。" });
    if (!origin || !process.env.CORKORO_ADMIN_TOKEN) {
      status.setText(
        "设置 CORKORO_ADMIN_ORIGIN 和 CORKORO_ADMIN_TOKEN 后重新启动 Obsidian。",
      );
      return;
    }
    const location = { ...this.plugin.settings };
    const refresh = root.createEl("button", {
      text: this.settings ? "测试管理连接" : "刷新",
    });
    const list = root.createDiv();
    const more = root.createEl("button", { text: "加载更多" });
    more.hidden = true;
    const load = async (after?: number) => {
      if (!after) {
        list.empty();
        more.hidden = true;
      }
      const { comments } = moderationList.parse(
        await moderate(location, origin, "list", after),
      );
      if (this.settings) {
        status.setText("管理连接成功");
        return;
      }
      for (const item of comments) {
        const card = list.createEl("section");
        const entry = entries.find((e) => e.id === item.articleId);
        const file =
          ctx &&
          entry &&
          this.app.vault.getAbstractFileByPath(
            normalizePath(relative(ctx.vault, join(ctx.root, entry.source))),
          );
        if (file instanceof TFile)
          card.createEl("button", { text: file.basename }).onclick = () => {
            this.close();
            void this.app.workspace.getLeaf().openFile(file);
          };
        else card.createEl("strong", { text: item.articleId });
        card.createEl("p", {
          text:
            item.displayName +
            " · " +
            new Date(item.createdAt).toLocaleString(),
        });
        card.createEl("p", { text: item.body, cls: "corkoro-message" });
        for (const action of ["approve", "reject"] as const) {
          const label = action === "approve" ? "批准" : "拒绝";
          card.createEl("button", { text: label }).onclick = () => {
            if (
              !window.confirm(
                label + "评论 #" + item.id + "？审核决定不可撤销。",
              )
            )
              return;
            void run(async () => {
              try {
                const receipt = moderationReceipt.parse(
                  await moderate(location, origin, action, item.id),
                );
                if (
                  receipt.id !== item.id ||
                  receipt.status !==
                    (action === "approve" ? "approved" : "rejected")
                )
                  throw new Error();
                card.remove();
                status.setText("已" + label + "评论 #" + item.id);
              } catch {
                await load();
                status.setText(
                  "审核结果未确认，已刷新待审列表。请仅重试原决定。",
                );
              }
            });
          };
        }
        card.createEl("hr");
      }
      status.setText(list.childElementCount ? "" : "暂无待审评论");
      more.hidden = comments.length < 50;
      more.onclick = () => void run(() => load(comments.at(-1)?.id));
    };
    refresh.onclick = () => void run(load);
    if (!this.settings) await run(load);
  }
}
