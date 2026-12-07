import { Setting } from "obsidian";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import type CorkoroPlugin from "./main.js";
import { moderate } from "./cli.js";

const preview = "https://corkoro-comments-admin-preview.corkoro.workers.dev";
const secretId = (origin: string) =>
  "corkoro-comments-" +
  createHash("sha256").update(origin).digest("hex").slice(0, 40);
const labels = {
  environment: "启动环境变量",
  preview: "预览",
  production: "正式",
};
type Profile = keyof typeof labels;

export function commentConnection(plugin: CorkoroPlugin) {
  const { commentProfile, previewAdminOrigin, productionAdminOrigin } =
    plugin.settings;
  if (commentProfile === "environment")
    return {
      origin: process.env.CORKORO_ADMIN_ORIGIN,
      token: process.env.CORKORO_ADMIN_TOKEN,
    };
  const origin =
    commentProfile === "preview" ? previewAdminOrigin : productionAdminOrigin;
  return {
    origin,
    token: origin
      ? (plugin.app.secretStorage.getSecret(secretId(origin)) ?? undefined)
      : undefined,
  };
}

async function importPreviewToken() {
  const script = `$ErrorActionPreference='Stop'
$path=Join-Path $env:LOCALAPPDATA 'Corkoro/admin-preview-1cdb38.dpapi'
Add-Type -AssemblyName System.Security
$hex=[IO.File]::ReadAllText($path).Trim()
$bytes=New-Object byte[] ($hex.Length/2)
for($i=0;$i -lt $bytes.Length;$i++){$bytes[$i]=[Convert]::ToByte($hex.Substring($i*2,2),16)}
[Console]::Write([Text.Encoding]::Unicode.GetString([Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,'CurrentUser')))`;
  const { stdout } = await promisify(execFile)(
    join(
      process.env.SystemRoot ?? process.env.SYSTEMROOT!,
      "System32/WindowsPowerShell/v1.0/powershell.exe",
    ),
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    { windowsHide: true, timeout: 10000 },
  );
  return stdout;
}

export function connectionSettings(
  root: HTMLElement,
  plugin: CorkoroPlugin,
  onSaved: () => void,
) {
  let profile = plugin.settings.commentProfile as Profile;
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
        : plugin.settings[key] || (profile === "preview" ? preview : "");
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
    async function save(importOld: boolean) {
      const controls = fields.querySelectorAll<HTMLInputElement>(
        "input,select,button",
      );
      controls.forEach((el) => (el.disabled = true));
      let failure = "管理地址或令牌格式有误。";
      try {
        const origin = new URL(address).origin;
        if (address !== origin && address !== origin + "/") throw new Error();
        if (importOld && (profile !== "preview" || origin !== preview))
          throw new Error();
        if (importOld) failure = "无法读取 Windows 当前用户的预览凭据。";
        const value =
          profile === "environment"
            ? process.env.CORKORO_ADMIN_TOKEN
            : importOld
              ? await importPreviewToken()
              : token || plugin.app.secretStorage.getSecret(secretId(origin));
        if (!value || !/^[A-Za-z0-9_-]{43,128}$/.test(value)) throw new Error();
        if (
          profile === "environment" &&
          origin !== process.env.CORKORO_ADMIN_ORIGIN
        )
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
          commentProfile: profile,
          ...(profile === "environment" ? {} : { [key]: origin }),
        };
        await plugin.saveData(settings);
        Object.assign(plugin.settings, settings);
        onSaved();
      } catch {
        status.setText(failure);
      } finally {
        controls.forEach((el) => (el.disabled = false));
      }
    }
    const buttons = new Setting(fields).addButton((b) =>
      b.setButtonText("测试并保存连接").onClick(() => save(false)),
    );
    if (process.platform === "win32" && profile === "preview")
      buttons.addButton((b) =>
        b.setButtonText("导入本机预览凭据").onClick(() => save(true)),
      );
  }
  render();
}
