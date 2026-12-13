import { execFileSync } from "node:child_process";
import { constants } from "node:fs";
import {
  copyFile,
  cp,
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { matchesDesktopRelease } from "./dist/packages/content-contract/src/desktop.js";

// This file runs from the extracted desktop kit.
async function install(vaultPath, configName, upgrade) {
  if (
    !vaultPath ||
    !configName ||
    path.basename(configName) !== configName ||
    configName === "." ||
    configName === ".."
  ) {
    throw new Error(
      '用法：node install.mjs [--upgrade] "已在 Obsidian 打开过的库目录" [配置目录名]',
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
  if (!matchesDesktopRelease(result)) {
    throw new Error("CLI 与桌面包版本不一致，请重新解压完整的发行包。");
  }
  // The version probe is deliberately dependency-free. Also check the runtime
  // before touching an existing installation.
  execFileSync(process.execPath, [cliPath, "--help"], {
    cwd: kit,
    timeout: 30000,
    windowsHide: true,
    stdio: "ignore",
  });
  const plugins = path.join(config, "plugins");
  await mkdir(plugins, { recursive: true });
  if (!(await lstat(plugins)).isDirectory())
    throw new Error("plugins 必须是本地目录。");
  const destination = path.join(plugins, "corkoro");
  const work = path.join(config, ".corkoro-install-work");
  try {
    await mkdir(work);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new Error(
      "有安装正在进行或上次安装中断。请查看安装说明的恢复步骤：" + work,
    );
  }
  const stage = path.join(work, "new");
  const previous = path.join(work, "previous");
  let keepBackup = false;
  try {
    const existing = await optionalStat(destination);
    if (existing && !upgrade)
      throw new Error("此库已经有 Corkoro。升级请使用 --upgrade。");
    let settings = {};
    const files = ["main.js", "styles.css", "manifest.json"];
    if (upgrade) {
      if (!existing?.isDirectory())
        throw new Error("请指定已安装 Corkoro 的库。");
      const manifest = await readObject(
        path.join(destination, "manifest.json"),
      );
      if (manifest.id !== "corkoro")
        throw new Error("原插件的 ID 与 Corkoro 不符。");
      const data = path.join(destination, "data.json");
      if (await optionalStat(data)) settings = await readObject(data);
      const replaced = new Set([...files, "data.json"]);
      await cp(destination, stage, {
        recursive: true,
        verbatimSymlinks: true,
        filter: (src) => !replaced.has(path.relative(destination, src)),
      });
    } else {
      await mkdir(stage);
    }
    for (const file of files) {
      await copyFile(
        path.join(kit, "corkoro", file),
        path.join(stage, file),
        constants.COPYFILE_EXCL,
      );
    }
    const plugin = await readObject(path.join(stage, "manifest.json"));
    if (plugin.id !== result.application || plugin.version !== result.version)
      throw new Error("插件与 CLI 版本不一致，请重新解压完整的发行包。");
    await writeFile(
      path.join(stage, "data.json"),
      JSON.stringify(
        { ...settings, nodePath: process.execPath, cliPath },
        null,
        2,
      ),
      { flag: "wx" },
    );
    if (upgrade) await rename(destination, previous);
    try {
      await rename(stage, destination);
    } catch (error) {
      if (upgrade) {
        keepBackup = true;
        await rename(previous, destination);
        keepBackup = false;
      }
      throw error;
    }
  } finally {
    if (!keepBackup) await rm(work, { recursive: true, force: true });
  }
  console.log(
    (upgrade ? "已升级到 " : "已安装到 ") +
      destination +
      "。在 Obsidian 的第三方插件中启用 Corkoro，然后点击「测试连接」。",
  );
}

async function optionalStat(file) {
  try {
    return await lstat(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function readObject(file) {
  if (!(await lstat(file)).isFile())
    throw new Error("需要本地普通文件：" + file);
  const data = JSON.parse(
    (await readFile(file, "utf8")).replace(/^\uFEFF/, ""),
  );
  if (data === null || typeof data !== "object" || Array.isArray(data))
    throw new Error("需要 JSON 对象：" + file);
  return data;
}

try {
  const args = process.argv.slice(2);
  const upgrade = args[0] === "--upgrade";
  if (upgrade) args.shift();
  if (args.length > 2) throw new Error("安装参数过多。");
  await install(args[0], args[1] ?? ".obsidian", upgrade);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
