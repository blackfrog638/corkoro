import { execFileSync } from "node:child_process";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// This file runs from the extracted desktop kit.
async function install(vaultPath, configName = ".obsidian") {
  if (
    !vaultPath ||
    !configName ||
    path.basename(configName) !== configName ||
    configName === "." ||
    configName === ".."
  ) {
    throw new Error(
      '用法：node install.mjs "已在 Obsidian 打开过的库目录" [配置目录名]',
    );
  }
  const vault = await realpath(vaultPath);
  const kit = await realpath(fileURLToPath(new URL(".", import.meta.url)));
  const relative = path.relative(vault, kit);
  if (
    !path.isAbsolute(relative) &&
    relative !== ".." &&
    !relative.startsWith(".." + path.sep)
  ) {
    throw new Error("请先把桌面安装包解压到 Vault 外的固定目录。");
  }
  const config = path.join(vault, configName);
  if (!(await lstat(config)).isDirectory())
    throw new Error("请指定本地 Vault 的配置目录。");
  const cliPath = path.join(kit, "dist/tools/cli/src/main.js");
  const result = JSON.parse(
    execFileSync(process.execPath, [cliPath, "capabilities", "--json"], {
      cwd: kit,
      encoding: "utf8",
      timeout: 30000,
      windowsHide: true,
    }),
  );
  if (result.application !== "corkoro" || result.desktopProtocol !== 2) {
    throw new Error("CLI 与插件的桌面协议不兼容。");
  }
  const plugins = path.join(config, "plugins");
  await mkdir(plugins, { recursive: true });
  if (!(await lstat(plugins)).isDirectory())
    throw new Error("plugins 必须是本地目录。");
  const destination = path.join(plugins, "corkoro");
  try {
    await lstat(destination);
    throw new Error("此库已经有 Corkoro。首次安装仅适用于尚未安装插件的库。");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const stage = await mkdtemp(path.join(plugins, ".corkoro-install-"));
  try {
    for (const file of ["main.js", "styles.css", "manifest.json"]) {
      await copyFile(path.join(kit, "corkoro", file), path.join(stage, file));
    }
    await writeFile(
      path.join(stage, "data.json"),
      JSON.stringify({ nodePath: process.execPath, cliPath }, null, 2),
    );
    await rename(stage, destination);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  console.log(
    "已安装到 " +
      destination +
      "。在 Obsidian 的第三方插件中启用 Corkoro，然后点击「测试连接」。",
  );
}

try {
  await install(...process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
