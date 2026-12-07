import { requestUrl, Modal, Setting, TFile, normalizePath } from "obsidian";
import { relative, join } from "node:path";
import type CorkoroPlugin from "./main.js";
import { moderate, runCli } from "./cli.js";
import { connectionSettings } from "./comment-connection.js";
import { commentConnection } from "./comment-credentials.js";
import {
  articleAccess,
  actionStatus,
  commentQueue,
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
    this.titleEl.setText(this.settings ? "评论服务" : "管理评论");
    const root = this.contentEl.createEl("fieldset", {
      cls: "corkoro-comments",
    });
    const { origin, token } = commentConnection(this.plugin);
    root.createEl("p", {
      text:
        "管理服务 · " +
        (origin ?? "未设置") +
        " · " +
        (token ? "已提供令牌" : "缺少令牌"),
    });
    const status = root.createEl("p", { attr: { role: "status" } });
    if (!this.settings)
      new Setting(root).addButton((b) =>
        b.setButtonText("管理文章评论权限").onClick(() => {
          this.close();
          new CommentsModal(this.plugin, true).open();
        }),
      );
    if (this.settings)
      connectionSettings(root, this.plugin, () => {
        this.close();
        new CommentsModal(this.plugin, true).open();
      });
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
      details.createEl("summary", { text: "管理已选文章的评论权限" });
      for (const entry of entries.filter((e) => e.publish)) {
        const row = new Setting(details)
          .setName(entry.source)
          .setDesc(entry.id);
        let displayState: boolean | undefined;
        if (origin && token)
          row.addButton((b) =>
            b.setButtonText("查询管理状态").onClick(() =>
              run(async () => {
                const state = articleAccess.parse(
                  await moderate(
                    this.plugin.settings,
                    origin,
                    "article-status",
                    entry.id,
                    "pending",
                    token,
                  ),
                );
                if (displayState !== state.enabled) {
                  displayState = state.enabled;
                  b.setButtonText(state.enabled ? "关闭评论" : "开放评论");
                  row.setDesc(
                    entry.id + " · " + (state.enabled ? "已开放" : "已关闭"),
                  );
                  status.setText("已读取管理状态");
                  return;
                }
                const ctxNow = await this.plugin.selectionContext();
                if (
                  ctxNow.filename !== ctx.filename ||
                  !ctxNow.config.publication.entries.some(
                    (e) => e.id === entry.id && e.publish,
                  )
                )
                  throw new Error();
                const active = commentConnection(this.plugin);
                if (active.origin !== origin || active.token !== token)
                  throw new Error();
                const label = state.enabled ? "关闭" : "开放";
                if (
                  !window.confirm(
                    label +
                      "「" +
                      entry.source +
                      "」的评论区？\n管理服务：" +
                      origin +
                      "\n文章 ID：" +
                      entry.id,
                  )
                ) {
                  status.setText("已取消");
                  return;
                }
                await moderate(
                  this.plugin.settings,
                  origin,
                  state.enabled ? "close-article" : "open-article",
                  entry.id,
                  "pending",
                  token,
                );
                displayState = !state.enabled;
                b.setButtonText(displayState ? "关闭评论" : "开放评论");
                row.setDesc(
                  entry.id + " · " + (state.enabled ? "已关闭" : "已开放"),
                );
                status.setText("评论权限已同步");
              }),
            ),
          );
        const publicOrigin = ctx.config.site.commentsOrigin;
        if (publicOrigin)
          row.addButton((b) =>
            b.setButtonText("检查公开端").onClick(() =>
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
    if (!origin || !token) {
      status.setText("请在插件设置的「评论服务」中配置管理连接。");
      return;
    }
    const location = { ...this.plugin.settings };
    const names = { pending: "待审", visible: "已公开", hidden: "已隐藏" };
    const picker = root.createEl("select", {
      attr: { "aria-label": "评论状态" },
    });
    picker.hidden = this.settings;
    for (const value of commentQueue.options)
      picker.createEl("option", { value, text: names[value] });
    picker.onchange = () => void run(load);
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
      const queue = commentQueue.parse(picker.value);
      const { comments } = moderationList.parse(
        await moderate(location, origin, "list", after, queue, token),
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
        const actions = {
          pending: ["approve", "reject"],
          visible: ["hide"],
          hidden: ["unhide"],
        } as const;
        for (const action of actions[queue]) {
          const label = {
            approve: "批准",
            reject: "拒绝",
            hide: "隐藏",
            unhide: "恢复公开",
          }[action];
          card.createEl("button", { text: label }).onclick = () => {
            if (
              !window.confirm(
                label +
                  "评论 #" +
                  item.id +
                  (queue === "pending"
                    ? "？审核决定不可撤销。"
                    : action === "hide"
                      ? "？之后可以恢复公开。"
                      : "？读者将能看到这条留言。"),
              )
            )
              return;
            void run(async () => {
              try {
                const receipt = moderationReceipt.parse(
                  await moderate(
                    location,
                    origin,
                    action,
                    item.id,
                    "pending",
                    token,
                  ),
                );
                if (
                  receipt.id !== item.id ||
                  receipt.status !== actionStatus[action]
                )
                  throw new Error();
                card.remove();
                status.setText("已" + label + "评论 #" + item.id);
              } catch {
                await load();
                status.setText(
                  "操作结果未确认，已刷新列表。请核对状态后再操作。",
                );
              }
            });
          };
        }
        card.createEl("hr");
      }
      status.setText(
        list.childElementCount ? "" : "暂无" + names[queue] + "评论",
      );
      more.hidden = comments.length < 50;
      more.onclick = () => void run(() => load(comments.at(-1)?.id));
    };
    refresh.onclick = () => void run(load);
    if (!this.settings) await run(load);
  }
}
