import { Modal, Notice, Setting } from "obsidian";
import type CorkoroPlugin from "./main.js";
import { siteEditorSchema } from "../../../packages/content-contract/src/index.js";
import { runCli, describeDiagnostics } from "./cli.js";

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
    return () => input.value.trim();
  };
  const title = field(root, "网站名称", site.title);
  const origin = field(
    root,
    "站点地址",
    site.address?.origin,
    "https://example.org",
  );
  const base = field(root, "网站子路径", site.address?.base ?? "/", "/blog/");
  let colorMode = theme.settings.colorMode;
  new Setting(root).setName("主题模式").addDropdown((d) =>
    d
      .addOptions({ system: "跟随系统", light: "浅色", dark: "深色" })
      .setValue(colorMode)
      .onChange((v) => {
        colorMode = v as typeof colorMode;
      }),
  );
  const accent = field(root, "主题强调色", theme.settings.accentColor);
  root.querySelector<HTMLInputElement>('input[aria-label="主题强调色"]')!.type =
    "color";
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
        ...(desc?.() ? { description: desc() } : {}),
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
  const friends = group(
    root,
    true,
    site.friends.map((f) => ({ ...f, label: f.name })),
  );
  const status = root.createEl("p", { attr: { role: "status" } });
  new Setting(root).addButton((b) =>
    b
      .setButtonText("保存网站资料")
      .setCta()
      .onClick(async () => {
        const data = siteEditorSchema.safeParse({
          title: title(),
          address: origin()
            ? { origin: origin().replace(/\/$/, ""), base: base() || "/" }
            : null,
          theme: { colorMode, accentColor: accent() },
          profile:
            name() || bio() || avatar() || socials().length
              ? {
                  name: name(),
                  bio: bio(),
                  ...(avatar() ? { avatar: avatar() } : {}),
                  socials: socials(),
                }
              : null,
          friends: friends().map(({ label, ...rest }) => ({
            name: label,
            ...rest,
          })),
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
