import path from "node:path";
import { Modal, Notice, Setting } from "obsidian";
import type CorkoroPlugin from "./main.js";
import { siteEditorSchema } from "../../../packages/content-contract/src/index.js";
import { runCli, describeDiagnostics } from "./cli.js";
import { themeEditor } from "./theme-editor.js";

export async function editSite(plugin: CorkoroPlugin) {
  const ctx = await plugin.selectionContext().catch(() => null);
  if (!ctx) {
    new Notice("请先初始化网站或检查配置文件。");
    return;
  }
  const { site, theme } = ctx.config;
  const modal = new Modal(plugin.app);
  modal.setTitle("网站资料与外观");
  const root = modal.contentEl;
  root.createEl("p", {
    cls: "corkoro-hint",
    text: "保存到当前网站配置，下次构建生效。资料、头像和友链将随网站公开。",
  });
  const field = (host: HTMLElement, label: string, value = "", hint = "") => {
    let input!: HTMLInputElement;
    new Setting(host).setName(label).addText((t) => {
      input = t.inputEl;
      t.setValue(value).setPlaceholder(hint);
      input.setAttribute("aria-label", label);
    });
    // A single-line input strips line breaks. A theme-only edit must leave
    // existing profile text and other untouched fields byte-for-byte intact.
    const displayed = input.value;
    return () => (input.value === displayed ? value : input.value.trim());
  };
  const title = field(root, "网站名称", site.title);
  const origin = field(
    root,
    "站点地址",
    site.address?.origin,
    "https://example.org",
  );
  const base = field(root, "网站子路径", site.address?.base ?? "/", "/blog/");
  const readTheme = themeEditor(root, theme);
  const profile = root.createEl("details");
  profile.open = !!site.profile;
  profile.createEl("summary", { text: "作者与社交链接" });
  const name = field(profile, "作者名称", site.profile?.name);
  const bio = field(profile, "简介", site.profile?.bio);
  const avatar = field(
    profile,
    "头像路径",
    site.profile?.avatar,
    "相对配置文件，例如 ../头像.png",
  );
  const group = (
    host: HTMLElement,
    friend: boolean,
    initial: { label: string; url: string; description?: string }[],
  ) => {
    const list = host.createDiv();
    const items = new Set<
      () => { label: string; url: string; description?: string }
    >();
    const add = (item?: (typeof initial)[number]) => {
      const row = list.createDiv({ cls: "corkoro-editor-row" });
      const label = field(row, friend ? "友链名称" : "平台", item?.label);
      const url = field(row, "链接", item?.url);
      const desc = friend ? field(row, "说明", item?.description) : undefined;
      const read = () => ({
        label: label(),
        url: url(),
        ...(desc && (desc() || item?.description === "")
          ? { description: desc() }
          : {}),
      });
      items.add(read);
      row.createEl("button", { text: "移除" }).onclick = () => {
        row.remove();
        items.delete(read);
      };
    };
    initial.forEach(add);
    host.createEl("button", {
      text: friend ? "添加友链" : "添加社交链接",
    }).onclick = () => add();
    return () => Array.from(items, (f) => f());
  };
  const socials = group(profile, false, site.profile?.socials ?? []);
  const initialFriends = site.friends;
  const friends = Array.isArray(initialFriends)
    ? group(
        root,
        true,
        initialFriends.map((f) => ({ ...f, label: f.name })),
      )
    : undefined;
  if (!Array.isArray(initialFriends)) {
    new Setting(root)
      .setName("友链")
      .setDesc(
        `${initialFriends.source} · 打开笔记会关闭此窗口，请先保存其他修改。`,
      )
      .addButton((b) =>
        b.setButtonText("打开友链笔记").onClick(async () => {
          const target = path.resolve(
            path.dirname(ctx.filename),
            initialFriends.source,
          );
          const relative = path
            .relative(ctx.vault, target)
            .split(path.sep)
            .join("/");
          const file = plugin.app.vault.getFileByPath(relative);
          if (!file || file.extension !== "md") {
            new Notice("未找到库内的友链笔记，请检查配置路径。");
            return;
          }
          await plugin.app.workspace.getLeaf("tab").openFile(file);
          modal.close();
        }),
      );
  }
  const status = root.createEl("p", { attr: { role: "status" } });
  new Setting(root).addButton((b) =>
    b
      .setButtonText("保存网站资料")
      .setCta()
      .onClick(async () => {
        const appearance = readTheme();
        if (!appearance) return;
        const data = siteEditorSchema.safeParse({
          title: title(),
          address: origin()
            ? { origin: origin().replace(/\/$/, ""), base: base() || "/" }
            : null,
          theme: appearance,
          profile:
            name() || bio() || avatar() || socials().length
              ? {
                  name: name(),
                  bio: bio(),
                  ...(avatar() ? { avatar: avatar() } : {}),
                  socials: socials(),
                }
              : null,
          friends:
            friends?.().map(({ label, ...rest }) => ({
              name: label,
              ...rest,
            })) ?? initialFriends,
        });
        if (!data.success) {
          status.setText(
            "请核对 " +
              data.error.issues.map((i) => i.path.join(".")).join("、") +
              "。站点地址只填协议和域名，子路径首尾使用 /，作者名称与简介须同时填写。",
          );
          return;
        }
        b.setDisabled(true);
        try {
          if ((await plugin.configFile()) !== ctx.filename)
            throw Error("配置路径已变化");
          const result = await runCli(plugin.settings, "content site", [
            JSON.stringify(data.data),
            "--config",
            ctx.filename,
            "--version",
            ctx.version,
          ]);
          if (!result.ok) throw Error(describeDiagnostics(result));
          plugin.refreshBlog();
          modal.close();
          new Notice("网站资料已保存，请在本地预览。");
        } catch (err) {
          await plugin.selectionContext().catch(() => undefined);
          status.setText(String(err) + "。请重新打开核对当前配置后再保存。");
        }
      }),
  );
  modal.open();
}
