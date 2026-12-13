import { Setting } from "obsidian";
import { secretId } from "./comment-credentials.js";
import type CorkoroPlugin from "./main.js";
import { moderate } from "./cli.js";

const labels = {
  environment: "启动环境变量",
  preview: "预览",
  production: "正式",
};
type Profile = keyof typeof labels;

export function connectionSettings(
  root: HTMLElement,
  plugin: CorkoroPlugin,
  onSaved: () => void,
) {
  let profile = plugin.settings.commentProfile as Profile;
  if (!Object.hasOwn(labels, profile)) profile = "environment";
  let token = "";
  const fields = root.createDiv();
  function render() {
    fields.empty();
    token = "";
    new Setting(fields).setName("管理环境").addDropdown((d) =>
      d
        .addOptions(labels)
        .setValue(profile)
        .onChange((v) => {
          profile = v as Profile;
          render();
        }),
    );
    const key =
      profile === "preview" ? "previewAdminOrigin" : "productionAdminOrigin";
    let address =
      profile === "environment"
        ? (process.env.CORKORO_ADMIN_ORIGIN ?? "")
        : plugin.settings[key] || "";
    if (profile !== "environment") {
      new Setting(fields).setName("管理服务地址").addText((t) =>
        t.setValue(address).onChange((v) => {
          address = v.trim();
        }),
      );
      new Setting(fields)
        .setName("管理令牌")
        .setDesc("留空使用此地址已保存的令牌。")
        .addText((t) => {
          t.inputEl.type = "password";
          t.inputEl.autocomplete = "off";
          t.onChange((v) => {
            token = v.trim();
          });
        });
    }
    const status = fields.createEl("p", { attr: { role: "status" } });
    async function save(importEnvironment = false) {
      const controls = fields.querySelectorAll<HTMLInputElement>(
        "input,select,button",
      );
      controls.forEach((el) => (el.disabled = true));
      let failure = "管理地址或令牌格式有误。";
      try {
        const origin = new URL(address).origin;
        if (address !== origin && address !== origin + "/") throw new Error();
        const fromEnvironment = profile === "environment" || importEnvironment;
        const value = fromEnvironment
          ? process.env.CORKORO_ADMIN_TOKEN
          : token || plugin.app.secretStorage.getSecret(secretId(origin));
        if (!value || !/^[A-Za-z0-9_-]{43,128}$/.test(value)) throw new Error();
        if (fromEnvironment && origin !== process.env.CORKORO_ADMIN_ORIGIN)
          throw new Error();
        failure = "管理服务连接失败，请核对地址、令牌和配套 CLI。";
        await moderate(
          plugin.settings,
          origin,
          "list",
          undefined,
          "pending",
          value,
        );
        failure = "无法保存到 Obsidian 密钥存储或插件设置。";
        if (profile !== "environment")
          plugin.app.secretStorage.setSecret(secretId(origin), value);
        const settings = {
          ...plugin.settings,
          reminders: "",
          commentProfile: profile,
          ...(profile === "environment" ? {} : { [key]: origin }),
        };
        await plugin.saveData(settings);
        Object.assign(plugin.settings, settings);
        plugin.reminders.configure();
        plugin.connectionChanged();
        onSaved();
      } catch {
        status.setText(failure);
      } finally {
        controls.forEach((el) => (el.disabled = false));
      }
    }
    const actions = new Setting(fields).addButton((b) =>
      b.setButtonText("测试并保存连接").onClick(() => save()),
    );
    if (
      profile !== "environment" &&
      process.env.CORKORO_ADMIN_TOKEN &&
      process.env.CORKORO_ADMIN_ORIGIN
    ) {
      actions.addButton((b) =>
        b.setButtonText("导入地址匹配的启动凭据").onClick(() => save(true)),
      );
    }
  }
  render();
}
