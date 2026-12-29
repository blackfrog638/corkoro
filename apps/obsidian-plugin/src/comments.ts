import { requestUrl, Modal, Setting, TFile, normalizePath } from "obsidian";
import { relative, join } from "node:path";
import type CorkoroPlugin from "./main.js";
import { moderate, runCli } from "./cli.js";
import { connectionSettings } from "./comment-connection.js";
import { commentConnection } from "./comment-credentials.js";
import {
  articleAccess,
  accessSummary,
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
    await this.displayInbox(this.contentEl);
  }
  async displayInbox(
    host: HTMLElement,
    articleId?: string,
    permissions = false,
    count?: (text: string) => void,
  ) {
    this.titleEl.setText(this.settings ? "评论服务" : "管理评论");
    const root = host.createEl("fieldset", {
      cls: "corkoro-comments",
    });
    const { origin, token } = commentConnection(this.plugin);
    const { nodePath, cliPath, commentProfile } = this.plugin.settings;
    const location = { nodePath, cliPath };
    const assertConnection = () => {
      const active = commentConnection(this.plugin);
      const settings = this.plugin.settings;
      if (
        !root.isConnected ||
        settings.nodePath !== nodePath ||
        settings.cliPath !== cliPath ||
        settings.commentProfile !== commentProfile ||
        active.origin !== origin ||
        active.token !== token
      )
        throw new Error("评论面板已关闭或连接已更改");
    };
    const connection = root.createEl("details");
    const summary = connection.createEl("summary", {
      cls:
        "corkoro-environment" +
        (this.plugin.settings.commentProfile === "production"
          ? " is-risk"
          : ""),
    });
    const envName =
      { production: "正式环境", preview: "预览环境" }[
        this.plugin.settings.commentProfile
      ] ?? "启动环境";
    summary.setText(
      envName + " · " + (origin && token ? "已配置" : "尚未连接"),
    );
    connection.createEl("p", {
      text: (origin ?? "未设置") + " · " + (token ? "已提供令牌" : "缺少令牌"),
    });
    const status = root.createEl("p", { attr: { role: "status" } });
    if (!this.settings) {
      const bar = root.createDiv({ cls: "corkoro-actions" });
      const show = (id?: string, access = false) => {
        host.empty();
        void this.displayInbox(host, id, access, count);
      };
      const toggle = bar.createEl("button", {
        text: permissions ? "返回评论" : "评论权限",
      });
      toggle.onclick = () => show(articleId, !permissions);
      if (articleId)
        bar.createEl("button", { text: "查看全部文章" }).onclick = () =>
          show(undefined, permissions);
    }
    if (this.settings)
      connectionSettings(root, this.plugin, () => {
        this.close();
        new CommentsModal(this.plugin, true).open();
      });
    const run = async (task: () => Promise<void>, batch = false) => {
      root.disabled = true;
      status.setText("处理中…");
      try {
        await task();
      } catch {
        status.setText(
          batch
            ? "批量操作未确认，请重新查询。旧版管理服务请逐篇查询和修改。"
            : "操作未确认，请检查连接、配置版本和管理凭据后刷新。",
        );
      } finally {
        root.disabled = false;
      }
    };
    const ctx = await this.plugin.selectionContext().catch(() => undefined);
    const entries = ctx?.config.publication.entries ?? [];
    if (this.settings && ctx) {
      let address = ctx.config.site.commentsOrigin ?? "";
      new Setting(root)
        .setName("公开评论服务地址")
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
              this.plugin.refreshBlog();
              this.close();
            }),
          ),
        );
    }
    if (articleId)
      root.createEl("h3", {
        text: entries.find((e) => e.id === articleId)?.source ?? articleId,
      });
    if (permissions && ctx) {
      const details = root.createDiv();
      details.createEl("h4", { text: "已选文章的评论权限" });
      if (!entries.some((e) => e.publish && (!articleId || articleId === e.id)))
        details.createEl("p", { text: "暂无符合条件的已选文章。" });
      const checks = new Map<string, HTMLInputElement>();
      const updates = new Map<
        string,
        (enabled: boolean, count: number) => void
      >();
      const toolbar = details.createDiv({ cls: "corkoro-actions" });
      if (origin && token) {
        const batch = async (enabled?: boolean) => {
          const selected = entries.filter(
            (e) =>
              e.publish &&
              checks.has(e.id) &&
              (enabled === undefined || checks.get(e.id)?.checked),
          );
          if (!selected.length) {
            status.setText("请先勾选目标文章。");
            return;
          }
          if (enabled !== undefined && selected.length > 50) {
            status.setText("每次最多修改 50 篇文章。");
            return;
          }
          if (
            enabled !== undefined &&
            !window.confirm(
              (enabled ? "开放" : "关闭") +
                "以下 " +
                selected.length +
                " 篇文章的评论？\n" +
                envName +
                " · " +
                origin +
                "\n" +
                selected.map((e) => e.source + " · " + e.id).join("\n"),
            )
          ) {
            status.setText("已取消");
            return;
          }
          for (let offset = 0; offset < selected.length; offset += 50) {
            const ids = selected.slice(offset, offset + 50).map((e) => e.id);
            const current = await this.plugin.selectionContext();
            assertConnection();
            if (
              current.filename !== ctx.filename ||
              current.version !== ctx.version
            )
              throw Error();
            const result = accessSummary.parse(
              await moderate(
                location,
                origin,
                "articles",
                JSON.stringify({ ids, enabled }),
                "pending",
                token,
                assertConnection,
              ),
            );
            if (
              result.articles.length !== ids.length ||
              result.articles.some((a, i) => a.articleId !== ids[i])
            )
              throw Error();
            assertConnection();
            for (const a of result.articles) {
              updates.get(a.articleId)?.(a.enabled, a.count);
              this.plugin.commentCounts.set(a.articleId, a.count);
            }
          }
          status.setText(
            (enabled === undefined ? "已读取" : "已更新") +
              " " +
              selected.length +
              " 篇文章的权限。",
          );
        };
        toolbar.createEl("button", { text: "查询全部权限" }).onclick = () =>
          void run(() => batch(), true);
        toolbar.createEl("button", { text: "全选 / 清空" }).onclick = () => {
          const checked = Array.from(checks.values()).some((c) => !c.checked);
          checks.forEach((c) => (c.checked = checked));
        };
        for (const enabled of [true, false])
          toolbar.createEl("button", {
            text: enabled ? "开放所选" : "关闭所选",
          }).onclick = () => void run(() => batch(enabled), true);
      }
      for (const entry of entries.filter(
        (e) => e.publish && (!articleId || articleId === e.id),
      )) {
        const row = new Setting(details)
          .setName(entry.source)
          .setDesc(entry.id);
        let displayState: boolean | undefined;
        if (origin && token)
          row.addButton((b) => {
            const box = row.nameEl.createEl("input", {
              type: "checkbox",
              attr: { "aria-label": "选择 " + entry.source },
            });
            row.nameEl.prepend(box);
            row.nameEl.addClass("corkoro-access-name");
            checks.set(entry.id, box);
            updates.set(entry.id, (enabled, count) => {
              displayState = enabled;
              b.setButtonText(enabled ? "关闭评论" : "开放评论");
              row.setDesc(
                (enabled ? "已开放" : "已关闭") + " · " + count + " 条公开评论",
              );
            });
            b.setButtonText("查询管理状态").onClick(() =>
              run(async () => {
                const state = articleAccess.parse(
                  await moderate(
                    location,
                    origin,
                    "article-status",
                    entry.id,
                    "pending",
                    token,
                    assertConnection,
                  ),
                );
                assertConnection();
                if (state.articleId !== entry.id) throw new Error();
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
                assertConnection();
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
                const changed = articleAccess.parse(
                  await moderate(
                    location,
                    origin,
                    state.enabled ? "close-article" : "open-article",
                    entry.id,
                    "pending",
                    token,
                    assertConnection,
                  ),
                );
                assertConnection();
                if (
                  changed.articleId !== entry.id ||
                  changed.enabled === state.enabled
                )
                  throw new Error();
                displayState = changed.enabled;
                b.setButtonText(displayState ? "关闭评论" : "开放评论");
                row.setDesc(
                  entry.id + " · " + (state.enabled ? "已关闭" : "已开放"),
                );
                status.setText("评论权限已同步");
              }),
            );
          });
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
    if (permissions) return;
    const names = { pending: "待审", visible: "已公开", hidden: "已隐藏" };
    const toolbar = root.createDiv({ cls: "corkoro-actions" });
    let selected: (typeof commentQueue.options)[number] = "pending";
    if (!this.settings)
      for (const q of commentQueue.options) {
        const tab = toolbar.createEl("button", { text: names[q] });
        tab.setAttribute("aria-pressed", String(q === selected));
        tab.onclick = () => {
          selected = q;
          toolbar
            .querySelectorAll("button")
            .forEach((el) =>
              el.setAttribute("aria-pressed", String(el === tab)),
            );
          void run(load);
        };
      }
    const refresh = toolbar.createEl("button", {
      text: this.settings ? "测试管理连接" : "刷新",
    });
    const list = root.createDiv();
    const more = root.createEl("button", { text: "加载更多" });
    more.hidden = true;
    let seen = 0;
    const load = async (after?: number) => {
      assertConnection();
      if (!after) {
        seen = 0;
        list.empty();
        more.hidden = true;
      }
      const queue = commentQueue.parse(selected);
      const { comments } = moderationList.parse(
        await moderate(
          location,
          origin,
          "list",
          after,
          queue,
          token,
          assertConnection,
        ),
      );
      assertConnection();
      if (this.settings) {
        status.setText("管理连接成功");
        return;
      }
      summary.setText(envName + " · 连接正常");
      seen += comments.length;
      const updateCount = () => {
        if (queue === "pending")
          count?.(String(seen) + (comments.length === 50 ? "+" : ""));
      };
      updateCount();
      for (const item of comments) {
        if (articleId && item.articleId !== articleId) continue;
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
            void this.app.workspace.getLeaf("tab").openFile(file);
          };
        else card.createEl("strong", { text: item.articleId });
        card.createEl("p", {
          text:
            item.displayName +
            " · " +
            new Date(item.createdAt).toLocaleString(),
        });
        if (item.annotation)
          card.createEl("blockquote", {
            text: "读者选文 · " + item.annotation.quote,
            cls: "corkoro-annotation",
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
          card.createEl("button", {
            text: label,
            cls: action === "approve" ? "mod-cta" : "",
          }).onclick = () => {
            if (
              !window.confirm(
                label +
                  "评论 #" +
                  item.id +
                  " · " +
                  origin +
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
                assertConnection();
                const receipt = moderationReceipt.parse(
                  await moderate(
                    location,
                    origin,
                    action,
                    item.id,
                    "pending",
                    token,
                    assertConnection,
                  ),
                );
                if (
                  receipt.id !== item.id ||
                  receipt.status !== actionStatus[action]
                )
                  throw new Error();
                assertConnection();
                this.plugin.commentCounts.delete(item.articleId);
                card.remove();
                seen--;
                updateCount();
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
      }
      status.setText(
        list.childElementCount
          ? ""
          : comments.length === 50
            ? "当前批次无匹配留言，加载更多继续查找。"
            : "暂无" + names[queue] + "评论",
      );
      more.hidden = comments.length < 50;
      more.onclick = () => void run(() => load(comments.at(-1)?.id));
    };
    refresh.onclick = () => void run(load);
    if (!this.settings) await run(load);
  }
}
