import { Notice, Setting } from "obsidian";
import { moderationList } from "../../../packages/api-contract/src/comments.js";
import { commentConnection } from "./comment-credentials.js";
import { moderate } from "./cli.js";
import type CorkoroPlugin from "./main.js";

export class Reminders {
  private timer?: ReturnType<typeof setInterval>;
  private generation = 0;
  private last = 0;
  private bar?: HTMLElement;
  private running?: number;
  constructor(private plugin: CorkoroPlugin) {}
  private target() {
    const { origin, token } = commentConnection(this.plugin);
    return origin && token
      ? JSON.stringify([this.plugin.settings.commentProfile, origin])
      : "";
  }
  stop() {
    clearInterval(this.timer);
    this.generation++;
    this.bar?.remove();
    this.bar = undefined;
    this.last = 0;
  }
  configure() {
    this.stop();
    const s = this.plugin.settings;
    if (!s.reminders || s.reminders !== this.target()) return;
    if (s.statusBar === "yes") {
      this.bar = this.plugin.addStatusBarItem();
      this.bar.setText("评论 · 检查中");
      this.bar.onclick = () => void this.plugin.openInbox();
    }
    void this.poll();
    this.timer = setInterval(
      () => void this.poll(),
      (["5", "15", "30", "60"].includes(s.interval) ? Number(s.interval) : 15) *
        60000,
    );
  }
  update(count: string) {
    this.bar?.setText("待审 " + count);
    this.plugin.displayCount(count);
  }
  private async poll() {
    if (this.running === this.generation) return;
    const generation = this.generation;
    const s = this.plugin.settings;
    if (!s.reminders || s.reminders !== this.target()) return;
    this.running = generation;
    try {
      const { origin, token } = commentConnection(this.plugin);
      if (!origin || !token) return;
      const current = () =>
        generation === this.generation &&
        s.reminders === this.target() &&
        commentConnection(this.plugin).token === token;
      let count = 0,
        newest = 0;
      for (;;) {
        const { comments } = moderationList.parse(
          await moderate(
            s,
            origin,
            "list",
            newest || undefined,
            "pending",
            token,
            () => {
              if (!current()) throw new Error("提醒目标已变化");
            },
          ),
        );
        if (!current()) return;
        for (const item of comments) {
          if (item.id <= newest) throw Error("Invalid cursor");
          newest = item.id;
        }
        count += comments.length;
        if (comments.length < 50) break;
      }
      if (newest > this.last && s.notify === "yes")
        new Notice("Corkoro 有待审核留言");
      this.last = Math.max(this.last, newest);
      this.update(String(count));
    } catch {
      if (generation === this.generation) this.bar?.setText("评论 · 连接失败");
    } finally {
      if (this.running === generation) this.running = undefined;
    }
  }
  settings(root: HTMLElement) {
    const s = this.plugin.settings;
    const save = async () => {
      await this.plugin.saveData(s);
      this.configure();
    };
    new Setting(root)
      .setName("自动检查新评论")
      .setDesc(
        "默认关闭。启用后向当前管理服务查询待审队列，切换环境后需重新开启。",
      )
      .addToggle((t) =>
        t
          .setValue(!!s.reminders && s.reminders === this.target())
          .onChange(async (v) => {
            if (v && !this.target()) {
              t.setValue(false);
              new Notice("请先配置并测试管理连接。");
              return;
            }
            s.reminders = v ? this.target() : "";
            await save();
          }),
      );
    new Setting(root).setName("检查间隔").addDropdown((d) =>
      d
        .addOptions({
          "5": "5 分钟",
          "15": "15 分钟",
          "30": "30 分钟",
          "60": "60 分钟",
        })
        .setValue(s.interval)
        .onChange(async (v) => {
          s.interval = v;
          await save();
        }),
    );
    for (const [key, text] of [
      ["statusBar", "状态栏显示待审数量"],
      ["notify", "新留言通知"],
    ] as const)
      new Setting(root).setName(text).addToggle((t) =>
        t.setValue(s[key] === "yes").onChange(async (v) => {
          s[key] = v ? "yes" : "no";
          await save();
        }),
      );
  }
}
